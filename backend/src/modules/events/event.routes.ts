import { Router } from 'express';
import { authenticate, requireVerifiedEmail } from '../../middleware/authenticate.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validateRequest.js';
import {
  attendeesQuerySchema,
  createEventSchema,
  eventCitiesQuerySchema,
  eventIdSchema,
  eventImageQuerySchema,
  eventImageSchema,
  eventQuerySchema,
  updateEventSchema,
} from './event.validation.js';
import {
  cancelEvent,
  cancelRsvp,
  createEvent,
  getEvent,
  getCities,
  getCountries,
  listAttendees,
  listCategories,
  listEvents,
  listMyEvents,
  removeImage,
  rsvp,
  setImage,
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
