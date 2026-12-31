import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pause,
  Play,
  RotateCcw,
  Scissors,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import { formatFileSize } from '../../messaging/utils/format';
import { ServerVideoError } from '../services/statusService';
import { STATUS_VIDEO_MAX_SIZE, STATUS_VIDEO_MIME } from '../types';
import {
  VIDEO_TRIM_MAX_SEGMENT_SECONDS,
  clampTrimSelection,
  formatTrimDuration,
  formatTrimTime,
  isAcceptableTrimmedDuration,
  isValidTrimSelection,
  moveTrimEnd,
  moveTrimStart,
  statusDurationForExport,
  type TrimSelection,
} from '../utils/videoTrimLogic';
import {
  VideoTrimError,
  extractTimelineThumbnails,
  trimVideoSegment,
  type TrimPhase,
} from '../utils/videoTrim';

export interface TrimStoredResult {
  path: string;
  mimeType: string;
  sizeBytes: number;
}

export interface TrimmedVideoResult {
  file: File;
  duration: number;
  mimeType: string;
  width: number;
  height: number;
  /** Present when the backend encoded and stored the result already. */
  stored?: TrimStoredResult;
}

export interface TrimProcessResult extends TrimmedVideoResult {
  stored?: TrimStoredResult;
}

interface Props {
  file: File;
  duration: number;
  onCancel: () => void;
  onApply: (result: TrimmedVideoResult) => void;
  /**
   * Runs the trim as a background job on the server. When omitted, or when it
   * reports that server processing is unavailable, the editor falls back to
   * the in-browser recorder.
   */
  processTrim?: (
    start: number,
    end: number,
    options: {
      signal: AbortSignal;
      onPhase: (phase: TrimPhase, progress: number) => void;
    },
  ) => Promise<TrimProcessResult>;
}

type DragHandle = 'start' | 'end';

const PHASE_LABEL: Record<TrimPhase, string> = {
  preparing: 'Preparing video…',
  processing: 'Processing selected segment…',
  finalizing: 'Finalizing video…',
};

export default function VideoTrimmer({ file, duration, onCancel, onApply, processTrim }: Props) {
  const videoUrl = useMemo(() => URL.createObjectURL(file), [file]);
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  const [selection, setSelection] = useState<TrimSelection>(() =>
    clampTrimSelection(0, Math.min(duration, VIDEO_TRIM_MAX_SEGMENT_SECONDS), duration),
  );
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [previewingSelection, setPreviewingSelection] = useState(false);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [thumbnails, setThumbnails] = useState<string[]>([]);
  const [thumbsLoading, setThumbsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState<{ phase: TrimPhase; progress: number } | null>(
    null,
  );

  const exportingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const previewingRef = useRef(previewingSelection);
  previewingRef.current = previewingSelection;
  const processingRef = useRef(processing);
  processingRef.current = processing;
  const playheadRef = useRef(playhead);
  playheadRef.current = playhead;

  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const selectedLength = selection.end - selection.start;
  const canApply =
    !processing &&
    safeDuration > 0 &&
    isValidTrimSelection(selection, safeDuration, VIDEO_TRIM_MAX_SEGMENT_SECONDS);

  // Release the local video URL on unmount.
  useEffect(() => {
    return () => URL.revokeObjectURL(videoUrl);
  }, [videoUrl]);

  // Abort any running export when the editor closes.
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  // Load timeline thumbnails.
  useEffect(() => {
    const controller = new AbortController();
    setThumbsLoading(true);
    setThumbnails([]);
    void extractTimelineThumbnails(file, safeDuration, 8, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setThumbnails(list);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!controller.signal.aborted) setThumbsLoading(false);
      });
    return () => controller.abort();
  }, [file, safeDuration]);

  // Keep the playhead moving while the video plays.
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      const video = videoRef.current;
      if (video) {
        setPlayhead(video.currentTime);
        if (
          previewingRef.current &&
          video.currentTime >= selectionRef.current.end - 0.01
        ) {
          video.pause();
          video.currentTime = selectionRef.current.end;
          setPreviewingSelection(false);
          return;
        }
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [playing]);

  useEffect(() => {
    const video = videoRef.current;
    if (video) {
      video.volume = volume;
      video.muted = muted;
    }
  }, [volume, muted]);

  const applyVolume = useCallback((next: number) => {
    const clamped = Math.max(0, Math.min(1, next));
    setVolume(clamped);
    if (clamped > 0) setMuted(false);
  }, []);

  const seekTo = useCallback((time: number) => {
    const video = videoRef.current;
    if (!video) return;
    const clamped = Math.max(0, Math.min(time, safeDuration));
    video.currentTime = clamped;
    setPlayhead(clamped);
  }, [safeDuration]);

  const pauseVideo = useCallback(() => {
    videoRef.current?.pause();
    setPreviewingSelection(false);
  }, []);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video || processingRef.current) return;
    if (!video.paused) {
      pauseVideo();
      return;
    }
    setPreviewingSelection(false);
    if (video.currentTime >= selection.end - 0.05) {
      seekTo(selection.start);
    }
    void video.play().catch(() => {
      setError('This video could not be decoded in your browser. Go back and choose another video.');
    });
  }, [pauseVideo, seekTo, selection.end, selection.start]);

  const previewSelection = useCallback(() => {
    const video = videoRef.current;
    if (!video || processingRef.current) return;
    if (!video.paused && previewingSelection) {
      pauseVideo();
      return;
    }
    setPreviewingSelection(true);
    seekTo(selection.start);
    const startPlayback = () => {
      void video.play().catch(() => {
        setPreviewingSelection(false);
        setError('This video could not be decoded in your browser. Go back and choose another video.');
      });
    };
    // Wait for the seek to settle before playing so the clip starts exactly at the handle.
    if (Math.abs(video.currentTime - selection.start) < 0.01) {
      startPlayback();
    } else {
      const onSeeked = () => {
        video.removeEventListener('seeked', onSeeked);
        startPlayback();
      };
      video.addEventListener('seeked', onSeeked);
    }
  }, [pauseVideo, previewingSelection, seekTo, selection.start]);

  const handleReset = useCallback(() => {
    if (processingRef.current) return;
    const next = clampTrimSelection(
      0,
      Math.min(safeDuration, VIDEO_TRIM_MAX_SEGMENT_SECONDS),
      safeDuration,
    );
    setSelection(next);
    setPreviewingSelection(false);
    setError(null);
    seekTo(next.start);
  }, [safeDuration, seekTo]);

  const handleCancel = useCallback(() => {
    if (processingRef.current) return;
    const video = videoRef.current;
    video?.pause();
    onCancel();
  }, [onCancel]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      handleCancel();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [handleCancel]);

  const timeFromClientX = useCallback((clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * safeDuration;
  }, [safeDuration]);

  const beginDrag = useCallback(
    (handle: DragHandle, event: React.PointerEvent) => {
      if (processingRef.current) return;
      event.preventDefault();
      event.stopPropagation();
      const video = videoRef.current;
      video?.pause();
      setPreviewingSelection(false);
      setError(null);

      const onMove = (moveEvent: PointerEvent) => {
        const time = timeFromClientX(moveEvent.clientX);
        setSelection((current) => {
          const next =
            handle === 'start'
              ? moveTrimStart(time, current.end, safeDuration)
              : moveTrimEnd(current.start, time, safeDuration);
          return next;
        });
        seekTo(time);
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        const current = selectionRef.current;
        seekTo(handle === 'start' ? current.start : current.end);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [safeDuration, seekTo, timeFromClientX],
  );

  const onTrackPointerDown = useCallback(
    (event: React.PointerEvent) => {
      if (processingRef.current) return;
      const time = timeFromClientX(event.clientX);
      pauseVideo();
      seekTo(time);
    },
    [pauseVideo, seekTo, timeFromClientX],
  );

  const nudgeStart = useCallback(
    (delta: number) => {
      if (processingRef.current) return;
      setSelection((current) => moveTrimStart(current.start + delta, current.end, safeDuration));
    },
    [safeDuration],
  );

  const nudgeEnd = useCallback(
    (delta: number) => {
      if (processingRef.current) return;
      setSelection((current) => moveTrimEnd(current.start, current.end + delta, safeDuration));
    },
    [safeDuration],
  );

  const setStartHere = useCallback(() => {
    if (processingRef.current) return;
    setSelection((current) => moveTrimStart(playheadRef.current, current.end, safeDuration));
  }, [safeDuration]);

  const setEndHere = useCallback(() => {
    if (processingRef.current) return;
    setSelection((current) => moveTrimEnd(current.start, playheadRef.current, safeDuration));
  }, [safeDuration]);

  const cancelProcessing = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    exportingRef.current = false;
    setProcessing(null);
    setError('Video processing was cancelled. The original video is still selected.');
  }, []);

  const handleApply = useCallback(async () => {
    if (exportingRef.current || processingRef.current) return;
    const current = selectionRef.current;
    if (!isValidTrimSelection(current, safeDuration, VIDEO_TRIM_MAX_SEGMENT_SECONDS)) {
      setError('Choose a video segment between 1 and 60 seconds.');
      return;
    }
    videoRef.current?.pause();
    setPreviewingSelection(false);
    setError(null);
    exportingRef.current = true;
    const controller = new AbortController();
    abortRef.current = controller;
    setProcessing({ phase: 'preparing', progress: 0 });
    try {
      let output: TrimmedVideoResult | null = null;
      // Prefer the background server job: it cuts and encodes the real segment
      // as MP4 (H.264/AAC) with fast-start. Fall back to the in-browser
      // recorder only when server processing is unavailable.
      if (processTrim) {
        try {
          output = await processTrim(current.start, current.end, {
            signal: controller.signal,
            onPhase: (phase, progress) => {
              if (!controller.signal.aborted) setProcessing({ phase, progress });
            },
          });
        } catch (caught) {
          if (controller.signal.aborted) return;
          if (caught instanceof ServerVideoError && caught.code === 'cancelled') return;
          const canFallback =
            caught instanceof ServerVideoError && caught.code === 'unavailable';
          if (!canFallback) throw caught;
        }
      }
      if (!output && !controller.signal.aborted) {
        const local = await trimVideoSegment(file, current.start, current.end, {
          signal: controller.signal,
          onPhase: (phase, progress) => {
            if (controller.signal.aborted) return;
            setProcessing({ phase, progress });
          },
        });
        output = {
          file: local.file,
          duration: local.duration,
          mimeType: local.mimeType,
          width: local.width,
          height: local.height,
        };
      }
      if (controller.signal.aborted || !output) return;
      if (!isAcceptableTrimmedDuration(output.duration)) {
        throw new VideoTrimError(
          'invalid',
          'The trimmed video is longer than 60 seconds. Adjust the selection and try again.',
        );
      }
      if (!(STATUS_VIDEO_MIME as readonly string[]).includes(output.file.type)) {
        throw new VideoTrimError(
          'unsupported',
          'The trimmed video has an unsupported format. Use another browser or video.',
        );
      }
      if (output.file.size > STATUS_VIDEO_MAX_SIZE) {
        throw new VideoTrimError(
          'invalid',
          `The trimmed video is ${formatFileSize(output.file.size)}. The limit is 50 MB. Choose a shorter segment.`,
        );
      }
      onApply({
        file: output.file,
        duration: statusDurationForExport(output.duration),
        mimeType: output.file.type,
        width: output.width,
        height: output.height,
        ...(output.stored ? { stored: output.stored } : {}),
      });
    } catch (caught) {
      if (
        controller.signal.aborted ||
        (caught instanceof VideoTrimError && caught.code === 'cancelled') ||
        (caught instanceof ServerVideoError && caught.code === 'cancelled')
      ) {
        return;
      }
      const message =
        caught instanceof Error
          ? caught.message
          : 'Video processing failed. The original video is still selected. Try again.';
      setError(message);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      exportingRef.current = false;
      setProcessing(null);
    }
  }, [file, onApply, safeDuration]);

  const startPct = safeDuration > 0 ? (selection.start / safeDuration) * 100 : 0;
  const endPct = safeDuration > 0 ? (selection.end / safeDuration) * 100 : 0;
  const playheadPct = safeDuration > 0 ? (playhead / safeDuration) * 100 : 0;
  const maxAllowed = Math.min(safeDuration, VIDEO_TRIM_MAX_SEGMENT_SECONDS);

  return (
    <div className="st-trim" role="group" aria-label="Video trimming editor">
      <div className="st-trim-head">
        <div>
          <h3>
            <Scissors size={17} aria-hidden="true" />
            Trim video
          </h3>
          <p>
            This video is {formatTrimTime(safeDuration)} long. Choose any segment of 60 seconds or
            less to publish.
          </p>
        </div>
        <button
          type="button"
          className="msg-icon-btn"
          aria-label="Close video trimming editor"
          onClick={handleCancel}
          disabled={Boolean(processing)}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}

      <div className="st-trim-stage">
        <video
          ref={videoRef}
          className="st-trim-video"
          src={videoUrl}
          playsInline
          preload="auto"
          onClick={togglePlay}
          onPlay={() => setPlaying(true)}
          onPause={() => {
            setPlaying(false);
            setPreviewingSelection(false);
          }}
          onTimeUpdate={(event) => {
            if (!playing) setPlayhead(event.currentTarget.currentTime);
          }}
          onEnded={() => {
            setPlaying(false);
            setPreviewingSelection(false);
          }}
          onLoadedMetadata={(event) => {
            const video = event.currentTarget;
            video.volume = volume;
            video.muted = muted;
          }}
          onError={() => {
            setPlaying(false);
            setError('This video could not be decoded in your browser. Go back and choose another video.');
          }}
        />
        <button
          type="button"
          className="st-trim-bigplay"
          aria-label={playing ? 'Pause video' : 'Play video'}
          onClick={togglePlay}
          disabled={Boolean(processing)}
        >
          {playing ? <Pause size={22} aria-hidden="true" /> : <Play size={22} aria-hidden="true" />}
        </button>
        {processing ? (
          <div className="st-trim-progress" role="status" aria-live="polite">
            <span className="spinner" aria-hidden="true" />
            <strong>{PHASE_LABEL[processing.phase]}</strong>
            <div className="st-progress-track" aria-hidden="true">
              <span
                className="st-progress-fill"
                style={{
                  width: `${
                    processing.phase === 'preparing'
                      ? 4
                      : processing.phase === 'finalizing'
                        ? 100
                        : Math.round(processing.progress * 100)
                  }%`,
                }}
              />
            </div>
            <button type="button" className="btn btn-secondary st-trim-cancel-process" onClick={cancelProcessing}>
              Cancel processing
            </button>
          </div>
        ) : null}
      </div>

      <div className="st-trim-controls-row">
        <button
          type="button"
          className="st-trim-ctrl"
          aria-label={playing ? 'Pause' : 'Play'}
          onClick={togglePlay}
          disabled={Boolean(processing)}
        >
          {playing ? <Pause size={17} aria-hidden="true" /> : <Play size={17} aria-hidden="true" />}
        </button>
        <span className="st-trim-time">
          {formatTrimTime(playhead)} <small>/ {formatTrimTime(safeDuration)}</small>
        </span>
        <button
          type="button"
          className="st-trim-ctrl"
          aria-label={muted || volume === 0 ? 'Unmute video' : 'Mute video'}
          onClick={() => setMuted((current) => !current)}
          disabled={Boolean(processing)}
        >
          {muted || volume === 0 ? <VolumeX size={17} aria-hidden="true" /> : <Volume2 size={17} aria-hidden="true" />}
        </button>
        <input
          className="st-trim-volume"
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={muted ? 0 : volume}
          aria-label="Video volume"
          disabled={Boolean(processing)}
          onChange={(event) => applyVolume(Number(event.target.value))}
        />
      </div>

      <div className="st-trim-timeline">
        <div className="st-trim-track-wrap">
          <div
            ref={trackRef}
            className="st-trim-track"
            onPointerDown={onTrackPointerDown}
            role="presentation"
          >
            <div className="st-trim-thumbs" aria-hidden="true">
              {thumbsLoading && thumbnails.length === 0
                ? Array.from({ length: 8 }).map((_, index) => (
                    <span key={index} className="st-trim-thumb-skeleton" />
                  ))
                : thumbnails.map((src, index) => (
                    <img key={index} src={src} alt="" draggable={false} />
                  ))}
            </div>
            <div
              className="st-trim-dim"
              style={{ left: 0, width: `${startPct}%` }}
              aria-hidden="true"
            />
            <div
              className="st-trim-dim"
              style={{ left: `${endPct}%`, width: `${100 - endPct}%` }}
              aria-hidden="true"
            />
            <div
              className="st-trim-selection"
              style={{ left: `${startPct}%`, width: `${Math.max(0, endPct - startPct)}%` }}
              aria-hidden="true"
            >
              <span className="st-trim-handle-grip" />
              <span className="st-trim-handle-grip" />
            </div>
            <span
              className="st-trim-playhead"
              style={{ left: `${playheadPct}%` }}
              aria-hidden="true"
            />
            <button
              type="button"
              className="st-trim-handle st-trim-handle-start"
              style={{ left: `${startPct}%` }}
              aria-label={`Trim start at ${formatTrimTime(selection.start)}. Use arrow keys to adjust.`}
              role="slider"
              aria-valuemin={0}
              aria-valuemax={safeDuration}
              aria-valuenow={Number(selection.start.toFixed(2))}
              aria-valuetext={formatTrimTime(selection.start)}
              disabled={Boolean(processing)}
              onPointerDown={(event) => beginDrag('start', event)}
              onKeyDown={(event) => {
                if (event.key === 'ArrowLeft') {
                  event.preventDefault();
                  nudgeStart(event.shiftKey ? -5 : -1);
                } else if (event.key === 'ArrowRight') {
                  event.preventDefault();
                  nudgeStart(event.shiftKey ? 5 : 1);
                } else if (event.key === 'Home') {
                  event.preventDefault();
                  setStartHere();
                }
              }}
            />
            <button
              type="button"
              className="st-trim-handle st-trim-handle-end"
              style={{ left: `${endPct}%` }}
              aria-label={`Trim end at ${formatTrimTime(selection.end)}. Use arrow keys to adjust.`}
              role="slider"
              aria-valuemin={0}
              aria-valuemax={safeDuration}
              aria-valuenow={Number(selection.end.toFixed(2))}
              aria-valuetext={formatTrimTime(selection.end)}
              disabled={Boolean(processing)}
              onPointerDown={(event) => beginDrag('end', event)}
              onKeyDown={(event) => {
                if (event.key === 'ArrowLeft') {
                  event.preventDefault();
                  nudgeEnd(event.shiftKey ? -5 : -1);
                } else if (event.key === 'ArrowRight') {
                  event.preventDefault();
                  nudgeEnd(event.shiftKey ? 5 : 1);
                } else if (event.key === 'End') {
                  event.preventDefault();
                  setEndHere();
                }
              }}
            />
          </div>
        </div>

        <div className="st-trim-readouts">
          <div>
            <span>Start</span>
            <strong>{formatTrimTime(selection.start)}</strong>
          </div>
          <div>
            <span>End</span>
            <strong>{formatTrimTime(selection.end)}</strong>
          </div>
          <div className="st-trim-duration">
            <span>Selected clip</span>
            <strong>
              {formatTrimDuration(selectedLength)}
              <small> / 60.0s max</small>
            </strong>
          </div>
        </div>
      </div>

      <div className="st-trim-actions">
        <button
          type="button"
          className="btn btn-secondary st-trim-action-btn"
          onClick={setStartHere}
          disabled={Boolean(processing) || playhead > selection.end - 1}
        >
          Trim start here
        </button>
        <button
          type="button"
          className="btn btn-secondary st-trim-action-btn"
          onClick={setEndHere}
          disabled={Boolean(processing) || playhead < selection.start + 1}
        >
          Trim end here
        </button>
        <button
          type="button"
          className="btn btn-secondary st-trim-action-btn"
          onClick={previewSelection}
          disabled={Boolean(processing)}
        >
          {previewingSelection && playing ? (
            <Pause size={15} aria-hidden="true" />
          ) : (
            <Play size={15} aria-hidden="true" />
          )}
          {previewingSelection && playing ? 'Stop preview' : 'Preview selection'}
        </button>
        <button
          type="button"
          className="btn btn-secondary st-trim-action-btn"
          onClick={handleReset}
          disabled={Boolean(processing)}
        >
          <RotateCcw size={15} aria-hidden="true" />
          Reset ({formatTrimTime(0)}–{formatTrimTime(maxAllowed)})
        </button>
      </div>

      <div className="st-trim-foot">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={handleCancel}
          disabled={Boolean(processing)}
        >
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-primary st-trim-apply"
          onClick={() => void handleApply()}
          disabled={!canApply}
        >
          {processing ? <span className="spinner" aria-hidden="true" /> : <Scissors size={16} aria-hidden="true" />}
          {processing ? 'Trimming…' : 'Apply trim'}
        </button>
      </div>
    </div>
  );
}
