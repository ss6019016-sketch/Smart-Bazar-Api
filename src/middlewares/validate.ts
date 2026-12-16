import type { NextFunction, Request, Response } from 'express';
import { type z } from 'zod';
import { HttpError } from '../utils/http-error.js';

export interface RequestSchemas {
  body?: z.ZodType;
  query?: z.ZodType;
  params?: z.ZodType;
}

type Parsed<S> = S extends z.ZodType ? z.output<S> : undefined;

export interface ValidInput<S extends RequestSchemas> {
  body: Parsed<S['body']>;
  query: Parsed<S['query']>;
  params: Parsed<S['params']>;
}

/** Turns Zod issues into the 422 body: one readable sentence plus the field list. */
export function toValidationError(error: z.ZodError, where: string): HttpError {
  const errors = error.issues.map((issue) => ({
    path: [where, ...issue.path.map(String)].join('.'),
    message: issue.message,
  }));
  const first = errors[0];
  const message = first
    ? `${first.message}${errors.length > 1 ? ` (and ${errors.length - 1} more)` : ''}`
    : 'Invalid request.';
  return new HttpError(422, message, errors);
}

/** Validates body, query and route params with Zod. 422 with the field errors on failure. */
export function validate(schemas: RequestSchemas) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const valid: NonNullable<Request['valid']> = {};
    for (const key of ['params', 'query', 'body'] as const) {
      const schema = schemas[key];
      if (!schema) continue;
      const result = schema.safeParse(req[key] ?? {});
      if (!result.success) {
        next(toValidationError(result.error, key));
        return;
      }
      valid[key] = result.data;
    }
    req.valid = valid;
    next();
  };
}

/** The values `validate(schemas)` parsed for this request, typed from the same schemas. */
export function input<S extends RequestSchemas>(req: Request, _schemas: S): ValidInput<S> {
  return (req.valid ?? {}) as ValidInput<S>;
}
