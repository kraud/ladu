/**
 * An error that carries the HTTP status to answer with. A controller catches it,
 * puts the status on `res` (the shared error handler reads `res.statusCode`), and
 * rethrows. Used where the check happens deep inside a transaction.
 */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** For a promise that can fail with an `HttpError`: puts its status on `res` and rethrows. */
export const withStatus =
  (res: { status: (code: number) => unknown }) =>
  (error: unknown): never => {
    if (error instanceof HttpError) res.status(error.status);
    throw error;
  };
