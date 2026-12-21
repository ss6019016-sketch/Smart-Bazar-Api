import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { logger } from '../config/logger.js';
import { Prisma } from '../generated/prisma/client.js';
import { HttpError } from '../utils/http-error.js';
import { toValidationError } from './validate.js';

/** Error body of every failed request: `{ statusCode, message, errors? }`. */
export interface ErrorBody {
  statusCode: number;
  message: string;
  errors?: { path: string; message: string }[];
}

function toHttpError(error: unknown): HttpError {
  if (error instanceof HttpError) return error;
  if (error instanceof z.ZodError) return toValidationError(error, 'body');
  if (error instanceof multer.MulterError) {
    return new HttpError(
      error.code === 'LIMIT_FILE_SIZE' ? 413 : 422,
      error.code === 'LIMIT_FILE_SIZE' ? 'This file is too large.' : error.message,
    );
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') return new HttpError(409, 'A record with the same unique value already exists.');
    if (error.code === 'P2025') return new HttpError(404, 'Record not found');
    if (error.code === 'P2003') return new HttpError(422, 'This record is still used by other records.');
  }
  // Body parser errors (invalid JSON, payload too large) carry a status.
  if (
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    typeof error.status === 'number' &&
    error.status < 500
  ) {
    const message = error.status === 413 ? 'The request is too large.' : 'The request body is not valid JSON.';
    return new HttpError(error.status, message);
  }
  return new HttpError(500, 'Something went wrong on our side. Please try again.');
}

export function errorHandler(error: unknown, req: Request, res: Response, _next: NextFunction): void {
  const httpError = toHttpError(error);
  if (httpError.statusCode >= 500) {
    // Path only: the query string can hold an order token or a phone number.
    logger.error({ err: error, method: req.method, path: req.originalUrl.split('?')[0] }, 'Unhandled error');
  }
  const body: ErrorBody = { statusCode: httpError.statusCode, message: httpError.message };
  if (httpError.errors?.length) body.errors = httpError.errors;
  res.status(httpError.statusCode).json(body);
}

export function notFoundHandler(req: Request, res: Response): void {
  const body: ErrorBody = { statusCode: 404, message: `Cannot ${req.method} ${req.originalUrl}` };
  res.status(404).json(body);
}
