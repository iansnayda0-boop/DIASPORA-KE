import { describe, expect, it } from 'vitest';
import { calculateProfileCompletion } from '../src/modules/profiles/profile.completion.js';
import type { Interest } from '../src/modules/profiles/profile.types.js';

const emptyProfile = {
  full_name: null,
  country_of_residence: null,
  city_of_residence: null,
  bio: null,
  occupation: null,
  avatar_path: null,
};

const oneInterest: Interest[] = [{ id: 'interest-id', slug: 'culture', name: 'Culture' }];

describe('calculateProfileCompletion', () => {
  it('recommends all relevant fields for an empty profile', () => {
    expect(calculateProfileCompletion(emptyProfile, [])).toEqual({
      percentage: 0,
      nextSteps: [
        'Add your full name',
        'Add your country and city',
        'Upload a profile picture',
        'Write a short introduction',
        'Add your occupation',
        'Choose at least one interest',
      ],
    });
  });

  it('calculates completion from persisted profile values and interests', () => {
    expect(
      calculateProfileCompletion(
        {
          full_name: 'Wanjiru Kamau',
          country_of_residence: 'Canada',
          city_of_residence: 'Toronto',
          bio: 'Kenyan in Toronto',
          occupation: 'Nurse',
          avatar_path: 'user-id/avatar.png',
        },
        oneInterest,
      ),
    ).toEqual({ percentage: 100, nextSteps: [] });
  });

  it('updates percentage and suggestions when a field is missing', () => {
    expect(
      calculateProfileCompletion(
        {
          ...emptyProfile,
          full_name: 'Wanjiru Kamau',
          country_of_residence: 'Canada',
          city_of_residence: 'Toronto',
        },
        oneInterest,
      ),
    ).toEqual({
      percentage: 50,
      nextSteps: [
        'Upload a profile picture',
        'Write a short introduction',
        'Add your occupation',
      ],
    });
  });
});
