import { describe, expect, it } from 'vitest';
import {
  buildAppUrl,
  escapeHtml,
  renderBaseEmail,
  safeLinkPath,
} from '../src/modules/email/templates/base.template.js';
import { renderNotificationEmail } from '../src/modules/email/templates/notification.template.js';
import { sendWithResend } from '../src/modules/email/services/resend.provider.js';
import { EmailProviderError } from '../src/modules/email/types/email.types.js';

const MESSAGE = {
  to: 'member@example.com',
  subject: 'New connection request',
  html: '<p>Hello</p>',
  text: 'Hello',
};

describe('email HTML escaping', () => {
  it('escapes HTML special characters', () => {
    expect(escapeHtml('<script>alert("x")</script> & \'quote\'')).toBe(
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;quote&#39;',
    );
  });

  it('accepts only safe app-relative paths', () => {
    expect(safeLinkPath('/notifications')).toBe('/notifications');
    expect(safeLinkPath('/messages/123?tab=all')).toBe('/messages/123?tab=all');
    expect(safeLinkPath('https://evil.example/phish')).toBeNull();
    expect(safeLinkPath('//evil.example')).toBeNull();
    expect(safeLinkPath('javascript:alert(1)')).toBeNull();
    expect(safeLinkPath('/\\evil')).toBeNull();
    expect(safeLinkPath(null)).toBeNull();
  });

  it('builds app URLs from a valid base only', () => {
    expect(buildAppUrl('https://diasporake.example', '/notifications')).toBe(
      'https://diasporake.example/notifications',
    );
    expect(buildAppUrl('javascript:alert(1)', '/notifications')).toBeNull();
    expect(buildAppUrl('https://diasporake.example', 'https://evil.example')).toBeNull();
  });
});

describe('notification email template', () => {
  it('escapes user-controlled text and includes the app link', () => {
    const rendered = renderNotificationEmail({
      subject: 'New <b>message</b>',
      body: '<img src=x onerror=alert(1)> sent you a message',
      linkPath: '/messages/abc',
      appBaseUrl: 'https://diasporake.example',
    });
    expect(rendered.html).not.toContain('<img');
    expect(rendered.html).not.toContain('<b>');
    expect(rendered.html).toContain('&lt;b&gt;message&lt;/b&gt;');
    expect(rendered.html).toContain('https://diasporake.example/messages/abc');
    expect(rendered.html).toContain('Diaspora KE');
    expect(rendered.html).toContain('https://diasporake.example/settings/notifications');
    expect(rendered.text).toContain('New <b>message</b>');
  });

  it('drops unsafe links instead of rendering them', () => {
    const rendered = renderBaseEmail({
      subject: 'Update',
      body: 'Text',
      linkPath: 'https://evil.example',
      appBaseUrl: 'https://diasporake.example',
    });
    expect(rendered.html).not.toContain('evil.example');
  });
});

describe('Resend provider', () => {
  it('sends the expected payload and returns the provider message id', async () => {
    let captured: { url: string; init: RequestInit } | null = null;
    const fetcher = (async (url: RequestInfo | URL, init?: RequestInit) => {
      captured = { url: String(url), init: init ?? {} };
      return new Response(JSON.stringify({ id: 'msg_123' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const result = await sendWithResend(MESSAGE, {
      apiKey: 'test-key',
      from: 'Diaspora KE <notifications@example.com>',
      fetcher,
    });

    expect(result.providerMessageId).toBe('msg_123');
    expect(captured?.url).toBe('https://api.resend.com/emails');
    expect(captured?.init.method).toBe('POST');
    const headers = captured?.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer test-key');
    const body = JSON.parse(String(captured?.init.body)) as Record<string, unknown>;
    expect(body.to).toEqual(['member@example.com']);
    expect(body.from).toBe('Diaspora KE <notifications@example.com>');
    expect(body.subject).toBe('New connection request');
    expect(body.html).toBe('<p>Hello</p>');
    expect(body.text).toBe('Hello');
  });

  it('marks 5xx, 429 and network failures as retryable', async () => {
    for (const status of [500, 503, 429]) {
      const fetcher = (async () =>
        new Response(JSON.stringify({ name: 'error', message: 'busy' }), { status })) as typeof fetch;
      await expect(
        sendWithResend(MESSAGE, { apiKey: 'key', from: 'from@example.com', fetcher }),
      ).rejects.toMatchObject({ code: `RESEND_HTTP_${status}`, retryable: true });
    }

    const networkFetcher = (async () => {
      throw new TypeError('network down');
    }) as typeof fetch;
    await expect(
      sendWithResend(MESSAGE, { apiKey: 'key', from: 'from@example.com', fetcher: networkFetcher }),
    ).rejects.toMatchObject({ code: 'RESEND_NETWORK', retryable: true });
  });

  it('marks 4xx as non-retryable', async () => {
    const fetcher = (async () =>
      new Response(JSON.stringify({ name: 'validation_error', message: 'bad from' }), {
        status: 422,
      })) as typeof fetch;
    await expect(
      sendWithResend(MESSAGE, { apiKey: 'key', from: 'from@example.com', fetcher }),
    ).rejects.toMatchObject({ code: 'RESEND_HTTP_422', retryable: false });
  });

  it('refuses to call the provider when configuration is missing', async () => {
    let called = false;
    const fetcher = (async () => {
      called = true;
      return new Response('{}', { status: 200 });
    }) as typeof fetch;
    const error = await sendWithResend(MESSAGE, {
      apiKey: '',
      from: '',
      fetcher,
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(EmailProviderError);
    expect(error).toMatchObject({ code: 'EMAIL_NOT_CONFIGURED', retryable: false });
    expect(called).toBe(false);
  });
});
