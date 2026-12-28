import { describe, expect, it } from 'vitest';
import {
  REPORT_REASONS,
  REPORT_REASON_LABELS,
  REPORT_STATUS_LABELS,
  REPORT_TARGET_TYPES,
} from './types';

describe('safety constants', () => {
  it('has a label for every reason', () => {
    for (const reason of REPORT_REASONS) {
      expect(REPORT_REASON_LABELS[reason.value]).toBe(reason.label);
    }
  });

  it('uses the eight agreed reasons', () => {
    expect(REPORT_REASONS.map((reason) => reason.value)).toEqual([
      'HARASSMENT',
      'SPAM',
      'IMPERSONATION',
      'INAPPROPRIATE_CONTENT',
      'SCAMS_OR_FRAUD',
      'HATE_OR_ABUSE',
      'THREATS_OR_INTIMIDATION',
      'OTHER',
    ]);
  });

  it('offers the five target types', () => {
    expect([...REPORT_TARGET_TYPES]).toEqual(['USER', 'PROFILE', 'MESSAGE', 'COMMUNITY', 'EVENT']);
  });

  it('has a friendly label for every status', () => {
    expect(REPORT_STATUS_LABELS.PENDING).toBe('Waiting for review');
    expect(REPORT_STATUS_LABELS.ACTION_TAKEN).toBe('Action taken');
    expect(REPORT_STATUS_LABELS.DISMISSED).toBe('Dismissed');
  });
});
