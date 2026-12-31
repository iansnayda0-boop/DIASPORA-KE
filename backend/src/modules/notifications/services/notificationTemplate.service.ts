import type { NotificationContent } from '../notification.types.js';

/**
 * All notification wording lives here, in one place. Callers pass only
 * server-side values (names, titles, ids). Text is clamped and stripped of
 * control characters; HTML escaping happens at email render time, and the
 * frontend renders text as text.
 */

export const DEFAULT_DISPLAY_NAME = 'Diaspora member';

function clean(value: string | null | undefined, maxLength: number): string {
  const text = (value ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return '';
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
}

export function displayNameOf(
  row: { full_name?: string | null; username?: string | null } | null | undefined,
): string {
  return clean(row?.full_name, 100) || clean(row?.username, 60) || DEFAULT_DISPLAY_NAME;
}

function personLink(userId: string): string {
  return `/people/${encodeURIComponent(userId)}`;
}

function communityLink(communityId: string): string {
  return `/communities/${encodeURIComponent(communityId)}`;
}

function eventLink(communityId: string | null | undefined, eventId?: string): string {
  if (eventId) return `/events/${encodeURIComponent(eventId)}`;
  return communityId ? communityLink(communityId) : '/events';
}

// ------------------------------------------------------------- connections

export function connectionRequestReceived(actorName: string, actorId: string): NotificationContent {
  const name = clean(actorName, 100) || DEFAULT_DISPLAY_NAME;
  return {
    category: 'CONNECTIONS',
    type: 'CONNECTION_REQUEST',
    title: 'New connection request',
    body: `${name} sent you a connection request.`,
    linkPath: personLink(actorId),
  };
}

export function connectionAccepted(actorName: string, actorId: string): NotificationContent {
  const name = clean(actorName, 100) || DEFAULT_DISPLAY_NAME;
  return {
    category: 'CONNECTIONS',
    type: 'CONNECTION_ACCEPTED',
    title: 'Connection request accepted',
    body: `${name} accepted your connection request.`,
    linkPath: personLink(actorId),
  };
}

// -------------------------------------------------------------- communities

export function communityJoinRequested(
  communityName: string,
  actorName: string,
  communityId: string,
): NotificationContent {
  return {
    category: 'COMMUNITIES',
    type: 'COMMUNITY_JOIN_REQUEST',
    title: 'New membership request',
    body: `${clean(actorName, 100) || DEFAULT_DISPLAY_NAME} asked to join ${clean(communityName, 80) || 'your community'}.`,
    linkPath: communityLink(communityId),
  };
}

export function communityRequestApproved(communityName: string, communityId: string): NotificationContent {
  return {
    category: 'COMMUNITIES',
    type: 'COMMUNITY_REQUEST_APPROVED',
    title: 'Membership request approved',
    body: `Your request to join ${clean(communityName, 80) || 'the community'} was approved.`,
    linkPath: communityLink(communityId),
  };
}

export function communityRequestRejected(communityName: string): NotificationContent {
  return {
    category: 'COMMUNITIES',
    type: 'COMMUNITY_REQUEST_REJECTED',
    title: 'Membership request update',
    body: `Your request to join ${clean(communityName, 80) || 'the community'} was not approved this time.`,
    linkPath: null,
  };
}

export function communityMemberRemoved(communityName: string): NotificationContent {
  return {
    category: 'COMMUNITIES',
    type: 'COMMUNITY_MEMBER_REMOVED',
    title: 'Community membership changed',
    body: `You are no longer a member of ${clean(communityName, 80) || 'the community'}.`,
    linkPath: '/communities',
  };
}

export function communityUpdated(communityName: string, communityId: string): NotificationContent {
  return {
    category: 'COMMUNITIES',
    type: 'COMMUNITY_UPDATE',
    title: 'Community update',
    body: `${clean(communityName, 80) || 'A community you belong to'} has new details.`,
    linkPath: communityLink(communityId),
  };
}

export function communityOwnership(communityName: string, communityId: string): NotificationContent {
  return {
    category: 'COMMUNITIES',
    type: 'COMMUNITY_OWNERSHIP',
    title: 'You are now the owner',
    body: `You are now the owner of ${clean(communityName, 80) || 'the community'}.`,
    linkPath: communityLink(communityId),
  };
}

// ------------------------------------------------------------------- events

function eventTitleOf(title: string | null | undefined): string {
  return clean(title, 120) || 'the event';
}

export function eventCreated(
  eventTitle: string,
  communityId: string | null | undefined,
  eventId?: string,
): NotificationContent {
  return {
    category: 'EVENTS',
    type: 'EVENT_CREATED',
    title: 'New community event',
    body: `A new event is open: ${eventTitleOf(eventTitle)}.`,
    linkPath: eventLink(communityId, eventId),
  };
}

export function eventUpdated(
  eventTitle: string,
  communityId: string | null | undefined,
  eventId?: string,
): NotificationContent {
  return {
    category: 'EVENTS',
    type: 'EVENT_UPDATED',
    title: 'Event updated',
    body: `Details changed for ${eventTitleOf(eventTitle)}. Check the new time or place.`,
    linkPath: eventLink(communityId, eventId),
  };
}

export function eventCancelled(
  eventTitle: string,
  communityId: string | null | undefined,
  eventId?: string,
): NotificationContent {
  return {
    category: 'EVENTS',
    type: 'EVENT_CANCELLED',
    title: 'Event cancelled',
    body: `${eventTitleOf(eventTitle)} was cancelled.`,
    linkPath: eventLink(communityId, eventId),
  };
}

export function eventRsvpConfirmed(
  eventTitle: string,
  communityId: string | null | undefined,
  eventId?: string,
): NotificationContent {
  return {
    category: 'EVENTS',
    type: 'EVENT_RSVP_CONFIRMED',
    title: 'Registration confirmed',
    body: `Your place is confirmed for ${eventTitleOf(eventTitle)}.`,
    linkPath: eventLink(communityId, eventId),
  };
}

export function eventRsvpCancelled(
  eventTitle: string,
  communityId: string | null | undefined,
  eventId?: string,
): NotificationContent {
  return {
    category: 'EVENTS',
    type: 'EVENT_RSVP_CANCELLED',
    title: 'Registration cancelled',
    body: `Your place for ${eventTitleOf(eventTitle)} was cancelled.`,
    linkPath: eventLink(communityId, eventId),
  };
}

export function eventRegistrationPending(
  eventTitle: string,
  eventId?: string,
): NotificationContent {
  return {
    category: 'EVENTS',
    type: 'EVENT_REGISTRATION_PENDING',
    title: 'Registration received',
    body: `Your registration for ${eventTitleOf(eventTitle)} is waiting for the organiser.`,
    linkPath: eventLink(null, eventId),
  };
}

export function eventRegistrationWaitlisted(
  eventTitle: string,
  eventId?: string,
): NotificationContent {
  return {
    category: 'EVENTS',
    type: 'EVENT_REGISTRATION_WAITLISTED',
    title: 'You are on the waitlist',
    body: `${eventTitleOf(eventTitle)} is full. We will tell you if a place opens.`,
    linkPath: eventLink(null, eventId),
  };
}

export function eventRegistrationApproved(
  eventTitle: string,
  eventId?: string,
): NotificationContent {
  return {
    category: 'EVENTS',
    type: 'EVENT_REGISTRATION_APPROVED',
    title: 'Registration approved',
    body: `Your place is confirmed for ${eventTitleOf(eventTitle)}.`,
    linkPath: eventLink(null, eventId),
  };
}

export function eventRegistrationRejected(
  eventTitle: string,
  eventId?: string,
): NotificationContent {
  return {
    category: 'EVENTS',
    type: 'EVENT_REGISTRATION_REJECTED',
    title: 'Registration not approved',
    body: `Your registration for ${eventTitleOf(eventTitle)} was not approved.`,
    linkPath: eventLink(null, eventId),
  };
}

export function eventWaitlistPromoted(
  eventTitle: string,
  eventId?: string,
): NotificationContent {
  return {
    category: 'EVENTS',
    type: 'EVENT_WAITLIST_PROMOTED',
    title: 'A place opened for you',
    body: `Your waitlisted place is now confirmed for ${eventTitleOf(eventTitle)}.`,
    linkPath: eventLink(null, eventId),
  };
}

export function eventReminder(
  eventTitle: string,
  eventId: string,
  hoursBefore: number,
): NotificationContent {
  return {
    category: 'EVENTS',
    type: 'EVENT_REMINDER',
    title: hoursBefore <= 1 ? 'Event starts in one hour' : 'Event starts tomorrow',
    body: `${eventTitleOf(eventTitle)} starts in about ${hoursBefore} ${hoursBefore === 1 ? 'hour' : 'hours'}.`,
    linkPath: eventLink(null, eventId),
  };
}

export function eventAnnouncement(
  eventTitle: string,
  eventId: string,
  announcementTitle: string,
): NotificationContent {
  return {
    category: 'EVENTS',
    type: 'EVENT_ANNOUNCEMENT',
    title: 'Event announcement',
    body: `${clean(announcementTitle, 120) || 'An update was posted'} for ${eventTitleOf(eventTitle)}.`,
    linkPath: eventLink(null, eventId),
  };
}

// ---------------------------------------------------------------- messaging

export function messageReceived(actorName: string, conversationId: string): NotificationContent {
  const name = clean(actorName, 100) || DEFAULT_DISPLAY_NAME;
  return {
    category: 'MESSAGING',
    type: 'MESSAGE_RECEIVED',
    title: 'New message',
    body: `${name} sent you a private message. Open Diaspora KE to read it.`,
    linkPath: `/messages/${encodeURIComponent(conversationId)}`,
  };
}

export function statusReaction(actorName: string): NotificationContent {
  const name = clean(actorName, 100) || DEFAULT_DISPLAY_NAME;
  return {
    category: 'MESSAGING',
    type: 'STATUS_REACTION',
    title: 'New reaction to your status',
    body: `${name} reacted to your status. Open Status to see your updates.`,
    linkPath: '/status',
  };
}

export function statusReply(actorName: string, conversationId: string): NotificationContent {
  const name = clean(actorName, 100) || DEFAULT_DISPLAY_NAME;
  return {
    category: 'MESSAGING',
    type: 'STATUS_REPLY',
    title: 'New reply to your status',
    body: `${name} replied privately to your status. Open the conversation to read it.`,
    linkPath: `/messages/${encodeURIComponent(conversationId)}`,
  };
}

// --------------------------------------------------------------- moderation

export function reportStatusUpdated(status: string): NotificationContent {
  const wording =
    status === 'ACTION_TAKEN'
      ? 'Action was taken on a report you sent.'
      : status === 'DISMISSED'
        ? 'A report you sent was reviewed and closed with no action.'
        : status === 'RESOLVED'
          ? 'A report you sent was resolved.'
          : 'A report you sent was updated.';
  return {
    category: 'MODERATION',
    type: 'REPORT_STATUS_CHANGED',
    title: 'Report update',
    body: wording,
    linkPath: '/reports',
  };
}

export function moderationAction(
  actionType: string,
  reason: string,
): NotificationContent {
  const safeReason = clean(reason, 240);
  const detail = safeReason ? ` Reason: ${safeReason}` : '';
  if (actionType === 'WARN_USER') {
    return {
      category: 'MODERATION',
      type: 'MODERATION_WARNING',
      title: 'Warning from moderation',
      body: `A moderator sent you a warning about your activity.${detail}`,
      linkPath: null,
    };
  }
  if (actionType === 'RESTRICT_MESSAGING') {
    return {
      category: 'MODERATION',
      type: 'MODERATION_RESTRICTION',
      title: 'Messaging restriction',
      body: `Your account cannot send private messages at this time.${detail}`,
      linkPath: '/account/restricted',
    };
  }
  if (actionType === 'SUSPEND_ACCOUNT') {
    return {
      category: 'MODERATION',
      type: 'MODERATION_SUSPENSION',
      title: 'Account suspended',
      body: `Your account was suspended. Sign in to see the account details.${detail}`,
      linkPath: '/account/restricted',
    };
  }
  return {
    category: 'MODERATION',
    type: 'MODERATION_CONTENT_REMOVED',
    title: 'Content removed',
    body: `A moderator removed content that was reported.${detail}`,
    linkPath: null,
  };
}

// ------------------------------------------------------------------ account

export function accountStatusChanged(status: string): NotificationContent {
  if (status === 'SUSPENDED') {
    return {
      category: 'ACCOUNT',
      type: 'ACCOUNT_SUSPENDED',
      title: 'Account status changed',
      body: 'Your Diaspora KE account was suspended. Open the account page to see what to do next.',
      linkPath: '/account/restricted',
    };
  }
  return {
    category: 'ACCOUNT',
    type: 'ACCOUNT_RESTORED',
    title: 'Account restored',
    body: 'Your Diaspora KE account is active again.',
    linkPath: '/dashboard',
  };
}
