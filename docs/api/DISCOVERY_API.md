# Discovery API

Base path: `/api/discovery`. Every endpoint needs `Authorization: Bearer <access token>`.
Responses use the shared envelope: `{ success, message, data }` or
`{ success, message, code, details? }`.

## GET /api/discovery/people

Search and page through discoverable members.

| Query | Type | Default | Notes |
| --- | --- | --- | --- |
| `q` | string (80) | – | Name, username, occupation, bio, city or country |
| `country` | string | – | Exact country |
| `city` | string | – | Exact city |
| `interests` | string | – | Comma-separated interest slugs, max 8 |
| `match` | `any` \| `all` | `any` | Interest match rule |
| `sort` | `recent` \| `name` | `recent` | |
| `page` | int 1–1000 | 1 | |
| `limit` | int 1–24 | 12 | |

```json
{
  "success": true,
  "message": "People retrieved successfully",
  "data": {
    "items": [
      {
        "userId": "uuid",
        "fullName": "Wanjiru Kamau",
        "username": "wanjiru_ke",
        "countryOfResidence": "Germany",
        "cityOfResidence": "Berlin",
        "occupation": "Nurse",
        "bio": "Nairobi to Berlin in 2019.",
        "avatarUrl": "https://…signed…",
        "interests": [{ "id": "uuid", "slug": "career", "name": "Career and jobs" }]
      }
    ],
    "pagination": { "page": 1, "limit": 12, "total": 1, "totalPages": 1 }
  }
}
```

Excluded: private profiles, profiles with discoverability off, and the viewer.

Errors: `401` token, `400 VALIDATION_ERROR`, `400 INVALID_INTEREST`, `503 DATABASE_NOT_READY`.

## GET /api/discovery/people/:id

One member's accessible profile.

`data`: the card fields plus `profileVisibility`, `joinedAt` and
`communities: [{ id, name, slug, avatarUrl, memberCount }]` (public communities only).

Errors: `404 NOT_FOUND` when the profile is missing or private, `400 VALIDATION_ERROR` for a
malformed id.

## GET /api/discovery/countries

`data`: `[{ value, label, count }]`, grouped from discoverable profiles.

## GET /api/discovery/cities?country=Germany

`data`: `[{ value, label, country, count }]`. `country` is optional.

## GET /api/discovery/interests?q=tech

`data`: `[{ id, slug, name }]`. `q` is optional.

## Known limits

- Interest matching reads at most 1000 link rows.
- No relevance score. Sorting is recent or alphabetical, as documented in
  `docs/discovery/SEARCH_AND_FILTERS.md`.
