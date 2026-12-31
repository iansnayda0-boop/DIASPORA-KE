import { useEffect, useRef, useState } from 'react';
import { Paperclip, Send, Smile, X } from 'lucide-react';
import type { MessageView } from '../types';
import { ATTACHMENT_ALLOWED_MIME, MESSAGE_MAX_LENGTH } from '../types';
import { formatFileSize } from '../utils/format';
import EmojiPicker from './EmojiPicker';

interface Props {
  draft: string;
  onDraftChange: (value: string) => void;
  onSubmit: () => void;
  sending: boolean;
  canSend: boolean;
  canAttach: boolean;
  replyTo: MessageView | null;
  onCancelReply: () => void;
  editingMessage: MessageView | null;
  onCancelEdit: () => void;
  selectedFile: File | null;
  filePreviewUrl: string | null;
  onSelectFile: (file: File | undefined) => void;
  onClearFile: () => void;
}

export default function MessageComposer({
  draft,
  onDraftChange,
  onSubmit,
  sending,
  canSend,
  canAttach,
  replyTo,
  onCancelReply,
  editingMessage,
  onCancelEdit,
  selectedFile,
  filePreviewUrl,
  onSelectFile,
  onClearFile,
}: Props) {
  const [emojiOpen, setEmojiOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const emojiButtonRef = useRef<HTMLButtonElement>(null);

  // Grow with the message up to a fixed maximum.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [draft]);

  const disabled = !canSend || sending || Boolean(editingMessage && selectedFile);
  const canSubmit =
    canSend &&
    !sending &&
    (Boolean(draft.trim()) || Boolean(selectedFile)) &&
    !(editingMessage && !draft.trim());

  function insertEmoji(emoji: string) {
    const el = textareaRef.current;
    if (!el) {
      onDraftChange(draft + emoji);
      return;
    }
    const start = el.selectionStart ?? draft.length;
    const end = el.selectionEnd ?? start;
    const next = `${draft.slice(0, start)}${emoji}${draft.slice(end)}`.slice(0, MESSAGE_MAX_LENGTH);
    onDraftChange(next);
    window.requestAnimationFrame(() => {
      el.focus();
      const position = Math.min(start + emoji.length, next.length);
      el.setSelectionRange(position, position);
    });
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (canSubmit) onSubmit();
    }
  }

  return (
    <form
      className="msg-composer"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSubmit) onSubmit();
      }}
    >
      {replyTo ? (
        <div className="msg-composer-banner">
          <span>
            <strong>Replying to</strong>{' '}
            {replyTo.content?.trim() || 'attachment'}
          </span>
          <button type="button" className="msg-banner-close" onClick={onCancelReply} aria-label="Cancel reply">
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {editingMessage ? (
        <div className="msg-composer-banner">
          <span>
            <strong>Editing your message</strong>
          </span>
          <button type="button" className="msg-banner-close" onClick={onCancelEdit} aria-label="Cancel edit">
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {selectedFile ? (
        <div className="msg-composer-banner">
          <span className="msg-selected-file">
            {filePreviewUrl ? (
              <img className="msg-file-preview" src={filePreviewUrl} alt="Selected attachment preview" />
            ) : null}
            <span>
              <strong>{selectedFile.name}</strong>
              <small>{formatFileSize(selectedFile.size)}</small>
            </span>
          </span>
          <button
            type="button"
            className="msg-banner-close"
            onClick={onClearFile}
            aria-label="Remove selected attachment"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <div className="msg-composer-row">
        <div className="msg-composer-tools">
          <label
            className={`msg-icon-btn${!canSend || !canAttach || sending || editingMessage ? ' is-disabled' : ''}`}
            title={canAttach ? 'Attach a file' : 'The recipient does not accept attachments'}
          >
            <Paperclip size={19} aria-hidden="true" />
            <span className="sr-only">Attach a file</span>
            <input
              className="sr-only"
              type="file"
              accept={ATTACHMENT_ALLOWED_MIME.join(',')}
              disabled={!canSend || !canAttach || sending || Boolean(editingMessage)}
              onChange={(event) => {
                onSelectFile(event.currentTarget.files?.[0]);
                event.currentTarget.value = '';
              }}
            />
          </label>
          <button
            ref={emojiButtonRef}
            type="button"
            className="msg-icon-btn"
            aria-label="Choose an emoji"
            aria-expanded={emojiOpen}
            disabled={!canSend || sending}
            onClick={() => setEmojiOpen((current) => !current)}
          >
            <Smile size={19} aria-hidden="true" />
          </button>
          {emojiOpen ? (
            <EmojiPicker
              anchorRef={emojiButtonRef}
              onClose={() => setEmojiOpen(false)}
              onPick={(emoji) => insertEmoji(emoji)}
            />
          ) : null}
        </div>

        <label className="sr-only" htmlFor="msg-composer-input">
          Message
        </label>
        <textarea
          ref={textareaRef}
          id="msg-composer-input"
          className="msg-composer-input"
          rows={1}
          maxLength={MESSAGE_MAX_LENGTH}
          value={draft}
          disabled={disabled}
          onChange={(event) => onDraftChange(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={canSend ? 'Write a message' : 'Sending is not available'}
        />

        <button
          type="submit"
          className="msg-send-btn"
          disabled={!canSubmit}
          aria-label={editingMessage ? 'Save edited message' : 'Send message'}
          title={editingMessage ? 'Save edited message' : 'Send message'}
          aria-busy={sending || undefined}
        >
          <Send size={18} aria-hidden="true" />
        </button>
      </div>

      {sending ? (
        <p className="msg-sending-status" role="status">
          {selectedFile ? 'Uploading attachment…' : editingMessage ? 'Saving…' : 'Sending…'}
        </p>
      ) : null}
    </form>
  );
}
