/** One field problem in a 422 response. */
export interface FieldError {
  path: string;
  message: string;
}

/** Error with an HTTP status. The error handler turns it into `{ statusCode, message, errors? }`. */
export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
    readonly errors?: FieldError[],
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

/** Throws an HttpError. Typed as `never` so it can end an expression (`x ?? fail(404, '...')`). */
export function fail(statusCode: number, message: string, errors?: FieldError[]): never {
  throw new HttpError(statusCode, message, errors);
}

export const notFound = (what: string): never => fail(404, `${what} not found`);
