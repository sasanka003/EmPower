import { describe, expect, it } from "vitest";
import { rejectInput, replyInput, replySubject, sendDelaySeconds, senderName, snippetOf } from "../src/domain";

describe("mailbox", () => {
  it("names the sender from the From header, or the address", () => {
    expect(senderName("Jane Q. Perera", "jane@x.test")).toEqual({ firstName: "Jane", lastName: "Q. Perera" });
    expect(senderName("", "nimal.silva@x.test")).toEqual({ firstName: "Nimal", lastName: "" });
    expect(senderName("jane@x.test", "jane@x.test").firstName).toBe("Jane");
  });

  it("adds Re: once", () => {
    expect(replySubject("Application")).toBe("Re: Application");
    expect(replySubject("RE: Application")).toBe("RE: Application");
    expect(replySubject("")).toBe("Re: your email");
  });

  it("spreads replies over the minutes the rate allows", () => {
    expect(sendDelaySeconds(0, 20)).toBe(0);
    expect(sendDelaySeconds(19, 20)).toBe(0);
    expect(sendDelaySeconds(20, 20)).toBe(60);
    expect(sendDelaySeconds(45, 20)).toBe(120);
  });

  it("needs a reply text or a template, and reads ids from a comma list", () => {
    expect(replyInput.safeParse({ messageId: "11111111-1111-4111-8111-111111111111" }).success).toBe(false);
    expect(rejectInput.parse({ messageIds: "11111111-1111-4111-8111-111111111111,22222222-2222-4222-8222-222222222222", templateId: "" })).toMatchObject({ templateId: null });
    expect(snippetOf("a\n\n b ".repeat(200), 10)).toHaveLength(10);
  });
});
