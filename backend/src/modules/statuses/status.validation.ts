import { z } from 'zod';
import {
  STATUS_BACKGROUND_STYLES,
  STATUS_CAPTION_MAX_LENGTH,
  STATUS_IMAGE_MIME,
  STATUS_IMAGE_MAX_SIZE,
  STATUS_MEDIA_MIME,
  STATUS_REACTION_EMOJI,
  STATUS_TEXT_MAX_LENGTH,
  STATUS_VIDEO_MAX_DURATION_SECONDS,
  STATUS_VIDEO_MAX_SIZE,
  STATUS_VIDEO_MIME,
  STATUS_VISIBILITY_VALUES,
} from './status.types.js';

const uuidPathSegment =
  '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

export const statusIdParamsSchema = z.object({
  id: z.uuid('The status id is not valid'),
});

const textStyleSchema = z
  .object({
    textColor: z.enum(['white', 'cream', 'gold', 'ink']).optional(),
    fontStyle: z.enum(['sans', 'serif', 'mono']).optional(),
    textAlign: z.enum(['left', 'center', 'right']).optional(),
  })
  .strict();

export const createStatusSchema = z
  .object({
    statusType: z.enum(['TEXT', 'PHOTO', 'VIDEO']),
    content: z
      .string()
      .trim()
      .max(STATUS_TEXT_MAX_LENGTH, `A text status can hold at most ${STATUS_TEXT_MAX_LENGTH} characters`)
      .optional(),
    caption: z
      .string()
      .trim()
      .max(STATUS_CAPTION_MAX_LENGTH, `A caption can hold at most ${STATUS_CAPTION_MAX_LENGTH} characters`)
      .optional(),
    mediaStoragePath: z
      .string()
      .regex(
        new RegExp(`^${uuidPathSegment}/${uuidPathSegment}/${uuidPathSegment}\\.(jpg|jpeg|png|webp|mp4|webm|mov)$`),
        'The media path is not valid',
      )
      .optional(),
    mediaMimeType: z.enum(STATUS_MEDIA_MIME).optional(),
    mediaSizeBytes: z.number().int().positive().max(STATUS_VIDEO_MAX_SIZE).optional(),
    mediaDurationSeconds: z
      .number()
      .finite()
      .positive()
      .max(STATUS_VIDEO_MAX_DURATION_SECONDS)
      .optional(),
    backgroundStyle: z.enum(STATUS_BACKGROUND_STYLES).optional(),
    textStyle: textStyleSchema.optional(),
    /** Client operation id. Retries with the same key return the same status. */
    publishKey: z.uuid('The publish operation id is not valid').optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.statusType === 'TEXT') {
      if (!value.content || value.content.length === 0) {
        context.addIssue({ code: 'custom', path: ['content'], message: 'Write something before you publish' });
      }
      if (value.mediaStoragePath || value.mediaMimeType || value.mediaSizeBytes) {
        context.addIssue({ code: 'custom', path: ['mediaStoragePath'], message: 'A text status cannot have media' });
      }
      return;
    }

    if (!value.mediaStoragePath || !value.mediaMimeType || !value.mediaSizeBytes) {
      context.addIssue({ code: 'custom', path: ['mediaStoragePath'], message: 'Choose a photo or video to publish' });
      return;
    }
    if (value.mediaStoragePath.includes('/') === false) {
      context.addIssue({ code: 'custom', path: ['mediaStoragePath'], message: 'The media path is not valid' });
    }

    if (value.statusType === 'PHOTO') {
      if (!(STATUS_IMAGE_MIME as readonly string[]).includes(value.mediaMimeType)) {
        context.addIssue({ code: 'custom', path: ['mediaMimeType'], message: 'Choose a JPEG, PNG or WebP photo' });
      }
      if (value.mediaSizeBytes > STATUS_IMAGE_MAX_SIZE) {
        context.addIssue({ code: 'custom', path: ['mediaSizeBytes'], message: 'A photo can be at most 10 MB' });
      }
      return;
    }

    if (!(STATUS_VIDEO_MIME as readonly string[]).includes(value.mediaMimeType)) {
      context.addIssue({ code: 'custom', path: ['mediaMimeType'], message: 'Choose an MP4, WebM or MOV video' });
    }
    if (value.mediaSizeBytes > STATUS_VIDEO_MAX_SIZE) {
      context.addIssue({ code: 'custom', path: ['mediaSizeBytes'], message: 'A video can be at most 50 MB' });
    }
    if (!value.mediaDurationSeconds) {
      context.addIssue({ code: 'custom', path: ['mediaDurationSeconds'], message: 'The video duration could not be checked' });
    }
  });

export type CreateStatusInput = z.infer<typeof createStatusSchema>;

const UUID_SEGMENT = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const VIDEO_SOURCE_PATH = new RegExp(
  `^${UUID_SEGMENT}/${UUID_SEGMENT}/${UUID_SEGMENT}\\.(mp4|webm|mov|mkv|avi|m4v|3gp|3g2|ts|mts|m2ts|flv|wmv|ogv|mpg|mpeg)$`,
  'i',
);

export const statusVideoJobParamsSchema = z.object({
  id: z.uuid('The video job id is not valid'),
});

export const createStatusVideoJobSchema = z
  .object({
    kind: z.enum(['convert', 'trim']),
    sourcePath: z.string().regex(VIDEO_SOURCE_PATH, 'The source video path is not valid'),
    sourceMimeType: z.string().trim().max(100).optional(),
    sourceSizeBytes: z.number().int().positive().max(STATUS_VIDEO_MAX_SIZE).optional(),
    trimStart: z.number().finite().min(0).optional(),
    trimEnd: z.number().finite().positive().optional(),
    deleteSourceAfter: z.boolean().optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.kind !== 'trim') return;
    if (value.trimStart === undefined || value.trimEnd === undefined) {
      context.addIssue({ code: 'custom', path: ['trimStart'], message: 'Choose a video segment first' });
      return;
    }
    const length = value.trimEnd - value.trimStart;
    if (length < 0.5 || length > 60.001) {
      context.addIssue({
        code: 'custom',
        path: ['trimEnd'],
        message: 'Choose a video segment between 1 and 60 seconds',
      });
    }
  });

export type CreateStatusVideoJobInput = z.infer<typeof createStatusVideoJobSchema>;

export const updateStatusPrivacySchema = z
  .object({
    visibilityStatus: z.enum(STATUS_VISIBILITY_VALUES),
    allowedUserIds: z.array(z.uuid()).max(200).optional(),
    excludedUserIds: z.array(z.uuid()).max(200).optional(),
  })
  .strict();

export type UpdateStatusPrivacyInput = z.infer<typeof updateStatusPrivacySchema>;

export const statusReactionSchema = z
  .object({
    reactionType: z.enum(STATUS_REACTION_EMOJI),
  })
  .strict();

export type StatusReactionInput = z.infer<typeof statusReactionSchema>;

export const statusReplySchema = z
  .object({
    content: z
      .string()
      .trim()
      .min(1, 'Write a reply before you send')
      .max(4000, 'A reply can hold at most 4000 characters'),
  })
  .strict();

export type StatusReplyInput = z.infer<typeof statusReplySchema>;
