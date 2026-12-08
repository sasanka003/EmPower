import { describe, expect, it } from "vitest";
import { z } from "zod";
import { AppError, decodeCursor, emailSchema, encodeCursor, formDataToObject, orgTag, parseInput, toActionError, toPage } from "../src";

describe("pagination", () => {
  it("round-trips a cursor, including non-ASCII sort keys", () => {
    const value = { sort: "2026-12-06T10:00:00Z|Ánna", id: "7f1c" };
    expect(decodeCursor(encodeCursor(value))).toEqual(value);
  });

  it("treats a tampered cursor as the first page", () => {
    expect(decodeCursor("not-a-cursor!!")).toBeNull();
    expect(decodeCursor(undefined)).toBeNull();
  });

  it("uses the extra row only to detect a next page", () => {
    const rows = [1, 2, 3].map((n) => ({ id: String(n), at: `t${n}` }));
    const page = toPage(rows, 2, (r) => ({ sort: r.at, id: r.id }));
    expect(page.items).toHaveLength(2);
    expect(decodeCursor(page.nextCursor ?? undefined)).toEqual({ sort: "t2", id: "2" });
    expect(toPage(rows.slice(0, 2), 2, (r) => ({ sort: r.at, id: r.id })).nextCursor).toBeNull();
  });
});

describe("validation", () => {
  it("throws AppError(invalid) with field errors", () => {
    const schema = z.object({ name: z.string().min(2) });
    try {
      parseInput(schema, { name: "a" });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("invalid");
      expect((error as AppError).fieldErrors?.name?.length).toBe(1);
    }
  });

  it("collects repeated form keys into arrays", () => {
    const form = new FormData();
    form.append("p", "a");
    form.append("p", "b");
    form.append("name", "x");
    expect(formDataToObject(form)).toEqual({ p: ["a", "b"], name: "x" });
  });

  it("normalizes an email before checking its format", () => {
    expect(emailSchema.parse("  Ada@Example.COM ")).toBe("ada@example.com");
    expect(emailSchema.safeParse("not an email").success).toBe(false);
  });
});

describe("errors", () => {
  it("never leaks unknown errors to the client", () => {
    expect(toActionError(new Error("db password is hunter2"))).toEqual({
      ok: false,
      code: "internal",
      error: "Something went wrong on our side. Try again.",
    });
    expect(toActionError(AppError.forbidden()).code).toBe("forbidden");
    expect(AppError.notFound().status).toBe(404);
  });

  it("builds tags in one scheme", () => {
    expect(orgTag("o1", "identity", "roles")).toBe("org:o1:identity:roles");
    expect(orgTag("o1", "identity", "roles", "r1")).toBe("org:o1:identity:roles:r1");
  });
});
