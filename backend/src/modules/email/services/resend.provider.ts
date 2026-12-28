import { EmailProviderError, type EmailMessage, type EmailSendResult } from '../types/email.types.js';

export const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const REQUEST_TIMEOUT_MS = 10_000;

export interface ResendConfig {
  apiKey: string;
  from: string;
  fetcher?: typeof fetch;
}

interface ResendErrorBody {
  name?: unknown;
  message?: unknown;
}

function safeProviderMessage(body: unknown): string {
  if (!body || typeof body !== 'object') return 'Provider rejected the request';
  const candidate = body as ResendErrorBody;
  const name = typeof candidate.name === 'string' ? candidate.name : 'ProviderError';
  const message = typeof candidate.message === 'string' ? candidate.message : '';
  // Keep a short, secret-free summary. Never include request headers.
  return `${name}${message ? `: ${message.slice(0, 160)}` : ''}`;
}

/**
 * Sends one email through the Resend REST API. The caller supplies the key;
 * this module never reads request data and never logs the key.
 */
export async function sendWithResend(
  message: EmailMessage,
  config: ResendConfig,
): Promise<EmailSendResult> {
  if (!config.apiKey || !config.from) {
    throw new EmailProviderError(
      'NOT_CONFIGURED',
      'EMAIL_NOT_CONFIGURED',
      'Email delivery is not configured',
      false,
    );
  }

  const fetcher = config.fetcher ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetcher(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: config.from,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
      }),
      signal: controller.signal,
    });
  } catch (caught) {
    if (caught instanceof DOMException && caught.name === 'AbortError') {
      throw new EmailProviderError('TIMEOUT', 'RESEND_TIMEOUT', 'Email provider timed out', true);
    }
    throw new EmailProviderError('NETWORK', 'RESEND_NETWORK', 'Email provider is unreachable', true);
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    const retryable = response.status === 429 || response.status === 408 || response.status >= 500;
    throw new EmailProviderError(
      'PROVIDER',
      `RESEND_HTTP_${response.status}`,
      `Resend responded with status ${response.status}: ${safeProviderMessage(body)}`,
      retryable,
    );
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  const id =
    body && typeof body === 'object' && 'id' in body && typeof (body as { id: unknown }).id === 'string'
      ? (body as { id: string }).id
      : null;

  return { providerMessageId: id };
}
