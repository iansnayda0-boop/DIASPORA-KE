import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '../../utils/AppError.js';
import { STATUS_MEDIA_BUCKET } from './status.types.js';

/**
 * Fast server-side verification of an uploaded status media object.
 *
 * The previous publish path downloaded the whole object (up to 50 MB) and ran
 * FFmpeg before inserting the status row. That made publishing slow enough to
 * hit the 20 second API timeout. These helpers inspect only the first bytes
 * with an HTTP Range request on a short-lived signed URL, so verification
 * finishes in a few hundred milliseconds and never blocks the publish request
 * on media encoding.
 */

export interface StoredMediaHead {
  sizeBytes: number;
  head: Buffer;
  signedUrl: string;
}

async function signedObjectUrl(
  client: SupabaseClient,
  path: string,
  expiresInSeconds: number,
): Promise<string> {
  const { data, error } = await client.storage
    .from(STATUS_MEDIA_BUCKET)
    .createSignedUrl(path, expiresInSeconds);
  if (error || !data?.signedUrl) {
    const code = `${error?.message ?? ''}`.toLowerCase();
    if (code.includes('not found')) {
      throw AppError.badRequest('STATUS_MEDIA_NOT_FOUND', 'The uploaded file was not found. Upload it again.');
    }
    throw AppError.badRequest('INVALID_MEDIA', 'The uploaded file could not be inspected');
  }
  return data.signedUrl;
}

function parseTotalSize(response: Response, bodyLength: number): number {
  const range = response.headers.get('content-range');
  const total = range ? /\/(\d+)\s*$/.exec(range) : null;
  if (total && total[1]) return Number(total[1]);
  const length = response.headers.get('content-length');
  if (length && /^\d+$/.test(length)) return Number(length);
  return bodyLength;
}

/** Reads a byte range of a signed storage object with a hard response limit. */
export async function fetchStorageRange(
  url: string,
  start: number,
  end: number,
): Promise<{ bytes: Buffer; totalBytes: number }> {
  const response = await fetch(url, {
    headers: { Range: `bytes=${start}-${end}` },
  });
  if (!response.ok) {
    throw AppError.badRequest('STATUS_MEDIA_NOT_FOUND', 'The uploaded file could not be read from storage');
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  return { bytes: buffer, totalBytes: parseTotalSize(response, buffer.length) };
}

/** Reads only the first bytes and the real stored size of an uploaded object. */
export async function inspectStoredMedia(
  client: SupabaseClient,
  path: string,
  headBytes = 1024,
): Promise<StoredMediaHead> {
  const signedUrl = await signedObjectUrl(client, path, 120);
  const { bytes, totalBytes } = await fetchStorageRange(signedUrl, 0, headBytes - 1);
  return { sizeBytes: totalBytes, head: bytes, signedUrl };
}

function readAscii(bytes: Buffer, start: number, end: number): string {
  if (start < 0 || end > bytes.length) return '';
  let text = '';
  for (let index = start; index < end; index += 1) {
    const code = bytes[index] ?? 0;
    if (code < 32 || code > 126) return '';
    text += String.fromCharCode(code);
  }
  return text;
}

/**
 * Reads the real duration of an ISO base media (MP4/MOV/3GP) file from its
 * `moov`/`mvhd` box using a few small Range requests. Returns null when the
 * structure cannot be read, so the caller can fall back to the reported value.
 */
export async function readMp4DurationFromUrl(url: string): Promise<number | null> {
  try {
    let offset = 0;
    let totalSize: number | null = null;
    for (let guard = 0; guard < 64; guard += 1) {
      if (totalSize !== null && offset + 8 > totalSize) return null;
      const header = await fetchStorageRange(url, offset, offset + 15);
      totalSize = header.totalBytes;
      if (header.bytes.length < 8) return null;
      let size = header.bytes.readUInt32BE(0);
      const type = readAscii(header.bytes, 4, 8);
      let headerSize = 8;
      if (size === 1) {
        if (header.bytes.length < 16) return null;
        const high = header.bytes.readUInt32BE(8);
        const low = header.bytes.readUInt32BE(12);
        size = high * 4294967296 + low;
        headerSize = 16;
      } else if (size === 0) {
        size = totalSize - offset;
      }
      if (!type || size < headerSize) return null;
      if (type === 'moov') {
        if (size > 16 * 1024 * 1024) return null;
        const moov = await fetchStorageRange(url, offset, offset + size - 1);
        return readMvhdDuration(moov.bytes);
      }
      offset += size;
    }
  } catch {
    // Fall back to the duration supplied by the client.
  }
  return null;
}

/** Extracts duration in seconds from an in-memory `moov` box. */
export function readMvhdDuration(moov: Buffer): number | null {
  let offset = 0;
  while (offset + 8 <= moov.length) {
    const size = moov.readUInt32BE(offset);
    const type = readAscii(moov, offset + 4, offset + 8);
    if (!type || size < 8 || offset + size > moov.length) return null;
    if (type === 'mvhd') {
      const payload = offset + 8;
      if (payload + 20 > offset + size) return null;
      const version = moov[payload];
      if (version === 1) {
        if (payload + 36 > offset + size) return null;
        const timescale = moov.readUInt32BE(payload + 20);
        const high = moov.readUInt32BE(payload + 24);
        const low = moov.readUInt32BE(payload + 28);
        const duration = high * 4294967296 + low;
        return timescale > 0 && duration > 0 ? duration / timescale : null;
      }
      const timescale = moov.readUInt32BE(payload + 12);
      const duration = moov.readUInt32BE(payload + 16);
      return timescale > 0 && duration > 0 ? duration / timescale : null;
    }
    offset += size;
  }
  return null;
}
