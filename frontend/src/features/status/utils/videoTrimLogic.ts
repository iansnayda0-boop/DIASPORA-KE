/** Pure helpers for the status video trimmer. */

export const VIDEO_TRIM_MIN_SEGMENT_SECONDS = 1;
export const VIDEO_TRIM_MAX_SEGMENT_SECONDS = 60;
/** Small tolerance for container rounding on the exported file. */
export const VIDEO_TRIM_DURATION_TOLERANCE_SECONDS = 0.75;

export interface TrimSelection {
  start: number;
  end: number;
}

/** Returns a valid selection: start >= 0, end <= duration, length in [min, 60]. */
export function clampTrimSelection(
  start: number,
  end: number,
  duration: number,
  maxSegment = VIDEO_TRIM_MAX_SEGMENT_SECONDS,
): TrimSelection {
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  if (safeDuration <= 0) return { start: 0, end: 0 };

  const maxLen = Math.min(maxSegment, safeDuration);
  const minLen = Math.min(VIDEO_TRIM_MIN_SEGMENT_SECONDS, maxLen);

  let nextStart = Number.isFinite(start) ? start : 0;
  let nextEnd = Number.isFinite(end) ? end : maxLen;

  nextStart = Math.min(Math.max(0, nextStart), safeDuration);
  nextEnd = Math.min(Math.max(0, nextEnd), safeDuration);

  if (nextEnd < nextStart + minLen) nextEnd = nextStart + minLen;
  if (nextEnd > safeDuration) {
    nextEnd = safeDuration;
    nextStart = Math.max(0, nextEnd - Math.max(minLen, Math.min(maxLen, nextEnd)));
  }
  if (nextEnd - nextStart > maxLen) {
    nextEnd = nextStart + maxLen;
  }
  return { start: nextStart, end: nextEnd };
}

/** Moves the start handle while keeping the selection valid. */
export function moveTrimStart(
  start: number,
  end: number,
  duration: number,
  maxSegment = VIDEO_TRIM_MAX_SEGMENT_SECONDS,
): TrimSelection {
  const safeEnd = Math.min(Math.max(0, end), duration);
  const maxLen = Math.min(maxSegment, duration);
  const minLen = Math.min(VIDEO_TRIM_MIN_SEGMENT_SECONDS, Math.min(maxLen, safeEnd));
  // Keep end fixed; pull start forward if the segment would get too long.
  let nextStart = Math.min(Math.max(0, start), safeEnd - minLen);
  if (safeEnd - nextStart > maxLen) nextStart = safeEnd - maxLen;
  return clampTrimSelection(nextStart, safeEnd, duration, maxSegment);
}

/** Moves the end handle while keeping the selection valid. */
export function moveTrimEnd(
  start: number,
  end: number,
  duration: number,
  maxSegment = VIDEO_TRIM_MAX_SEGMENT_SECONDS,
): TrimSelection {
  const safeStart = Math.min(Math.max(0, start), duration);
  const maxLen = Math.min(maxSegment, duration);
  const minLen = Math.min(VIDEO_TRIM_MIN_SEGMENT_SECONDS, Math.min(maxLen, duration - safeStart));
  let nextEnd = Math.max(safeStart + minLen, Math.min(end, duration));
  // Keep start fixed; stop the end handle at start + max.
  if (nextEnd - safeStart > maxLen) nextEnd = safeStart + maxLen;
  return clampTrimSelection(safeStart, nextEnd, duration, maxSegment);
}

/** True when the selection can be exported as a status video. */
export function isValidTrimSelection(
  selection: TrimSelection,
  duration: number,
  maxSegment = VIDEO_TRIM_MAX_SEGMENT_SECONDS,
): boolean {
  const length = selection.end - selection.start;
  return (
    Number.isFinite(length) &&
    selection.start >= 0 &&
    selection.end <= duration + 0.01 &&
    length >= VIDEO_TRIM_MIN_SEGMENT_SECONDS - 0.01 &&
    length <= maxSegment + 0.001
  );
}

/** Formats seconds as m:ss (for example 102 -> "1:42"). */
export function formatTrimTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${minutes}:${secs.toString().padStart(2, '0')}`;
}

/** Formats the selected clip length with one decimal second. */
export function formatTrimDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0.0s';
  return `${seconds.toFixed(1)}s`;
}

/** Picks the best supported recorder MIME type for this browser. */
export function pickRecorderMimeType(isSupported: (type: string) => boolean): string | null {
  const candidates = [
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9,opus',
    'video/webm',
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
  ];
  for (const type of candidates) {
    if (isSupported(type)) return type;
  }
  return null;
}

/** Maps a recorder MIME type to the stored file MIME and extension. */
export function recorderFileType(mimeType: string): { mimeType: string; extension: string } {
  const base = mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (base === 'video/mp4') return { mimeType: 'video/mp4', extension: 'mp4' };
  return { mimeType: 'video/webm', extension: 'webm' };
}

/** True when the probed duration is acceptable for a status video. */
export function isAcceptableTrimmedDuration(duration: number): boolean {
  return (
    Number.isFinite(duration) &&
    duration > 0 &&
    duration <= VIDEO_TRIM_MAX_SEGMENT_SECONDS + VIDEO_TRIM_DURATION_TOLERANCE_SECONDS
  );
}

/** Duration to store for a status, capped at the server maximum. */
export function statusDurationForExport(duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  return Math.min(duration, VIDEO_TRIM_MAX_SEGMENT_SECONDS);
}
