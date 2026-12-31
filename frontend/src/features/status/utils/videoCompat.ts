import { STATUS_VIDEO_MIME } from '../types';
import { probeVideoFile } from './videoTrim';

/**
 * Browser-independent inspection of a selected video file.
 *
 * A file extension or MIME type does not prove that a browser can decode the
 * video inside it. For example, an .mp4 file may hold HEVC (H.265) video,
 * which Chrome and Firefox on many systems cannot play. These helpers read the
 * real container and codec identifiers so the interface can explain the actual
 * problem and send unsupported videos for conversion.
 */

export type VideoContainer = 'mp4' | 'webm' | 'other' | 'unknown';

export interface VideoCodecInfo {
  container: VideoContainer;
  videoCodec: string | null;
  audioCodec: string | null;
  /** Human label for the container, for messages. */
  containerLabel: string;
}

export type VideoPlaybackReason = 'ok' | 'unsupported-codec' | 'needs-conversion' | 'unreadable';

export interface VideoAssessment {
  playable: boolean;
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean | null;
  info: VideoCodecInfo;
  reason: VideoPlaybackReason;
  /** Accurate problem description shown when the browser cannot play the file. */
  message: string | null;
  /** True when the server can try to convert this file to MP4 (H.264/AAC). */
  canConvert: boolean;
}

const VIDEO_EXTENSION_MIME: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  qt: 'video/quicktime',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  '3gp': 'video/3gpp',
  '3g2': 'video/3gpp2',
  ts: 'video/mp2t',
  mts: 'video/mp2t',
  m2ts: 'video/mp2t',
  flv: 'video/x-flv',
  wmv: 'video/x-ms-wmv',
  ogv: 'video/ogg',
  mpg: 'video/mpeg',
  mpeg: 'video/mpeg',
};

const MP4_VIDEO_CODECS: Record<string, string> = {
  avc1: 'h264',
  avc3: 'h264',
  hvc1: 'hevc',
  hev1: 'hevc',
  vp09: 'vp9',
  av01: 'av1',
  mp4v: 'mpeg4',
};

const MP4_AUDIO_CODECS: Record<string, string> = {
  mp4a: 'aac',
  'ac-3': 'ac3',
  'ec-3': 'eac3',
  opus: 'opus',
  alac: 'alac',
  fLaC: 'flac',
};

export function extensionOf(fileName: string): string {
  const match = /\.([a-z0-9]+)$/i.exec(fileName.trim());
  return match && match[1] ? match[1].toLowerCase() : '';
}

export function videoMimeForFileName(fileName: string): string | null {
  return VIDEO_EXTENSION_MIME[extensionOf(fileName)] ?? null;
}

/**
 * Returns a video File with a usable MIME type. Some Android pickers report an
 * empty type or application/octet-stream for a real video, so the extension
 * supplies the type. Returns null when the file is not a video at all.
 */
export function normalizeVideoFile(file: File): File | null {
  const declared = (file.type || '').trim().toLowerCase();
  if (declared.startsWith('video/')) return file;
  const byExtension = videoMimeForFileName(file.name);
  if (!byExtension) return null;
  if (declared === byExtension) return file;
  return new File([file], file.name, {
    type: byExtension,
    lastModified: file.lastModified,
  });
}

export function isNativeStatusVideoMime(mimeType: string): boolean {
  return (STATUS_VIDEO_MIME as readonly string[]).includes(mimeType);
}

export function codecLabel(codec: string | null): string {
  switch (codec) {
    case 'h264':
      return 'H.264 (AVC)';
    case 'hevc':
      return 'HEVC (H.265)';
    case 'vp8':
      return 'VP8';
    case 'vp9':
      return 'VP9';
    case 'av1':
      return 'AV1';
    case 'mpeg4':
      return 'MPEG-4 Part 2';
    case 'aac':
      return 'AAC';
    case 'opus':
      return 'Opus';
    case 'vorbis':
      return 'Vorbis';
    case 'ac3':
      return 'Dolby Digital (AC-3)';
    case 'eac3':
      return 'Dolby Digital Plus (E-AC-3)';
    case 'mp3':
      return 'MP3';
    default:
      return codec ? codec.toUpperCase() : 'an unknown format';
  }
}

function readAscii(bytes: Uint8Array, start: number, end: number): string {
  let text = '';
  for (let index = start; index < end && index < bytes.length; index += 1) {
    const code = bytes[index] ?? 0;
    if (code < 32 || code > 126) return '';
    text += String.fromCharCode(code);
  }
  return text;
}

interface Mpeg4Box {
  type: string;
  dataStart: number;
  end: number;
}

function listBoxes(bytes: Uint8Array, start: number, end: number): Mpeg4Box[] {
  const boxes: Mpeg4Box[] = [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = start;
  let guard = 0;
  while (offset + 8 <= end && guard < 2000) {
    guard += 1;
    let size = view.getUint32(offset);
    const type = readAscii(bytes, offset + 4, offset + 8);
    let header = 8;
    if (size === 1) {
      if (offset + 16 > end) break;
      const high = view.getUint32(offset + 8);
      const low = view.getUint32(offset + 12);
      size = high * 4294967296 + low;
      header = 16;
    } else if (size === 0) {
      size = end - offset;
    }
    if (!type || size < header || offset + size > end) break;
    boxes.push({ type, dataStart: offset + header, end: offset + size });
    offset += size;
  }
  return boxes;
}

function childBox(bytes: Uint8Array, parent: Mpeg4Box, type: string): Mpeg4Box | null {
  return listBoxes(bytes, parent.dataStart, parent.end).find((box) => box.type === type) ?? null;
}

/**
 * Reads the video and audio sample entry codes from an in-memory `moov` ISO
 * base media box (the structure used by MP4, M4V, MOV and 3GP files).
 */
export function parseMp4Moov(bytes: Uint8Array): { videoCodec: string | null; audioCodec: string | null } {
  let videoCodec: string | null = null;
  let audioCodec: string | null = null;
  const moov = listBoxes(bytes, 0, bytes.length).find((box) => box.type === 'moov');
  if (!moov) return { videoCodec, audioCodec };

  for (const trak of listBoxes(bytes, moov.dataStart, moov.end)) {
    if (trak.type !== 'trak') continue;
    const mdia = childBox(bytes, trak, 'mdia');
    if (!mdia) continue;
    const hdlr = childBox(bytes, mdia, 'hdlr');
    if (!hdlr || hdlr.dataStart + 12 > hdlr.end) continue;
    const handler = readAscii(bytes, hdlr.dataStart + 8, hdlr.dataStart + 12);
    const minf = childBox(bytes, mdia, 'minf');
    if (!minf) continue;
    const stbl = childBox(bytes, minf, 'stbl');
    if (!stbl) continue;
    const stsd = childBox(bytes, stbl, 'stsd');
    if (!stsd || stsd.dataStart + 16 > stsd.end) continue;
    // FullBox header (4 bytes) + entry_count (4 bytes), then the first entry:
    // size (4 bytes) + format fourcc (4 bytes).
    const entryStart = stsd.dataStart + 8;
    const fourcc = readAscii(bytes, entryStart + 4, entryStart + 8);
    if (!fourcc) continue;
    if (handler === 'vide' && !videoCodec) {
      videoCodec = MP4_VIDEO_CODECS[fourcc] ?? fourcc.toLowerCase();
    } else if (handler === 'soun' && !audioCodec) {
      audioCodec = MP4_AUDIO_CODECS[fourcc] ?? fourcc.toLowerCase();
    }
  }
  return { videoCodec, audioCodec };
}

async function readSlice(file: Blob, start: number, end: number): Promise<Uint8Array> {
  const buffer = await file.slice(start, end).arrayBuffer();
  return new Uint8Array(buffer);
}

/** Walks top-level ISO base media boxes and parses the moov atom. */
async function readMp4Codecs(file: File): Promise<{ videoCodec: string | null; audioCodec: string | null }> {
  const empty = { videoCodec: null, audioCodec: null };
  let offset = 0;
  let guard = 0;
  while (offset + 8 <= file.size && guard < 10000) {
    guard += 1;
    const header = await readSlice(file, offset, Math.min(file.size, offset + 16));
    if (header.length < 8) break;
    const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
    let size = view.getUint32(0);
    const type = readAscii(header, 4, 8);
    let headerSize = 8;
    if (size === 1) {
      if (header.length < 16) break;
      size = view.getUint32(8) * 4294967296 + view.getUint32(12);
      headerSize = 16;
    } else if (size === 0) {
      size = file.size - offset;
    }
    if (!type || size < headerSize) break;
    if (type === 'moov') {
      if (size > 16 * 1024 * 1024) return empty;
      const moov = await readSlice(file, offset, offset + size);
      return parseMp4Moov(moov);
    }
    offset += size;
  }
  return empty;
}

function scanWebmCodecs(chunk: string, current: { videoCodec: string | null; audioCodec: string | null }): void {
  if (!current.videoCodec) {
    if (chunk.includes('V_MPEGH/ISO/HEVC')) current.videoCodec = 'hevc';
    else if (chunk.includes('V_VP9')) current.videoCodec = 'vp9';
    else if (chunk.includes('V_VP8')) current.videoCodec = 'vp8';
    else if (chunk.includes('V_AV1')) current.videoCodec = 'av1';
    else if (chunk.includes('V_MPEG4/ISO/AVC')) current.videoCodec = 'h264';
  }
  if (!current.audioCodec) {
    if (chunk.includes('A_OPUS')) current.audioCodec = 'opus';
    else if (chunk.includes('A_VORBIS')) current.audioCodec = 'vorbis';
    else if (chunk.includes('A_AAC')) current.audioCodec = 'aac';
    else if (chunk.includes('A_MPEG/L3')) current.audioCodec = 'mp3';
  }
}

async function readWebmCodecs(file: File): Promise<{ videoCodec: string | null; audioCodec: string | null }> {
  const result = { videoCodec: null as string | null, audioCodec: null as string | null };
  const chunkSize = 256 * 1024;
  const head = new TextDecoder('latin1').decode(await readSlice(file, 0, Math.min(file.size, chunkSize)));
  scanWebmCodecs(head, result);
  if ((!result.videoCodec || !result.audioCodec) && file.size > chunkSize) {
    const tailStart = Math.max(0, file.size - chunkSize);
    const tail = new TextDecoder('latin1').decode(await readSlice(file, tailStart, file.size));
    scanWebmCodecs(tail, result);
  }
  return result;
}

function startsWith(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  return signature.every((value, index) => bytes[offset + index] === value);
}

async function detectContainer(file: File): Promise<{ container: VideoContainer; containerLabel: string }> {
  const head = await readSlice(file, 0, Math.min(file.size, 16));
  if (head.length >= 12 && readAscii(head, 4, 8) === 'ftyp') {
    const brand = readAscii(head, 8, 12);
    if (brand === 'qt  ') return { container: 'mp4', containerLabel: 'MOV' };
    return { container: 'mp4', containerLabel: 'MP4' };
  }
  if (startsWith(head, [0x1a, 0x45, 0xdf, 0xa3])) {
    const probeBytes = await readSlice(file, 0, Math.min(file.size, 512));
    const text = new TextDecoder('latin1').decode(probeBytes);
    return { container: 'webm', containerLabel: text.includes('matroska') ? 'MKV' : 'WebM' };
  }
  if (head.length >= 12 && readAscii(head, 0, 4) === 'RIFF' && readAscii(head, 8, 12) === 'AVI ') {
    return { container: 'other', containerLabel: 'AVI' };
  }
  if (readAscii(head, 0, 3) === 'FLV') return { container: 'other', containerLabel: 'FLV' };
  if (readAscii(head, 0, 4) === 'OggS') return { container: 'other', containerLabel: 'Ogg' };
  if (startsWith(head, [0x30, 0x26, 0xb2, 0x75])) return { container: 'other', containerLabel: 'WMV' };
  if (head[0] === 0x47 && (head.length <= 188 || head[188] === 0x47)) {
    return { container: 'other', containerLabel: 'MPEG transport stream' };
  }
  const extension = extensionOf(file.name).toUpperCase();
  if (extension && VIDEO_EXTENSION_MIME[extension.toLowerCase()]) {
    return { container: 'other', containerLabel: extension === 'MOV' ? 'MOV' : extension };
  }
  return { container: 'unknown', containerLabel: extension || 'video' };
}

/** Detects the real container and video/audio codec identifiers of a file. */
export async function analyzeVideoFile(file: File): Promise<VideoCodecInfo> {
  const { container, containerLabel } = await detectContainer(file);
  if (container === 'mp4') {
    const codecs = await readMp4Codecs(file).catch(() => ({ videoCodec: null, audioCodec: null }));
    return { container, containerLabel, ...codecs };
  }
  if (container === 'webm') {
    const codecs = await readWebmCodecs(file).catch(() => ({ videoCodec: null, audioCodec: null }));
    return { container, containerLabel, ...codecs };
  }
  return { container, containerLabel, videoCodec: null, audioCodec: null };
}

/**
 * Explains, in plain words, why this browser could not play the file. It never
 * tells the user to pick an MP4 when the file already is an MP4.
 */
export function describePlaybackProblem(info: VideoCodecInfo): {
  reason: VideoPlaybackReason;
  message: string;
  canConvert: boolean;
} {
  const label = info.containerLabel;
  if (info.videoCodec === 'hevc') {
    return {
      reason: 'unsupported-codec',
      message: `This video uses HEVC (H.265) video, which this browser cannot play. Convert it to a compatible MP4 (H.264) to continue.`,
      canConvert: true,
    };
  }
  if (info.container === 'mp4' || info.container === 'webm') {
    if (!info.videoCodec) {
      return {
        reason: 'unreadable',
        message: `This ${label} video file could not be read. It may be damaged. Choose another video.`,
        canConvert: false,
      };
    }
    return {
      reason: 'unsupported-codec',
      message: `This ${label} video uses ${codecLabel(info.videoCodec)} video, which this browser cannot play. Convert it to a compatible MP4 (H.264) to continue.`,
      canConvert: true,
    };
  }
  if (info.container === 'other') {
    return {
      reason: 'needs-conversion',
      message: `This ${label} video needs conversion to MP4 (H.264) before it can play in your browser.`,
      canConvert: true,
    };
  }
  return {
    reason: 'unreadable',
    message: 'This file could not be read as a video. It may be damaged or use an unsupported format.',
    canConvert: false,
  };
}

/**
 * Tests whether this browser can actually decode the file. The browser's own
 * decoder is the final authority; codec inspection is used only to explain a
 * failure and to decide whether conversion can help.
 */
export async function assessVideoFile(file: File, signal?: AbortSignal): Promise<VideoAssessment> {
  const info = await analyzeVideoFile(file);
  try {
    const probe = await probeVideoFile(file, signal);
    return {
      playable: true,
      duration: probe.duration,
      width: probe.width,
      height: probe.height,
      hasAudio: probe.hasAudio,
      info,
      reason: 'ok',
      message: null,
      canConvert: false,
    };
  } catch (caught) {
    if (signal?.aborted) throw caught;
    const problem = describePlaybackProblem(info);
    return {
      playable: false,
      duration: 0,
      width: 0,
      height: 0,
      hasAudio: null,
      info,
      reason: problem.reason,
      message: problem.message,
      canConvert: problem.canConvert,
    };
  }
}

/** Builds a canPlayType codec query for the detected codecs. */
export function codecQuery(info: VideoCodecInfo): string {
  const video = info.videoCodec;
  const audio = info.audioCodec;
  if (info.container === 'mp4') {
    if (video === 'h264') {
      return audio === 'aac' ? 'video/mp4; codecs="avc1.42E01E, mp4a.40.2"' : 'video/mp4; codecs="avc1.42E01E"';
    }
    if (video === 'hevc') return 'video/mp4; codecs="hvc1.1.6.L93.B0"';
    if (video === 'vp9') return 'video/mp4; codecs="vp09.00.10.08"';
    if (video === 'av1') return 'video/mp4; codecs="av01.0.05M.08"';
  }
  if (info.container === 'webm') {
    if (video === 'vp9') return audio === 'opus' ? 'video/webm; codecs="vp9, opus"' : 'video/webm; codecs="vp9"';
    if (video === 'vp8') return audio === 'opus' ? 'video/webm; codecs="vp8, opus"' : 'video/webm; codecs="vp8"';
    if (video === 'av1') return 'video/webm; codecs="av01.0.05M.08"';
  }
  return '';
}
