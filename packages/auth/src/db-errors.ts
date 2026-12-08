import { AppError } from "@emlynk/core";

type PostgrestLikeError = { code?: string; message: string; details?: string | null; hint?: string | null };

/**
 * Maps database errors to AppError. Our guard functions raise with SQLSTATEs
 * and human-readable messages (e.g. "You can't change your own access."), which
 * pass through. Generic engine messages never reach the user.
 */
export function toAppError(error: PostgrestLikeError): AppError {
  const ours = !/row-level security|permission denied|violates|duplicate key|invalid input syntax/i.test(error.message);
  switch (error.code) {
    case "42501": // insufficient_privilege: RLS or a guard
      return AppError.forbidden(ours ? error.message : undefined);
    case "PGRST116": // .single() found no row (hidden by RLS or missing)
    case "P0002": // no_data_found (our functions: missing, or not the caller's to change)
      return AppError.notFound();
    case "40001": // serialization_failure (our optimistic-concurrency checks)
      return AppError.conflict(ours ? error.message : "Someone else changed this at the same time. Try again.");
    case "23505": // unique_violation
      return AppError.conflict(ours ? error.message : "That already exists.");
    case "23503": // foreign_key_violation (also our dependency checks)
      return AppError.invalid(ours ? error.message : "That is still in use, or refers to something that no longer exists.");
    case "22023": // invalid_parameter_value (our input checks)
    case "23514": // check_violation
    case "22P02": // invalid_text_representation (bad uuid)
      return AppError.invalid(ours ? error.message : undefined);
    default:
      return AppError.internal(undefined, error);
  }
}

type DbResult = { data: unknown; error: PostgrestLikeError | null };

/**
 * The data of a successful result. supabase-js types a result as
 * `{ data: T; error: null } | { data: null; error: E }`; this keeps only the
 * success branch's type, so `.maybeSingle()` stays `T | null` and lists don't.
 */
export type Unwrapped<R extends DbResult> = Exclude<R, { error: PostgrestLikeError }>["data"];

/** Returns data or throws the mapped AppError. Use on every supabase-js result. */
export function unwrap<R extends DbResult>(result: R): Unwrapped<R> {
  if (result.error) throw toAppError(result.error);
  return result.data as Unwrapped<R>;
}
