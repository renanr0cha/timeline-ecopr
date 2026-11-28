import type { ContentfulStatusCode } from 'hono/utils/http-status';

/** An error that is safe to show to the client as `{ error: { code, message } }`. */
export class ApiError extends Error {
  readonly status: ContentfulStatusCode;
  readonly code: string;
  readonly headers: Record<string, string> | undefined;

  constructor(
    status: ContentfulStatusCode,
    code: string,
    message: string,
    headers?: Record<string, string>
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

export function errorBody(code: string, message: string) {
  return { error: { code, message } };
}

export const unauthorized = () =>
  new ApiError(401, 'unauthorized', 'Missing, invalid or expired token');
export const notFound = (what = 'Resource') => new ApiError(404, 'not_found', `${what} not found`);
export const validationError = (message: string) =>
  new ApiError(400, 'validation_error', message);
