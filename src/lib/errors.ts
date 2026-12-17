/** Domain errors. api.ts maps them to HTTP and action.ts to form results. Messages are shown to users. */
export class DomainError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    message: string,
    /** field -> message */
    readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = new.target.name;
  }
}
export class ValidationError extends DomainError {
  constructor(message: string, fields?: Record<string, string>) {
    super("invalid_payload", 422, message, fields);
  }
}
export class UnauthorizedError extends DomainError {
  constructor(message = "Sign in to continue.") {
    super("unauthorized", 401, message);
  }
}
export class ForbiddenError extends DomainError {
  constructor(message = "You do not have permission to do this.") {
    super("forbidden", 403, message);
  }
}
export class NotFoundError extends DomainError {
  constructor(message = "Not found.") {
    super("not_found", 404, message);
  }
}
export class ConflictError extends DomainError {
  constructor(message: string, code = "conflict") {
    super(code, 409, message);
  }
}
