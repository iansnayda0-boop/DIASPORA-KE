import type { StatusGroup, StatusItem, StatusTextStyle, StatusVisibility } from '../types';

export const TEXT_BACKGROUNDS: { id: string; label: string; className: string }[] = [
  { id: 'forest', label: 'Forest', className: 'st-bg-forest' },
  { id: 'emerald', label: 'Emerald', className: 'st-bg-emerald' },
  { id: 'gold', label: 'Gold', className: 'st-bg-gold' },
  { id: 'sunset', label: 'Sunset', className: 'st-bg-sunset' },
  { id: 'ocean', label: 'Ocean', className: 'st-bg-ocean' },
  { id: 'rose', label: 'Rose', className: 'st-bg-rose' },
  { id: 'midnight', label: 'Midnight', className: 'st-bg-midnight' },
  { id: 'sand', label: 'Sand', className: 'st-bg-sand' },
];

export const TEXT_COLORS: {
  id: NonNullable<StatusTextStyle['textColor']>;
  label: string;
  className: string;
}[] = [
  { id: 'white', label: 'White', className: 'st-text-white' },
  { id: 'cream', label: 'Cream', className: 'st-text-cream' },
  { id: 'gold', label: 'Gold', className: 'st-text-gold' },
  { id: 'ink', label: 'Ink', className: 'st-text-ink' },
];

export const FONT_STYLES: {
  id: NonNullable<StatusTextStyle['fontStyle']>;
  label: string;
  className: string;
}[] = [
  { id: 'sans', label: 'Sans', className: 'st-font-sans' },
  { id: 'serif', label: 'Serif', className: 'st-font-serif' },
  { id: 'mono', label: 'Mono', className: 'st-font-mono' },
];

export const ALIGNMENTS: {
  id: NonNullable<StatusTextStyle['textAlign']>;
  label: string;
  className: string;
}[] = [
  { id: 'left', label: 'Align left', className: 'st-align-left' },
  { id: 'center', label: 'Align centre', className: 'st-align-center' },
  { id: 'right', label: 'Align right', className: 'st-align-right' },
];

export const VISIBILITY_LABELS: Record<StatusVisibility, string> = {
  ALL_ELIGIBLE: 'All eligible members',
  CONNECTIONS: 'My connections',
  SELECTED: 'Selected members',
  EXCEPT_SELECTED: 'Hide from selected members',
};

export const VISIBILITY_DESCRIPTIONS: Record<StatusVisibility, string> = {
  ALL_ELIGIBLE: 'Every verified Diaspora KE member can see your status, except people you hide it from.',
  CONNECTIONS: 'Only accepted connections can see your status, except people you hide it from.',
  SELECTED: 'Only the members you choose can see your status.',
  EXCEPT_SELECTED: 'All eligible members can see your status, except the members you choose.',
};

export function textBackgroundClass(id: string): string {
  return TEXT_BACKGROUNDS.find((item) => item.id === id)?.className ?? 'st-bg-forest';
}

export function textColorClass(id: string | undefined): string {
  return TEXT_COLORS.find((item) => item.id === id)?.className ?? 'st-text-white';
}

export function fontStyleClass(id: string | undefined): string {
  return FONT_STYLES.find((item) => item.id === id)?.className ?? 'st-font-sans';
}

export function alignClass(id: string | undefined): string {
  return ALIGNMENTS.find((item) => item.id === id)?.className ?? 'st-align-center';
}

export function statusPreviewText(item: StatusItem): string {
  if (item.statusType === 'TEXT') return item.content?.trim() || 'Text update';
  if (item.caption?.trim()) return item.caption.trim();
  return item.statusType === 'PHOTO' ? 'Photo update' : 'Video update';
}

export interface ViewerEntry {
  owner: StatusGroup['owner'];
  item: StatusItem;
}

/** All statuses in viewer order, plus the index to open for one member. */
export function buildViewerQueue(
  groups: StatusGroup[],
  startOwnerId?: string | null,
  preferUnseen = true,
): { entries: ViewerEntry[]; startIndex: number } {
  const entries: ViewerEntry[] = [];
  let startIndex = 0;
  for (const group of groups) {
    if (group.items.length === 0) continue;
    const firstIndex = entries.length;
    for (const item of group.items) entries.push({ owner: group.owner, item });
    if (group.owner.userId === startOwnerId) {
      const unseenIndex = group.items.findIndex((item) => !item.isViewed);
      startIndex = preferUnseen && unseenIndex >= 0 ? firstIndex + unseenIndex : firstIndex;
    }
  }
  return { entries, startIndex: Math.max(0, Math.min(startIndex, Math.max(0, entries.length - 1))) };
}

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}
