import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ffmpegStatic from 'ffmpeg-static';
import { STATUS_VIDEO_MAX_DURATION_SECONDS, STATUS_VIDEO_MAX_SIZE } from './status.types.js';

/**
 * Server-side video processing for status updates.
 *
 * Every status video that is converted or trimmed here is re-encoded to MP4
 * (H.264 video, AAC audio, yuv420p, fast-start). The work happens only on
 * authenticated status routes. FFmpeg is started without a shell, reads one
 * temporary input file and writes one temporary output file, and the temporary
 * directory is always removed.
 */

const STATIC_FFMPEG: string | null = typeof ffmpegStatic === 'string' ? ffmpegStatic : null;
const FFMPEG_PATH = (process.env.FFMPEG_PATH ?? '').trim() || (STATIC_FFMPEG ?? '');
const PROCESS_TIMEOUT_MS = 120_000;
const MAX_OUTPUT_SIZE = STATUS_VIDEO_MAX_SIZE;
/** Longest source video accepted for conversion (it may then be trimmed). */
export const STATUS_VIDEO_CONVERT_MAX_SOURCE_SECONDS = 180;
/** Small tolerance for container rounding on a generated clip. */
export const STATUS_VIDEO_OUTPUT_TOLERANCE_SECONDS = 0.75;

export type StatusVideoErrorCode =
  | 'unavailable'
  | 'too-large'
  | 'invalid-media'
  | 'too-long'
  | 'invalid-trim'
  | 'output-too-large'
  | 'timeout'
  | 'failed';

export class StatusVideoError extends Error {
  readonly code: StatusVideoErrorCode;
  constructor(code: StatusVideoErrorCode, message: string) {
    super(message);
    this.name = 'StatusVideoError';
    this.code = code;
  }
}

export interface StatusVideoProbe {
  durationSeconds: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
  width: number | null;
  height: number | null;
  hasVideo: boolean;
  hasAudio: boolean;
}

export interface ProcessedStatusVideo {
  buffer: Buffer;
  mimeType: 'video/mp4';
  durationSeconds: number;
  width: number | null;
  height: number | null;
  hasAudio: boolean;
  sourceVideoCodec: string | null;
  sourceAudioCodec: string | null;
}

let availability: Promise<boolean> | null = null;

async function binaryExists(): Promise<boolean> {
  if (!FFMPEG_PATH) return false;
  try {
    await fs.access(FFMPEG_PATH);
    return true;
  } catch {
    // Allow a bare command name such as "ffmpeg" that is resolved from PATH.
    return !FFMPEG_PATH.includes('/') && !FFMPEG_PATH.includes('\\');
  }
}

/** True when the FFmpeg binary needed for conversion and trimming is usable. */
export function isVideoProcessingAvailable(): Promise<boolean> {
  if (!availability) {
    availability = binaryExists().then(async (exists) => {
      if (!exists) return false;
      try {
        const { code } = await runFfmpeg(['-hide_banner', '-version'], 10_000);
        return code === 0;
      } catch {
        return false;
      }
    });
  }
  return availability;
}

/** Test-only helper that clears the cached availability check. */
export function resetVideoProcessingAvailability(): void {
  availability = null;
}

function runFfmpeg(
  args: string[],
  timeoutMs = PROCESS_TIMEOUT_MS,
  onStdout?: (chunk: string) => void,
): Promise<{ code: number | null; stderr: string }> {
  return new Promise((resolve, reject) => {
    if (!FFMPEG_PATH) {
      reject(new StatusVideoError('unavailable', 'Video processing is not available on the server.'));
      return;
    }
    let stderr = '';
    let settled = false;
    const spawnOptions: SpawnOptions = {
      windowsHide: true,
      stdio: ['ignore', onStdout ? 'pipe' : 'ignore', 'pipe'],
    };
    const child: ChildProcess = spawn(FFMPEG_PATH, args, spawnOptions);
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill('SIGKILL');
      } catch {
        // Ignore.
      }
      reject(new StatusVideoError('timeout', 'Video processing took too long. Try a shorter video.'));
    }, timeoutMs);

    if (onStdout) {
      child.stdout?.on('data', (chunk: Buffer) => onStdout(chunk.toString('utf8')));
    }
    child.stderr?.on('data', (chunk: Buffer) => {
      // Keep only the tail so a noisy input cannot exhaust memory.
      stderr = (stderr + chunk.toString('utf8')).slice(-16_000);
    });
    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(
        new StatusVideoError(
          'unavailable',
          error.message.includes('ENOENT')
            ? 'Video processing is not available on the server.'
            : 'Video processing could not start. Try again.',
        ),
      );
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stderr });
    });
  });
}

function parseClock(hours: string, minutes: string, seconds: string): number {
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
}

/** Reads stream and duration metadata from FFmpeg's input description. */
export function parseFfmpegProbe(stderr: string): StatusVideoProbe {
  const durationMatch = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
  const durationSeconds = durationMatch
    ? parseClock(durationMatch[1] ?? '0', durationMatch[2] ?? '0', durationMatch[3] ?? '0')
    : null;

  let videoCodec: string | null = null;
  let audioCodec: string | null = null;
  let width: number | null = null;
  let height: number | null = null;

  for (const line of stderr.split(/\r?\n/)) {
    const stream = /^\s*Stream #\d+:\d+[^:]*:\s*(Video|Audio):\s*([^\s,(]+)/.exec(line);
    if (!stream) continue;
    if (stream[1] === 'Video' && !videoCodec) {
      videoCodec = (stream[2] ?? '').toLowerCase();
      const size = /,\s*(\d{2,5})x(\d{2,5})(?:[\s,]|$)/.exec(line);
      if (size) {
        width = Number(size[1]);
        height = Number(size[2]);
      }
    } else if (stream[1] === 'Audio' && !audioCodec) {
      audioCodec = (stream[2] ?? '').toLowerCase();
    }
  }

  return {
    durationSeconds: durationSeconds && durationSeconds > 0 ? durationSeconds : null,
    videoCodec,
    audioCodec,
    width,
    height,
    hasVideo: Boolean(videoCodec),
    hasAudio: Boolean(audioCodec),
  };
}

async function probeFile(filePath: string): Promise<StatusVideoProbe> {
  // FFmpeg prints the input description and exits with 1 because no output
  // file is given. No shell and no output target means nothing is executed.
  const { stderr } = await runFfmpeg(['-hide_banner', '-nostdin', '-i', filePath], 20_000);
  return parseFfmpegProbe(stderr);
}

async function withTempDir<T>(work: (dir: string) => Promise<T>): Promise<T> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'diaspora-status-video-'));
  try {
    return await work(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

function assertInputBuffer(input: Buffer): void {
  if (!input || input.length === 0) {
    throw new StatusVideoError('invalid-media', 'The video file is empty.');
  }
  if (input.length > STATUS_VIDEO_MAX_SIZE) {
    throw new StatusVideoError('too-large', 'The video is larger than 50 MB. Choose a shorter video.');
  }
}

/** Probes a video buffer. Throws invalid-media when no video stream is found. */
export async function probeVideoBuffer(input: Buffer): Promise<StatusVideoProbe> {
  assertInputBuffer(input);
  if (!(await isVideoProcessingAvailable())) {
    throw new StatusVideoError('unavailable', 'Video processing is not available on the server.');
  }
  return withTempDir(async (dir) => {
    const file = path.join(dir, 'input');
    await fs.writeFile(file, input);
    const probe = await probeFile(file);
    if (!probe.hasVideo) {
      throw new StatusVideoError(
        'invalid-media',
        'This file does not contain a readable video track.',
      );
    }
    return probe;
  });
}

/** Encoder arguments shared by conversion and trimming. */
function encodeArgs(): string[] {
  return [
    '-map',
    '0:v:0',
    '-map',
    '0:a:0?',
    '-vf',
    "scale=w='min(1280,iw)':h='min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '23',
    '-pix_fmt',
    'yuv420p',
    '-profile:v',
    'main',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-movflags',
    '+faststart',
    '-max_muxing_queue_size',
    '1024',
  ];
}

function classifyEncodeFailure(stderr: string): StatusVideoError {
  if (/No such file|Invalid data found|moov atom not found|could not find codec|decoding for stream|Error opening input/i.test(stderr)) {
    return new StatusVideoError(
      'invalid-media',
      'The video file could not be read. It may be damaged or use an unsupported format.',
    );
  }
  return new StatusVideoError('failed', 'The video could not be processed. Try again.');
}

async function encodeToMp4(options: {
  input: Buffer;
  /** Input-side seek, only for trimming. */
  start?: number;
  /** Output duration limit. */
  duration?: number;
  maxSourceDuration?: number;
  /** Called with a fraction from 0 to 1 while FFmpeg encodes. */
  onProgress?: (fraction: number) => void;
}): Promise<ProcessedStatusVideo> {
  assertInputBuffer(options.input);
  if (!(await isVideoProcessingAvailable())) {
    throw new StatusVideoError('unavailable', 'Video processing is not available on the server.');
  }

  return withTempDir(async (dir) => {
    const inputFile = path.join(dir, 'input');
    const outputFile = path.join(dir, 'output.mp4');
    await fs.writeFile(inputFile, options.input);

    const source = await probeFile(inputFile);
    if (!source.hasVideo) {
      throw new StatusVideoError(
        'invalid-media',
        'This file does not contain a readable video track.',
      );
    }
    if (
      options.maxSourceDuration !== undefined &&
      source.durationSeconds !== null &&
      source.durationSeconds > options.maxSourceDuration + 1
    ) {
      throw new StatusVideoError(
        'too-long',
        `This video is longer than ${Math.round(options.maxSourceDuration / 60)} minutes. Choose a shorter video or one this browser can play.`,
      );
    }

    const args = ['-hide_banner', '-nostdin', '-y', '-loglevel', 'error'];
    if (options.start !== undefined && options.start > 0) {
      args.push('-ss', options.start.toFixed(3));
    }
    args.push('-i', inputFile);
    if (options.duration !== undefined) {
      args.push('-t', options.duration.toFixed(3));
    }
    const expectedSeconds =
      options.duration ?? source.durationSeconds ?? undefined;
    const onProgress = options.onProgress;
    if (onProgress) args.push('-progress', 'pipe:1', '-nostats');
    args.push(...encodeArgs(), outputFile);

    let progressBuffer = '';
    const handleStdout = onProgress
      ? (chunk: string) => {
          progressBuffer += chunk;
          const lines = progressBuffer.split(/\r?\n/);
          progressBuffer = lines.pop() ?? '';
          for (const line of lines) {
            const match = /^out_time_(?:us|ms)=(\d+)/.exec(line.trim());
            if (!match || !expectedSeconds || expectedSeconds <= 0) continue;
            const seconds = Number(match[1]) / 1_000_000;
            if (!Number.isFinite(seconds)) continue;
            onProgress(Math.max(0, Math.min(0.99, seconds / expectedSeconds)));
          }
        }
      : undefined;
    const { code, stderr } = await runFfmpeg(args, PROCESS_TIMEOUT_MS, handleStdout);
    if (code !== 0) {
      if (/No space left/i.test(stderr)) {
        throw new StatusVideoError('failed', 'The server has no space to process this video right now. Try again.');
      }
      throw classifyEncodeFailure(stderr);
    }

    const stats = await fs.stat(outputFile).catch(() => null);
    if (!stats || stats.size === 0) {
      throw new StatusVideoError('failed', 'The processed video is empty. Try again.');
    }
    if (stats.size > MAX_OUTPUT_SIZE) {
      throw new StatusVideoError(
        'output-too-large',
        'The processed video is larger than 50 MB. Choose a shorter video or segment.',
      );
    }
    const output = await probeFile(outputFile);
    if (!output.hasVideo || output.videoCodec !== 'h264' || output.durationSeconds === null) {
      throw new StatusVideoError('failed', 'The processed video could not be verified. Try again.');
    }
    const buffer = await fs.readFile(outputFile);
    return {
      buffer,
      mimeType: 'video/mp4',
      durationSeconds: output.durationSeconds,
      width: output.width,
      height: output.height,
      hasAudio: output.hasAudio,
      sourceVideoCodec: source.videoCodec,
      sourceAudioCodec: source.audioCodec,
    };
  });
}

/**
 * Converts any decodable video (HEVC MP4, MOV, WebM, MKV, AVI and so on) to a
 * browser-compatible MP4 with H.264 video, AAC audio and fast-start.
 */
export function convertVideoBuffer(
  input: Buffer,
  options: { onProgress?: (fraction: number) => void } = {},
): Promise<ProcessedStatusVideo> {
  return encodeToMp4({
    input,
    maxSourceDuration: STATUS_VIDEO_CONVERT_MAX_SOURCE_SECONDS,
    ...(options.onProgress ? { onProgress: options.onProgress } : {}),
  });
}

/**
 * Trims a real segment from the input video and re-encodes it to MP4. The
 * output contains only the selected segment and never exceeds 60 seconds.
 */
export async function trimVideoBuffer(
  input: Buffer,
  startSeconds: number,
  endSeconds: number,
  options: { onProgress?: (fraction: number) => void } = {},
): Promise<ProcessedStatusVideo> {
  const start = Number(startSeconds);
  const end = Number(endSeconds);
  const length = end - start;
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    length < 0.5 ||
    length > STATUS_VIDEO_MAX_DURATION_SECONDS + 0.001
  ) {
    throw new StatusVideoError(
      'invalid-trim',
      'Choose a video segment between 1 and 60 seconds.',
    );
  }
  const result = await encodeToMp4({
    input,
    start,
    duration: Math.min(length, STATUS_VIDEO_MAX_DURATION_SECONDS),
    ...(options.onProgress ? { onProgress: options.onProgress } : {}),
  });
  if (result.durationSeconds > STATUS_VIDEO_MAX_DURATION_SECONDS + STATUS_VIDEO_OUTPUT_TOLERANCE_SECONDS) {
    throw new StatusVideoError(
      'failed',
      'The trimmed video is longer than 60 seconds. Adjust the selection and try again.',
    );
  }
  return result;
}
