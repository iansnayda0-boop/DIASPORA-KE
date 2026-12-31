import { getAdminClient } from '../../config/supabase.js';
import { AppError } from '../../utils/AppError.js';
import { statusError } from './status.repository.js';
import type { StatusVideoJobRow, StatusVideoJobStatus } from './status.types.js';

const TABLE = 'status_video_jobs';

function jobsError(error: { code?: string; message?: string; details?: string | null } | null): AppError {
  const text = `${error?.message ?? ''}`.toLowerCase();
  if (
    error?.code === '42P01' ||
    error?.code === 'PGRST205' ||
    (text.includes('status_video_jobs') && text.includes('does not exist')) ||
    (text.includes('could not find the table') && text.includes('status_video_jobs'))
  ) {
    return new AppError(
      503,
      'STATUS_VIDEO_JOBS_NOT_READY',
      'Background video processing is not set up yet. An administrator must apply migration 0056.',
    );
  }
  return statusError(error, 'The video processing request could not be completed', TABLE);
}

export interface InsertStatusVideoJobInput {
  userId: string;
  kind: 'convert' | 'trim';
  sourcePath: string;
  sourceMimeType: string | null;
  sourceSizeBytes: number | null;
  trimStart: number | null;
  trimEnd: number | null;
  deleteSourceAfter: boolean;
}

export async function insertStatusVideoJob(input: InsertStatusVideoJobInput): Promise<StatusVideoJobRow> {
  const { data, error } = await getAdminClient()
    .from(TABLE)
    .insert({
      user_id: input.userId,
      kind: input.kind,
      status: 'queued',
      source_path: input.sourcePath,
      source_mime_type: input.sourceMimeType,
      source_size_bytes: input.sourceSizeBytes,
      trim_start: input.trimStart,
      trim_end: input.trimEnd,
      delete_source_after: input.deleteSourceAfter,
    })
    .select('*')
    .single();
  if (error || !data) throw jobsError(error);
  return data as StatusVideoJobRow;
}

export async function findStatusVideoJob(jobId: string): Promise<StatusVideoJobRow | null> {
  const { data, error } = await getAdminClient().from(TABLE).select('*').eq('id', jobId).maybeSingle();
  if (error) throw jobsError(error);
  return (data as StatusVideoJobRow | null) ?? null;
}

export async function updateStatusVideoJob(
  jobId: string,
  patch: Record<string, unknown>,
): Promise<StatusVideoJobRow | null> {
  const { data, error } = await getAdminClient()
    .from(TABLE)
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', jobId)
    .select('*')
    .maybeSingle();
  if (error) throw jobsError(error);
  return (data as StatusVideoJobRow | null) ?? null;
}

/** Queued jobs plus jobs left in processing by a previous server process. */
export async function listResumableStatusVideoJobs(limit = 20): Promise<StatusVideoJobRow[]> {
  const { data, error } = await getAdminClient()
    .from(TABLE)
    .select('*')
    .in('status', ['queued', 'processing'])
    .order('created_at', { ascending: true })
    .limit(limit);
  if (error) throw jobsError(error);
  return (data ?? []) as StatusVideoJobRow[];
}

/** Marks queued job as cancelled. A job that is already running finishes. */
export async function cancelQueuedStatusVideoJob(
  jobId: string,
  userId: string,
): Promise<StatusVideoJobRow | null> {
  const { data, error } = await getAdminClient()
    .from(TABLE)
    .update({ status: 'cancelled', updated_at: new Date().toISOString() })
    .eq('id', jobId)
    .eq('user_id', userId)
    .eq('status', 'queued')
    .select('*')
    .maybeSingle();
  if (error) throw jobsError(error);
  return (data as StatusVideoJobRow | null) ?? null;
}

export function isTerminalJobStatus(status: StatusVideoJobStatus): boolean {
  return status === 'succeeded' || status === 'failed' || status === 'cancelled';
}
