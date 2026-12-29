# Diaspora KE Database Implementation Report

## Live Supabase project

- Project: Diaspora KE
- Region: eu-west-1
- Project reference: `kzssijwxakagqervpids`

## Follow-up audit (2026-12-29)

The deployment history below records prior project work, but its chunk names do not match all
current local migration filenames. A read-only PostgREST check using the configured server key
returned SQLSTATE `42501` (`permission denied for table`) for the profile, community, and messaging
tables. This is a privilege error, not a missing-relation error. Storage bucket listing succeeded,
including `profile-avatars`. The check did not read user rows or verify authenticated-user RLS.

Migration `0044_service_role_privileges.sql` now grants the server-only `service_role` table,
sequence, and function privileges, with default privileges for objects created by the role applying
the migration. It has **not** been applied or verified against the live project. Reconcile the
recorded remote migration history before applying it. See
[`SYSTEM_REPAIR_AUDIT.md`](../reports/SYSTEM_REPAIR_AUDIT.md) for the evidence and limitations.

## Applied infrastructure

The live database already contained migrations `0001` through `0035`. Profile,
interest, and advanced profile recovery infrastructure was deployed through
migrations `0036`, `0042`, and `0043`.

Additional live migration chunks deployed:

- `0037_admin_user_management`
- `0038_profile_discovery_enhancements`
- `0038_event_and_connection_enhancements`
- `0039_marketplace_types_categories`
- `0039_marketplace_listings`
- `0039_marketplace_rls_and_functions`
- `0039_marketplace_category_seed`
- `0039_marketplace_private_buckets`
- `0040_advanced_community_schema`
- `0040_community_moderation_helper`
- `0040_advanced_community_rls`
- `0040_group_messaging_schema`
- `0041_trust_feed_i18n_schema`
- `0041_trust_feed_i18n_rls`
- `0041_private_storage_buckets`

## Major live structures

Core:

- `profiles`
- `interests`
- `user_interests`
- `roles`
- `permissions`
- `role_permissions`
- `user_roles`

Community and events:

- `communities`
- `community_memberships`
- `community_posts`
- `community_comments`
- `community_reactions`
- `community_announcements`
- `community_polls`
- `community_reports`
- `events`
- `event_attendees`
- `event_categories`

Marketplace:

- `marketplace_categories`
- `business_profiles`
- `marketplace_listings`
- `marketplace_listing_images`
- `marketplace_saved_listings`
- `marketplace_inquiries`
- `marketplace_applications`
- `marketplace_reports`

Messaging and notifications:

- `conversations`
- `conversation_members`
- `messages`
- `message_reads`
- `message_attachments`
- `message_reactions`
- `message_reports`
- `notifications`
- `notification_preferences`

Trust, feed, and i18n:

- `verification_requests`
- `verification_documents`
- `posts`
- `post_media`
- `post_reactions`
- `post_saves`
- `post_comments`
- `post_comment_reactions`
- `hashtags`
- `polls`
- `user_language_preferences`
- `user_privacy_settings`

## Security

RLS is enabled on the user-generated and authorization-sensitive tables
deployed above. Private Storage buckets are configured for profile images,
community and event media, messaging attachments, post media, verification
documents, marketplace images, and marketplace resumes.

## Storage buckets

- `profile-avatars`
- `community-avatars`
- `community-covers`
- `event-covers`
- `event-posters`
- `message-attachments`
- `post-media`
- `identity-documents`
- `marketplace-images`
- `marketplace-resumes`

## Validation

- Frontend production build: passed
- Frontend tests: 50/50 passed
- Backend tests: 243/243 passed
