import { describe, expect, it } from 'vitest';
import type { StatusGroup, StatusItem } from './types';
import {
  alignClass,
  buildViewerQueue,
  clampPercent,
  fontStyleClass,
  statusPreviewText,
  textBackgroundClass,
  textColorClass,
} from './utils/statusUtils';

function item(id: string, overrides: Partial<StatusItem> = {}): StatusItem {
  return {
    id,
    ownerId: 'owner-1',
    statusType: 'TEXT',
    content: `Update ${id}`,
    caption: null,
    mediaUrl: null,
    mediaMimeType: null,
    mediaSizeBytes: null,
    mediaDurationSeconds: null,
    backgroundStyle: 'forest',
    textStyle: {},
    visibilityStatus: 'ALL_ELIGIBLE',
    createdAt: '2026-12-30T10:00:00.000Z',
    expiresAt: '2026-12-31T10:00:00.000Z',
    isMine: false,
    isViewed: false,
    viewerCount: null,
    reactions: [],
    ...overrides,
  };
}

function group(ownerId: string, items: StatusItem[]): StatusGroup {
  return {
    owner: {
      userId: ownerId,
      displayName: `Member ${ownerId}`,
      username: ownerId,
      avatarUrl: null,
    },
    items,
    latestAt: items[items.length - 1]?.createdAt ?? '2026-12-30T10:00:00.000Z',
    hasUnseen: items.some((entry) => !entry.isViewed),
  };
}

describe('status viewer queue', () => {
  it('opens the first unseen status for the selected member', () => {
    const groups = [
      group('a', [item('a1', { isViewed: true }), item('a2'), item('a3')]),
      group('b', [item('b1', { ownerId: 'b' })]),
    ];
    const queue = buildViewerQueue(groups, 'a');
    expect(queue.entries.map((entry) => entry.item.id)).toEqual(['a1', 'a2', 'a3', 'b1']);
    expect(queue.startIndex).toBe(1);
  });

  it('does not expose expired-by-filter items and clamps the start index', () => {
    const groups = [group('a', [item('a1', { isViewed: true })])];
    const queue = buildViewerQueue(groups, 'a');
    expect(queue.startIndex).toBe(0);
    expect(buildViewerQueue([], 'missing').startIndex).toBe(0);
  });

  it('keeps all statuses from one member in their existing order', () => {
    const groups = [group('a', [item('a1'), item('a2')])];
    expect(buildViewerQueue(groups, 'a').entries.map((entry) => entry.item.id)).toEqual(['a1', 'a2']);
  });
});

describe('status display helpers', () => {
  it('returns short preview text for every status type', () => {
    expect(statusPreviewText(item('t', { content: 'Hello' }))).toBe('Hello');
    expect(
      statusPreviewText(item('p', { statusType: 'PHOTO', content: null, caption: 'My day' })),
    ).toBe('My day');
    expect(statusPreviewText(item('v', { statusType: 'VIDEO', content: null, caption: null }))).toBe(
      'Video update',
    );
  });

  it('falls back to safe default styles', () => {
    expect(textBackgroundClass('unknown')).toBe('st-bg-forest');
    expect(textColorClass(undefined)).toBe('st-text-white');
    expect(fontStyleClass('unknown')).toBe('st-font-sans');
    expect(alignClass('unknown')).toBe('st-align-center');
    expect(clampPercent(140)).toBe(100);
    expect(clampPercent(Number.NaN)).toBe(0);
  });
});
