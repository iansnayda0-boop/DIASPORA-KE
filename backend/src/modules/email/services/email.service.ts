import { config } from '../../../config/env.js';
import { EmailProviderError, type EmailMessage, type EmailSendResult } from '../types/email.types.js';
import { renderNotificationEmail } from '../templates/notification.template.js';
import { sendWithResend } from './resend.provider.js';

export interface NotificationEmailRequest {
  to: string;
  subject: string;
  body: string;
  linkPath: string | null;
}

export function isEmailConfigured(): boolean {
  return Boolean(config.resendApiKey && config.emailFrom);
}

/** Sends a notification email through Resend. Throws EmailProviderError on failure. */
export async function sendNotificationEmail(request: NotificationEmailRequest): Promise<EmailSendResult> {
  if (!isEmailConfigured()) {
    throw new EmailProviderError(
      'NOT_CONFIGURED',
      'EMAIL_NOT_CONFIGURED',
      'Email delivery is not configured',
      false,
    );
  }

  const rendered = renderNotificationEmail({
    subject: request.subject,
    body: request.body,
    linkPath: request.linkPath,
    appBaseUrl: config.appBaseUrl,
  });

  return sendWithResend(
    {
      to: request.to,
      subject: request.subject,
      html: rendered.html,
      text: rendered.text,
    } satisfies EmailMessage,
    { apiKey: config.resendApiKey, from: config.emailFrom },
  );
}

export { renderNotificationEmail };
