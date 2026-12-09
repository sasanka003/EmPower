import sanitizeHtml from "sanitize-html";

/**
 * Email templates with {{placeholders}}, rendered per recipient. A template is
 * plain text, or rich text (HTML, cleaned to what email clients display).
 * Pure: the editor's live preview and the server's actual send share it, and
 * the server never trusts the browser's copy.
 */

export type TemplateFormat = "text" | "html";
export type TemplateContent = { subject: string; body: string; format: TemplateFormat };

/** Every placeholder a template may use. Which ones have a value depends on where it's sent from. */
export const TEMPLATE_PLACEHOLDERS = [
  { key: "first_name", hint: "Recipient's first name (\"there\" if unknown)" },
  { key: "last_name", hint: "Recipient's last name" },
  { key: "full_name", hint: "Recipient's full name" },
  { key: "email", hint: "Recipient's email address" },
  { key: "org_name", hint: "Your organization's name" },
  { key: "subject", hint: "Subject of the email being answered (mailbox replies)" },
  { key: "job_title", hint: "The job (hiring emails)" },
  { key: "step_name", hint: "The workflow step the candidate moved into (hiring emails)" },
  { key: "portal_link", hint: "The candidate portal (sets a password on first use)" },
  { key: "assessment_link", hint: "The step's assessment in the portal (assessment steps)" },
  { key: "slot_link", hint: "Personal link to choose an interview time (interview steps)" },
  { key: "signing_link", hint: "Personal link to review and sign a document (document emails)" },
  { key: "document_title", hint: "The document to sign (document emails)" },
  { key: "details_form_link", hint: "Personal link to the details form" },
] as const;
export type PlaceholderKey = (typeof TEMPLATE_PLACEHOLDERS)[number]["key"];

const PLACEHOLDER = /\{\{\s*([a-z_]+)\s*\}\}/gi;
export const MAX_HTML_LENGTH = 200_000;

/** Placeholders a template uses that don't exist (likely typos). */
export function unknownPlaceholders(text: string): string[] {
  const known = new Set<string>(TEMPLATE_PLACEHOLDERS.map((p) => p.key));
  return [...new Set([...text.matchAll(PLACEHOLDER)].map((m) => m[1]!.toLowerCase()))].filter((k) => !known.has(k));
}

/** Whether a template uses a placeholder (e.g. an interview step's template has {{slot_link}}). */
export function usesPlaceholder(t: Pick<TemplateContent, "subject" | "body">, key: PlaceholderKey): boolean {
  return new RegExp(`\\{\\{\\s*${key}\\s*\\}\\}`, "i").test(`${t.subject}\n${t.body}`);
}

export function escapeText(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Values for one recipient. Unknown or missing placeholders are left as they are, so a gap shows in the preview. */
export type TemplateValues = Partial<Record<PlaceholderKey, string>>;

export function fillTemplate(template: string, values: TemplateValues, escapeValues = false): string {
  const all: Record<string, string | undefined> = {
    ...values,
    first_name: values.first_name?.trim() || "there",
    full_name: values.full_name?.trim() || [values.first_name, values.last_name].filter(Boolean).join(" ").trim() || "there",
  };
  return template.replace(PLACEHOLDER, (match, key: string) => {
    const value = all[key.toLowerCase()];
    if (value === undefined) return match;
    return escapeValues ? escapeText(value) : value;
  });
}

const SAFE_CSS_VALUE = /^(?!.*(?:expression\s*\(|javascript:|vbscript:|behavior\s*:|-moz-binding|@import))[^<>]*$/i;
const CSS_PROPERTIES = [
  "color", "background-color", "background", "font", "font-family", "font-size", "font-style", "font-weight",
  "text-align", "text-decoration", "text-transform", "line-height", "letter-spacing", "white-space", "vertical-align",
  "margin", "margin-top", "margin-right", "margin-bottom", "margin-left",
  "padding", "padding-top", "padding-right", "padding-bottom", "padding-left",
  "border", "border-top", "border-right", "border-bottom", "border-left", "border-color", "border-style", "border-width",
  "border-radius", "border-collapse", "border-spacing",
  "width", "max-width", "min-width", "height", "max-height", "min-height", "display", "list-style-type",
];
const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    "p", "div", "span", "br", "hr", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "pre", "code",
    "b", "strong", "i", "em", "u", "s", "strike", "sub", "sup", "small", "mark", "font", "center",
    "ul", "ol", "li", "dl", "dt", "dd", "a", "img",
    "table", "thead", "tbody", "tfoot", "tr", "td", "th", "caption", "colgroup", "col",
  ],
  allowedAttributes: {
    "*": ["style", "align", "valign", "dir", "title"],
    a: ["href", "name", "target"],
    img: ["src", "alt", "width", "height", "border"],
    font: ["color", "face", "size"],
    table: ["width", "border", "cellpadding", "cellspacing", "bgcolor", "role"],
    td: ["width", "height", "bgcolor", "colspan", "rowspan", "nowrap"],
    th: ["width", "height", "bgcolor", "colspan", "rowspan", "nowrap"],
    col: ["width", "span"],
    ol: ["start", "type"],
  },
  allowedSchemes: ["http", "https", "mailto", "tel"],
  allowedSchemesByTag: { img: ["https", "http"] },
  allowProtocolRelative: false,
  allowedStyles: { "*": Object.fromEntries(CSS_PROPERTIES.map((p) => [p, [SAFE_CSS_VALUE]])) },
  nonTextTags: ["script", "style", "textarea", "option", "noscript", "title", "head", "template", "svg", "math", "iframe", "object"],
  transformTags: { a: (tagName, attribs) => ({ tagName, attribs: { ...attribs, target: "_blank" } }) },
  exclusiveFilter: (frame) => frame.tag === "img" && !frame.attribs.src,
};

/** Cleans stored or pasted HTML to the email-safe subset: no scripts, forms, frames, <style>, or other URL schemes. */
export function sanitizeEmailHtml(html: string): string {
  return sanitizeHtml(html, OPTIONS).replace(/\n{3,}/g, "\n\n").trim();
}

/** Plain text of some HTML (the text part of an email, emptiness checks, previews). */
export function htmlToText(html: string): string {
  const spaced = html.replace(/<\/t[dh]>/gi, " ").replace(/<(br|\/p|\/div|\/li|\/tr|\/h[1-6])\b[^>]*>/gi, "\n");
  return sanitizeHtml(spaced, { allowedTags: [], allowedAttributes: {} })
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .trim();
}

/** Plain text → simple HTML: paragraphs on blank lines, line breaks, clickable links. */
export function textToHtml(text: string): string {
  return text
    .trim()
    .split(/\n{2,}/)
    .map((para) => {
      const html = escapeText(para)
        .replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)'"]/g, (url) => `<a href="${url}">${url}</a>`)
        .replace(/\n/g, "<br>");
      return `<p style="margin:0 0 12px;font-size:15px;line-height:1.6">${html}</p>`;
    })
    .join("\n");
}

/**
 * One recipient's email from a template. `html` is the body only: callers
 * wrap a text template in the organization's layout; a rich-text template
 * carries its own design and is sent as it is.
 */
export function renderTemplate(template: TemplateContent, values: TemplateValues): { subject: string; html: string; text: string } {
  const subject = fillTemplate(template.subject, values).replace(/[\r\n]+/g, " ").trim().slice(0, 250);
  if (template.format === "html") {
    const html = sanitizeEmailHtml(fillTemplate(template.body, values, true));
    return { subject, html, text: htmlToText(html) };
  }
  const text = fillTemplate(template.body, values).trim();
  return { subject, html: textToHtml(text), text };
}
