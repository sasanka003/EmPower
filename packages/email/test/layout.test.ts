import { describe, expect, it } from "vitest";
import { emailButton, emailLayout, escapeHtml } from "../src";

describe("email layout", () => {
  it("escapes everything a tenant or user controls", () => {
    const html = emailLayout({ name: "<Acme>" }, { title: 'Hi "there"', bodyHtml: "<p>ok</p>" });
    expect(html).toContain("&lt;Acme&gt;");
    expect(html).toContain("Hi &quot;there&quot;");
    expect(html).toContain("<p>ok</p>");
  });

  it("only accepts hex colours and https logos", () => {
    const html = emailLayout({ name: "Acme", ink: "red;background:url(x)", logoOnDarkUrl: "javascript:alert(1)" }, { title: "t", bodyHtml: "" });
    expect(html).toContain("background:#1f242b");
    expect(html).not.toContain("javascript:");
    expect(emailButton({ name: "A", accent: "#123abc" }, "https://x.y/?a=1&b=2", "Go")).toContain("background:#123abc");
    expect(emailButton({ name: "A" }, "https://x.y/?a=1&b=2", "Go")).toContain("a=1&amp;b=2");
  });

  it("escapes quotes", () => {
    expect(escapeHtml(`'"`)).toBe("&#39;&quot;");
  });
});
