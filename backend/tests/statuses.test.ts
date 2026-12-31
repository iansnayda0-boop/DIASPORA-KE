import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestServer, type TestServer } from './helpers/server.js';
import {
  createStatusSchema,
  createStatusVideoJobSchema,
  statusReactionSchema,
  statusReplySchema,
  updateStatusPrivacySchema,
} from '../src/modules/statuses/status.validation.js';
import { readMvhdDuration } from '../src/modules/statuses/statusMediaVerify.js';
import { hasValidStatusMediaSignature } from '../src/modules/statuses/statusMediaSignature.js';
import {
  classifyStatusMediaSignError,
  statusError,
} from '../src/modules/statuses/status.repository.js';
import { isCategoryEnabledByPreference, DEFAULT_PREFERENCES } from '../src/modules/notifications/services/notificationPreference.service.js';

const USER = '8f3b8a4e-6a6f-4a49-9a0e-6b6b7f4f1a11';
const DRAFT = '2e0d4b9f-1c6a-4c2e-9f1c-3d5b7a9e0c22';
const FILE = 'a11b8a4e-6a6f-4a49-9a0e-6b6b7f4f1a33';
const STATUS = 'c33b8a4e-6a6f-4a49-9a0e-6b6b7f4f1a44';

describe('status routes require authentication', () => {
  let api: TestServer;

  beforeAll(async () => {
    api = await startTestServer();
  });

  afterAll(async () => {
    await api.close();
  });

  const requests: { method: string; path: string }[] = [
    { method: 'GET', path: '/api/statuses' },
    { method: 'GET', path: '/api/statuses/unread-count' },
    { method: 'GET', path: '/api/statuses/privacy' },
    { method: 'PATCH', path: '/api/statuses/privacy' },
    { method: 'POST', path: '/api/statuses' },
    { method: 'GET', path: `/api/statuses/${STATUS}` },
    { method: 'GET', path: `/api/statuses/${STATUS}/media` },
    { method: 'DELETE', path: `/api/statuses/${STATUS}` },
    { method: 'POST', path: `/api/statuses/${STATUS}/view` },
    { method: 'POST', path: `/api/statuses/${STATUS}/reactions` },
    { method: 'GET', path: `/api/statuses/${STATUS}/viewers` },
    { method: 'POST', path: `/api/statuses/${STATUS}/replies` },
    { method: 'POST', path: '/api/statuses/video/jobs' },
    { method: 'GET', path: `/api/statuses/video/jobs/${STATUS}` },
    { method: 'DELETE', path: `/api/statuses/video/jobs/${STATUS}` },
  ];

  it.each(requests)('$method $path returns 401 without a token', async ({ method, path }) => {
    const response = await fetch(`${api.baseUrl}${path}`, {
      method,
      headers: { Accept: 'application/json' },
    });
    expect(response.status).toBe(401);
  });
});

describe('status validation', () => {
  it('accepts a valid text status and rejects empty or long text', () => {
    expect(
      createStatusSchema.safeParse({
        statusType: 'TEXT',
        content: 'Hello from Nairobi',
        backgroundStyle: 'forest',
        textStyle: { textColor: 'white', fontStyle: 'sans', textAlign: 'center' },
      }).success,
    ).toBe(true);
    expect(createStatusSchema.safeParse({ statusType: 'TEXT', content: '   ' }).success).toBe(false);
    expect(
      createStatusSchema.safeParse({ statusType: 'TEXT', content: 'a'.repeat(701) }).success,
    ).toBe(false);
    expect(
      createStatusSchema.safeParse({
        statusType: 'TEXT',
        content: 'Hello',
        mediaStoragePath: `${USER}/${DRAFT}/${FILE}.jpg`,
      }).success,
    ).toBe(false);
  });

  it('accepts valid photo and video payloads and rejects unsafe media', () => {
    const photo = {
      statusType: 'PHOTO',
      caption: 'My photo',
      mediaStoragePath: `${USER}/${DRAFT}/${FILE}.jpg`,
      mediaMimeType: 'image/jpeg',
      mediaSizeBytes: 2048,
    };
    expect(createStatusSchema.safeParse(photo).success).toBe(true);
    expect(createStatusSchema.safeParse({ ...photo, mediaMimeType: 'image/svg+xml' }).success).toBe(false);
    expect(createStatusSchema.safeParse({ ...photo, mediaStoragePath: '../escape.jpg' }).success).toBe(false);
    expect(
      createStatusSchema.safeParse({ ...photo, mediaSizeBytes: 10 * 1024 * 1024 + 1 }).success,
    ).toBe(false);

    const video = {
      statusType: 'VIDEO',
      mediaStoragePath: `${USER}/${DRAFT}/${FILE}.mp4`,
      mediaMimeType: 'video/mp4',
      mediaSizeBytes: 4096,
      mediaDurationSeconds: 12.5,
    };
    expect(createStatusSchema.safeParse(video).success).toBe(true);
    expect(createStatusSchema.safeParse({ ...video, mediaDurationSeconds: 61 }).success).toBe(false);
    expect(createStatusSchema.safeParse({ ...video, mediaDurationSeconds: undefined }).success).toBe(false);
    expect(createStatusSchema.safeParse({ ...video, mediaMimeType: 'video/x-ms-wmv' }).success).toBe(false);
  });

  it('accepts a publish operation id for idempotent retries and rejects invalid ids', () => {
    const base = { statusType: 'TEXT', content: 'Hello' };
    expect(createStatusSchema.safeParse({ ...base, publishKey: STATUS }).success).toBe(true);
    expect(createStatusSchema.safeParse(base).success).toBe(true);
    expect(createStatusSchema.safeParse({ ...base, publishKey: 'not-a-uuid' }).success).toBe(false);
  });

  it('validates background video job payloads', () => {
    const source = `${USER}/2e0d4b9f-1c6a-4c2e-9f1c-3d5b7a9e0c22/a11b8a4e-6a6f-4a49-9a0e-6b6b7f4f1a33.mkv`;
    expect(
      createStatusVideoJobSchema.safeParse({ kind: 'convert', sourcePath: source }).success,
    ).toBe(true);
    expect(
      createStatusVideoJobSchema.safeParse({
        kind: 'trim',
        sourcePath: `${USER}/2e0d4b9f-1c6a-4c2e-9f1c-3d5b7a9e0c22/a11b8a4e-6a6f-4a49-9a0e-6b6b7f4f1a33.mp4`,
        trimStart: 20,
        trimEnd: 70,
      }).success,
    ).toBe(true);
    // A trim longer than 60 seconds, a missing range and a traversal path fail.
    expect(
      createStatusVideoJobSchema.safeParse({
        kind: 'trim',
        sourcePath: `${USER}/2e0d4b9f-1c6a-4c2e-9f1c-3d5b7a9e0c22/a11b8a4e-6a6f-4a49-9a0e-6b6b7f4f1a33.mp4`,
        trimStart: 0,
        trimEnd: 61,
      }).success,
    ).toBe(false);
    expect(
      createStatusVideoJobSchema.safeParse({ kind: 'trim', sourcePath: source }).success,
    ).toBe(false);
    expect(
      createStatusVideoJobSchema.safeParse({
        kind: 'convert',
        sourcePath: '../escape.mp4',
      }).success,
    ).toBe(false);
  });

  it('reads real MP4 duration from the mvhd box', () => {
    const makeMvhd = (version: number, timescale: number, duration: number) => {
      const size = version === 1 ? 44 : 32;
      const box = Buffer.alloc(size);
      box.writeUInt32BE(size, 0);
      box.write('mvhd', 4, 'ascii');
      box[8] = version;
      if (version === 1) {
        box.writeUInt32BE(timescale, 28);
        box.writeUInt32BE(0, 32);
        box.writeUInt32BE(duration, 36);
      } else {
        box.writeUInt32BE(timescale, 20);
        box.writeUInt32BE(duration, 24);
      }
      return box;
    };
    expect(readMvhdDuration(makeMvhd(0, 1000, 5000))).toBe(5);
    expect(readMvhdDuration(makeMvhd(1, 600, 900))).toBe(1.5);
    expect(readMvhdDuration(Buffer.from('not a moov box'))).toBeNull();
  });

  it('validates privacy, reactions and replies', () => {
    expect(
      updateStatusPrivacySchema.safeParse({
        visibilityStatus: 'SELECTED',
        allowedUserIds: [DRAFT],
      }).success,
    ).toBe(true);
    expect(
      updateStatusPrivacySchema.safeParse({
        visibilityStatus: 'EVERYONE',
      }).success,
    ).toBe(false);
    expect(
      updateStatusPrivacySchema.safeParse({
        visibilityStatus: 'ALL_ELIGIBLE',
        allowedUserIds: ['not-a-uuid'],
      }).success,
    ).toBe(false);
    expect(statusReactionSchema.safeParse({ reactionType: '❤️' }).success).toBe(true);
    expect(statusReactionSchema.safeParse({ reactionType: '🚀' }).success).toBe(false);
    expect(statusReplySchema.safeParse({ content: '  Nice photo  ' }).success).toBe(true);
    expect(statusReplySchema.safeParse({ content: '   ' }).success).toBe(false);
    expect(statusReplySchema.safeParse({ content: 'a'.repeat(4001) }).success).toBe(false);
  });
});

describe('status media signatures', () => {
  it('accepts supported image and video headers', () => {
    expect(hasValidStatusMediaSignature('image/jpeg', Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
    expect(hasValidStatusMediaSignature('image/png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);
    expect(hasValidStatusMediaSignature('image/webp', Buffer.from('RIFF0000WEBP'))).toBe(true);
    expect(hasValidStatusMediaSignature('video/mp4', Buffer.from('0000ftypisom'))).toBe(true);
    expect(hasValidStatusMediaSignature('video/webm', Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))).toBe(true);
  });

  it('rejects spoofed or empty files', () => {
    expect(hasValidStatusMediaSignature('image/png', Buffer.from('not an image'))).toBe(false);
    expect(hasValidStatusMediaSignature('video/mp4', Buffer.from('not a video'))).toBe(false);
    expect(hasValidStatusMediaSignature('image/jpeg', Buffer.alloc(0))).toBe(false);
    expect(hasValidStatusMediaSignature('text/html', Buffer.from('<html>'))).toBe(false);
  });
});

describe('status database diagnostics', () => {
  it('identifies an unresolved PostgREST RPC separately from a missing SQL function', () => {
    const staleCache = statusError({
      code: 'PGRST202',
      message: 'Could not find the function public.status_can_view(p_status) in the schema cache',
    }, 'Status functions could not be reached', 'status_can_view');
    expect(staleCache.code).toBe('STATUS_RPC_UNRESOLVED');
    expect(staleCache.message).toContain('status_can_view RPC');
    expect(staleCache.message).toContain('argument signature');
    expect(staleCache.message).toContain('reload the schema cache');

    const missingFunction = statusError({
      code: '42883',
      message: 'function public.status_can_view(uuid) does not exist',
    });
    expect(missingFunction.code).toBe('STATUS_FUNCTIONS_MISSING');
    expect(missingFunction.message).toContain('migrations 0050 and 0051');
  });
});

describe('status media signing diagnostics', () => {
  it('classifies missing objects, denied access and storage outages', () => {
    expect(classifyStatusMediaSignError('Object not found')).toBe('MEDIA_NOT_FOUND');
    expect(classifyStatusMediaSignError('new row violates row-level security policy')).toBe(
      'ACCESS_DENIED',
    );
    expect(classifyStatusMediaSignError('fetch failed')).toBe('STORAGE_UNAVAILABLE');
    expect(classifyStatusMediaSignError('unexpected gateway response')).toBe('SIGN_FAILED');
  });
});

describe('status notification preference', () => {
  it('uses the statuses toggle for status activity', () => {
    expect(isCategoryEnabledByPreference(DEFAULT_PREFERENCES, 'MESSAGING', 'STATUS_REACTION')).toBe(true);
    expect(
      isCategoryEnabledByPreference(
        { ...DEFAULT_PREFERENCES, statuses: false },
        'MESSAGING',
        'STATUS_REPLY',
      ),
    ).toBe(false);
    expect(
      isCategoryEnabledByPreference(
        { ...DEFAULT_PREFERENCES, messages: false },
        'MESSAGING',
        'STATUS_REACTION',
      ),
    ).toBe(true);
  });
});
