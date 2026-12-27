# Search and filters

## Where the work happens

All filtering, sorting and paging run on the server. The browser sends filters and receives one
page. It never downloads the profiles table.

## Search

The term matches, case-insensitively and partially, any of these columns:

| Column | Example |
| --- | --- |
| `full_name` | `wanjiru` matches "Wanjiru Kamau" |
| `username` | `wanjiru_ke` |
| `occupation` | `nurse` |
| `bio` | `toronto` |
| `city_of_residence` | `berlin` |
| `country_of_residence` | `germany` |

The term is cleaned before it is used (`cleanSearchTerm`):

- characters that mean something in the filter syntax, `, ( ) % * " : \`, become a space;
- runs of spaces collapse to one;
- the result is limited to 80 characters;
- a term that becomes empty is dropped.

That is why a search cannot add its own column comparison or break the filter order. PostgREST then
builds a parameterised query; no SQL text is assembled from user input.

## Filters

| Filter | Query parameter | Notes |
| --- | --- | --- |
| Country | `country=Germany` | Exact value from `GET /api/discovery/countries` |
| City | `city=Berlin` | Exact value from `GET /api/discovery/cities?country=Germany` |
| Interests | `interests=technology,career` | Slugs, up to 8, duplicates removed |
| Interest match | `match=any` or `match=all` | Default `any` |
| Sort | `sort=recent` or `sort=name` | Default `recent` |
| Page | `page=2` | 1 to 1000 |
| Page size | `limit=12` | 1 to 24, default 12 |

Filters combine with AND. Two interests with `match=any` mean "has at least one of them"; with
`match=all` they mean "has all of them".

An unknown interest slug is a `400 INVALID_INTEREST`, not an empty page, so the member sees the
mistake.

## Countries and cities

`GET /api/discovery/countries` and `/cities` call SQL functions that group real profile rows. The
functions run with the caller's rights, so RLS still hides private profiles. Each value carries the
number of matching members.

Cities are filtered inside the chosen country, so two cities with the same name in different
countries stay apart.

## Sorting

- `recent`: newest profiles first.
- `name`: A to Z, members without a name last.

There is no relevance score. A made-up score would suggest a match quality the system cannot
measure. Ties are broken by `user_id`, so a page cannot repeat or skip a row.

## Pagination

`range(from, to)` with `from = (page - 1) * limit`, plus `count: 'exact'` for the total. Empty pages
return an empty list and `totalPages: 0`.

## Interest matching limit

Interest matching first reads the link rows for the selected interests, then filters profiles by
those user ids. The read is capped at 1000 link rows. Below that number the match is exact. Above
it, the filter is approximate. The project is far below the cap; a larger deployment should move
this into a single SQL query with `EXISTS`, which is noted in
`docs/database/PHASE_4_SCHEMA_CHANGES.md`.

## Community search

`GET /api/communities` searches `name`, `description`, `country` and `city` with the same cleaning
rule. Sort options: newest, A to Z, and most members. "Most members" uses the stored
`member_count`, which a trigger recalculates from approved memberships.
