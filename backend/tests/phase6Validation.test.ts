import { describe, expect, it } from 'vitest';
import {
  conversationListQuerySchema,
  addAttachmentSchema,
  messageIdParamsSchema,
  messageListQuerySchema,
  messageReactionsQuerySchema,
  sendMessageSchema,
  setArchiveSchema,
  setFavouriteSchema,
  startConversationSchema,
  toggleReactionSchema,
  verifiedMembersQuerySchema,
} from '../src/modules/messaging/messaging.validation.js';
import {
  blockUserSchema,
  myReportsQuerySchema,
  submitReportSchema,
} from '../src/modules/safety/safety.validation.js';
import {
  assignReportSchema,
  moderationActionSchema,
  moderationQueueQuerySchema,
  setReportStatusSchema,
} from '../src/modules/moderation/moderation.validation.js';
import { mapPhaseError } from '../src/utils/supabaseErrors.js';
import { AppError } from '../src/utils/AppError.js';

const UUID = '8f3b8a4e-6a6f-4a49-9a0e-6b6b7f4f1a11';
const OTHER_UUID = '2e0d4b9f-1c6a-4c2e-9f1c-3d5b7a9e0c22';

describe('Phase 6 messaging validation', () => {
  it('accepts a valid recipient and rejects a non uuid', () => {
    expect(startConversationSchema.safeParse({ recipientId: UUID }).success).toBe(true);
    expect(startConversationSchema.safeParse({ recipientId: 'bob' }).success).toBe(false);
  });

  it('rejects unknown fields so a client cannot send sender_id', () => {
    const result = startConversationSchema.safeParse({ recipientId: UUID, senderId: OTHER_UUID });
    expect(result.success).toBe(false);
  });

  it('trims a message and rejects empty or too long text', () => {
    expect(sendMessageSchema.parse({ content: '  hello  ' }).content).toBe('hello');
    expect(sendMessageSchema.safeParse({ content: 'hello', replyToMessageId: OTHER_UUID }).success).toBe(true);
    expect(sendMessageSchema.safeParse({ content: 'hello', replyToMessageId: 'not-a-uuid' }).success).toBe(false);
    expect(sendMessageSchema.safeParse({ content: '   ' }).success).toBe(false);
    expect(sendMessageSchema.safeParse({ content: 'a'.repeat(4001) }).success).toBe(false);
  });

  it('validates discovery paging and attachment object paths', () => {
    expect(verifiedMembersQuerySchema.parse({}).page).toBe(1);
    expect(verifiedMembersQuerySchema.safeParse({ page: 0 }).success).toBe(false);
    expect(messageIdParamsSchema.safeParse({ messageId: UUID }).success).toBe(true);
    expect(messageIdParamsSchema.safeParse({ id: UUID }).success).toBe(false);

    const attachment = {
      storagePath: `${UUID}/${OTHER_UUID}/${UUID}`,
      originalFilename: 'report.pdf',
      mimeType: 'application/pdf',
      fileSize: 1024,
    };
    expect(addAttachmentSchema.safeParse(attachment).success).toBe(true);
    expect(addAttachmentSchema.safeParse({ ...attachment, storagePath: '../report.pdf' }).success).toBe(false);
    expect(addAttachmentSchema.safeParse({ ...attachment, mimeType: 'image/svg+xml' }).success).toBe(false);
    expect(addAttachmentSchema.safeParse({ ...attachment, fileSize: 10 * 1024 * 1024 + 1 }).success).toBe(false);
  });

  it('validates conversation flags and reaction emoji', () => {
    expect(setFavouriteSchema.safeParse({ favourite: true }).success).toBe(true);
    expect(setFavouriteSchema.safeParse({ favourite: 'yes' }).success).toBe(false);
    expect(setArchiveSchema.safeParse({ archived: false }).success).toBe(true);
    expect(toggleReactionSchema.safeParse({ emoji: '👍' }).success).toBe(true);
    expect(toggleReactionSchema.safeParse({ emoji: '❤️' }).success).toBe(true);
    expect(toggleReactionSchema.safeParse({ emoji: '😠' }).success).toBe(true);
    expect(toggleReactionSchema.safeParse({ emoji: '🚀' }).success).toBe(false);
  });

  it('validates a bounded batch of message ids for reaction refresh', () => {
    expect(messageReactionsQuerySchema.parse({ messageIds: `${UUID},${OTHER_UUID}` })).toEqual({
      messageIds: [UUID, OTHER_UUID],
    });
    expect(messageReactionsQuerySchema.safeParse({ messageIds: 'not-a-uuid' }).success).toBe(false);
    expect(messageReactionsQuerySchema.safeParse({ messageIds: '' }).success).toBe(false);
  });

  it('defaults paging and validates the cursor', () => {
    expect(conversationListQuerySchema.parse({})).toEqual({ page: 1, limit: 30 });
    expect(messageListQuerySchema.parse({}).limit).toBe(30);
    expect(
      messageListQuerySchema.safeParse({ before: 'not-a-date', beforeId: UUID }).success,
    ).toBe(false);
    expect(
      messageListQuerySchema.safeParse({
        before: '2026-12-01T10:00:00.000Z',
        beforeId: UUID,
      }).success,
    ).toBe(true);
  });
});

describe('Phase 6 safety validation', () => {
  it('validates a block target and limits the reason', () => {
    expect(blockUserSchema.safeParse({ blockedId: OTHER_UUID }).success).toBe(true);
    expect(blockUserSchema.safeParse({ blockedId: 'self' }).success).toBe(false);
    expect(
      blockUserSchema.safeParse({ blockedId: OTHER_UUID, reason: 'x'.repeat(501) }).success,
    ).toBe(false);
  });

  it('accepts every report target type and reason', () => {
    for (const targetType of ['USER', 'PROFILE', 'MESSAGE', 'COMMUNITY', 'EVENT']) {
      for (const reason of [
        'HARASSMENT',
        'SPAM',
        'IMPERSONATION',
        'INAPPROPRIATE_CONTENT',
        'SCAMS_OR_FRAUD',
        'HATE_OR_ABUSE',
        'THREATS_OR_INTIMIDATION',
        'OTHER',
      ]) {
        const result = submitReportSchema.safeParse({
          targetType,
          targetId: UUID,
          reason,
          description: reason === 'OTHER' ? 'This is a full explanation.' : undefined,
        });
        expect(result.success, `${targetType}/${reason}`).toBe(true);
      }
    }
  });

  it('requires a description for OTHER', () => {
    const result = submitReportSchema.safeParse({
      targetType: 'USER',
      targetId: UUID,
      reason: 'OTHER',
      description: 'short',
    });
    expect(result.success).toBe(false);
  });

  it('rejects an invalid reason', () => {
    const result = submitReportSchema.safeParse({
      targetType: 'USER',
      targetId: UUID,
      reason: 'NOT_A_REASON',
    });
    expect(result.success).toBe(false);
  });

  it('defaults my-reports paging', () => {
    expect(myReportsQuerySchema.parse({})).toEqual({ page: 1, limit: 50 });
  });
});

describe('Phase 6 moderation validation', () => {
  it('defaults the queue to all, newest first, page 1', () => {
    const parsed = moderationQueueQuerySchema.parse({});
    expect(parsed.assigned).toBe('all');
    expect(parsed.sort).toBe('newest');
    expect(parsed.page).toBe(1);
    expect(parsed.limit).toBe(20);
  });

  it('accepts only the five report statuses', () => {
    expect(setReportStatusSchema.safeParse({ status: 'UNDER_REVIEW' }).success).toBe(true);
    expect(setReportStatusSchema.safeParse({ status: 'DELETED' }).success).toBe(false);
  });

  it('requires a reason of at least three characters for an action', () => {
    expect(
      moderationActionSchema.safeParse({ actionType: 'WARN_USER', reason: 'ok' }).success,
    ).toBe(false);
    expect(
      moderationActionSchema.safeParse({ actionType: 'WARN_USER', reason: 'Spam' }).success,
    ).toBe(true);
    expect(
      moderationActionSchema.safeParse({ actionType: 'DELETE_EVERYTHING', reason: 'Spam' }).success,
    ).toBe(false);
  });

  it('allows an empty assignment body but not a bad moderator id', () => {
    expect(assignReportSchema.safeParse({}).success).toBe(true);
    expect(assignReportSchema.safeParse({ moderatorId: 'nobody' }).success).toBe(false);
  });
});

describe('Phase 6 error mapping', () => {
  it('maps a blocked pair to a forbidden error without the SQL text', () => {
    const mapped = mapPhaseError(
      { code: 'P0001', message: 'P0001: BLOCKED' },
      'not ready',
      new AppError(500, 'X', 'fallback'),
    );
    expect(mapped.statusCode).toBe(403);
    expect(mapped.message).not.toContain('BLOCKED');
  });

  it('maps a missing messaging table to a 503 not-ready error', () => {
    const mapped = mapPhaseError(
      { code: '42P01', message: 'relation "messages" does not exist' },
      'Messaging is not set up',
      new AppError(500, 'X', 'fallback'),
    );
    expect(mapped.statusCode).toBe(503);
  });

  it('maps a suspended account to a 403', () => {
    const mapped = mapPhaseError(
      { code: '42501', message: 'ACCOUNT_SUSPENDED' },
      'not ready',
      new AppError(500, 'X', 'fallback'),
    );
    expect(mapped.statusCode).toBe(403);
  });

  it('maps messaging privacy and attachment errors without exposing SQL codes', () => {
    const mapped = mapPhaseError(
      { code: 'P0001', message: 'ATTACHMENTS_NOT_ALLOWED' },
      'not ready',
      new AppError(500, 'X', 'fallback'),
    );
    expect(mapped.statusCode).toBe(400);
    expect(mapped.message).not.toContain('ATTACHMENTS_NOT_ALLOWED');
  });
});
