export {
  isEmailConfigured,
  renderNotificationEmail,
  sendNotificationEmail,
} from './services/email.service.js';
export { sendWithResend, RESEND_ENDPOINT } from './services/resend.provider.js';
export {
  EmailProviderError,
  type EmailMessage,
  type EmailSendResult,
} from './types/email.types.js';
