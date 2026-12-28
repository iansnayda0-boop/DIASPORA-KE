import { renderBaseEmail, type RenderedEmail } from './base.template.js';

export interface NotificationEmailInput {
  subject: string;
  body: string;
  linkPath: string | null;
  appBaseUrl: string | undefined;
}

/**
 * One branded template serves every notification email. The notification
 * service builds the subject, body and safe app-relative link; this layer only
 * renders them and never adds private data.
 */
export function renderNotificationEmail(input: NotificationEmailInput): RenderedEmail {
  return renderBaseEmail({
    subject: input.subject,
    body: input.body,
    linkPath: input.linkPath,
    appBaseUrl: input.appBaseUrl,
  });
}
