import { ApiError, apiRequest } from '../../../services/api';
import { isSupabaseConfigured, requireSupabase, supabase } from '../../../services/supabase';
import {
  STATUS_MEDIA_BUCKET,
  type CreateStatusInput,
  type StatusFeed,
  type StatusItem,
  type StatusMediaView,
  type StatusPrivacyView,
  type StatusReactionView,
  type StatusReadiness,
  type StatusReplyResult,
  type StatusViewersResult,
  type StatusVisibility,
} from '../types';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

export function getStatusFeed(signal?: AbortSignal): Promise<StatusFeed> {
  return apiRequest<StatusFeed>('/statuses', { auth: true, signal });
}

export function getStatusUnreadCount(signal?: AbortSignal): Promise<{ count: number }> {
  return apiRequest<{ count: number }>('/statuses/unread-count', { auth: true, signal });
}

export function getStatusReadiness(signal?: AbortSignal): Promise<StatusReadiness> {
  return apiRequest<StatusReadiness>('/statuses/readiness', { auth: true, signal });
}

export function getStatus(id: string, signal?: AbortSignal): Promise<StatusItem> {
  return apiRequest<StatusItem>(`/statuses/${encodeURIComponent(id)}`, { auth: true, signal });
}

/** Creates a fresh authorized signed URL for one status photo or video. */
export function getStatusMedia(id: string, signal?: AbortSignal): Promise<StatusMediaView> {
  return apiRequest<StatusMediaView>(`/statuses/${encodeURIComponent(id)}/media`, {
    auth: true,
    signal,
  });
}

export function createStatus(input: CreateStatusInput): Promise<StatusItem> {
  return apiRequest<StatusItem>('/statuses', {
    method: 'POST',
    body: input,
    auth: true,
  });
}

export function deleteStatus(id: string): Promise<{ id: string; deleted: boolean }> {
  return apiRequest<{ id: string; deleted: boolean }>(`/statuses/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    auth: true,
  });
}

export function recordStatusView(id: string): Promise<{ statusId: string; viewedAt: string | null }> {
  return apiRequest<{ statusId: string; viewedAt: string | null }>(
    `/statuses/${encodeURIComponent(id)}/view`,
    { method: 'POST', auth: true },
  );
}

export function toggleStatusReaction(
  id: string,
  reactionType: string,
): Promise<{ reactions: StatusReactionView[]; added: boolean }> {
  return apiRequest<{ reactions: StatusReactionView[]; added: boolean }>(
    `/statuses/${encodeURIComponent(id)}/reactions`,
    { method: 'POST', body: { reactionType }, auth: true },
  );
}

export function getStatusViewers(id: string, signal?: AbortSignal): Promise<StatusViewersResult> {
  return apiRequest<StatusViewersResult>(`/statuses/${encodeURIComponent(id)}/viewers`, {
    auth: true,
    signal,
  });
}

export function replyToStatus(id: string, content: string): Promise<StatusReplyResult> {
  return apiRequest<StatusReplyResult>(`/statuses/${encodeURIComponent(id)}/replies`, {
    method: 'POST',
    body: { content },
    auth: true,
  });
}

export function getStatusPrivacy(signal?: AbortSignal): Promise<StatusPrivacyView> {
  return apiRequest<StatusPrivacyView>('/statuses/privacy', { auth: true, signal });
}

export function updateStatusPrivacy(input: {
  visibilityStatus: StatusVisibility;
  allowedUserIds: string[];
  excludedUserIds: string[];
}): Promise<StatusPrivacyView> {
  return apiRequest<StatusPrivacyView>('/statuses/privacy', {
    method: 'PATCH',
    body: input,
    auth: true,
  });
}

function extensionFor(file: File): string {
  switch (file.type) {
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'video/mp4':
      return 'mp4';
    case 'video/webm':
      return 'webm';
    case 'video/quicktime':
      return 'mov';
    case 'video/x-matroska':
      return 'mkv';
    case 'video/x-msvideo':
      return 'avi';
    case 'video/3gpp':
    case 'video/3gpp2':
      return '3gp';
    case 'video/mp2t':
      return 'ts';
    case 'video/x-flv':
      return 'flv';
    case 'video/x-ms-wmv':
      return 'wmv';
    case 'video/ogg':
      return 'ogv';
    case 'video/mpeg':
      return 'mpg';
    default:
      return '';
  }
}

export function buildStatusMediaPath(userId: string, file: File): string {
  const extension = extensionFor(file);
  if (!extension) throw new Error('Choose a supported photo or video.');
  const draftId = crypto.randomUUID();
  const objectId = crypto.randomUUID();
  return `${userId}/${draftId}/${objectId}.${extension}`;
}

/**
 * Checks whether an upload object already exists with the expected size. This
 * is used after an upload error: a lost response does not always mean the
 * object was not stored, and treating it as a failure would create duplicates.
 */
export async function storedObjectMatchesSize(
  path: string,
  expectedSize: number,
): Promise<boolean> {
  if (!isSupabaseConfigured || !path) return false;
  try {
    const segments = path.split('/');
    const name = segments.pop() ?? '';
    const folder = segments.join('/');
    const { data, error } = await supabase.storage
      .from(STATUS_MEDIA_BUCKET)
      .list(folder, { search: name, limit: 5 });
    if (error || !data) return false;
    const match = data.find((item) => item.name === name);
    if (!match) return false;
    const metadata = match.metadata as { size?: number; contentLength?: number } | null;
    const size = Number(metadata?.size ?? metadata?.contentLength ?? -1);
    return size === expectedSize;
  } catch {
    return false;
  }
}

/**
 * Uploads a status file with XMLHttpRequest so the UI gets real byte progress.
 * Only the public Supabase URL and anon key are used in the browser. Supports
 * cancellation and checks for an already-stored object before reporting a
 * failure after a lost response.
 */
export async function uploadStatusMedia(
  path: string,
  file: File,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  requireSupabase();
  if (signal?.aborted) throw new Error('The upload was cancelled.');
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Your session has ended. Log in and try again.');

  const encodedPath = path.split('/').map(encodeURIComponent).join('/');
  const url = `${SUPABASE_URL}/storage/v1/object/${STATUS_MEDIA_BUCKET}/${encodedPath}`;

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const xhr = new XMLHttpRequest();
    const finish = (action: () => void) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      action();
    };
    const failWithCheck = (message: string) => {
      void storedObjectMatchesSize(path, file.size).then((stored) => {
        if (stored) {
          onProgress?.(100);
          finish(resolve);
        } else {
          finish(() => reject(new Error(message)));
        }
      });
    };
    const onAbort = () => {
      try {
        xhr.abort();
      } catch {
        // Ignore.
      }
      finish(() => reject(new Error('The upload was cancelled.')));
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    xhr.open('POST', url, true);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('apikey', SUPABASE_ANON_KEY);
    xhr.setRequestHeader('Content-Type', file.type);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.setRequestHeader('cache-control', '3600');
    xhr.timeout = 5 * 60_000;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        finish(resolve);
        return;
      }
      let message = 'The upload failed. Check the file and try again.';
      if (xhr.status === 0) {
        failWithCheck('Cannot reach file storage. Check your connection and try again.');
        return;
      }
      if (xhr.status === 401) {
        finish(() => reject(new Error('Your session has ended. Log in and try again.')));
        return;
      }
      if (xhr.status >= 500) {
        failWithCheck('File storage is not available right now. Try again in a moment.');
        return;
      }
      try {
        const body = JSON.parse(xhr.responseText) as {
          message?: string;
          error?: string;
          statusCode?: string | number;
        };
        const text = body.message ?? body.error ?? '';
        if (/bucket.*not found|bucket not found/i.test(text)) {
          message = 'Status media storage is not set up yet. An administrator must apply the status storage migration.';
        } else if (/jwt|unauthorized/i.test(text) && /expired|invalid/i.test(text)) {
          message = 'Your session has ended. Log in and try again.';
        } else if (/row-level|policy|unauthorized/i.test(text)) {
          message = 'You are not allowed to upload this file. Check that your account is verified.';
        } else if (/mime|type/i.test(text)) {
          message = 'This file type is not supported.';
        } else if (/size|large/i.test(text)) {
          message = 'The file is too large.';
        } else if (/exists|duplicate/i.test(text)) {
          // The object may already be stored from an earlier attempt.
          failWithCheck('This upload already exists. Select the file again.');
          return;
        } else if (/bucket/i.test(text)) {
          message = 'Status media storage is not available right now. Try again.';
        }
      } catch {
        // Keep the safe generic message.
      }
      finish(() => reject(new Error(message)));
    };
    xhr.onerror = () =>
      failWithCheck('Cannot reach file storage. Check your connection and try again.');
    xhr.ontimeout = () =>
      failWithCheck('The upload took too long. The file may still be saved. Press Try again to check.');
    xhr.onabort = () =>
      finish(() => reject(new Error('The upload was cancelled.')));
    xhr.send(file);
  });
}

export type VideoJobKind = 'convert' | 'trim';
export type VideoJobStatus = 'queued' | 'processing' | 'succeeded' | 'failed' | 'cancelled';

export interface VideoJobResult {
  path: string;
  mimeType: string;
  sizeBytes: number;
  durationSeconds: number;
  width: number | null;
  height: number | null;
  url: string | null;
  urlExpiresAt: string | null;
}

export interface VideoJobView {
  id: string;
  kind: VideoJobKind;
  status: VideoJobStatus;
  progress: number;
  createdAt: string;
  updatedAt: string;
  error: { code: string; message: string } | null;
  result: VideoJobResult | null;
}

export interface CreateVideoJobInput {
  kind: VideoJobKind;
  sourcePath: string;
  sourceMimeType?: string;
  sourceSizeBytes?: number;
  trimStart?: number;
  trimEnd?: number;
  deleteSourceAfter?: boolean;
}

export type ServerVideoErrorCode =
  | 'unavailable'
  | 'too-large'
  | 'unreadable'
  | 'too-long'
  | 'invalid-trim'
  | 'timeout'
  | 'cancelled'
  | 'auth'
  | 'network'
  | 'failed';

export class ServerVideoError extends Error {
  readonly code: ServerVideoErrorCode;
  readonly status: number;
  constructor(code: ServerVideoErrorCode, message: string, status = 0) {
    super(message);
    this.name = 'ServerVideoError';
    this.code = code;
    this.status = status;
  }
}

function mapJobErrorCode(code: string | undefined): ServerVideoErrorCode {
  switch (code) {
    case 'unavailable':
    case 'too-large':
    case 'output-too-large':
      return code === 'output-too-large' ? 'too-large' : (code as ServerVideoErrorCode);
    case 'too-long':
      return 'too-long';
    case 'invalid-media':
      return 'unreadable';
    case 'invalid-trim':
      return 'invalid-trim';
    case 'timeout':
      return 'timeout';
    default:
      return 'failed';
  }
}

function jobFailure(job: VideoJobView): ServerVideoError {
  return new ServerVideoError(
    mapJobErrorCode(job.error?.code),
    job.error?.message ?? 'The video could not be processed. Try again.',
  );
}

/** Creates a background video convert/trim job for an uploaded draft object. */
export function createStatusVideoJob(
  input: CreateVideoJobInput,
  signal?: AbortSignal,
): Promise<VideoJobView> {
  return apiRequest<VideoJobView>('/statuses/video/jobs', {
    method: 'POST',
    body: input,
    auth: true,
    signal,
  });
}

export function getStatusVideoJob(jobId: string, signal?: AbortSignal): Promise<VideoJobView> {
  return apiRequest<VideoJobView>(`/statuses/video/jobs/${encodeURIComponent(jobId)}`, {
    auth: true,
    signal,
  });
}

export function cancelStatusVideoJob(jobId: string): Promise<VideoJobView> {
  return apiRequest<VideoJobView>(`/statuses/video/jobs/${encodeURIComponent(jobId)}`, {
    method: 'DELETE',
    auth: true,
  });
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new ServerVideoError('cancelled', 'Video processing was cancelled.'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new ServerVideoError('cancelled', 'Video processing was cancelled.'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Polls a background job until it succeeds or fails. Polling errors caused by a
 * short network drop are retried because the server job keeps running.
 */
export async function waitForVideoJob(
  jobId: string,
  options: {
    onUpdate?: (job: VideoJobView) => void;
    signal?: AbortSignal;
    intervalMs?: number;
    timeoutMs?: number;
  } = {},
): Promise<VideoJobView> {
  const intervalMs = options.intervalMs ?? 1200;
  const timeoutMs = options.timeoutMs ?? 5 * 60_000;
  const startedAt = Date.now();
  for (;;) {
    if (options.signal?.aborted) {
      throw new ServerVideoError('cancelled', 'Video processing was cancelled.');
    }
    let job: VideoJobView | null = null;
    try {
      job = await getStatusVideoJob(jobId, options.signal);
    } catch (caught) {
      if (options.signal?.aborted) {
        throw new ServerVideoError('cancelled', 'Video processing was cancelled.');
      }
      if (caught instanceof ApiError && (caught.code === 'TIMEOUT' || caught.code === 'NETWORK_ERROR')) {
        if (Date.now() - startedAt > timeoutMs) {
          throw new ServerVideoError(
            'timeout',
            'Video processing is taking longer than expected. Press Try again to check the result.',
          );
        }
        await wait(intervalMs, options.signal);
        continue;
      }
      if (caught instanceof ApiError) {
        throw new ServerVideoError(
          caught.status === 401 ? 'auth' : 'failed',
          caught.message,
          caught.status,
        );
      }
      throw new ServerVideoError('failed', 'The video processing status could not be checked. Try again.');
    }
    options.onUpdate?.(job);
    if (job.status === 'succeeded') return job;
    if (job.status === 'failed') throw jobFailure(job);
    if (job.status === 'cancelled') {
      throw new ServerVideoError('cancelled', 'Video processing was cancelled.');
    }
    if (Date.now() - startedAt > timeoutMs) {
      throw new ServerVideoError(
        'timeout',
        'Video processing is taking longer than expected. Press Try again to check the result.',
      );
    }
    await wait(intervalMs, options.signal);
  }
}

/** Downloads a completed job result from its short-lived signed URL. */
export async function fetchVideoJobResult(
  job: VideoJobView,
  signal?: AbortSignal,
): Promise<File> {
  if (!job.result) {
    throw new ServerVideoError('failed', 'The processed video is not ready yet. Try again.');
  }
  const download = async (url: string): Promise<Response> => fetch(url, { signal });
  let response: Response;
  try {
    if (!job.result.url) throw new Error('missing url');
    response = await download(job.result.url);
  } catch (caught) {
    if (signal?.aborted) {
      throw new ServerVideoError('cancelled', 'Video processing was cancelled.');
    }
    // The signed link may have expired. Ask for a fresh one once.
    try {
      const fresh = await getStatusVideoJob(job.id, signal);
      if (!fresh.result?.url) throw new Error('missing url');
      job = fresh;
      response = await download(fresh.result.url);
    } catch {
      throw new ServerVideoError(
        'network',
        'The processed video could not be downloaded. Check your connection and press Try again.',
      );
    }
  }
  if (!response.ok) {
    throw new ServerVideoError('network', 'The processed video could not be downloaded. Press Try again.');
  }
  const blob = await response.blob();
  if (blob.size <= 0) {
    throw new ServerVideoError('failed', 'The processed video is empty. Try again.');
  }
  const baseName = job.kind === 'trim' ? 'status-video-trimmed' : 'status-video-compatible';
  return new File([blob], `${baseName}.mp4`, {
    type: 'video/mp4',
    lastModified: Date.now(),
  });
}

/** Removes an uploaded object that was never linked to a status. */
export async function deleteOrphanStatusMedia(path: string): Promise<void> {
  if (!isSupabaseConfigured || !path) return;
  try {
    await supabase.storage.from(STATUS_MEDIA_BUCKET).remove([path]);
  } catch {
    // Storage cleanup is best effort. The owner can remove it again later.
  }
}
