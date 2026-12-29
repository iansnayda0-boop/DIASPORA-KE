import { describe, expect, it } from 'vitest';
import {
  buildInterestsPayload,
  filterGroups,
  findCatalogueByName,
  groupInterests,
  normalizeInterestName,
  validateCustomInterest,
} from './interestsUtils';
import type { Interest } from '../../types';

const catalogue: Interest[] = [
  { id: '1', slug: 'football', name: 'Football', category: 'Sports and Fitness', isCustom: false },
  { id: '2', slug: 'music', name: 'Music', category: 'Arts and Creativity', isCustom: false },
  { id: '3', slug: 'swimming', name: 'Swimming', category: 'Sports and Fitness', isCustom: false },
];

describe('interest helpers', () => {
  it('normalises whitespace in custom interest names', () => {
    expect(normalizeInterestName('  Salsa    dancing  ')).toBe('Salsa dancing');
  });

  it('rejects empty, short, long and unsafe custom interests', () => {
    expect(validateCustomInterest('   ')).not.toBeNull();
    expect(validateCustomInterest('a')).not.toBeNull();
    expect(validateCustomInterest('a'.repeat(41))).not.toBeNull();
    expect(validateCustomInterest('<b>test</b>')).not.toBeNull();
    expect(validateCustomInterest('a; b')).not.toBeNull();
    expect(validateCustomInterest('a--b')).not.toBeNull();
    expect(validateCustomInterest('Salsa dancing')).toBeNull();
  });

  it('groups interests by category in catalogue order', () => {
    const groups = groupInterests(catalogue);
    expect(groups.map((group) => group.category)).toEqual(['Sports and Fitness', 'Arts and Creativity']);
    expect(groups[0]?.items).toHaveLength(2);
  });

  it('filters by interest name or category, ignoring case', () => {
    expect(filterGroups(groupInterests(catalogue), 'swim')[0]?.items[0]?.name).toBe('Swimming');
    expect(filterGroups(groupInterests(catalogue), 'arts')[0]?.category).toBe('Arts and Creativity');
    expect(filterGroups(groupInterests(catalogue), 'zzz')).toHaveLength(0);
  });

  it('finds an existing catalogue interest by name, ignoring case', () => {
    expect(findCatalogueByName(catalogue, 'MUSIC')?.id).toBe('2');
    expect(findCatalogueByName(catalogue, 'Salsa')).toBeUndefined();
  });

  it('builds a payload split into ids and new custom names', () => {
    const payload = buildInterestsPayload([
      { id: '1', name: 'Football', category: 'Sports and Fitness', isCustom: false },
      { name: '  Salsa   dancing ', category: 'Custom interests', isCustom: true },
    ]);
    expect(payload).toEqual({ interestIds: ['1'], customInterests: ['Salsa dancing'] });
  });
});
