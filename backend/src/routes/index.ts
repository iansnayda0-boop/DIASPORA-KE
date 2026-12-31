import { Router } from 'express';
import healthRoutes from './health.routes.js';
import authRouter from '../modules/auth/auth.routes.js';
import { interestsRouter, profilesRouter } from '../modules/profiles/profile.routes.js';
import { discoveryRouter } from '../modules/discovery/discovery.routes.js';
import { communityRouter } from '../modules/communities/community.routes.js';
import { eventRouter } from '../modules/events/event.routes.js';
import { connectionRouter } from '../modules/connections/connection.routes.js';
import { adminRouter } from '../modules/admin/admin.routes.js';
import { moderationRouter } from '../modules/moderation/moderation.routes.js';
import { messagingRouter } from '../modules/messaging/messaging.routes.js';
import { statusRouter } from '../modules/statuses/status.routes.js';
import { verificationRouter } from '../modules/verification/verification.routes.js';
import { blockRouter, reportRouter } from '../modules/safety/safety.routes.js';
import {
  notificationPreferencesRouter,
  notificationRouter,
} from '../modules/notifications/notification.routes.js';

const apiRouter = Router();

apiRouter.use('/health', healthRoutes);
apiRouter.use('/auth', authRouter);
apiRouter.use('/profiles', profilesRouter);
apiRouter.use('/interests', interestsRouter);
apiRouter.use('/discovery', discoveryRouter);
apiRouter.use('/communities', communityRouter);
apiRouter.use('/events', eventRouter);
apiRouter.use('/connections', connectionRouter);
apiRouter.use('/admin', adminRouter);
apiRouter.use('/moderation', moderationRouter);
apiRouter.use('/conversations', messagingRouter);
apiRouter.use('/statuses', statusRouter);
apiRouter.use('/blocks', blockRouter);
apiRouter.use('/reports', reportRouter);
apiRouter.use('/notifications', notificationRouter);
apiRouter.use('/notification-preferences', notificationPreferencesRouter);
apiRouter.use('/verification', verificationRouter);

export default apiRouter;
