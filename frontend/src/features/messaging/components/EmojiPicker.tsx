import { useEffect, useRef, type RefObject } from 'react';

const COMPOSER_EMOJI = [
  '😀', '😂', '😊', '😍', '😘', '😎', '🤔', '😅',
  '😢', '😭', '😡', '👍', '👏', '🙏', '❤️', '🔥',
  '🎉', '✅', '👋', '💪', '🙌', '😉', '😁', '🤗',
  '😴', '🤝', '✨', '💯', '🌍', '☕', '🙂', '😄',
];

const REACTION_EMOJI = ['👍', '❤️', '😂', '😮', '😢', '🙏', '😠'];

interface Props {
  onPick: (emoji: string) => void;
  onClose: () => void;
  anchorRef?: RefObject<HTMLElement | null>;
  compact?: boolean;
}

export default function EmojiPicker({ onPick, onClose, anchorRef, compact = false }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (ref.current?.contains(target)) return;
      if (anchorRef?.current?.contains(target)) return;
      onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [anchorRef, onClose]);

  return (
    <div
      ref={ref}
      className={`msg-emoji-popover${compact ? ' msg-emoji-popover-compact' : ''}`}
      role="dialog"
      aria-label="Choose an emoji"
    >
      {(compact ? REACTION_EMOJI : COMPOSER_EMOJI).map((emoji) => (
        <button
          key={emoji}
          type="button"
          className="msg-emoji-btn"
          aria-label={`Insert ${emoji}`}
          onClick={() => onPick(emoji)}
        >
          {emoji}
        </button>
      ))}
    </div>
  );
}
