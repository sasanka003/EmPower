import { describe, expect, it } from "vitest";
import { fillTemplate, renderTemplate, sanitizeEmailHtml, unknownPlaceholders, usesPlaceholder } from "../src/template";

describe("templates", () => {
  it("fills placeholders, with fallbacks for names and gaps left visible", () => {
    expect(fillTemplate("Hi {{ first_name }}, re {{job_title}} {{nope}}", { job_title: "QA" })).toBe("Hi there, re QA {{nope}}");
    expect(fillTemplate("{{full_name}}", { first_name: "Ada", last_name: "Lovelace" })).toBe("Ada Lovelace");
  });

  it("escapes values inside rich text and cleans the result", () => {
    const out = renderTemplate({ subject: "Hi {{first_name}}\nthere", body: '<p onclick="x()">{{first_name}}</p><script>bad()</script>', format: "html" }, { first_name: "<b>Ada</b>" });
    expect(out.subject).toBe("Hi <b>Ada</b> there");
    expect(out.html).toBe("<p>&lt;b&gt;Ada&lt;/b&gt;</p>");
    expect(out.text).toBe("<b>Ada</b>");
  });

  it("turns text into paragraphs with links", () => {
    const out = renderTemplate({ subject: "s", body: "Hello {{first_name}}\n\nGo to https://x.test/a.", format: "text" }, { first_name: "Ada" });
    expect(out.html).toContain('<a href="https://x.test/a">https://x.test/a</a>.');
    expect(out.text).toBe("Hello Ada\n\nGo to https://x.test/a.");
  });

  it("finds unknown placeholders and checks for a given one", () => {
    expect(unknownPlaceholders("{{first_name}} {{frist_name}} {{slot_link}}")).toEqual(["frist_name"]);
    expect(usesPlaceholder({ subject: "", body: "Pick: {{ slot_link }}" }, "slot_link")).toBe(true);
  });

  it("drops javascript links and data images", () => {
    expect(sanitizeEmailHtml('<a href="javascript:x()">a</a><img src="data:image/png;base64,AA">')).toBe('<a target="_blank">a</a>');
  });
});
