import type { Interest, ProfileCompletion, ProfileRow } from './profile.types.js';

type CompletionProfile = Pick<
  ProfileRow,
  'full_name' | 'country_of_residence' | 'city_of_residence' | 'bio' | 'occupation' | 'avatar_path'
>;

export function calculateProfileCompletion(
  profile: CompletionProfile,
  interests: readonly Interest[],
): ProfileCompletion {
  const criteria = [
    { complete: Boolean(profile.full_name?.trim()), nextStep: 'Add your full name' },
    {
      complete: Boolean(profile.country_of_residence?.trim() && profile.city_of_residence?.trim()),
      nextStep: 'Add your country and city',
    },
    { complete: Boolean(profile.avatar_path), nextStep: 'Upload a profile picture' },
    { complete: Boolean(profile.bio?.trim()), nextStep: 'Write a short introduction' },
    { complete: Boolean(profile.occupation?.trim()), nextStep: 'Add your occupation' },
    { complete: interests.length > 0, nextStep: 'Choose at least one interest' },
  ];
  const completed = criteria.filter((item) => item.complete).length;

  return {
    percentage: Math.round((completed / criteria.length) * 100),
    nextSteps: criteria.filter((item) => !item.complete).map((item) => item.nextStep),
  };
}
