import {
  VIDEO_TRIM_MAX_SEGMENT_SECONDS,
  clampTrimSelection,
  isValidTrimSelection,
  pickRecorderMimeType,
  recorderFileType,
} from './videoTrimLogic';

export interface VideoProbe {
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean | null;
}

export interface TrimExportResult {
  file: File;
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean | null;
  mimeType: string;
}

export type TrimPhase = 'preparing' | 'processing' | 'finalizing';

export class VideoTrimError extends Error {
  code: 'unsupported' | 'invalid' | 'decode' | 'recorder' | 'timeout' | 'cancelled';
  constructor(code: VideoTrimError['code'], message: string) {
    super(message);
    this.name = 'VideoTrimError';
    this.code = code;
  }
}

function readAudioHint(video: HTMLVideoElement): boolean | null {
  const anyVideo = video as HTMLVideoElement & {
    mozHasAudio?: boolean;
    webkitAudioDecodedByteCount?: number;
    audioTracks?: { length: number };
  };
  if (typeof anyVideo.mozHasAudio === 'boolean') return anyVideo.mozHasAudio;
  if (typeof anyVideo.audioTracks?.length === 'number') return anyVideo.audioTracks.length > 0;
  if (typeof anyVideo.webkitAudioDecodedByteCount === 'number') {
    return anyVideo.webkitAudioDecodedByteCount > 0;
  }
  return null;
}

function waitForEvent(target: EventTarget, event: string, timeoutMs: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new VideoTrimError('cancelled', 'Video processing was cancelled.'));
      return;
    }
    const cleanup = () => {
      target.removeEventListener(event, onEvent);
      target.removeEventListener('error', onError);
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    const onEvent = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new VideoTrimError('decode', 'This video cannot be read. Choose another video.'));
    };
    const onAbort = () => {
      cleanup();
      reject(new VideoTrimError('cancelled', 'Video processing was cancelled.'));
    };
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new VideoTrimError('decode', 'The video took too long to load. Try again.'));
    }, timeoutMs);
    target.addEventListener(event, onEvent, { once: true });
    target.addEventListener('error', onError, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Reads real video metadata from a file. WebM files written by MediaRecorder
 * often have no duration header, so it seeks forward to force the duration.
 */
export async function probeVideoFile(file: Blob, signal?: AbortSignal): Promise<VideoProbe> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.preload = 'metadata';
  video.muted = true;
  video.playsInline = true;
  video.src = url;
  try {
    await waitForEvent(video, 'loadedmetadata', 20_000, signal);
    let duration = video.duration;
    if (!Number.isFinite(duration) || duration <= 0) {
      // Force the browser to resolve the real duration for header-less WebM.
      video.currentTime = 1e7;
      await waitForEvent(video, 'durationchange', 8_000, signal).catch(() => undefined);
      await waitForEvent(video, 'timeupdate', 8_000, signal).catch(() => undefined);
      duration = video.duration;
    }
    if (!Number.isFinite(duration) || duration <= 0) {
      throw new VideoTrimError('decode', 'The video duration could not be read. Choose another video.');
    }
    return {
      duration,
      width: video.videoWidth,
      height: video.videoHeight,
      hasAudio: readAudioHint(video),
    };
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

/** Builds a filmstrip of thumbnails for the trimmer timeline. */
export async function extractTimelineThumbnails(
  file: File,
  duration: number,
  count = 8,
  signal?: AbortSignal,
): Promise<string[]> {
  const safeCount = Math.max(2, Math.min(count, 12));
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.preload = 'auto';
  video.muted = true;
  video.playsInline = true;
  video.src = url;
  const thumbnails: string[] = [];
  try {
    await waitForEvent(video, 'loadedmetadata', 15_000, signal);
    const aspect = video.videoWidth > 0 && video.videoHeight > 0 ? video.videoWidth / video.videoHeight : 16 / 9;
    const height = 72;
    const width = Math.max(36, Math.round(height * aspect));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return [];
    for (let index = 0; index < safeCount; index += 1) {
      if (signal?.aborted) return thumbnails;
      const time = Math.min(
        Math.max(0, duration * ((index + 0.5) / safeCount)),
        Math.max(0, duration - 0.05),
      );
      try {
        const seeked = waitForEvent(video, 'seeked', 5_000, signal);
        video.currentTime = time;
        await seeked;
        context.drawImage(video, 0, 0, width, height);
        thumbnails.push(canvas.toDataURL('image/jpeg', 0.55));
      } catch {
        // Skip a thumbnail that cannot be decoded; the timeline still works.
      }
    }
    return thumbnails;
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

function seekVideo(video: HTMLVideoElement, time: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new VideoTrimError('decode', 'The video could not be seeked. Try again.'));
    };
    const onAbort = () => {
      cleanup();
      reject(new VideoTrimError('cancelled', 'Video processing was cancelled.'));
    };
    const cleanup = () => {
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
      signal?.removeEventListener('abort', onAbort);
    };
    if (signal?.aborted) {
      reject(new VideoTrimError('cancelled', 'Video processing was cancelled.'));
      return;
    }
    video.addEventListener('seeked', onSeeked, { once: true });
    video.addEventListener('error', onError, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });
    video.currentTime = Math.max(0, time);
  });
}

function scaledCanvasSize(width: number, height: number): { width: number; height: number } {
  const maxSide = 1280;
  const safeWidth = width > 0 ? width : 1280;
  const safeHeight = height > 0 ? height : 720;
  const scale = Math.min(1, maxSide / Math.max(safeWidth, safeHeight));
  const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);
  return { width: even(safeWidth * scale), height: even(safeHeight * scale) };
}

/**
 * Trims a video by re-recording only the selected segment in real time.
 * The browser draws the video frames to a canvas and captures the original
 * audio track, so the exported file contains exactly the chosen segment.
 */
export async function trimVideoSegment(
  file: File,
  start: number,
  end: number,
  options: {
    onPhase?: (phase: TrimPhase, progress: number) => void;
    signal?: AbortSignal;
  } = {},
): Promise<TrimExportResult> {
  const { onPhase, signal } = options;
  if (typeof MediaRecorder === 'undefined') {
    throw new VideoTrimError(
      'unsupported',
      'This browser cannot trim videos. Use a recent Chrome, Edge, Firefox or Safari browser.',
    );
  }
  if (typeof HTMLCanvasElement.prototype.captureStream !== 'function') {
    throw new VideoTrimError(
      'unsupported',
      'This browser cannot trim videos. Use a recent Chrome, Edge or Firefox browser.',
    );
  }

  const sourceUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.preload = 'auto';
  video.playsInline = true;
  video.src = sourceUrl;
  let audioContext: AudioContext | null = null;
  let canvasStream: MediaStream | null = null;
  let combinedStream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  let drawTimer = 0;
  let stopped = false;

  const cleanup = () => {
    if (drawTimer) window.clearInterval(drawTimer);
    drawTimer = 0;
    try {
      video.pause();
    } catch {
      // Ignore.
    }
    canvasStream?.getTracks().forEach((track) => track.stop());
    combinedStream?.getTracks().forEach((track) => track.stop());
    if (audioContext && audioContext.state !== 'closed') {
      void audioContext.close().catch(() => undefined);
    }
    audioContext = null;
    canvasStream = null;
    combinedStream = null;
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(sourceUrl);
  };

  try {
    onPhase?.('preparing', 0);
    await waitForEvent(video, 'loadedmetadata', 20_000, signal);
    let sourceDuration = video.duration;
    if (!Number.isFinite(sourceDuration) || sourceDuration <= 0) {
      video.currentTime = 1e7;
      await waitForEvent(video, 'durationchange', 8_000, signal).catch(() => undefined);
      sourceDuration = video.duration;
    }
    if (!Number.isFinite(sourceDuration) || sourceDuration <= 0) {
      throw new VideoTrimError('decode', 'The video duration could not be read. Choose another video.');
    }

    const selection = clampTrimSelection(start, end, sourceDuration, VIDEO_TRIM_MAX_SEGMENT_SECONDS);
    if (!isValidTrimSelection(selection, sourceDuration)) {
      throw new VideoTrimError('invalid', 'Choose a video segment between 1 and 60 seconds.');
    }
    const hasAudio = readAudioHint(video);

    video.muted = false;
    video.volume = 1;
    video.playbackRate = 1;
    await seekVideo(video, selection.start, signal);

    const size = scaledCanvasSize(video.videoWidth, video.videoHeight);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new VideoTrimError('recorder', 'Video processing could not start. Try again.');

    const fps = 30;
    canvasStream = canvas.captureStream(fps);

    // Capture the original audio track, including sync with the recorded frames.
    let audioTracks: MediaStreamTrack[] = [];
    try {
      const AudioContextCtor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioContextCtor) {
        audioContext = new AudioContextCtor();
        if (audioContext.state === 'suspended') await audioContext.resume().catch(() => undefined);
        const sourceNode = audioContext.createMediaElementSource(video);
        const destination = audioContext.createMediaStreamDestination();
        sourceNode.connect(destination);
        // Let the user hear the segment as it is being processed.
        sourceNode.connect(audioContext.destination);
        audioTracks = destination.stream.getAudioTracks();
      }
    } catch {
      // Processing without audio is still better than failing.
      audioTracks = [];
    }

    const combined = new MediaStream([...canvasStream.getVideoTracks(), ...audioTracks]);
    combinedStream = combined;

    const mimeType = pickRecorderMimeType((type) => MediaRecorder.isTypeSupported(type));
    if (!mimeType) {
      throw new VideoTrimError(
        'unsupported',
        'This browser cannot export the trimmed video. Use a recent Chrome, Edge or Firefox browser.',
      );
    }
    const outputType = recorderFileType(mimeType);

    const chunks: Blob[] = [];
    const recording = new MediaRecorder(combined, {
      mimeType,
      videoBitsPerSecond: 2_500_000,
      audioBitsPerSecond: 128_000,
    });
    recorder = recording;

    const stopPromise = new Promise<void>((resolve, reject) => {
      recording.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunks.push(event.data);
      };
      recording.onerror = () => {
        reject(new VideoTrimError('recorder', 'Video processing failed. Try again.'));
      };
      recording.onstop = () => resolve();
    });

    const onAbort = () => {
      if (!stopped && recording.state !== 'inactive') {
        try {
          recording.stop();
        } catch {
          // Ignore.
        }
      }
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    onPhase?.('processing', 0);
    recording.start(500);
    try {
      await video.play();
    } catch {
      throw new VideoTrimError(
        'decode',
        'This video cannot be played in your browser. Choose an MP4 or WebM video.',
      );
    }

    const segmentLength = selection.end - selection.start;
    await new Promise<void>((resolve, reject) => {
      const tick = () => {
        if (signal?.aborted) {
          stopped = true;
          reject(new VideoTrimError('cancelled', 'Video processing was cancelled.'));
          return;
        }
        if (video.readyState >= 2) {
          try {
            context.drawImage(video, 0, 0, canvas.width, canvas.height);
          } catch {
            // Keep going; the next frame may decode.
          }
        }
        const elapsed = video.currentTime - selection.start;
        const progress = Math.max(0, Math.min(1, elapsed / segmentLength));
        onPhase?.('processing', progress);
        if (video.currentTime >= selection.end - 0.01 || video.ended) {
          resolve();
        }
      };
      tick();
      drawTimer = window.setInterval(tick, 1000 / fps);
    }).catch((error) => {
      stopped = true;
      throw error;
    });

    window.clearInterval(drawTimer);
    drawTimer = 0;
    video.pause();
    // Let the last frames flush before closing the recorder.
    await new Promise((resolve) => window.setTimeout(resolve, 120));
    onPhase?.('finalizing', 1);
    if (recording.state !== 'inactive') recording.stop();
    signal?.removeEventListener('abort', onAbort);
    await stopPromise;

    if (signal?.aborted) {
      throw new VideoTrimError('cancelled', 'Video processing was cancelled.');
    }
    const blob = new Blob(chunks, { type: outputType.mimeType });
    if (blob.size <= 0) {
      throw new VideoTrimError('recorder', 'The trimmed video is empty. Try again.');
    }
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'status-video';
    const output = new File([blob], `${baseName}-trimmed.${outputType.extension}`, {
      type: outputType.mimeType,
      lastModified: Date.now(),
    });
    const probe = await probeVideoFile(output);
    return {
      file: output,
      duration: probe.duration,
      width: probe.width,
      height: probe.height,
      hasAudio: hasAudio ?? probe.hasAudio,
      mimeType: outputType.mimeType,
    };
  } finally {
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // Ignore.
      }
    }
    cleanup();
  }
}
