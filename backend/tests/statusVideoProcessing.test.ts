import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import ffmpegStatic from 'ffmpeg-static';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  StatusVideoError,
  convertVideoBuffer,
  isVideoProcessingAvailable,
  probeVideoBuffer,
  trimVideoBuffer,
} from '../src/modules/statuses/statusVideoProcessing.js';

const run = promisify(execFile);

let ffmpegReady = false;
let workDir = '';
const fixtures: Record<string, Buffer> = {};

async function makeFixture(name: string, args: string[]): Promise<Buffer> {
  const output = path.join(workDir, name);
  await run(ffmpegStatic as string, ['-hide_banner', '-loglevel', 'error', '-y', ...args, output]);
  return fs.readFile(output);
}

async function expectVideoError(promise: Promise<unknown>, code: string): Promise<void> {
  await expect(promise).rejects.toBeInstanceOf(StatusVideoError);
  await promise.catch((caught: StatusVideoError) => {
    expect(caught.code).toBe(code);
  });
}

beforeAll(async () => {
  ffmpegReady = await isVideoProcessingAvailable();
  if (!ffmpegReady) return;
  workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dke-video-test-'));
  fixtures.mp4 = await makeFixture('h264.mp4', [
    '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=24:duration=4',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-shortest',
  ]);
  fixtures.silent = await makeFixture('silent.mp4', [
    '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=24:duration=3',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
    '-an',
  ]);
  fixtures.hevc = await makeFixture('hevc.mp4', [
    '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=24:duration=3',
    '-c:v', 'libx265', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
    '-tag:v', 'hvc1', '-x265-params', 'log-level=error',
    '-an',
  ]);
  fixtures.webm = await makeFixture('vp9.webm', [
    '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=24:duration=3',
    '-f', 'lavfi', '-i', 'sine=frequency=660:duration=3',
    '-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '250k',
    '-c:a', 'libopus', '-shortest',
  ]);
  fixtures.portrait = await makeFixture('portrait.mp4', [
    '-f', 'lavfi', '-i', 'testsrc2=size=240x426:rate=24:duration=2',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
    '-an',
  ]);
}, 120_000);

afterAll(async () => {
  if (workDir) await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
});

describe.skipIf(!(await isVideoProcessingAvailable()))('status video processing with FFmpeg', () => {
  it('probes real duration, codecs and dimensions', async () => {
    const probe = await probeVideoBuffer(fixtures.mp4);
    expect(probe.hasVideo).toBe(true);
    expect(probe.videoCodec).toBe('h264');
    expect(probe.audioCodec).toBe('aac');
    expect(probe.width).toBe(320);
    expect(probe.height).toBe(240);
    expect(probe.durationSeconds).not.toBeNull();
    expect(probe.durationSeconds as number).toBeGreaterThan(3.5);
    expect(probe.durationSeconds as number).toBeLessThan(4.5);
  });

  it('trims a real segment and encodes playable fast-start MP4 (H.264/AAC)', async () => {
    const result = await trimVideoBuffer(fixtures.mp4, 1, 3);
    expect(result.mimeType).toBe('video/mp4');
    expect(result.buffer.length).toBeGreaterThan(0);
    expect(result.durationSeconds).toBeGreaterThan(1.5);
    expect(result.durationSeconds).toBeLessThan(2.6);
    // Fast-start places the moov atom before the media data.
    const moov = result.buffer.indexOf('moov');
    const mdat = result.buffer.indexOf('mdat');
    expect(moov).toBeGreaterThan(0);
    expect(mdat).toBeGreaterThan(moov);
    const probe = await probeVideoBuffer(result.buffer);
    expect(probe.videoCodec).toBe('h264');
    expect(probe.audioCodec).toBe('aac');
    expect(probe.width).toBe(320);
    expect(probe.height).toBe(240);
  });

  it('converts an HEVC MP4 (browser-incompatible) to H.264/AAC MP4', async () => {
    const source = await probeVideoBuffer(fixtures.hevc);
    expect(source.videoCodec).toBe('hevc');
    const result = await convertVideoBuffer(fixtures.hevc);
    expect(result.sourceVideoCodec).toBe('hevc');
    expect(result.mimeType).toBe('video/mp4');
    expect(result.hasAudio).toBe(false);
    const probe = await probeVideoBuffer(result.buffer);
    expect(probe.videoCodec).toBe('h264');
    expect(probe.durationSeconds as number).toBeGreaterThan(2.4);
    expect(probe.durationSeconds as number).toBeLessThan(3.6);
  });

  it('converts VP9/Opus WebM to H.264/AAC MP4', async () => {
    const source = await probeVideoBuffer(fixtures.webm);
    expect(source.videoCodec).toBe('vp9');
    expect(source.audioCodec).toBe('opus');
    const result = await convertVideoBuffer(fixtures.webm);
    expect(result.hasAudio).toBe(true);
    const probe = await probeVideoBuffer(result.buffer);
    expect(probe.videoCodec).toBe('h264');
    expect(probe.audioCodec).toBe('aac');
  });

  it('keeps portrait orientation and handles videos without audio', async () => {
    const result = await convertVideoBuffer(fixtures.portrait);
    expect(result.hasAudio).toBe(false);
    const probe = await probeVideoBuffer(result.buffer);
    expect(probe.width).toBe(240);
    expect(probe.height).toBe(426);
  });

  it('converts a silent video without needing an audio stream', async () => {
    const result = await trimVideoBuffer(fixtures.silent, 0, 2);
    expect(result.hasAudio).toBe(false);
    const probe = await probeVideoBuffer(result.buffer);
    expect(probe.videoCodec).toBe('h264');
    expect(probe.durationSeconds as number).toBeGreaterThan(1.4);
    expect(probe.durationSeconds as number).toBeLessThan(2.6);
  });

  it('rejects a file that is not a video', async () => {
    await expectVideoError(convertVideoBuffer(Buffer.from('this is not a video')), 'invalid-media');
    await expectVideoError(probeVideoBuffer(Buffer.from('this is not a video')), 'invalid-media');
  });

  it('rejects empty input and invalid trim ranges before encoding', async () => {
    await expectVideoError(convertVideoBuffer(Buffer.alloc(0)), 'invalid-media');
    await expectVideoError(trimVideoBuffer(fixtures.mp4, 2, 2), 'invalid-trim');
    await expectVideoError(trimVideoBuffer(fixtures.mp4, 0, 61), 'invalid-trim');
    await expectVideoError(trimVideoBuffer(fixtures.mp4, -1, 2), 'invalid-trim');
    await expectVideoError(trimVideoBuffer(fixtures.mp4, Number.NaN, 2), 'invalid-trim');
  });

  it('never returns a trimmed clip longer than 60 seconds', async () => {
    // Requesting more than 60 seconds is rejected outright.
    await expectVideoError(trimVideoBuffer(fixtures.mp4, 0, 60.5), 'invalid-trim');
    const result = await trimVideoBuffer(fixtures.mp4, 0, 60);
    expect(result.durationSeconds).toBeLessThanOrEqual(60);
  });
});
