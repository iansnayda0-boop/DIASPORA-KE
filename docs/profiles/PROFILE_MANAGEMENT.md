# Profile management

## Pages

| Route | Page | What it does |
| --- | --- | --- |
| `/profile` | `MyProfile` | Shows the signed-in member's profile, privacy badge and joined date |
| `/profile/edit` | `EditProfile` | Avatar uploader, profile form, interest picker |
| `/settings` | `Settings` | Privacy settings and account details |

All three sit behind `ProtectedRoute`. `/profile/edit` and `/settings` also require a verified
email.

## Data flow

`AuthContext` loads the auth summary (`GET /api/auth/me`) and the full profile
(`GET /api/profiles/me`) once per signed-in user. Pages read the cached profile, so moving between
pages does not cause repeated requests. After a save, the API response replaces the cached value
(`setProfile`), which updates the header avatar at the same time.

## API

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/auth/me` | Bearer | User id, email, verification, role, profile summary |
| GET | `/api/auth/status` | Bearer | Flags only |
| POST | `/api/auth/resend-verification` | none | Resend the confirmation email |
| GET | `/api/profiles/me` | Bearer | Own full profile, with a signed avatar URL |
| PATCH | `/api/profiles/me` | Bearer + verified | Update own profile fields and interests |
| PATCH | `/api/profiles/me/privacy` | Bearer + verified | Visibility and discoverability |
| PUT | `/api/profiles/me/avatar` | Bearer + verified | Store the path of an uploaded image |
| DELETE | `/api/profiles/me/avatar` | Bearer + verified | Remove the picture and the stored file |
| GET | `/api/profiles/:id` | Bearer | Another member's profile, subject to visibility |
| GET | `/api/interests` | none | Reference list for the interest picker |

## Profile completion

`GET /api/profiles/me` includes a server-calculated completion percentage and the missing next
steps. It is calculated from stored name, location, avatar, biography, occupation and interests;
the browser cannot submit or override the score. It is not stored separately, so successful edits
and avatar changes update it from the same profile data.

The edit form warns before discarding unsaved changes. Avatar removal requires a separate
confirmation.

## Avatar validation and access

The browser checks file size and the declared image type before upload. The private Storage bucket
also limits size and allowed MIME types. Before saving an avatar path, the API downloads the
caller's own object with the user's token and checks its size, content type and JPEG/PNG/WebP
signature. Signing URLs and deleting old pictures also use the user's token, so profile image
operations remain subject to Storage RLS and do not require the service-role key.

## Ownership

The API never accepts a `user_id` in the body. `UpdateProfileSchema` is `.strict()`, so a request
with `user_id`, `role` or any unknown field fails with `400 VALIDATION_ERROR`. The update runs with
the caller's token, so the RLS policy `auth.uid() = user_id` must also pass. A member cannot edit
another member's profile even by calling the database directly with the public key.

## Field rules

| Field | Rule |
| --- | --- |
| `fullName` | 2 to 100 characters |
| `username` | Optional, lower case, 3 to 30 characters, `a-z 0-9 _`, unique |
| `countryOfResidence` | 2 to 60 characters |
| `cityOfResidence` | 2 to 80 characters |
| `bio` | Up to 500 characters |
| `occupation` | Up to 100 characters |
| `interestIds` | Up to 8, must exist in `interests` |

An empty string clears an optional field (it becomes `NULL`). A missing key keeps the current
value, so partial updates never wipe data.

## Errors

| Case | Response |
| --- | --- |
| Invalid field | `400 VALIDATION_ERROR` with `details: [{ field, message }]` |
| Username already used | `409 USERNAME_TAKEN` (shown on the username field) |
| Private or missing profile | `404 NOT_FOUND` (the same answer for both) |
| Not allowed by the database | `403 FORBIDDEN` |
| Tables not migrated yet | `503 DATABASE_NOT_READY` |
| Unverified email | `403 EMAIL_NOT_VERIFIED` |
