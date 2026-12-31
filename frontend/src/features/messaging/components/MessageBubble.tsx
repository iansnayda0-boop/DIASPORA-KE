import { useRef, useState, type ReactNode } from 'react';
import {
  Check,
  CheckCheck,
  Download,
  FileText,
  Flag,
  Pencil,
  Reply,
  Smile,
  Trash2,
} from 'lucide-react';
import type { MessageView } from '../types';
import { escapeRegExp, formatFileSize, formatMessageTime } from '../utils/format';
import EmojiPicker from './EmojiPicker';

interface Props {
  message: MessageView;
  parentMessage?: MessageView | null;
  searchTerm?: string;
  onReply: (message: MessageView) => void;
  onEdit: (message: MessageView) => void;
  onRemove: (message: MessageView) => void;
  onReport: (message: MessageView) => void;
  onReact: (message: MessageView, emoji: string) => void;
}

function highlight(text: string, term: string | undefined): ReactNode {
  const needle = term?.trim();
  if (!needle) return text;
  const regex = new RegExp(`(${escapeRegExp(needle)})`, 'ig');
  const parts = text.split(regex);
  return parts.map((part, index) =>
    part.toLowerCase() === needle.toLowerCase() ? (
      <mark key={index} className="msg-search-hit">
        {part}
      </mark>
    ) : (
      <span key={index}>{part}</span>
    ),
  );
}

export default function MessageBubble({
  message,
  parentMessage,
  searchTerm,
  onReply,
  onEdit,
  onRemove,
  onReport,
  onReact,
}: Props) {
  const [reactionOpen, setReactionOpen] = useState(false);
  const reactionButtonRef = useRef<HTMLButtonElement>(null);
  const reactionEmoji = ['👍', '❤️', '😂', '😮', '😢', '🙏', '😠'];
  const reactions = message.reactions ?? [];
  const attachments = message.attachments ?? [];

  const replyPreview = parentMessage
    ? parentMessage.isDeleted
      ? 'Message removed'
      : parentMessage.content?.trim() || ((parentMessage.attachments ?? []).length ? 'Attachment' : 'Message')
    : message.replyToMessageId
      ? 'Message unavailable'
      : null;

  return (
    <article
      className={`msg-bubble ${message.isMine ? 'msg-bubble-mine' : 'msg-bubble-theirs'}${
        message.isDeleted ? ' msg-bubble-deleted' : ''
      }`}
    >
      {message.isDeleted ? (
        <p className="msg-deleted">This message was removed.</p>
      ) : (
        <>
          {replyPreview ? (
            <div className="msg-reply-quote">
              <span className="msg-reply-label">Replying to a message</span>
              <span className="msg-reply-text">{replyPreview}</span>
            </div>
          ) : null}

          {message.content ? (
            <p className="msg-bubble-text">{highlight(message.content, searchTerm)}</p>
          ) : null}

          {attachments.length > 0 ? (
            <div className="msg-attachments">
              {attachments.map((attachment) => {
                const isImage = attachment.mimeType.startsWith('image/');
                if (isImage && attachment.url) {
                  return (
                    <a
                      key={attachment.id}
                      href={attachment.url}
                      target="_blank"
                      rel="noreferrer"
                      className="msg-image-link"
                    >
                      <img
                        className="msg-image-attachment"
                        src={attachment.url}
                        alt={`Attachment: ${attachment.originalFilename}`}
                        loading="lazy"
                      />
                    </a>
                  );
                }
                if (attachment.url) {
                  return (
                    <a
                      key={attachment.id}
                      href={attachment.url}
                      target="_blank"
                      rel="noreferrer"
                      className="msg-file-attachment"
                    >
                      <FileText size={18} aria-hidden="true" />
                      <span className="msg-file-meta">
                        <span className="msg-file-name">{attachment.originalFilename}</span>
                        <span className="msg-file-size">{formatFileSize(attachment.fileSize)}</span>
                      </span>
                      <Download size={16} aria-hidden="true" />
                    </a>
                  );
                }
                return (
                  <span key={attachment.id} className="msg-file-attachment is-unavailable">
                    <FileText size={18} aria-hidden="true" />
                    <span className="msg-file-meta">
                      <span className="msg-file-name">{attachment.originalFilename}</span>
                      <span className="msg-file-size">Unavailable · {formatFileSize(attachment.fileSize)}</span>
                    </span>
                  </span>
                );
              })}
            </div>
          ) : null}
        </>
      )}

      <div className="msg-bubble-footer">
        {reactions.length > 0 ? (
          <div className="msg-reactions" aria-label="Message reactions">
            {reactions.map((reaction) => (
              <button
                key={reaction.emoji}
                type="button"
                className={`msg-reaction-chip${reaction.mine ? ' is-mine' : ''}`}
                aria-label={`${reaction.emoji} ${reaction.count}${reaction.mine ? ', including you' : ''}`}
                aria-pressed={reaction.mine}
                onClick={() => onReact(message, reaction.emoji)}
              >
                <span aria-hidden="true">{reaction.emoji}</span>
                <span>{reaction.count}</span>
              </button>
            ))}
          </div>
        ) : null}

        <div className="msg-bubble-meta">
          <span>{formatMessageTime(message.createdAt)}</span>
          {message.editedAt && !message.isDeleted ? <span>Edited</span> : null}
          {!message.isDeleted && message.isMine ? (
            message.isRead ? (
              <CheckCheck size={15} className="msg-read-tick" aria-label="Read" />
            ) : (
              <Check size={15} className="msg-sent-tick" aria-label="Sent" />
            )
          ) : null}
        </div>

        {!message.isDeleted ? (
          <div className="msg-bubble-tools">
            <button
              ref={reactionButtonRef}
              type="button"
              className="msg-bubble-tool"
              aria-label="React to this message"
              aria-expanded={reactionOpen}
              onClick={() => setReactionOpen((current) => !current)}
            >
              <Smile size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="msg-bubble-tool"
              aria-label="Reply to this message"
              onClick={() => onReply(message)}
            >
              <Reply size={15} aria-hidden="true" />
            </button>
            {message.isMine ? (
              <>
                {message.content ? (
                  <button
                    type="button"
                    className="msg-bubble-tool"
                    aria-label="Edit this message"
                    onClick={() => onEdit(message)}
                  >
                    <Pencil size={15} aria-hidden="true" />
                  </button>
                ) : null}
                <button
                  type="button"
                  className="msg-bubble-tool"
                  aria-label="Remove this message"
                  onClick={() => onRemove(message)}
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </>
            ) : (
              <button
                type="button"
                className="msg-bubble-tool"
                aria-label="Report this message"
                onClick={() => onReport(message)}
              >
                <Flag size={15} aria-hidden="true" />
              </button>
            )}

            {reactionOpen ? (
              <EmojiPicker
                compact
                anchorRef={reactionButtonRef}
                onClose={() => setReactionOpen(false)}
                onPick={(emoji) => {
                  if (reactionEmoji.includes(emoji)) {
                    onReact(message, emoji);
                  }
                  setReactionOpen(false);
                }}
              />
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}
