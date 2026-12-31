import crypto from 'node:crypto';
import { getAdminClient } from '../../config/supabase.js';
import * as jobRepo from './statusVideoJob.repository.js';
import {
  StatusVideoError,
  convertVideoBuffer,
  isVideoProcessingAvailable,
  trimVideoBuffer,
} from './statusVideoProcessing.js';
import { STATUS_MEDIA_BUCKET, STATUS_VIDEO_MAX_SIZE } from './status.types.js';

/**
 * In-process background worker for status video jobs.
 *
 * Conversion and trimming never run inside the publish request. The worker
 * claims a queued row from status_video_jobs, downloads the private draft
 * object, runs FFmpeg in a temporary directory, uploads the encoded MP4 as a
 * new draft object and records the result. Jobs interrupted by a server
 * restart are resumed by resumeStatusVideoJobs().
 */

const queue: string[] = [];
const enqueued = new Set<string>();
let draining = false;
let resumed = false;

export function enqueueStatusVideoJob(jobId: string): void {
  if (!enqueued.has(jobId)) {
    queue.push(jobId);
    enqueued.add(jobId);
  }
  void drainQueue();
}

async function drainQueue(): Promise<void> {
  if (draining) return;
  draining = true;
  try {
    while (queue.length > 0) {
      const jobId = queue.shift();
      if (!jobId) continue;
      enqueued.delete(jobId);
      try {
        await processStatusVideoJob(jobId);
      } catch (caught) {
        console.error('[status] video job worker error', {
          jobId,
          message: caught instanceof Error ? caught.message : String(caught),
        });
      }
    }
  } finally {
    draining = false;
  }
}

/** Picks up queued jobs at server start and fails jobs stuck after crashes. */
export async function resumeStatusVideoJobs(): Promise<void> {
  if (resumed) return;
  resumed = true;
  try {
    const jobs = await jobRepo.listResumableStatusVideoJobs();
    for (const job of jobs) {
      if (job.attempts >= 2) {
        await jobRepo
          .updateStatusVideoJob(job.id, {
            status: 'failed',
            progress: 0,
            error_code: 'timeout',
            error_message: 'Video processing was interrupted. Press Try again to retry.',
          })
          .catch(() => undefined);
        continue;
      }
      enqueueStatusVideoJob(job.id);
    }
  } catch (caught) {
    // Migration 0056 may not be applied yet. The job endpoints report that.
    const message = caught instanceof Error ? caught.message : String(caught);
    if (!message.toLowerCase().includes('0056')) {
      console.warn('[status] video job resume skipped', { message });
    }
  }
}

function safeErrorMessage(caught: unknown): string {
  if (caught instanceof StatusVideoError) return caught.message;
  return 'The video could not be processed. Try again.';
}

export async function processStatusVideoJob(jobId: string): Promise<void> {
  const job = await jobRepo.findStatusVideoJob(jobId);
  if (!job || job.status === 'succeeded' || job.status === 'cancelled') return;

  const claimed = await jobRepo.updateStatusVideoJob(jobId, {
    status: 'processing',
    progress: 5,
    attempts: job.attempts + 1,
    error_code: null,
    error_message: null,
  });
  if (!claimed) return;

  let lastProgress = 0;
  let lastWrite = 0;
  const onProgress = (fraction: number) => {
    const percent = Math.max(10, Math.min(85, Math.round(10 + fraction * 75)));
    const now = Date.now();
    if (percent - lastProgress < 4 && now - lastWrite < 1000) return;
    lastProgress = percent;
    lastWrite = now;
    void jobRepo.updateStatusVideoJob(jobId, { progress: percent }).catch(() => undefined);
  };

  try {
    if (!(await isVideoProcessingAvailable())) {
      throw new StatusVideoError('unavailable', 'Video processing is not available on the server right now.');
    }
    const admin = getAdminClient();
    const { data: object, error: downloadError } = await admin.storage
      .from(STATUS_MEDIA_BUCKET)
      .download(job.source_path);
    if (downloadError || !object) {
      throw new StatusVideoError('invalid-media', 'The uploaded video could not be found. Upload it again.');
    }
    if (object.size > STATUS_VIDEO_MAX_SIZE) {
      throw new StatusVideoError('too-large', 'The video is larger than 50 MB. Choose a shorter video.');
    }
    const input = Buffer.from(await object.arrayBuffer());
    if (input.length === 0) {
      throw new StatusVideoError('invalid-media', 'The uploaded video file is empty.');
    }

    const result =
      job.kind === 'trim'
        ? await trimVideoBuffer(input, Number(job.trim_start), Number(job.trim_end), { onProgress })
        : await convertVideoBuffer(input, { onProgress });

    await jobRepo.updateStatusVideoJob(jobId, { progress: 90 });
    const resultPath = `${job.user_id}/${crypto.randomUUID()}/${crypto.randomUUID()}.mp4`;
    const { error: uploadError } = await admin.storage
      .from(STATUS_MEDIA_BUCKET)
      .upload(resultPath, result.buffer, {
        contentType: 'video/mp4',
        upsert: false,
        cacheControl: '3600',
      });
    if (uploadError) {
      console.error('[status] processed video upload failed', { code: uploadError.name });
      throw new StatusVideoError('failed', 'The processed video could not be saved. Try again.');
    }

    const updated = await jobRepo.updateStatusVideoJob(jobId, {
      status: 'succeeded',
      progress: 100,
      result_path: resultPath,
      result_mime_type: 'video/mp4',
      result_size_bytes: result.buffer.length,
      result_duration_seconds:
        Math.round(Math.min(60, result.durationSeconds) * 100) / 100,
      result_width: result.width,
      result_height: result.height,
      error_code: null,
      error_message: null,
    });

    if (!updated || updated.status !== 'succeeded') {
      // The job was cancelled while FFmpeg was running. Remove the result.
      await admin.storage.from(STATUS_MEDIA_BUCKET).remove([resultPath]);
    }
    if (job.delete_source_after) {
      await admin.storage.from(STATUS_MEDIA_BUCKET).remove([job.source_path]);
    }
  } catch (caught) {
    const code = caught instanceof StatusVideoError ? caught.code : 'failed';
    if (!(caught instanceof StatusVideoError)) {
      console.error('[status] video job failed', {
        jobId,
        message: caught instanceof Error ? caught.message : String(caught),
      });
    }
    await jobRepo
      .updateStatusVideoJob(jobId, {
        status: 'failed',
        progress: 0,
        error_code: code,
        error_message: safeErrorMessage(caught).slice(0, 500),
      })
      .catch(() => undefined);
  }
}

