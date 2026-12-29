import { Router } from 'express';
import { authenticate, requireVerifiedEmail } from '../../middleware/authenticate.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validateRequest.js';
import {
  attendeesQuerySchema,
  createEventSchema,
  eventAnnouncementSchema,
  eventCitiesQuerySchema,
  eventIdSchema,
  eventImageQuerySchema,
  eventImageSchema,
  eventQuerySchema,
  eventRegistrationUserSchema,
  reviewRegistrationSchema,
  updateEventSchema,
} from './event.validation.js';
import {
  cancelEvent,
  cancelRsvp,
  createAnnouncement,
  createEvent,
  getEvent,
  getCities,
  getCountries,
  listAnnouncements,
  listAttendees,
  listCategories,
  listEvents,
  listMyEvents,
  removeImage,
  reviewRegistration,
  rsvp,
  saveEvent,
  setImage,
  unsaveEvent,
  updateEvent,
} from './event.controller.js';

export const eventRouter = Router();

eventRouter.use(authenticate());

eventRouter.get('/categories', listCategories);
eventRouter.get('/countries', getCountries);
eventRouter.get('/cities', validateQuery(eventCitiesQuerySchema), getCities);

eventRouter.get('/me', listMyEvents);

eventRouter.get('/', validateQuery(eventQuerySchema), listEvents);
eventRouter.post(
  '/',
  requireVerifiedEmail(),
  validateBody(createEventSchema),
  createEvent,
);

eventRouter.get('/:id', validateParams(eventIdSchema), getEvent);
eventRouter.patch(
  '/:id',
  requireVerifiedEmail(),
  validateParams(eventIdSchema),
  validateBody(updateEventSchema),
  updateEvent,
);

eventRouter.post(
  '/:id/cancel',
  requireVerifiedEmail(),
  validateParams(eventIdSchema),
  cancelEvent,
);

eventRouter.post(
  '/:id/rsvp',
  requireVerifiedEmail(),
  validateParams(eventIdSchema),
  rsvp,
);

eventRouter.delete(
  '/:id/rsvp',
  requireVerifiedEmail(),
  validateParams(eventIdSchema),
  cancelRsvp,
);

eventRouter.get(
  '/:id/attendees',
  validateParams(eventIdSchema),
  validateQuery(attendeesQuerySchema),
  listAttendees,
);

eventRouter.post(
  '/:id/registrations/:userId/review',
  requireVerifiedEmail(),
  validateParams(eventRegistrationUserSchema),
  validateBody(reviewRegistrationSchema),
  reviewRegistration,
);

eventRouter.post('/:id/save', requireVerifiedEmail(), validateParams(eventIdSchema), saveEvent);
eventRouter.delete('/:id/save', requireVerifiedEmail(), validateParams(eventIdSchema), unsaveEvent);

eventRouter.get('/:id/announcements', validateParams(eventIdSchema), listAnnouncements);

eventRouter.post(
  '/:id/announcements',
  requireVerifiedEmail(),
  validateParams(eventIdSchema),
  validateBody(eventAnnouncementSchema),
  createAnnouncement,
);

eventRouter.put(
  '/:id/image',
  requireVerifiedEmail(),
  validateParams(eventIdSchema),
  validateBody(eventImageSchema),
  setImage,
);

eventRouter.delete(
  '/:id/image',
  requireVerifiedEmail(),
  validateParams(eventIdSchema),
  validateQuery(eventImageQuerySchema),
  removeImage,
);
