import * as repository from '../notification.repository.js';
import { notify } from './notificationDispatcher.service.js';
import {
  accountStatusChanged as accountStatusContent,
  communityJoinRequested as communityJoinRequestedContent,
  communityMemberRemoved as communityMemberRemovedContent,
  communityOwnership as communityOwnershipContent,
  communityRequestApproved as communityRequestApprovedContent,
  communityRequestRejected as communityRequestRejectedContent,
  communityUpdated as communityUpdatedContent,
  connectionAccepted as connectionAcceptedContent,
  connectionRequestReceived as connectionRequestReceivedContent,
  displayNameOf,
  eventAnnouncement as eventAnnouncementContent,
  eventCancelled as eventCancelledContent,
  eventCreated as eventCreatedContent,
  eventRegistrationApproved as eventRegistrationApprovedContent,
  eventRegistrationPending as eventRegistrationPendingContent,
  eventRegistrationRejected as eventRegistrationRejectedContent,
  eventRegistrationWaitlisted as eventRegistrationWaitlistedContent,
  eventReminder as eventReminderContent,
  eventRsvpCancelled as eventRsvpCancelledContent,
  eventRsvpConfirmed as eventRsvpConfirmedContent,
  eventUpdated as eventUpdatedContent,
  messageReceived as messageReceivedContent,
  moderationAction as moderationActionContent,
  reportStatusUpdated as reportStatusUpdatedContent,
  statusReaction as statusReactionContent,
  statusReply as statusReplyContent,
} from './notificationTemplate.service.js';
import type { NotificationContent } from '../notification.types.js';

/**
 * High-level triggers called by business modules after a successful write.
 * Each trigger reads the data it needs from trusted database rows, builds the
 * wording through the template service and delegates to notify(). Every
 * trigger catches its own errors, so a notification problem never fails the
 * business operation.
 */

async function safeTrigger(label: string, work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code ?? 'ERROR')
        : 'ERROR';
    console.error(`[notifications] trigger failed: ${label}`, { code });
  }
}

async function nameOf(userId: string): Promise<string> {
  const names = await repository.readProfileNames([userId]);
  return displayNameOf(names.get(userId));
}

async function notifyMany(
  recipientIds: string[],
  build: () => NotificationContent,
  options: { dedupeKey?: string | null; relatedEntityType?: string | null; relatedEntityId?: string | null } = {},
): Promise<void> {
  if (recipientIds.length === 0) return;
  const content = build();
  // Work in small parallel batches so a large community does not serialise
  // hundreds of database writes on one request.
  const batchSize = 20;
  for (let start = 0; start < recipientIds.length; start += batchSize) {
    const batch = recipientIds.slice(start, start + batchSize);
    await Promise.all(
      batch.map((recipientId) =>
        notify({
          recipientId,
          content,
          dedupeKey: options.dedupeKey ?? null,
          relatedEntityType: options.relatedEntityType ?? null,
          relatedEntityId: options.relatedEntityId ?? null,
        }),
      ),
    );
  }
}

// -------------------------------------------------------------- connections

export async function triggerConnectionRequested(input: {
  requestId: string;
  senderId: string;
  recipientId: string;
}): Promise<void> {
  await safeTrigger('connection_requested', async () => {
    const actorName = await nameOf(input.senderId);
    await notify({
      recipientId: input.recipientId,
      content: connectionRequestReceivedContent(actorName, input.senderId),
      dedupeKey: `connection_request:${input.requestId}`,
      relatedEntityType: 'CONNECTION_REQUEST',
      relatedEntityId: input.requestId,
    });
  });
}

export async function triggerConnectionAccepted(input: {
  requestId: string;
  senderId: string;
  recipientId: string;
}): Promise<void> {
  await safeTrigger('connection_accepted', async () => {
    const actorName = await nameOf(input.recipientId);
    await notify({
      recipientId: input.senderId,
      content: connectionAcceptedContent(actorName, input.recipientId),
      dedupeKey: `connection_accepted:${input.requestId}`,
      relatedEntityType: 'CONNECTION_REQUEST',
      relatedEntityId: input.requestId,
    });
  });
}

// -------------------------------------------------------------- communities

export async function triggerCommunityJoinRequested(input: {
  communityId: string;
  membershipId: string;
  requesterId: string;
}): Promise<void> {
  await safeTrigger('community_join_requested', async () => {
    if (input.requesterId === undefined) return;
    const [managers, communityName, requesterName] = await Promise.all([
      repository.readCommunityManagers(input.communityId, input.requesterId),
      repository.readCommunityName(input.communityId),
      nameOf(input.requesterId),
    ]);
    await notifyMany(
      managers,
      () => communityJoinRequestedContent(communityName ?? '', requesterName, input.communityId),
      {
        dedupeKey: `community_join_request:${input.membershipId}`,
        relatedEntityType: 'COMMUNITY_MEMBERSHIP',
        relatedEntityId: input.membershipId,
      },
    );
  });
}

export async function triggerCommunityRequestReviewed(input: {
  communityId: string;
  membershipId: string;
  userId: string;
  decision: 'APPROVED' | 'REJECTED';
}): Promise<void> {
  await safeTrigger('community_request_reviewed', async () => {
    const communityName = (await repository.readCommunityName(input.communityId)) ?? '';
    const content =
      input.decision === 'APPROVED'
        ? communityRequestApprovedContent(communityName, input.communityId)
        : communityRequestRejectedContent(communityName);
    await notify({
      recipientId: input.userId,
      content,
      dedupeKey: `community_review:${input.membershipId}:${input.decision}`,
      relatedEntityType: 'COMMUNITY_MEMBERSHIP',
      relatedEntityId: input.membershipId,
    });
  });
}

export async function triggerCommunityMemberRemoved(input: {
  communityId: string;
  membershipId: string;
  userId: string;
}): Promise<void> {
  await safeTrigger('community_member_removed', async () => {
    const communityName = (await repository.readCommunityName(input.communityId)) ?? '';
    await notify({
      recipientId: input.userId,
      content: communityMemberRemovedContent(communityName),
      dedupeKey: `community_removed:${input.membershipId}`,
      relatedEntityType: 'COMMUNITY_MEMBERSHIP',
      relatedEntityId: input.membershipId,
    });
  });
}

export async function triggerCommunityUpdated(input: {
  communityId: string;
  actorId: string;
  updatedAt: string;
}): Promise<void> {
  await safeTrigger('community_updated', async () => {
    const [members, communityName] = await Promise.all([
      repository.readCommunityMemberIds(input.communityId, input.actorId),
      repository.readCommunityName(input.communityId),
    ]);
    await notifyMany(
      members,
      () => communityUpdatedContent(communityName ?? '', input.communityId),
      {
        dedupeKey: `community_update:${input.communityId}:${input.updatedAt}`,
        relatedEntityType: 'COMMUNITY',
        relatedEntityId: input.communityId,
      },
    );
  });
}

export async function triggerCommunityOwnershipTransferred(input: {
  communityId: string;
  newOwnerId: string;
  transferredAt: string;
}): Promise<void> {
  await safeTrigger('community_ownership', async () => {
    const communityName = (await repository.readCommunityName(input.communityId)) ?? '';
    await notify({
      recipientId: input.newOwnerId,
      content: communityOwnershipContent(communityName, input.communityId),
      dedupeKey: `community_ownership:${input.communityId}:${input.newOwnerId}:${input.transferredAt}`,
      relatedEntityType: 'COMMUNITY',
      relatedEntityId: input.communityId,
    });
  });
}

// ------------------------------------------------------------------- events

export async function triggerEventCreated(input: {
  eventId: string;
  title: string;
  communityId: string | null;
  organizerId: string;
}): Promise<void> {
  await safeTrigger('event_created', async () => {
    if (!input.communityId) return; // No audience list for a standalone event.
    const members = await repository.readCommunityMemberIds(input.communityId, input.organizerId);
    await notifyMany(members, () => eventCreatedContent(input.title, input.communityId, input.eventId), {
      dedupeKey: `event_created:${input.eventId}`,
      relatedEntityType: 'EVENT',
      relatedEntityId: input.eventId,
    });
  });
}

export async function triggerEventUpdated(input: {
  eventId: string;
  title: string;
  communityId: string | null;
  actorId: string;
  /** Short stable key of the changed event state, so a repeated request is deduplicated. */
  stateKey: string;
}): Promise<void> {
  await safeTrigger('event_updated', async () => {
    const attendees = await repository.readEventAttendeeIds(input.eventId, input.actorId);
    await notifyMany(attendees, () => eventUpdatedContent(input.title, input.communityId, input.eventId), {
      dedupeKey: `event_updated:${input.eventId}:${input.stateKey}`,
      relatedEntityType: 'EVENT',
      relatedEntityId: input.eventId,
    });
  });
}

export async function triggerEventCancelled(input: {
  eventId: string;
  title: string;
  communityId: string | null;
  actorId: string;
}): Promise<void> {
  await safeTrigger('event_cancelled', async () => {
    const attendees = await repository.readEventAttendeeIds(input.eventId, input.actorId);
    await notifyMany(attendees, () => eventCancelledContent(input.title, input.communityId, input.eventId), {
      dedupeKey: `event_cancelled:${input.eventId}`,
      relatedEntityType: 'EVENT',
      relatedEntityId: input.eventId,
    });
  });
}

export async function triggerEventRsvpConfirmed(input: {
  eventId: string;
  title: string;
  communityId: string | null;
  userId: string;
  rsvpAt: string;
}): Promise<void> {
  await safeTrigger('event_rsvp_confirmed', async () => {
    await notify({
      recipientId: input.userId,
      content: eventRsvpConfirmedContent(input.title, input.communityId, input.eventId),
      dedupeKey: `event_rsvp_confirmed:${input.eventId}:${input.userId}:${input.rsvpAt}`,
      relatedEntityType: 'EVENT',
      relatedEntityId: input.eventId,
    });
  });
}

export async function triggerEventRsvpCancelled(input: {
  eventId: string;
  title: string;
  communityId: string | null;
  userId: string;
  cancelledAt: string;
}): Promise<void> {
  await safeTrigger('event_rsvp_cancelled', async () => {
    await notify({
      recipientId: input.userId,
      content: eventRsvpCancelledContent(input.title, input.communityId, input.eventId),
      dedupeKey: `event_rsvp_cancelled:${input.eventId}:${input.userId}:${input.cancelledAt}`,
      relatedEntityType: 'EVENT',
      relatedEntityId: input.eventId,
    });
  });
}

export async function triggerEventRegistrationPending(input: {
  eventId: string;
  title: string;
  userId: string;
  rsvpAt: string;
}): Promise<void> {
  await safeTrigger('event_registration_pending', async () => {
    await notify({
      recipientId: input.userId,
      content: eventRegistrationPendingContent(input.title, input.eventId),
      dedupeKey: `event_registration_pending:${input.eventId}:${input.userId}:${input.rsvpAt}`,
      relatedEntityType: 'EVENT',
      relatedEntityId: input.eventId,
    });
  });
}

export async function triggerEventRegistrationWaitlisted(input: {
  eventId: string;
  title: string;
  userId: string;
  rsvpAt: string;
}): Promise<void> {
  await safeTrigger('event_registration_waitlisted', async () => {
    await notify({
      recipientId: input.userId,
      content: eventRegistrationWaitlistedContent(input.title, input.eventId),
      dedupeKey: `event_registration_waitlisted:${input.eventId}:${input.userId}:${input.rsvpAt}`,
      relatedEntityType: 'EVENT',
      relatedEntityId: input.eventId,
    });
  });
}

export async function triggerEventRegistrationReviewed(input: {
  eventId: string;
  title: string;
  userId: string;
  decision: 'APPROVED' | 'REJECTED';
  reviewedAt: string;
}): Promise<void> {
  await safeTrigger('event_registration_reviewed', async () => {
    await notify({
      recipientId: input.userId,
      content:
        input.decision === 'APPROVED'
          ? eventRegistrationApprovedContent(input.title, input.eventId)
          : eventRegistrationRejectedContent(input.title, input.eventId),
      dedupeKey: `event_registration_${input.decision.toLowerCase()}:${input.eventId}:${input.userId}:${input.reviewedAt}`,
      relatedEntityType: 'EVENT',
      relatedEntityId: input.eventId,
    });
  });
}

export async function triggerEventAnnouncement(input: {
  eventId: string;
  title: string;
  announcementTitle: string;
  actorId: string;
  announcementId: string;
}): Promise<void> {
  await safeTrigger('event_announcement', async () => {
    const attendees = await repository.readEventAttendeeIds(input.eventId, input.actorId);
    await notifyMany(
      attendees,
      () => eventAnnouncementContent(input.title, input.eventId, input.announcementTitle),
      {
        dedupeKey: `event_announcement:${input.announcementId}`,
        relatedEntityType: 'EVENT',
        relatedEntityId: input.eventId,
      },
    );
  });
}

export async function triggerEventReminder(input: {
  eventId: string;
  title: string;
  userId: string;
  hoursBefore: number;
}): Promise<void> {
  await safeTrigger('event_reminder', async () => {
    const bucket = input.hoursBefore <= 1 ? '1h' : '24h';
    await notify({
      recipientId: input.userId,
      content: eventReminderContent(input.title, input.eventId, input.hoursBefore),
      dedupeKey: `event_reminder_${bucket}:${input.eventId}:${input.userId}`,
      relatedEntityType: 'EVENT',
      relatedEntityId: input.eventId,
    });
  });
}

// ---------------------------------------------------------------- messaging

export async function triggerMessageReceived(input: {
  messageId: string;
  conversationId: string;
  senderId: string;
}): Promise<void> {
  await safeTrigger('message_received', async () => {
    const [peers, senderName] = await Promise.all([
      repository.readConversationPeers(input.conversationId, input.senderId),
      nameOf(input.senderId),
    ]);
    // One notification per conversation per minute stops a rapid message
    // sequence from creating a burst of emails. Message content is never used.
    const minuteBucket = new Date().toISOString().slice(0, 16);
    await notifyMany(peers, () => messageReceivedContent(senderName, input.conversationId), {
      dedupeKey: `message:${input.conversationId}:${minuteBucket}`,
      relatedEntityType: 'CONVERSATION',
      relatedEntityId: input.conversationId,
    });
  });
}

// ---------------------------------------------------------------- statuses

export async function triggerStatusReaction(input: {
  statusId: string;
  ownerId: string;
  actorId: string;
}): Promise<void> {
  await safeTrigger('status_reaction', async () => {
    if (input.ownerId === input.actorId) return;
    const actorName = await nameOf(input.actorId);
    await notify({
      recipientId: input.ownerId,
      content: statusReactionContent(actorName),
      // One notice per viewer and status stops reaction changes from spamming.
      dedupeKey: `status_reaction:${input.statusId}:${input.actorId}`,
      relatedEntityType: 'STATUS',
      relatedEntityId: input.statusId,
    });
  });
}

export async function triggerStatusReply(input: {
  statusId: string;
  ownerId: string;
  actorId: string;
  replyId: string;
  conversationId: string;
}): Promise<void> {
  await safeTrigger('status_reply', async () => {
    if (input.ownerId === input.actorId) return;
    const actorName = await nameOf(input.actorId);
    await notify({
      recipientId: input.ownerId,
      content: statusReplyContent(actorName, input.conversationId),
      dedupeKey: `status_reply:${input.replyId}`,
      relatedEntityType: 'STATUS',
      relatedEntityId: input.statusId,
    });
  });
}

// --------------------------------------------------------------- moderation

export async function triggerReportStatusChanged(input: {
  reportId: string;
  reporterId: string;
  status: string;
}): Promise<void> {
  await safeTrigger('report_status_changed', async () => {
    await notify({
      recipientId: input.reporterId,
      content: reportStatusUpdatedContent(input.status),
      dedupeKey: `report_status:${input.reportId}:${input.status}`,
      relatedEntityType: 'REPORT',
      relatedEntityId: input.reportId,
    });
  });
}

export async function triggerModerationAction(input: {
  actionId: string;
  reportId: string;
  targetUserId: string | null;
  actionType: string;
  reason: string;
}): Promise<void> {
  await safeTrigger('moderation_action', async () => {
    if (!input.targetUserId) return;
    if (!['WARN_USER', 'RESTRICT_MESSAGING', 'SUSPEND_ACCOUNT', 'REMOVE_CONTENT'].includes(input.actionType)) {
      return;
    }
    await notify({
      recipientId: input.targetUserId,
      content: moderationActionContent(input.actionType, input.reason),
      dedupeKey: `moderation_action:${input.actionId}`,
      relatedEntityType: 'REPORT',
      relatedEntityId: input.reportId,
    });
  });
}

// ------------------------------------------------------------------ account

export async function triggerAccountStatusChanged(input: {
  userId: string;
  status: string;
  expiresAt: string | null;
}): Promise<void> {
  await safeTrigger('account_status_changed', async () => {
    await notify({
      recipientId: input.userId,
      content: accountStatusContent(input.status),
      dedupeKey: `account_status:${input.status}:${input.expiresAt ?? 'none'}`,
      relatedEntityType: 'ACCOUNT',
      relatedEntityId: input.userId,
    });
  });
}
