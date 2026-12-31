import { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Eye,
  EyeOff,
  FileVideo,
  Image as ImageIcon,
  RefreshCw,
  Scissors,
  Smile,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import { ApiError } from '../../../services/api';
import EmojiPicker from '../../messaging/components/EmojiPicker';
import { formatFileSize } from '../../messaging/utils/format';
import { useAuth } from '../../../context/AuthContext';
import ProfileAvatar from '../../profiles/components/ProfileAvatar';
import * as statusService from '../services/statusService';
import VideoTrimmer, { type TrimmedVideoResult } from './VideoTrimmer';
import { assessVideoFile, normalizeVideoFile } from '../utils/videoCompat';
import {
  STATUS_CAPTION_MAX_LENGTH,
  STATUS_IMAGE_MIME,
  STATUS_IMAGE_MAX_SIZE,
  STATUS_TEXT_MAX_LENGTH,
  STATUS_VIDEO_MAX_DURATION_SECONDS,
  STATUS_VIDEO_MAX_SIZE,
  type CreateStatusInput,
  type StatusComposerMode,
  type StatusItem,
  type StatusTextStyle,
} from '../types';
import {
  ALIGNMENTS,
  FONT_STYLES,
  TEXT_BACKGROUNDS,
  TEXT_COLORS,
  alignClass,
  fontStyleClass,
  textBackgroundClass,
  textColorClass,
} from '../utils/statusUtils';

interface Props {
  initialMode: StatusComposerMode;
  displayName: string;
  avatarUrl: string | null;
  onClose: () => void;
  onPublished: (item: StatusItem) => void;
}

interface UploadedMedia {
  path: string;
  mimeType: string;
  sizeBytes: number;
  durationSeconds?: number;
}

const MODE_META: Record<StatusComposerMode, { title: string; icon: typeof Type }> = {
  text: { title: 'Text status', icon: Type },
  photo: { title: 'Photo status', icon: ImageIcon },
  video: { title: 'Video status', icon: FileVideo },
};

export default function StatusComposer({
  initialMode,
  displayName,
  avatarUrl,
  onClose,
  onPublished,
}: Props) {
  const { user } = useAuth();
  const [mode, setMode] = useState<StatusComposerMode>(initialMode);
  const [text, setText] = useState('');
  const [caption, setCaption] = useState('');
  const [backgroundStyle, setBackgroundStyle] = useState('forest');
  const [textColor, setTextColor] = useState<NonNullable<StatusTextStyle['textColor']>>('white');
  const [fontStyle, setFontStyle] = useState<NonNullable<StatusTextStyle['fontStyle']>>('sans');
  const [textAlign, setTextAlign] = useState<NonNullable<StatusTextStyle['textAlign']>>('center');
  const [preview, setPreview] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [videoDuration, setVideoDuration] = useState<number | null>(null);
  const [mediaProblem, setMediaProblem] = useState<string | null>(null);
  const [probing, setProbing] = useState(false);
  const [trimSource, setTrimSource] = useState<{ file: File; duration: number } | null>(null);
  const [originalVideo, setOriginalVideo] = useState<File | null>(null);
  const [originalDuration, setOriginalDuration] = useState<number | null>(null);
  const [isTrimmed, setIsTrimmed] = useState(false);
  const [wasConverted, setWasConverted] = useState(false);
  const [converting, setConverting] = useState<{ stage: string; percent: number } | null>(null);
  const [failedVideo, setFailedVideo] = useState<File | null>(null);

  const [uploaded, setUploaded] = useState<UploadedMedia | null>(null);
  const [phase, setPhase] = useState<'uploading' | 'publishing' | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const publishingRef = useRef(false);
  const selectionRef = useRef(0);
  const uploadedRef = useRef<UploadedMedia | null>(null);
  const publishedRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const emojiButtonRef = useRef<HTMLButtonElement>(null);
  const convertAbortRef = useRef<AbortController | null>(null);
  // Every object uploaded for this draft (raw source, converted, trimmed).
  const draftPathsRef = useRef<Set<string>>(new Set());
  // The stored draft object for a local File, so trimming does not upload twice.
  const sourcePathByFileRef = useRef<WeakMap<File, string>>(new WeakMap());
  // Stable id for one publish operation. Retries reuse it to avoid duplicates.
  const publishKeyRef = useRef<string | null>(null);

  const busy = phase !== null || converting !== null;

  function setUploadedMedia(next: UploadedMedia | null) {
    uploadedRef.current = next;
    setUploaded(next);
  }

  /** Removes every unlinked draft object created during this session. */
  async function discardUploaded(keepPath?: string | null) {
    setUploadedMedia(null);
    const paths = [...draftPathsRef.current].filter((path) => path !== keepPath);
    draftPathsRef.current.clear();
    if (keepPath) draftPathsRef.current.add(keepPath);
    sourcePathByFileRef.current = new WeakMap();
    for (const path of paths) {
      void statusService.deleteOrphanStatusMedia(path);
    }
  }

  // Remove unsent uploads when the dialog closes, and stop any conversion.
  useEffect(() => {
    return () => {
      convertAbortRef.current?.abort();
      convertAbortRef.current = null;
      if (!publishedRef.current) {
        for (const path of draftPathsRef.current) {
          void statusService.deleteOrphanStatusMedia(path);
        }
      }
      draftPathsRef.current.clear();
    };
  }, []);

  // A different status content or media file is a different publish operation.
  useEffect(() => {
    publishKeyRef.current = null;
  }, [mode, text, caption, backgroundStyle, textColor, fontStyle, textAlign, selectedFile]);

  // Create and release a local preview URL for the selected file.
  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !publishingRef.current && !trimSource) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, trimSource]);

  function stopConversion() {
    convertAbortRef.current?.abort();
    convertAbortRef.current = null;
    setConverting(null);
  }

  function changeMode(next: StatusComposerMode) {
    if (busy || next === mode) return;
    selectionRef.current += 1;
    stopConversion();
    setMode(next);
    setError(null);
    setMediaProblem(null);
    setPreview(false);
    setEmojiOpen(false);
    setSelectedFile(null);
    setVideoDuration(null);
    setProbing(false);
    setTrimSource(null);
    setOriginalVideo(null);
    setOriginalDuration(null);
    setIsTrimmed(false);
    setWasConverted(false);
    setFailedVideo(null);
    void discardUploaded();
  }

  function clearMedia() {
    if (busy) return;
    selectionRef.current += 1;
    stopConversion();
    setSelectedFile(null);
    setVideoDuration(null);
    setMediaProblem(null);
    setError(null);
    setProbing(false);
    setTrimSource(null);
    setOriginalVideo(null);
    setOriginalDuration(null);
    setIsTrimmed(false);
    setWasConverted(false);
    setFailedVideo(null);
    void discardUploaded();
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function applyPlayableVideo(file: File, duration: number) {
    if (duration > STATUS_VIDEO_MAX_DURATION_SECONDS) {
      setOriginalVideo(file);
      setOriginalDuration(duration);
      setVideoDuration(duration);
      setTrimSource({ file, duration });
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
    setVideoDuration(duration);
    setOriginalVideo(file);
    setOriginalDuration(duration);
    setMediaProblem(null);
  }

  async function startConversion(file: File, token: number) {
    if (!user?.id) {
      setMediaProblem('Your session has ended. Log in and try again.');
      return;
    }
    convertAbortRef.current?.abort();
    const controller = new AbortController();
    convertAbortRef.current = controller;
    setFailedVideo(null);
    setMediaProblem(null);
    setError(null);
    setConverting({ stage: 'uploading', percent: 0 });
    try {
      // 1. Upload the original to private draft storage with real progress.
      const sourcePath = statusService.buildStatusMediaPath(user.id, file);
      draftPathsRef.current.add(sourcePath);
      await statusService.uploadStatusMedia(
        sourcePath,
        file,
        (percent) => {
          if (!controller.signal.aborted) setConverting({ stage: 'uploading', percent });
        },
        controller.signal,
      );
      if (selectionRef.current !== token || controller.signal.aborted) return;
      sourcePathByFileRef.current.set(file, sourcePath);

      // 2. Convert in a background job. The request returns at once.
      setConverting({ stage: 'processing', percent: 0 });
      const job = await statusService.createStatusVideoJob(
        {
          kind: 'convert',
          sourcePath,
          sourceMimeType: file.type,
          sourceSizeBytes: file.size,
          deleteSourceAfter: true,
        },
        controller.signal,
      );
      const done = await statusService.waitForVideoJob(job.id, {
        signal: controller.signal,
        onUpdate: (update) => {
          if (!controller.signal.aborted) {
            setConverting({ stage: 'processing', percent: update.progress });
          }
        },
      });
      if (selectionRef.current !== token || controller.signal.aborted) return;
      if (!done.result) throw new statusService.ServerVideoError('failed', 'The converted video is missing. Try again.');
      draftPathsRef.current.delete(sourcePath);

      // 3. Download the converted result for preview and trimming.
      setConverting({ stage: 'downloading', percent: 0 });
      const resultFile = await statusService.fetchVideoJobResult(done, controller.signal);
      if (selectionRef.current !== token || controller.signal.aborted) return;
      const result = done.result;
      draftPathsRef.current.add(result.path);
      sourcePathByFileRef.current.set(resultFile, result.path);
      if (convertAbortRef.current === controller) convertAbortRef.current = null;
      setConverting(null);
      setWasConverted(true);
      // The converted object is already stored, so publishing skips upload.
      setUploadedMedia({
        path: result.path,
        mimeType: result.mimeType,
        sizeBytes: result.sizeBytes,
        durationSeconds: result.durationSeconds,
      });
      applyPlayableVideo(resultFile, result.durationSeconds);
    } catch (caught) {
      if (controller.signal.aborted) return;
      if (caught instanceof statusService.ServerVideoError && caught.code === 'cancelled') return;
      if (selectionRef.current !== token) return;
      if (convertAbortRef.current === controller) convertAbortRef.current = null;
      setConverting(null);
      const code = caught instanceof statusService.ServerVideoError ? caught.code : 'failed';
      const message =
        code === 'unavailable'
          ? 'This video format needs conversion, but video conversion is not available on the server right now. Try again in a moment.'
          : caught instanceof Error && caught.message
            ? caught.message
            : 'The video could not be converted. Press Try conversion again.';
      setFailedVideo(file);
      setMediaProblem(message);
    }
  }

  function cancelConversion() {
    selectionRef.current += 1;
    stopConversion();
    setProbing(false);
    setFailedVideo(null);
    setMediaProblem('Video conversion was cancelled. Choose a video to try again.');
  }

  function retryConversion() {
    if (!failedVideo || busy) return;
    const token = ++selectionRef.current;
    setSelectedFile(null);
    setVideoDuration(null);
    setTrimSource(null);
    setOriginalVideo(null);
    setOriginalDuration(null);
    setIsTrimmed(false);
    setWasConverted(false);
    void startConversion(failedVideo, token);
  }

  function chooseFile(picked: File | undefined) {
    if (!picked || busy) return;
    setError(null);
    setMediaProblem(null);
    setVideoDuration(null);
    setFailedVideo(null);

    // Some phone pickers send an empty or generic MIME type for a real video.
    // The extension supplies the type; the browser decoder and FFmpeg still
    // inspect the actual content.
    let file = picked;
    if (mode === 'video') {
      const normalized = normalizeVideoFile(picked);
      if (!normalized) {
        setMediaProblem('This file is not a video. Choose a video file.');
        setSelectedFile(null);
        return;
      }
      file = normalized;
    } else if (!(STATUS_IMAGE_MIME as readonly string[]).includes(file.type)) {
      setMediaProblem('Choose a JPEG, PNG or WebP photo.');
      setSelectedFile(null);
      return;
    }
    const maxSize = mode === 'photo' ? STATUS_IMAGE_MAX_SIZE : STATUS_VIDEO_MAX_SIZE;
    if (file.size <= 0) {
      setMediaProblem('This file is empty. Choose another file.');
      setSelectedFile(null);
      return;
    }
    if (file.size > maxSize) {
      setMediaProblem(
        mode === 'photo'
          ? `This photo is ${formatFileSize(file.size)}. The limit is 10 MB.`
          : `This video is ${formatFileSize(file.size)}. The limit is 50 MB.`,
      );
      setSelectedFile(null);
      return;
    }

    const token = ++selectionRef.current;
    stopConversion();
    setSelectedFile(null);
    setVideoDuration(null);
    setProbing(false);
    setTrimSource(null);
    setOriginalVideo(null);
    setOriginalDuration(null);
    setIsTrimmed(false);
    setWasConverted(false);
    void discardUploaded();

    if (mode === 'photo') {
      // Confirm the browser can decode the photo before uploading it.
      const objectUrl = URL.createObjectURL(file);
      const probe = new Image();
      probe.onload = () => {
        URL.revokeObjectURL(objectUrl);
        if (selectionRef.current !== token) return;
        setSelectedFile(file);
        if (fileInputRef.current) fileInputRef.current.value = '';
      };
      probe.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        if (selectionRef.current !== token) return;
        setMediaProblem('This photo cannot be read. Choose another image.');
        setSelectedFile(null);
      };
      probe.src = objectUrl;
      return;
    }

    // Check the real codecs, then test whether this browser can decode the
    // video. Supported videos preview directly; unsupported ones are converted
    // to MP4 (H.264/AAC) on the server first. Long videos open in the trimmer.
    setProbing(true);
    if (fileInputRef.current) fileInputRef.current.value = '';
    void assessVideoFile(file)
      .then((assessment) => {
        if (selectionRef.current !== token) return;
        setProbing(false);
        if (assessment.playable) {
          applyPlayableVideo(file, assessment.duration);
          return;
        }
        if (!assessment.canConvert) {
          setSelectedFile(null);
          setFailedVideo(null);
          setMediaProblem(
            assessment.message ?? 'This video could not be read. Choose another video.',
          );
          return;
        }
        void startConversion(file, token);
      })
      .catch(() => {
        if (selectionRef.current !== token) return;
        setProbing(false);
        setSelectedFile(null);
        setFailedVideo(file);
        setMediaProblem('The video could not be checked. Press Try conversion again or choose another video.');
      });
  }

  function openTrimmer() {
    if (busy || mode !== 'video' || probing) return;
    const source = originalVideo ?? selectedFile;
    const duration = originalDuration ?? videoDuration;
    if (!source || duration === null || !Number.isFinite(duration) || duration <= 0) return;
    setError(null);
    setMediaProblem(null);
    setTrimSource({ file: source, duration });
  }

  async function processTrim(
    start: number,
    end: number,
    options: {
      signal: AbortSignal;
      onPhase: (phase: 'preparing' | 'processing' | 'finalizing', progress: number) => void;
    },
  ): Promise<TrimmedVideoResult> {
    if (!user?.id) {
      throw new statusService.ServerVideoError('auth', 'Your session has ended. Log in and try again.');
    }
    const source = trimSource?.file ?? originalVideo ?? selectedFile;
    if (!source) {
      throw new statusService.ServerVideoError('failed', 'The video is no longer selected. Choose it again.');
    }
    let sourcePath = sourcePathByFileRef.current.get(source) ?? null;
    if (!sourcePath) {
      // Upload the playable source once; later trims reuse the stored object.
      options.onPhase('preparing', 0);
      sourcePath = statusService.buildStatusMediaPath(user.id, source);
      draftPathsRef.current.add(sourcePath);
      await statusService.uploadStatusMedia(
        sourcePath,
        source,
        (percent) => options.onPhase('preparing', (percent / 100) * 0.4),
        options.signal,
      );
      sourcePathByFileRef.current.set(source, sourcePath);
    }
    options.onPhase('processing', 0.4);
    const job = await statusService.createStatusVideoJob(
      {
        kind: 'trim',
        sourcePath,
        sourceMimeType: source.type,
        trimStart: start,
        trimEnd: end,
        deleteSourceAfter: false,
      },
      options.signal,
    );
    const done = await statusService.waitForVideoJob(job.id, {
      signal: options.signal,
      onUpdate: (update) => {
        options.onPhase('processing', 0.4 + (Math.max(0, Math.min(100, update.progress)) / 100) * 0.45);
      },
    });
    const result = done.result;
    if (!result) {
      throw new statusService.ServerVideoError('failed', 'The trimmed video is missing. Press Try again.');
    }
    options.onPhase('finalizing', 0.9);
    const file = await statusService.fetchVideoJobResult(done, options.signal);
    draftPathsRef.current.add(result.path);
    sourcePathByFileRef.current.set(file, result.path);
    options.onPhase('finalizing', 1);
    return {
      file,
      duration: result.durationSeconds,
      mimeType: result.mimeType,
      width: result.width ?? 0,
      height: result.height ?? 0,
      stored: { path: result.path, mimeType: result.mimeType, sizeBytes: result.sizeBytes },
    };
  }

  function handleTrimApply(result: TrimmedVideoResult) {
    selectionRef.current += 1;
    setSelectedFile(result.file);
    setVideoDuration(result.duration);
    setIsTrimmed(true);
    setTrimSource(null);
    setMediaProblem(null);
    setError(null);
    if (result.stored) {
      // The trimmed MP4 is already in storage; publish uses this object.
      setUploadedMedia({
        path: result.stored.path,
        mimeType: result.stored.mimeType,
        sizeBytes: result.stored.sizeBytes,
        durationSeconds: result.duration,
      });
    } else {
      // Browser-encoded fallback result still needs a normal upload.
      setUploadedMedia(null);
    }
  }

  function handleTrimCancel() {
    setTrimSource(null);
    // A long video that was never trimmed cannot be published. Keep the
    // original video so the user can trim it again without choosing it again.
    if (!selectedFile) {
      const hadLongVideo =
        originalVideo !== null &&
        (originalDuration ?? videoDuration ?? 0) > STATUS_VIDEO_MAX_DURATION_SECONDS;
      setIsTrimmed(false);
      if (hadLongVideo) {
        setMediaProblem('Video trimming was cancelled. Trim the video to 60 seconds or less to publish.');
      }
    }
  }

  function insertEmoji(emoji: string) {
    const target = mode === 'text' ? textareaRef.current : null;
    const current = mode === 'text' ? text : caption;
    const max = mode === 'text' ? STATUS_TEXT_MAX_LENGTH : STATUS_CAPTION_MAX_LENGTH;
    if (!target) {
      if (mode === 'text') setText((current + emoji).slice(0, max));
      else setCaption((current + emoji).slice(0, max));
      return;
    }
    const start = target.selectionStart ?? current.length;
    const end = target.selectionEnd ?? start;
    const next = `${current.slice(0, start)}${emoji}${current.slice(end)}`.slice(0, max);
    if (mode === 'text') setText(next);
    else setCaption(next);
    window.requestAnimationFrame(() => {
      target.focus();
      const position = Math.min(start + emoji.length, next.length);
      target.setSelectionRange(position, position);
    });
  }

  function validate(): string | null {
    if (mode === 'text') {
      const trimmed = text.trim();
      if (!trimmed) return 'Write something before you publish.';
      if (trimmed.length > STATUS_TEXT_MAX_LENGTH) {
        return `A text status can hold at most ${STATUS_TEXT_MAX_LENGTH} characters.`;
      }
      return null;
    }
    if (!selectedFile && !uploaded) return mode === 'photo' ? 'Choose a photo first.' : 'Choose a video first.';
    if (mediaProblem) return mediaProblem;
    if (mode === 'video' && !uploaded) {
      if (converting) return 'Wait while the video is converted.';
      if (probing) return 'Wait while the video is checked.';
      if (trimSource) return 'Apply or cancel the video trim first.';
      if (videoDuration === null || !Number.isFinite(videoDuration) || videoDuration <= 0) {
        return 'The video duration could not be checked. Wait for the preview to load.';
      }
      if (videoDuration > STATUS_VIDEO_MAX_DURATION_SECONDS) {
        return 'Trim this video to 60 seconds or less before you publish.';
      }
    }
    return null;
  }

  async function publish() {
    if (publishingRef.current || busy || trimSource) return;
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    if (!user?.id) {
      setError('Your session has ended. Log in and try again.');
      return;
    }

    publishingRef.current = true;
    setError(null);
    // One operation id for this publish attempt and every retry of it. The
    // backend returns the existing status when the same key arrives twice.
    const publishKey = publishKeyRef.current ?? crypto.randomUUID();
    publishKeyRef.current = publishKey;
    let media = uploadedRef.current;
    let publishedPath: string | null = media?.path ?? null;
    let stage: 'uploading' | 'publishing' = 'publishing';

    try {
      if (mode !== 'text' && selectedFile && !media) {
        const path = statusService.buildStatusMediaPath(user.id, selectedFile);
        draftPathsRef.current.add(path);
        publishedPath = path;
        stage = 'uploading';
        setPhase('uploading');
        setUploadProgress(0);
        await statusService.uploadStatusMedia(path, selectedFile, setUploadProgress);
        media = {
          path,
          mimeType: selectedFile.type,
          sizeBytes: selectedFile.size,
          ...(mode === 'video' && videoDuration !== null ? { durationSeconds: videoDuration } : {}),
        };
        setUploadedMedia(media);
      } else if (media) {
        stage = 'publishing';
      }

      stage = 'publishing';
      setPhase('publishing');
      let payload: CreateStatusInput;
      if (mode === 'text') {
        payload = {
          statusType: 'TEXT',
          content: text.trim(),
          backgroundStyle,
          textStyle: { textColor, fontStyle, textAlign },
          publishKey,
        };
      } else {
        if (!media) throw new Error('Choose a photo or video first.');
        payload = {
          statusType: mode === 'photo' ? 'PHOTO' : 'VIDEO',
          mediaStoragePath: media.path,
          mediaMimeType: media.mimeType,
          mediaSizeBytes: media.sizeBytes,
          ...(media.durationSeconds !== undefined
            ? { mediaDurationSeconds: media.durationSeconds }
            : {}),
          ...(caption.trim() ? { caption: caption.trim() } : {}),
          publishKey,
        };
      }

      const item = await statusService.createStatus(payload);
      publishedRef.current = true;
      uploadedRef.current = null;
      // Remove draft objects that are not part of the published status.
      const stale = [...draftPathsRef.current].filter((path) => path !== publishedPath);
      draftPathsRef.current.clear();
      sourcePathByFileRef.current = new WeakMap();
      for (const path of stale) void statusService.deleteOrphanStatusMedia(path);
      onPublished(item);
    } catch (caught) {
      const timedOut = caught instanceof ApiError && caught.code === 'TIMEOUT';
      let message: string;
      if (timedOut && stage === 'publishing') {
        message =
          'The server is still processing your status. Press Try again to confirm it. A retry will not create a duplicate status.';
      } else if (timedOut) {
        message =
          'The upload check took too long. Press Try again. It will reuse the same publishing operation and will not create a duplicate status.';
      } else if (caught instanceof Error && caught.message) {
        message = caught.message;
      } else {
        message =
          stage === 'uploading'
            ? 'The upload failed. Press Try again to upload the same file.'
            : 'The status was not published. Check your connection and try again.';
      }
      setError(message);
      setPhase(null);
      publishingRef.current = false;
    }
  }

  const meta = MODE_META[mode];
  const ModeIcon = meta.icon;
  const previewText = text.trim() || 'Your text status preview appears here.';
  const previewCaption = caption.trim();

  return (
    <div
      className="st-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !publishingRef.current) onClose();
      }}
    >
      <section
        className={`st-composer st-composer--${mode}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="st-composer-title"
      >
        <header className="st-composer-head">
          <div className="st-composer-title">
            <span className={`st-composer-title-icon st-composer-title-icon-${mode}`}>
              <ModeIcon size={19} aria-hidden="true" />
            </span>
            <div>
              <h2 id="st-composer-title">
                {trimSource ? 'Trim video' : preview ? 'Preview status' : meta.title}
              </h2>
              <p>Visible to your chosen audience for 24 hours.</p>
            </div>
          </div>
          <button
            type="button"
            className="msg-icon-btn"
            aria-label="Close status editor"
            onClick={onClose}
            disabled={busy}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div className="st-composer-tabs" role="tablist" aria-label="Status type">
          {(Object.keys(MODE_META) as StatusComposerMode[]).map((key) => {
            const Icon = MODE_META[key].icon;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={mode === key}
                className={`st-composer-tab${mode === key ? ' is-active' : ''}`}
                disabled={busy || Boolean(trimSource)}
                onClick={() => changeMode(key)}
              >
                <Icon size={16} aria-hidden="true" />
                {key === 'text' ? 'Text' : key === 'photo' ? 'Photo' : 'Video'}
              </button>
            );
          })}
        </div>

        <div className={`st-composer-body${trimSource ? ' st-composer-body--trim' : ''}`}>
          {trimSource && mode === 'video' ? (
            <VideoTrimmer
              key={`${trimSource.file.name}-${trimSource.file.lastModified}`}
              file={trimSource.file}
              duration={trimSource.duration}
              onCancel={handleTrimCancel}
              onApply={handleTrimApply}
              processTrim={processTrim}
            />
          ) : (
          <>
          {error ? <Alert variant="error">{error}</Alert> : null}

          {mode === 'text' ? (
            preview ? (
              <div className="st-text-preview-wrap">
                <div
                  className={`st-text-card ${textBackgroundClass(backgroundStyle)} ${textColorClass(textColor)} ${fontStyleClass(fontStyle)} ${alignClass(textAlign)}`}
                >
                  <p>{previewText}</p>
                  <span className="st-text-card-brand">Diaspora KE</span>
                </div>
                <p className="st-preview-note">
                  This is how members will see your text status.
                </p>
              </div>
            ) : (
              <>
                <div
                  className={`st-text-editor-preview ${textBackgroundClass(backgroundStyle)} ${textColorClass(textColor)} ${fontStyleClass(fontStyle)} ${alignClass(textAlign)}`}
                >
                  <textarea
                    ref={textareaRef}
                    className="st-text-input"
                    rows={5}
                    maxLength={STATUS_TEXT_MAX_LENGTH}
                    value={text}
                    onChange={(event) => {
                      setText(event.target.value);
                      setError(null);
                    }}
                    placeholder="What do you want to share?"
                    aria-label="Status text"
                    disabled={busy}
                    autoFocus
                  />
                  <span className="st-text-editor-brand">Diaspora KE</span>
                </div>
                <div className="st-text-counter">
                  <span>{text.length} / {STATUS_TEXT_MAX_LENGTH}</span>
                  <span className="st-required-note">Character limit is enforced on the server too.</span>
                </div>

                <div className="st-option-group">
                  <span className="st-option-label">Background</span>
                  <div className="st-swatches" role="group" aria-label="Background colour">
                    {TEXT_BACKGROUNDS.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`st-swatch ${item.className}${backgroundStyle === item.id ? ' is-selected' : ''}`}
                        aria-label={`${item.label} background`}
                        aria-pressed={backgroundStyle === item.id}
                        title={item.label}
                        onClick={() => setBackgroundStyle(item.id)}
                      />
                    ))}
                  </div>
                </div>

                <div className="st-option-row">
                  <div className="st-option-group">
                    <span className="st-option-label">Text colour</span>
                    <div className="st-swatches" role="group" aria-label="Text colour">
                      {TEXT_COLORS.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className={`st-text-swatch ${item.className}${textColor === item.id ? ' is-selected' : ''}`}
                          aria-label={`${item.label} text`}
                          aria-pressed={textColor === item.id}
                          title={item.label}
                          onClick={() => setTextColor(item.id)}
                        >
                          Aa
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="st-option-group">
                    <span className="st-option-label">Font style</span>
                    <div className="st-segmented" role="group" aria-label="Font style">
                      {FONT_STYLES.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className={`${item.className}${fontStyle === item.id ? ' is-selected' : ''}`}
                          aria-pressed={fontStyle === item.id}
                          onClick={() => setFontStyle(item.id)}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="st-option-row">
                  <div className="st-option-group">
                    <span className="st-option-label">Alignment</span>
                    <div className="st-segmented st-segmented-icon" role="group" aria-label="Text alignment">
                      {ALIGNMENTS.map((item) => {
                        const Icon =
                          item.id === 'left' ? AlignLeft : item.id === 'right' ? AlignRight : AlignCenter;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            aria-label={item.label}
                            title={item.label}
                            aria-pressed={textAlign === item.id}
                            className={textAlign === item.id ? 'is-selected' : ''}
                            onClick={() => setTextAlign(item.id)}
                          >
                            <Icon size={17} aria-hidden="true" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="st-option-group st-emoji-option">
                    <span className="st-option-label">Emoji</span>
                    <div className="st-emoji-anchor">
                      <button
                        ref={emojiButtonRef}
                        type="button"
                        className="btn btn-secondary st-emoji-btn"
                        aria-label="Add an emoji"
                        aria-expanded={emojiOpen}
                        onClick={() => setEmojiOpen((current) => !current)}
                      >
                        <Smile size={17} aria-hidden="true" />
                        Add emoji
                      </button>
                      {emojiOpen ? (
                        <EmojiPicker
                          anchorRef={emojiButtonRef}
                          onClose={() => setEmojiOpen(false)}
                          onPick={(emoji) => {
                            insertEmoji(emoji);
                            setEmojiOpen(false);
                          }}
                        />
                      ) : null}
                    </div>
                  </div>
                </div>
              </>
            )
          ) : (
            <>
              <div className="st-media-stage">
                {probing ? (
                  <div className="st-dropzone st-dropzone--busy" role="status" aria-live="polite">
                    <span className="spinner st-spinner-dark" aria-hidden="true" />
                    <strong>Checking video…</strong>
                    <span>Checking the codec and whether this browser can play it.</span>
                  </div>
                ) : converting ? (
                  <div className="st-dropzone st-dropzone--busy st-convert" role="status" aria-live="polite">
                    <span className="spinner st-spinner-dark" aria-hidden="true" />
                    <strong>
                      {converting.stage === 'uploading'
                        ? `Sending video for conversion… ${converting.percent}%`
                        : converting.stage === 'downloading'
                          ? `Loading converted video… ${converting.percent}%`
                          : 'Converting video to MP4 (H.264)…'}
                    </strong>
                    <span>
                      This video format is not supported by this browser. It is being converted to a
                      compatible MP4. The original file is not changed.
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary st-convert-cancel"
                      onClick={cancelConversion}
                    >
                      Cancel conversion
                    </button>
                  </div>
                ) : selectedFile && previewUrl ? (
                  mode === 'photo' ? (
                    <img
                      className="st-photo-preview"
                      src={previewUrl}
                      alt="Selected status photo preview"
                    />
                  ) : (
                    <video
                      className="st-video-preview"
                      src={previewUrl}
                      controls
                      playsInline
                      preload="metadata"
                      onLoadedMetadata={(event) => {
                        const duration = event.currentTarget.duration;
                        if (Number.isFinite(duration) && duration > 0) {
                          setVideoDuration(duration);
                          if (duration > STATUS_VIDEO_MAX_DURATION_SECONDS + 0.75) {
                            setMediaProblem(
                              'This video is longer than 60 seconds. Trim it to 60 seconds or less before publishing.',
                            );
                          }
                        }
                      }}
                      onError={() =>
                        setMediaProblem(
                          'This video could not be decoded in your browser. Remove it and choose another video.',
                        )
                      }
                    />
                  )
                ) : (
                  <button
                    type="button"
                    className="st-dropzone"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={busy}
                  >
                    {mode === 'photo' ? (
                      <ImageIcon size={34} aria-hidden="true" />
                    ) : (
                      <FileVideo size={34} aria-hidden="true" />
                    )}
                    <strong>{mode === 'photo' ? 'Choose a photo' : 'Choose a video'}</strong>
                    <span>
                      {mode === 'photo'
                        ? 'JPEG, PNG or WebP · up to 10 MB'
                        : 'MP4, WebM, MOV and other videos · up to 50 MB · unsupported formats are converted for playback · longer videos can be trimmed to 60 seconds'}
                    </span>
                  </button>
                )}
                <input
                  ref={fileInputRef}
                  className="sr-only"
                  type="file"
                  accept={
                    mode === 'photo'
                      ? STATUS_IMAGE_MIME.join(',')
                      : 'video/*,.mkv,.avi,.m4v,.mov,.3gp,.mpg,.mpeg,.wmv,.flv,.ts'
                  }
                  disabled={busy}
                  onChange={(event) => chooseFile(event.currentTarget.files?.[0])}
                />
              </div>

              {mediaProblem ? <Alert variant="error">{mediaProblem}</Alert> : null}

              {mode === 'video' && failedVideo && !converting && !probing ? (
                <div className="st-convert-retry">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={busy}
                    onClick={retryConversion}
                  >
                    <RefreshCw size={15} aria-hidden="true" />
                    Try conversion again
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={busy}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Choose another video
                  </button>
                </div>
              ) : null}

              {!selectedFile &&
              !probing &&
              !converting &&
              mode === 'video' &&
              originalVideo &&
              originalDuration !== null &&
              originalDuration > STATUS_VIDEO_MAX_DURATION_SECONDS ? (
                <div className="st-file-row">
                  <div className="st-file-meta">
                    <strong>{originalVideo.name}</strong>
                    <span>
                      {formatFileSize(originalVideo.size)} · {originalDuration.toFixed(1)} seconds
                      {wasConverted ? ' · Converted to MP4' : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary st-file-btn"
                    disabled={busy || probing}
                    onClick={openTrimmer}
                  >
                    <Scissors size={15} aria-hidden="true" />
                    Trim video
                  </button>
                </div>
              ) : null}

              {selectedFile ? (
                <div className="st-file-row">
                  <div className="st-file-meta">
                    <strong>{selectedFile.name}</strong>
                    <span>
                      {formatFileSize(selectedFile.size)}
                      {mode === 'video' && videoDuration !== null
                        ? ` · ${videoDuration.toFixed(1)} seconds`
                        : ''}
                      {mode === 'video' && isTrimmed
                        ? ' · Trimmed'
                        : mode === 'video' && wasConverted
                          ? ' · Converted to MP4'
                          : ''}
                    </span>
                  </div>
                  {mode === 'video' ? (
                    <button
                      type="button"
                      className="btn btn-secondary st-file-btn"
                      disabled={busy || probing}
                      onClick={openTrimmer}
                    >
                      <Scissors size={15} aria-hidden="true" />
                      {isTrimmed ? 'Edit trim' : 'Trim video'}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-secondary st-file-btn"
                    disabled={busy}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <RefreshCw size={15} aria-hidden="true" />
                    Replace
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary st-file-btn st-file-remove"
                    disabled={busy}
                    onClick={clearMedia}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                    Remove
                  </button>
                </div>
              ) : null}

              <div className="st-caption-field">
                <label htmlFor="st-caption">Caption (optional)</label>
                <div className="st-caption-wrap">
                  <textarea
                    id="st-caption"
                    rows={2}
                    maxLength={STATUS_CAPTION_MAX_LENGTH}
                    value={caption}
                    disabled={busy}
                    onChange={(event) => setCaption(event.target.value)}
                    placeholder="Add a caption"
                  />
                  <span>{caption.length} / {STATUS_CAPTION_MAX_LENGTH}</span>
                </div>
              </div>

              {selectedFile && previewUrl && (preview || previewCaption) ? (
                <div className="st-media-caption-preview">
                  <ProfileAvatar url={avatarUrl} name={displayName} size="sm" />
                  <p>
                    <strong>{displayName}</strong>
                    {previewCaption || 'Add a caption to tell people about this moment.'}
                  </p>
                </div>
              ) : null}

              <p className="st-storage-note">
                Media uploads to private Diaspora KE storage. Only members allowed by your status
                privacy can receive a short-lived viewing link.
              </p>
            </>
          )}

          {phase ? (
            <div className="st-progress" role="status" aria-live="polite">
              <div className="st-progress-label">
                <Upload size={15} aria-hidden="true" />
                <span>
                  {phase === 'uploading'
                    ? `Uploading ${uploadProgress}%`
                    : 'Confirming and publishing your status…'}
                </span>
              </div>
              <div className="st-progress-track" aria-hidden="true">
                <span
                  className="st-progress-fill"
                  style={{ width: `${phase === 'uploading' ? uploadProgress : 100}%` }}
                />
              </div>
            </div>
          ) : null}
          </>
          )}
        </div>

        {trimSource ? null : (
        <footer className="st-composer-foot">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>
          <div className="st-composer-foot-right">
            {mode === 'text' ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setPreview((current) => !current);
                  setEmojiOpen(false);
                }}
                disabled={busy || !text.trim()}
              >
                {preview ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                {preview ? 'Edit status' : 'Preview'}
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-primary st-publish-btn"
              onClick={() => void publish()}
              disabled={
                busy ||
                probing ||
                Boolean(trimSource) ||
                (mode === 'text'
                  ? !text.trim()
                  : !selectedFile && !uploaded) ||
                Boolean(mediaProblem && !uploaded)
              }
            >
              {busy ? <span className="spinner" aria-hidden="true" /> : <Upload size={16} aria-hidden="true" />}
              {phase === 'uploading'
                ? 'Uploading…'
                : phase === 'publishing'
                  ? 'Publishing…'
                  : error
                    ? 'Try again'
                    : 'Publish'}
            </button>
          </div>
        </footer>
        )}
      </section>
    </div>
  );
}
