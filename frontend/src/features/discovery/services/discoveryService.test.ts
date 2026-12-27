import { describe, expect, it } from 'vitest';
import { peopleQuery } from './discoveryService';
import { communityQuery } from '../../communities/services/communityService';

describe('peopleQuery', () => {
  it('sends only the page and limit when no filter is set', () => {
    const params = new URLSearchParams(peopleQuery({}));
    expect(params.get('page')).toBe('1');
    expect(params.get('limit')).toBe('12');
    expect(params.get('q')).toBeNull();
    expect(params.get('interests')).toBeNull();
  });

  it('keeps all active filters in one request', () => {
    const params = new URLSearchParams(
      peopleQuery({
        q: 'Wanjiru',
        country: 'Germany',
        city: 'Berlin',
        interests: ['technology', 'career'],
        match: 'all',
        sort: 'name',
        page: 2,
      }),
    );

    expect(params.get('q')).toBe('Wanjiru');
    expect(params.get('country')).toBe('Germany');
    expect(params.get('city')).toBe('Berlin');
    expect(params.get('interests')).toBe('technology,career');
    expect(params.get('match')).toBe('all');
    expect(params.get('sort')).toBe('name');
    expect(params.get('page')).toBe('2');
  });

  it('does not send a match rule without interests', () => {
    const params = new URLSearchParams(peopleQuery({ match: 'all' }));
    expect(params.get('match')).toBeNull();
  });

  it('escapes a search term that has special characters', () => {
    const params = new URLSearchParams(peopleQuery({ q: 'Kamau & sons' }));
    expect(params.get('q')).toBe('Kamau & sons');
  });
});

describe('communityQuery', () => {
  it('defaults to the first page of public communities', () => {
    const params = new URLSearchParams(communityQuery({}));
    expect(params.get('page')).toBe('1');
    expect(params.get('visibility')).toBeNull();
  });

  it('passes every filter to the API', () => {
    const params = new URLSearchParams(
      communityQuery({
        q: 'students',
        country: 'Australia',
        category: 'students',
        joinPolicy: 'APPROVAL',
        sort: 'popular',
        page: 3,
      }),
    );

    expect(params.get('q')).toBe('students');
    expect(params.get('country')).toBe('Australia');
    expect(params.get('category')).toBe('students');
    expect(params.get('joinPolicy')).toBe('APPROVAL');
    expect(params.get('sort')).toBe('popular');
    expect(params.get('page')).toBe('3');
  });
});
