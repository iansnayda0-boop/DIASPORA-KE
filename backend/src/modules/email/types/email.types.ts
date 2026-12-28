export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface EmailSendResult {
  /** Message id returned by Resend when the provider accepted the request. */
  providerMessageId: string | null;
}

export type EmailFailureKind = 'PROVIDER' | 'NOT_CONFIGURED' | 'TIMEOUT' | 'NETWORK';

export class EmailProviderError extends Error {
  readonly kind: EmailFailureKind;
  readonly retryable: boolean;
  readonly code: string;

  constructor(kind: EmailFailureKind, code: string, message: string, retryable: boolean) {
    super(message);
    this.name = 'EmailProviderError';
    this.kind = kind;
    this.code = code;
    this.retryable = retryable;
  }
}
