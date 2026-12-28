/**
 * HTML and plain-text email building blocks.
 *
 * All user-controlled text must pass through escapeHtml before it enters the
 * HTML. Links are app-relative paths and are joined to the configured base URL
 * only when the base is a valid http(s) URL.
 */

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const SAFE_PATH = /^\/[A-Za-z0-9/_?=&.%-]*$/;

/** Accept only an app-relative path. Anything else (external URL, //host) becomes null. */
export function safeLinkPath(path: string | null | undefined): string | null {
  if (!path) return null;
  const trimmed = path.trim();
  if (!SAFE_PATH.test(trimmed) || trimmed.startsWith('//')) return null;
  return trimmed;
}

/** Joins a safe relative path to the configured base URL. Returns null when not usable. */
export function buildAppUrl(baseUrl: string | undefined, path: string | null | undefined): string | null {
  const safePath = safeLinkPath(path);
  if (!safePath || !baseUrl) return null;
  try {
    const base = new URL(baseUrl);
    if (base.protocol !== 'https:' && base.protocol !== 'http:') return null;
    return `${base.origin}${base.pathname.replace(/\/$/, '')}${safePath}`;
  } catch {
    return null;
  }
}

export interface BaseEmailInput {
  subject: string;
  body: string;
  linkPath: string | null;
  appBaseUrl: string | undefined;
}

export interface RenderedEmail {
  html: string;
  text: string;
}

const CTA_LABELS: Record<string, string> = {
  '/notifications': 'Open notifications',
  '/settings/notifications': 'Manage email settings',
};

function ctaLabelFor(path: string): string {
  return CTA_LABELS[path] ?? 'Open Diaspora KE';
}

export function renderBaseEmail(input: BaseEmailInput): RenderedEmail {
  const safeSubject = escapeHtml(input.subject);
  const safeBody = escapeHtml(input.body).replace(/\n/g, '<br />');
  const ctaUrl = buildAppUrl(input.appBaseUrl, input.linkPath);
  const preferencesUrl = buildAppUrl(input.appBaseUrl, '/settings/notifications');
  const safeCtaUrl = ctaUrl ? escapeHtml(ctaUrl) : null;
  const safePreferencesUrl = preferencesUrl ? escapeHtml(preferencesUrl) : null;

  const cta = safeCtaUrl
    ? `<p style="margin:24px 0 8px;">
         <a href="${safeCtaUrl}" style="display:inline-block;background:#10884f;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600;">${escapeHtml(ctaLabelFor(input.linkPath ?? ''))}</a>
       </p>
       <p style="margin:0 0 16px;font-size:12px;color:#5b6467;word-break:break-all;">${safeCtaUrl}</p>`
    : '';

  const preferences = safePreferencesUrl
    ? `<a href="${safePreferencesUrl}" style="color:#10884f;">Manage notification preferences</a>`
    : 'Manage notification preferences in your account settings.';

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${safeSubject}</title>
  </head>
  <body style="margin:0;padding:0;background:#faf9f5;font-family:'Segoe UI',Inter,system-ui,-apple-system,sans-serif;color:#23282b;">
    <div style="display:none;max-height:0;overflow:hidden;">${safeSubject}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#faf9f5;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #dcdad1;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="background:#123b2a;padding:18px 24px;color:#f7f6f1;font-size:18px;font-weight:700;letter-spacing:0.01em;">
                Diaspora KE
              </td>
            </tr>
            <tr>
              <td style="padding:24px;">
                <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#123b2a;">${safeSubject}</h1>
                <p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#23282b;">${safeBody}</p>
                ${cta}
              </td>
            </tr>
            <tr>
              <td style="padding:16px 24px;border-top:1px solid #dcdad1;font-size:12px;line-height:1.6;color:#5b6467;">
                <p style="margin:0 0 6px;">You received this email because you have a Diaspora KE account and email notifications are on for this update.</p>
                <p style="margin:0;">${preferences}</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const textLines = [
    'DIASPORA KE',
    '',
    input.subject,
    '',
    input.body,
    '',
    ctaUrl ? `${ctaLabelFor(input.linkPath ?? '')}: ${ctaUrl}` : '',
    '',
    'You received this email because email notifications are on for this update.',
    preferencesUrl
      ? `Manage notification preferences: ${preferencesUrl}`
      : 'Manage notification preferences in your account settings.',
  ];

  return { html, text: textLines.filter((line) => line !== '').join('\n') };
}
