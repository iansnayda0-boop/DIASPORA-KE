import { CircleDot, FileVideo, Image as ImageIcon, LockKeyhole, Plus, Type } from 'lucide-react';
import type { StatusComposerMode, StatusGroup, StatusItem, StatusVisibility } from '../types';
import { VISIBILITY_LABELS } from '../utils/statusUtils';

interface Props {
  displayName: string;
  myStatuses: StatusItem[];
  groups: StatusGroup[];
  visibility: StatusVisibility | null;
  onCreate: (mode: StatusComposerMode) => void;
  onOpenMyStatus: () => void;
  onOpenPrivacy: () => void;
  onOpenRecent: (ownerId: string) => void;
}

export default function StatusWelcome({
  displayName,
  myStatuses,
  groups,
  visibility,
  onCreate,
  onOpenMyStatus,
  onOpenPrivacy,
  onOpenRecent,
}: Props) {
  return (
    <div className="status-welcome-wrap">
      <section className="status-welcome" aria-labelledby="status-welcome-heading">
        <div className="status-welcome-art" aria-hidden="true">
          <span className="status-art-ring status-art-ring-outer" />
          <span className="status-art-ring status-art-ring-inner" />
          <span className="status-art-core">
            <CircleDot size={42} strokeWidth={1.6} />
          </span>
        </div>
        <p className="status-welcome-eyebrow">Diaspora KE Status</p>
        <h2 id="status-welcome-heading">Share a moment with your community</h2>
        <p className="status-welcome-text">
          Hi {displayName}. Post a text, photo or video update. Your status stays visible for 24
          hours, then it expires automatically.
        </p>

        <div className="status-welcome-primary">
          <button type="button" className="btn btn-primary" onClick={() => onCreate('text')}>
            <Plus size={18} aria-hidden="true" />
            Create a status
          </button>
          {myStatuses.length > 0 ? (
            <button type="button" className="btn btn-secondary" onClick={onOpenMyStatus}>
              View my status
            </button>
          ) : null}
        </div>

        <div className="status-quick-grid" aria-label="Quick actions">
          <button type="button" className="status-quick-action" onClick={() => onCreate('text')}>
            <span className="status-quick-icon status-quick-text">
              <Type size={19} aria-hidden="true" />
            </span>
            <span>
              <strong>Text status</strong>
              <small>Write a short update and style it your way.</small>
            </span>
          </button>
          <button type="button" className="status-quick-action" onClick={() => onCreate('photo')}>
            <span className="status-quick-icon status-quick-photo">
              <ImageIcon size={19} aria-hidden="true" />
            </span>
            <span>
              <strong>Photo status</strong>
              <small>Share a JPEG, PNG or WebP image with a caption.</small>
            </span>
          </button>
          <button type="button" className="status-quick-action" onClick={() => onCreate('video')}>
            <span className="status-quick-icon status-quick-video">
              <FileVideo size={19} aria-hidden="true" />
            </span>
            <span>
              <strong>Video status</strong>
              <small>Share a video up to 60 seconds long.</small>
            </span>
          </button>
          <button type="button" className="status-quick-action" onClick={onOpenPrivacy}>
            <span className="status-quick-icon status-quick-privacy">
              <LockKeyhole size={19} aria-hidden="true" />
            </span>
            <span>
              <strong>Status privacy</strong>
              <small>
                Current audience: {visibility ? VISIBILITY_LABELS[visibility] : 'All eligible members'}.
              </small>
            </span>
          </button>
        </div>

        {groups.length > 0 ? (
          <div className="status-welcome-recent">
            <span>Recent from your community</span>
            <div className="status-welcome-people">
              {groups.slice(0, 6).map((group) => (
                <button
                  key={group.owner.userId}
                  type="button"
                  className="status-welcome-person"
                  onClick={() => onOpenRecent(group.owner.userId)}
                >
                  {group.owner.displayName}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
