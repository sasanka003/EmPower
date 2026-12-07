/**
 * The one error type services throw. Transports translate it:
 * Server Actions return it as `{ ok: false }`, the HTTP API as a status code,
 * pages as a redirect or notFound().
 */
export type AppErrorCode =
  | "unauthenticated" // no valid session
  | "forbidden" // signed in, but not allowed
  | "not_found" // missing, or hidden from this caller (never reveal which)
  | "invalid" // input failed validation
  | "conflict" // state changed underneath the caller
  | "rate_limited"
  | "internal";

const HTTP_STATUS: Record<AppErrorCode, number> = {
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  invalid: 422,
  conflict: 409,
  rate_limited: 429,
  internal: 500,
};

const DEFAULT_MESSAGE: Record<AppErrorCode, string> = {
  unauthenticated: "Your session has ended. Sign in again.",
  forbidden: "You don't have permission to do that.",
  not_found: "We couldn't find that.",
  invalid: "Some details need fixing.",
  conflict: "This changed while you were working on it. Reload and try again.",
  rate_limited: "Too many attempts. Wait a minute and try again.",
  internal: "Something went wrong on our side. Try again.",
};

export type FieldErrors = Record<string, string[]>;

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly fieldErrors?: FieldErrors;

  constructor(code: AppErrorCode, message?: string, options?: { fieldErrors?: FieldErrors; cause?: unknown }) {
    super(message ?? DEFAULT_MESSAGE[code], { cause: options?.cause });
    this.name = "AppError";
    this.code = code;
    this.fieldErrors = options?.fieldErrors;
  }

  get status(): number {
    return HTTP_STATUS[this.code];
  }

  static unauthenticated(message?: string) {
    return new AppError("unauthenticated", message);
  }
  static forbidden(message?: string) {
    return new AppError("forbidden", message);
  }
  static notFound(message?: string) {
    return new AppError("not_found", message);
  }
  static invalid(message?: string, fieldErrors?: FieldErrors) {
    return new AppError("invalid", message, { fieldErrors });
  }
  static conflict(message?: string) {
    return new AppError("conflict", message);
  }
  static internal(message?: string, cause?: unknown) {
    return new AppError("internal", message, { cause });
  }
}

export function isAppError(value: unknown): value is AppError {
  return value instanceof AppError;
}
