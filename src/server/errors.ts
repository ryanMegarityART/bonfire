/**
 * An error the API reports to the client as `{ error: { code, message } }` with
 * an HTTP status. Anything else thrown inside a handler becomes a 500.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}
