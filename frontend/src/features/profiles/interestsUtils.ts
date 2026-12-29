import type { Interest } from '../../types';

export const MAX_INTERESTS = 50;
export const MAX_CUSTOM_INTERESTS = 10;
export const MIN_CUSTOM_LENGTH = 2;
export const MAX_CUSTOM_LENGTH = 40;
export const CUSTOM_CATEGORY = 'Custom interests';

export interface SelectedInterest {
  id?: string;
  name: string;
  category: string;
  isCustom: boolean;
}

export interface InterestGroup {
  category: string;
  items: Interest[];
}

/** Trims outer space and collapses inner runs of whitespace. */
export function normalizeInterestName(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

/** Returns a plain error message, or null when the custom name is valid. */
export function validateCustomInterest(raw: string): string | null {
  const name = normalizeInterestName(raw);
  if (name.length === 0) return 'Enter an interest name first.';
  if (name.length < MIN_CUSTOM_LENGTH) return 'Use at least 2 characters.';
  if (name.length > MAX_CUSTOM_LENGTH) return 'Keep the interest under 40 characters.';
  if (/[<>]/.test(name)) return 'Remove < and > from the interest.';
  if (/;/.test(name) || name.includes('--')) return 'Remove ; and -- from the interest.';
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(name)) return 'Remove control characters from the interest.';
  return null;
}

export function selectedFromProfile(interests: Interest[]): SelectedInterest[] {
  return interests.map((interest) => ({
    id: interest.id,
    name: interest.name,
    category: interest.category,
    isCustom: interest.isCustom,
  }));
}

/** Groups catalogue items by category, keeping catalogue order. */
export function groupInterests(interests: Interest[]): InterestGroup[] {
  const groups: InterestGroup[] = [];
  const byCategory = new Map<string, InterestGroup>();
  for (const interest of interests) {
    const category = interest.category || 'Additional interests';
    let group = byCategory.get(category);
    if (!group) {
      group = { category, items: [] };
      byCategory.set(category, group);
      groups.push(group);
    }
    group.items.push(interest);
  }
  return groups;
}

/** Case-insensitive search over interest names and category names. */
export function filterGroups(groups: InterestGroup[], query: string): InterestGroup[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return groups;
  return groups
    .map((group) => ({
      category: group.category,
      items: group.items.filter(
        (item) =>
          item.name.toLowerCase().includes(needle) ||
          group.category.toLowerCase().includes(needle),
      ),
    }))
    .filter((group) => group.items.length > 0);
}

export function findSelectedByName(
  selected: SelectedInterest[],
  name: string,
): SelectedInterest | undefined {
  const needle = name.toLowerCase();
  return selected.find((item) => item.name.toLowerCase() === needle);
}

export function findCatalogueByName(
  catalogue: Interest[],
  name: string,
): Interest | undefined {
  const needle = name.toLowerCase();
  return catalogue.find((item) => item.name.toLowerCase() === needle);
}

export function customSelectedCount(selected: SelectedInterest[]): number {
  return selected.filter((item) => item.isCustom).length;
}

/** Builds the payload for PUT /profiles/me/interests. */
export function buildInterestsPayload(selected: SelectedInterest[]): {
  interestIds: string[];
  customInterests: string[];
} {
  return {
    interestIds: selected
      .filter((item): item is SelectedInterest & { id: string } => Boolean(item.id))
      .map((item) => item.id),
    customInterests: selected
      .filter((item) => !item.id)
      .map((item) => normalizeInterestName(item.name)),
  };
}
