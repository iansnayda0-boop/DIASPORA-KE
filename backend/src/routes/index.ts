import { Router } from 'express';
import healthRoutes from './health.routes.js';
import authRouter from '../modules/auth/auth.routes.js';
import { interestsRouter, profilesRouter } from '../modules/profiles/profile.routes.js';
import { discoveryRouter } from '../modules/discovery/discovery.routes.js';
import { communityRouter } from '../modules/communities/community.routes.js';

const apiRouter = Router();

apiRouter.use('/health', healthRoutes);
apiRouter.use('/auth', authRouter);
apiRouter.use('/profiles', profilesRouter);
apiRouter.use('/interests', interestsRouter);
apiRouter.use('/discovery', discoveryRouter);
apiRouter.use('/communities', communityRouter);

// Later phases mount their route groups here:
// events, connections, conversations, messages, blocks, reports,
// notifications, admin.

export default apiRouter;
