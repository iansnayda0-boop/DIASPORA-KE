export { notificationRouter, notificationPreferencesRouter } from './notification.routes.js';
export * from './services/notificationTriggers.service.js';
export { dispatchPendingEmails, notify } from './services/notificationDispatcher.service.js';
export {
  isCategoryEnabledByPreference,
  DEFAULT_PREFERENCES,
  ALWAYS_ON_CATEGORIES,
} from './services/notificationPreference.service.js';
