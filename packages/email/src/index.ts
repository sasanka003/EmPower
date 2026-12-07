/**
 * Branded transactional email. Brand values come from the organization
 * (platform.organizations.brand), so every tenant's mail carries its own logo
 * and colours. Table layout and inline styles only: that's what mail clients keep.
 *
 * Recruiter-facing starter styles (from the old lib/email-template-styles.ts)
 * arrive with the starter kit in Phase 1.
 */

export type EmailBrand = {
  /** Shown as text when there's no logo, and in the footer. */
  name: string;
  /** Hosted PNG (mail clients block SVG and embedded images), light letters for the dark header. */
  logoOnDarkUrl?: string;
  /** The one accent colour, used for buttons. Default EMLYNK red. */
  accent?: string;
  /** Header background. Default EMLYNK slate. */
  ink?: string;
};

export type RenderedEmail = { subject: string; html: string; text: string };

const DEFAULT_ACCENT = "#ef4444";
const DEFAULT_INK = "#1f242b";
const HEX = /^#[0-9a-f]{6}$/i;

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function colour(value: string | undefined, fallback: string): string {
  return value && HEX.test(value) ? value : fallback;
}

function safeUrl(value: string | undefined): string | undefined {
  return value && /^https:\/\//.test(value) ? value : undefined;
}

export function emailButton(brand: EmailBrand, href: string, label: string): string {
  const accent = colour(brand.accent, DEFAULT_ACCENT);
  return `<a href="${escapeHtml(href)}" style="display:inline-block;background:${accent};color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold">${escapeHtml(label)}</a>`;
}

export function paragraph(text: string): string {
  return `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#374151">${escapeHtml(text)}</p>`;
}

/** The frame every transactional email shares. `bodyHtml` must already be escaped. */
export function emailLayout(brand: EmailBrand, p: { title: string; bodyHtml: string; footer?: string }): string {
  const ink = colour(brand.ink, DEFAULT_INK);
  const logo = safeUrl(brand.logoOnDarkUrl);
  const header = logo
    ? `<img src="${escapeHtml(logo)}" alt="${escapeHtml(brand.name)}" width="120" style="display:block;border:0;height:auto">`
    : `<span style="color:#ffffff;font-size:18px;font-weight:bold;letter-spacing:1px">${escapeHtml(brand.name)}</span>`;
  const footer = p.footer ?? `You received this because of your account with ${brand.name}.`;
  return `<!doctype html><html><body style="margin:0;background:#f4f5f7;font-family:Inter,'Segoe UI',Helvetica,Arial,sans-serif;color:${DEFAULT_INK}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:${ink};padding:20px 28px">${header}</td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 16px;font-family:Montserrat,'Segoe UI',Helvetica,Arial,sans-serif;font-size:20px">${escapeHtml(p.title)}</h1>
${p.bodyHtml}
</td></tr></table>
<p style="font-size:12px;color:#6b7280;margin-top:16px">${escapeHtml(footer)}</p>
</td></tr></table></body></html>`;
}
