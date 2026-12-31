import { createUserClient, getAdminClient } from '../../config/supabase.js';
import type { AuthenticatedUser } from '../../types/auth.js';
import { AppError } from '../../utils/AppError.js';
import { inspectStoredMedia } from './statusMediaVerify.js';
import * as jobRepo from './statusVideoJob.repository.js';
import { enqueueStatusVideoJob } from './statusVideoJob.worker.js';
import {
  STATUS_MEDIA_BUCKET,
  STATUS_VIDEO_MAX_DURATION_SECONDS,
  STATUS_VIDEO_MAX_SIZE,
  type StatusVideoJobRow,
  type StatusVideoJobView,
} from './status.types.js';
import type { CreateStatusVideoJobInput } from './status.validation.js';

const JOB_URL_TTL_SECONDS = 10 * 60;

function toNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

async function signResult(viewer: AuthenticatedUser, path: string): Promise<{
  url: string | null;
  expiresAt: string | null;
}> {
  try {
    const { data, error } = await createUserClient(viewer.accessToken)
      .storage.from(STATUS_MEDIA_BUCKET)
      .createSignedUrl(path, JOB_URL_TTL_SECONDS);
    if (!error && data?.signedUrl) {
      return {
        url: data.signedUrl,
        expiresAt: new Date(Date.now() + JOB_URL_TTL_SECONDS * 1000).toISOString(),
      };
    }
  } catch {
    // Try the server client below; ownership was already checked.
  }
  try {
    const { data, error } = await getAdminClient()
      .storage.from(STATUS_MEDIA_BUCKET)
      .createSignedUrl(path, JOB_URL_TTL_SECONDS);
    if (!error && data?.signedUrl) {
      return {
        url: data.signedUrl,
        expiresAt: new Date(Date.now() + JOB_URL_TTL_SECONDS * 1000).toISOString(),
      };
    }
  } catch {
    // The job can still be polled; the result link can be created again.
  }
  return { url: null, expiresAt: null };
}

async function toView(viewer: AuthenticatedUser, row: StatusVideoJobRow): Promise<StatusVideoJobView> {
  let result: StatusVideoJobView['result'] = null;
  if (row.status === 'succeeded' && row.result_path) {
    const signed = await signResult(viewer, row.result_path);
    result = {
      path: row.result_path,
      mimeType: row.result_mime_type ?? 'video/mp4',
      sizeBytes: toNumber(row.result_size_bytes) ?? 0,
      durationSeconds: toNumber(row.result_duration_seconds) ?? 0,
      width: row.result_width,
      height: row.result_height,
      url: signed.url,
      urlExpiresAt: signed.expiresAt,
    };
  }
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    progress: Number(row.progress) || 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    error:
      row.status === 'failed'
        ? {
            code: row.error_code ?? 'failed',
            message: row.error_message ?? 'The video could not be processed. Try again.',
          }
        : null,
    result,
  };
}

async function requireOwnJob(viewer: AuthenticatedUser, jobId: string): Promise<StatusVideoJobRow> {
  const row = await jobRepo.findStatusVideoJob(jobId);
  if (!row || row.user_id !== viewer.id) {
    throw AppError.notFound('That video processing job was not found');
  }
  return row;
}

/**
 * Creates a background conversion or trim job for a draft video that the user
 * has already uploaded to private status storage.
 */
export async function createStatusVideoJob(
  viewer: AuthenticatedUser,
  input: CreateStatusVideoJobInput,
): Promise<StatusVideoJobView> {
  if (!input.sourcePath.startsWith(`${viewer.id}/`)) {
    throw AppError.badRequest('INVALID_MEDIA', 'The uploaded video does not belong to your account');
  }
  if (input.kind === 'trim') {
    const start = Number(input.trimStart);
    const end = Number(input.trimEnd);
    const length = end - start;
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start < 0 ||
      length < 0.5 ||
      length > STATUS_VIDEO_MAX_DURATION_SECONDS + 0.001
    ) {
      throw AppError.badRequest('STATUS_VIDEO_INVALID_TRIM', 'Choose a video segment between 1 and 60 seconds.');
    }
  }

  // Confirm the uploaded draft object exists and read its real size cheaply.
  const inspected = await inspectStoredMedia(getAdminClient(), input.sourcePath, 32);
  if (inspected.sizeBytes <= 0) {
    throw AppError.badRequest('INVALID_MEDIA', 'The uploaded video file is empty');
  }
  if (inspected.sizeBytes > STATUS_VIDEO_MAX_SIZE) {
    throw new AppError(413, 'STATUS_VIDEO_TOO_LARGE', 'The video is larger than 50 MB. Choose a shorter video.');
  }
  if (input.sourceSizeBytes !== undefined && inspected.sizeBytes !== input.sourceSizeBytes) {
    throw AppError.badRequest('INVALID_MEDIA', 'The uploaded video size could not be verified');
  }

  const row = await jobRepo.insertStatusVideoJob({
    userId: viewer.id,
    kind: input.kind,
    sourcePath: input.sourcePath,
    sourceMimeType: input.sourceMimeType ?? null,
    sourceSizeBytes: inspected.sizeBytes,
    trimStart: input.kind === 'trim' ? Number(input.trimStart) : null,
    trimEnd: input.kind === 'trim' ? Number(input.trimEnd) : null,
    deleteSourceAfter: input.deleteSourceAfter === true,
  });
  enqueueStatusVideoJob(row.id);
  return toView(viewer, row);
}

export async function getStatusVideoJob(
  viewer: AuthenticatedUser,
  jobId: string,
): Promise<StatusVideoJobView> {
  const row = await requireOwnJob(viewer, jobId);
  return toView(viewer, row);
}

export async function cancelStatusVideoJob(
  viewer: AuthenticatedUser,
  jobId: string,
): Promise<StatusVideoJobView> {
  await requireOwnJob(viewer, jobId);
  const cancelled = await jobRepo.cancelQueuedStatusVideoJob(jobId, viewer.id);
  const row = cancelled ?? (await requireOwnJob(viewer, jobId));
  return toView(viewer, row);
}
