import { describe, expect, it } from 'vitest';
import {
  clampTrimSelection,
  formatTrimDuration,
  formatTrimTime,
  isAcceptableTrimmedDuration,
  isValidTrimSelection,
  moveTrimEnd,
  moveTrimStart,
  pickRecorderMimeType,
  recorderFileType,
  statusDurationForExport,
} from './videoTrimLogic';

describe('video trim selection rules', () => {
  it('starts with the first 60 seconds for a long video', () => {
    expect(clampTrimSelection(0, 200, 102)).toEqual({ start: 0, end: 60 });
  });

  it('allows a 25s to 85s segment in a 102s video', () => {
    const selection = moveTrimStart(25, 60, 102);
    const next = moveTrimEnd(selection.start, 85, 102);
    expect(next.start).toBeCloseTo(25);
    expect(next.end).toBeCloseTo(85);
    expect(next.end - next.start).toBeCloseTo(60);
    expect(isValidTrimSelection(next, 102)).toBe(true);
  });

  it('does not let a segment exceed 60 seconds when the end handle moves', () => {
    const selection = moveTrimEnd(25, 85.0001 + 0.5, 102);
    expect(selection.end - selection.start).toBeLessThanOrEqual(60);
  });

  it('moves the start handle freely while the end handle stays fixed', () => {
    expect(moveTrimStart(5, 60, 102)).toEqual({ start: 5, end: 60 });
    expect(moveTrimStart(50, 70, 102)).toEqual({ start: 50, end: 70 });
  });

  it('prevents the start handle from crossing the end handle', () => {
    const selection = moveTrimStart(69.5, 70, 102);
    expect(selection.start).toBeLessThanOrEqual(selection.end - 1);
    expect(selection.end).toBe(70);
  });

  it('prevents the end handle from crossing the start handle', () => {
    const selection = moveTrimEnd(25, 10, 102);
    expect(selection.end).toBeGreaterThanOrEqual(selection.start + 1);
  });

  it('clamps selections at the end of a short video', () => {
    const selection = clampTrimSelection(0, 300, 30);
    expect(selection).toEqual({ start: 0, end: 30 });
    expect(isValidTrimSelection(selection, 30)).toBe(true);
  });

  it('rejects a 102 second selection', () => {
    expect(isValidTrimSelection({ start: 0, end: 102 }, 102)).toBe(false);
  });
});

describe('video trim formatting and export helpers', () => {
  it('formats timestamps', () => {
    expect(formatTrimTime(0)).toBe('0:00');
    expect(formatTrimTime(102)).toBe('1:42');
    expect(formatTrimTime(85.9)).toBe('1:25');
    expect(formatTrimDuration(35)).toBe('35.0s');
  });

  it('picks a supported recorder type', () => {
    const picked = pickRecorderMimeType((type) => type === 'video/webm;codecs=vp8,opus');
    expect(picked).toBe('video/webm;codecs=vp8,opus');
    expect(pickRecorderMimeType(() => false)).toBeNull();
  });

  it('maps recorder types to stored files', () => {
    expect(recorderFileType('video/webm;codecs=vp8,opus')).toEqual({
      mimeType: 'video/webm',
      extension: 'webm',
    });
    expect(recorderFileType('video/mp4;codecs=avc1')).toEqual({
      mimeType: 'video/mp4',
      extension: 'mp4',
    });
  });

  it('accepts trimmed durations up to the small tolerance', () => {
    expect(isAcceptableTrimmedDuration(60)).toBe(true);
    expect(isAcceptableTrimmedDuration(60.4)).toBe(true);
    expect(isAcceptableTrimmedDuration(61)).toBe(false);
    expect(isAcceptableTrimmedDuration(0)).toBe(false);
    expect(statusDurationForExport(60.3)).toBe(60);
    expect(statusDurationForExport(35.2)).toBeCloseTo(35.2);
  });
});
