import { config } from '../../../config/env.js';
import { isEmailConfigured, EmailProviderError, sendNotificationEmail } from '../../email/index.js';
import * as repository from '../notification.repository.js';
import { channelDecision } from './notificationPreference.service.js';
import type {
  DispatchStats,
  EmailOutboxRow,
  NotifyInput,
  NotifyResult,
} from '../notification.types.js';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RETRY_BASE_MS = 60_000;
const RETRY_MAX_MS = 60 * 60_000;
const STALE_LOCK_MS = 10 * 60_000;
const MAX_TITLE = 160;
const MAX_BODY = 600;

let warnedNoServiceRole = false;
let dispatching = false;

function isBackendConfigured(): boolean {
  return Boolean(config.supabase.url && config.supabase.serviceRoleKey);
}

function warnNoServiceRoleOnce(): void {
  if (warnedNoServiceRole) return;
  warnedNoServiceRole = true;
  console.warn('[notifications] service role is not configured; notifications are not created');
}

function safeErrorCode(error: unknown): string {
  if (error instanceof EmailProviderError) return error.code;
  if (error && typeof error === 'object' && 'code' in error && typeof (error as { code: unknown }).code === 'string') {
    return (error as { code: string }).code;
  }
  return 'UNEXPECTED_ERROR';
}

function retryDelay(attempts: number): number {
  return Math.min(RETRY_BASE_MS * 2 ** Math.max(0, attempts - 1), RETRY_MAX_MS);
}

function scheduleDispatch(): void {
  // Delivery runs after the business operation returns. It is never awaited by
  // the caller and never changes the business response.
  setImmediate(() => {
    dispatchPendingEmails().catch((error: unknown) => {
      console.error('[notifications] background email dispatch failed', { code: safeErrorCode(error) });
    });
  });
}

/**
 * Central notification entry point.
 *
 * 1. Checks recipient preferences (ACCOUNT ignores preferences).
 * 2. Creates the in-app row; a duplicate dedupe key means the event was already
 *    handled, so no email is queued either.
 * 3. Queues one outbox email row when email is allowed.
 * 4. Starts a non-blocking delivery pass.
 *
 * Never throws: a notification failure must not fail a successful business
 * operation.
 */
export async function notify(input: NotifyInput): Promise<NotifyResult> {
  const skipped: NotifyResult = {
    notificationId: null,
    duplicate: false,
    emailQueued: false,
    skipped: true,
  };

  try {
    if (!isBackendConfigured()) {
      warnNoServiceRoleOnce();
      return skipped;
    }
    if (!UUID_PATTERN.test(input.recipientId)) return skipped;
    if (input.relatedEntityId && !UUID_PATTERN.test(input.relatedEntityId)) {
      return skipped;
    }

    const content = input.content;
    const title = content.title.trim().slice(0, MAX_TITLE);
    const body = content.body.trim().slice(0, MAX_BODY);
    if (!title || !body) return skipped;

    const decision = await channelDecision(input.recipientId, content.category, content.type);
    if (!decision.inApp && !decision.email) return skipped;

    let notificationId: string | null = null;
    if (decision.inApp) {
      const row = await repository.insertNotificationAdmin({
        user_id: input.recipientId,
        category: content.category,
        type: content.type,
        title,
        body,
        link_path: content.linkPath,
        related_entity_type: input.relatedEntityType ?? null,
        related_entity_id: input.relatedEntityId ?? null,
        dedupe_key: input.dedupeKey ?? null,
      });
      if (!row) {
        // Same logical event for the same recipient: already handled.
        return { notificationId: null, duplicate: true, emailQueued: false, skipped: false };
      }
      notificationId = row.id;
    }

    let emailQueued = false;
    if (decision.email) {
      emailQueued = await repository.insertOutboxAdmin({
        user_id: input.recipientId,
        notification_id: notificationId,
        category: content.category,
        notification_type: content.type,
        dedupe_key: input.dedupeKey ? `email:${input.recipientId}:${input.dedupeKey}` : null,
        subject: title,
        body,
        link_path: content.linkPath,
      });
      if (emailQueued) scheduleDispatch();
    }

    return { notificationId, duplicate: false, emailQueued, skipped: false };
  } catch (error) {
    console.error('[notifications] could not create notification', { code: safeErrorCode(error) });
    return skipped;
  }
}

async function recoverStaleRows(): Promise<void> {
  const cutoff = new Date(Date.now() - STALE_LOCK_MS).toISOString();
  const stale = await repository.listStaleOutbox(cutoff, 25);
  for (const row of stale) {
    const attempts = row.attempts + 1;
    try {
      if (attempts >= row.max_attempts) {
        await repository.markOutboxFailed(row.id, attempts, 'STALE_PROCESSING_TIMEOUT');
      } else {
        await repository.scheduleOutboxRetry(row.id, attempts, new Date().toISOString(), 'STALE_PROCESSING_RETRY');
      }
    } catch (error) {
      console.error('[notifications] could not recover stale email row', { code: safeErrorCode(error) });
    }
  }
}

async function processRow(row: EmailOutboxRow, stats: DispatchStats): Promise<void> {
  const claimed = await repository.claimOutboxRow(row.id);
  if (!claimed) return; // Another worker owns it.
  stats.processed += 1;

  const email = await repository.readRecipientEmail(claimed.user_id);
  if (!email) {
    await repository.markOutboxFailed(claimed.id, claimed.attempts + 1, 'RECIPIENT_EMAIL_UNAVAILABLE');
    stats.failed += 1;
    return;
  }

  try {
    const result = await sendNotificationEmail({
      to: email,
      subject: claimed.subject,
      body: claimed.body,
      linkPath: claimed.link_path,
    });
    await repository.markOutboxSent(claimed.id, result.providerMessageId);
    stats.sent += 1;
  } catch (error) {
    const attempts = claimed.attempts + 1;
    const code = safeErrorCode(error);
    const retryable = error instanceof EmailProviderError ? error.retryable : false;
    const message = error instanceof EmailProviderError ? error.message : 'Unexpected email error';

    if (retryable && attempts < claimed.max_attempts) {
      const next = new Date(Date.now() + retryDelay(attempts)).toISOString();
      await repository.scheduleOutboxRetry(claimed.id, attempts, next, `${code}: ${message}`);
      stats.retried += 1;
    } else {
      await repository.markOutboxFailed(claimed.id, attempts, `${code}: ${message}`);
      stats.failed += 1;
    }
  }
}

/**
 * Processes retry-eligible outbox rows once. Safe to run from a request trigger
 * and from the `emails:dispatch` script. No provider call runs without a claim.
 */
export async function dispatchPendingEmails(options: { limit?: number } = {}): Promise<DispatchStats> {
  const stats: DispatchStats = { processed: 0, sent: 0, retried: 0, failed: 0, skipped: 0 };

  if (dispatching || !isBackendConfigured() || !isEmailConfigured()) {
    stats.skipped = 1;
    return stats;
  }

  dispatching = true;
  try {
    await recoverStaleRows();
    const pending = await repository.listPendingOutbox(Math.min(Math.max(options.limit ?? 20, 1), 100));
    for (const row of pending) {
      try {
        await processRow(row, stats);
      } catch (error) {
        stats.failed += 1;
        console.error('[notifications] email row processing failed', { code: safeErrorCode(error) });
      }
    }
  } catch (error) {
    console.error('[notifications] email dispatch failed', { code: safeErrorCode(error) });
  } finally {
    dispatching = false;
  }

  return stats;
}
