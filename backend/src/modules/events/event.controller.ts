import type { Request, Response } from 'express';
import { success } from '../../utils/apiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { AppError } from '../../utils/AppError.js';
import * as eventService from './event.service.js';
import type {
  AttendeesQuery,
  CreateEventInput,
  EventAnnouncementInput,
  EventImageInput,
  EventQuery,
  UpdateEventInput,
} from './event.validation.js';

function currentUser(request: Request) {
  if (!request.auth) throw AppError.unauthorized();
  return request.auth;
}

function queryOf<T>(request: Request): T {
  return request.validatedQuery as T;
}

function idOf(request: Request): string {
  return (request.params as { id: string }).id;
}

export const listEvents = asyncHandler(async (request: Request, response: Response) => {
  const page = await eventService.listEvents(currentUser(request), queryOf<EventQuery>(request));
  response.json(success(page, 'Events retrieved successfully'));
});

export const getEvent = asyncHandler(async (request: Request, response: Response) => {
  const event = await eventService.getEvent(currentUser(request), idOf(request));
  response.json(success(event, 'Event details'));
});

export const listMyEvents = asyncHandler(async (request: Request, response: Response) => {
  const view = await eventService.listMyEvents(currentUser(request));
  response.json(success(view, 'Your events'));
});

export const createEvent = asyncHandler(async (request: Request, response: Response) => {
  const event = await eventService.createEvent(
    currentUser(request),
    request.body as CreateEventInput,
  );
  response.status(201).json(success(event, 'Event created successfully'));
});

export const updateEvent = asyncHandler(async (request: Request, response: Response) => {
  const event = await eventService.updateEvent(
    currentUser(request),
    idOf(request),
    request.body as UpdateEventInput,
  );
  response.json(success(event, 'Event updated successfully'));
});

export const cancelEvent = asyncHandler(async (request: Request, response: Response) => {
  const event = await eventService.cancelEvent(currentUser(request), idOf(request));
  response.json(success(event, 'Event cancelled'));
});

export const rsvp = asyncHandler(async (request: Request, response: Response) => {
  const event = await eventService.rsvp(currentUser(request), idOf(request));
  response.json(success(event, 'Your RSVP was saved'));
});

export const cancelRsvp = asyncHandler(async (request: Request, response: Response) => {
  const event = await eventService.cancelRsvp(currentUser(request), idOf(request));
  response.json(success(event, 'Your RSVP was cancelled'));
});

export const listAttendees = asyncHandler(async (request: Request, response: Response) => {
  const page = await eventService.listAttendees(
    currentUser(request),
    idOf(request),
    queryOf<AttendeesQuery>(request),
  );
  response.json(success(page, 'Event attendees'));
});

export const reviewRegistration = asyncHandler(async (request: Request, response: Response) => {
  const { userId } = request.params as { userId: string };
  const { decision } = request.body as { decision: 'APPROVE' | 'REJECT' };
  const attendee = await eventService.reviewRegistration(
    currentUser(request),
    idOf(request),
    userId,
    decision,
  );
  response.json(success(attendee, 'Registration reviewed'));
});

export const listAnnouncements = asyncHandler(async (request: Request, response: Response) => {
  const announcements = await eventService.listAnnouncements(currentUser(request), idOf(request));
  response.json(success(announcements, 'Event announcements'));
});

export const createAnnouncement = asyncHandler(async (request: Request, response: Response) => {
  const announcement = await eventService.createAnnouncement(
    currentUser(request),
    idOf(request),
    request.body as EventAnnouncementInput,
  );
  response.status(201).json(success(announcement, 'Announcement posted'));
});

export const listCategories = asyncHandler(async (request: Request, response: Response) => {
  const categories = await eventService.listCategories(currentUser(request));
  response.json(success(categories, 'Event categories'));
});

export const getCountries = asyncHandler(async (request: Request, response: Response) => {
  const countries = await eventService.listCountries(currentUser(request));
  response.json(success(countries, 'Event countries'));
});

export const getCities = asyncHandler(async (request: Request, response: Response) => {
  const { country } = queryOf<{ country?: string }>(request);
  const cities = await eventService.listCities(currentUser(request), country);
  response.json(success(cities, 'Event cities'));
});

export const saveEvent = asyncHandler(async (request: Request, response: Response) => {
  const event = await eventService.setEventSaved(currentUser(request), idOf(request), true);
  response.json(success(event, 'Event saved'));
});

export const unsaveEvent = asyncHandler(async (request: Request, response: Response) => {
  const event = await eventService.setEventSaved(currentUser(request), idOf(request), false);
  response.json(success(event, 'Event removed from saved'));
});

export const setImage = asyncHandler(async (request: Request, response: Response) => {
  const event = await eventService.setEventImage(
    currentUser(request),
    idOf(request),
    request.body as EventImageInput,
  );
  response.json(success(event, 'Event image saved'));
});

export const removeImage = asyncHandler(async (request: Request, response: Response) => {
  const { kind } = queryOf<{ kind: 'poster' | 'cover' }>(request);
  const event = await eventService.removeEventImage(currentUser(request), idOf(request), kind);
  response.json(success(event, 'Event image removed'));
});
