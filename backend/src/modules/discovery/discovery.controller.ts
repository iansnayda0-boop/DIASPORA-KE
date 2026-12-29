import type { Request, Response } from 'express';
import { success } from '../../utils/apiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { AppError } from '../../utils/AppError.js';
import * as discoveryService from './discovery.service.js';
import type { CitiesQuery, PeopleQuery } from './discovery.validation.js';

function currentUser(request: Request) {
  if (!request.auth) throw AppError.unauthorized();
  return request.auth;
}

function queryOf<T>(request: Request): T {
  return request.validatedQuery as T;
}

export const searchPeople = asyncHandler(async (request: Request, response: Response) => {
  const result = await discoveryService.searchMembers(
    currentUser(request),
    queryOf<PeopleQuery>(request),
  );
  response.json(success(result, 'People retrieved successfully'));
});

export const getSections = asyncHandler(async (request: Request, response: Response) => {
  const sections = await discoveryService.listDiscoverySections(currentUser(request));
  response.json(success(sections, 'Discovery suggestions retrieved successfully'));
});

export const getPerson = asyncHandler(async (request: Request, response: Response) => {
  const { id } = request.params as { id: string };
  const profile = await discoveryService.getMemberProfile(currentUser(request), id);
  response.json(success(profile, 'Member profile'));
});

export const getCountries = asyncHandler(async (request: Request, response: Response) => {
  const countries = await discoveryService.listCountries(currentUser(request));
  response.json(success(countries, 'Countries retrieved successfully'));
});

export const getCities = asyncHandler(async (request: Request, response: Response) => {
  const { country } = queryOf<CitiesQuery>(request);
  const cities = await discoveryService.listCities(currentUser(request), country);
  response.json(success(cities, 'Cities retrieved successfully'));
});

export const getLanguages = asyncHandler(async (request: Request, response: Response) => {
  const languages = await discoveryService.listLanguages(currentUser(request));
  response.json(success(languages, 'Languages retrieved successfully'));
});

export const getInterests = asyncHandler(async (request: Request, response: Response) => {
  const { q } = request.query as { q?: string };
  const interests = await discoveryService.listInterests(currentUser(request), q);
  response.json(success(interests, 'Interests retrieved successfully'));
});
