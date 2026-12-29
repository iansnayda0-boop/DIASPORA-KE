import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { validateParams, validateQuery } from '../../middleware/validateRequest.js';
import {
  citiesQuerySchema,
  peopleQuerySchema,
  personIdSchema,
} from './discovery.validation.js';
import {
  getCities,
  getCountries,
  getInterests,
  getLanguages,
  getPerson,
  getSections,
  searchPeople,
} from './discovery.controller.js';

/**
 * People discovery. Every route needs a valid access token: the brief limits
 * discovery to authenticated members, and RLS uses the same token.
 */
export const discoveryRouter = Router();

discoveryRouter.use(authenticate());

discoveryRouter.get('/people', validateQuery(peopleQuerySchema), searchPeople);
discoveryRouter.get('/sections', getSections);
discoveryRouter.get(
  '/people/:id',
  validateParams(personIdSchema),
  getPerson,
);
discoveryRouter.get('/countries', getCountries);
discoveryRouter.get('/cities', validateQuery(citiesQuerySchema), getCities);
discoveryRouter.get('/languages', getLanguages);
discoveryRouter.get('/interests', getInterests);
