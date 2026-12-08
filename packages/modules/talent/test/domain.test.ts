import { describe, expect, it } from "vitest";
import { candidateInput, fullName, newPasswordInput, tidyName, toE164 } from "../src/domain";

describe("names", () => {
  it("tidies whitespace", () => {
    expect(tidyName("  Ada   Lovelace ")).toBe("Ada Lovelace");
    expect(fullName({ firstName: "Ada", lastName: "" })).toBe("Ada");
  });
});

describe("toE164", () => {
  it("accepts international numbers written loosely", () => {
    expect(toE164("+94 77 123 4567")).toBe("+94771234567");
    expect(toE164("0094-77-123-4567")).toBe("+94771234567");
    expect(toE164("(+44) 20 7946 0958")).toBe("+442079460958");
  });

  it("uses the default country code for local numbers", () => {
    expect(toE164("077 123 4567", "94")).toBe("+94771234567");
    expect(toE164("077 123 4567")).toBeNull();
  });

  it("rejects what can't be a phone number", () => {
    expect(toE164("+0 123")).toBeNull();
    expect(toE164("call me")).toBeNull();
    expect(toE164("")).toBeNull();
  });
});

describe("candidateInput", () => {
  it("normalizes a valid candidate", () => {
    expect(candidateInput.parse({ firstName: " Ada ", email: " Ada@Example.COM ", phone: "+94 77 123 4567" })).toEqual({
      firstName: "Ada",
      lastName: "",
      email: "ada@example.com",
      phone: "+94771234567",
    });
  });

  it("treats a blank phone as none", () => {
    expect(candidateInput.parse({ firstName: "Ada", email: "a@b.co", phone: "  " }).phone).toBeNull();
  });

  it("explains a bad phone number", () => {
    const result = candidateInput.safeParse({ firstName: "Ada", email: "a@b.co", phone: "12" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toMatch(/international format/);
  });
});

describe("newPasswordInput", () => {
  it("needs ten characters and a matching confirmation", () => {
    expect(newPasswordInput.safeParse({ password: "short", confirm: "short" }).success).toBe(false);
    expect(newPasswordInput.safeParse({ password: "long-enough-1", confirm: "different-1" }).success).toBe(false);
    expect(newPasswordInput.safeParse({ password: "long-enough-1", confirm: "long-enough-1" }).success).toBe(true);
  });
});
