import express, { type Application } from 'express';
import cors from 'cors';
import apiRouter from './routes/index.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { config } from './config/env.js';

export function createApp(): Application {
  const app = express();

  app.disable('x-powered-by');
  app.use(
    cors({
      origin: config.frontendUrl,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: '100kb' }));

  app.use('/api', apiRouter);
  app.get('/', (_req, res) => {
    res.redirect('/api/health');
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
