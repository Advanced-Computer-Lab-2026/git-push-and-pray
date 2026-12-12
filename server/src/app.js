import cors from 'cors';
import express from 'express';
import { env } from './config/env.js';
import { errorHandler, notFound } from './middleware/errorMiddleware.js';
import apiRouter from './routes/index.js';

const app = express();

app.use(
  cors({
    origin: (origin, callback) => {
      if (
        !origin ||
        /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ||
        origin === env.clientUrl
      ) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
  }),
);

app.use(express.json());

app.get('/health', (req, res) => res.json({ success: true, message: 'GUC Schedule API is running.', databaseReady: app.locals.databaseReady?.() ?? false }));

app.use('/api', (req, res, next) => {
  if (app.locals.databaseReady && !app.locals.databaseReady()) {
    return res.set('Retry-After', '2').status(503).json({
      success: false, message: 'The database is reconnecting or starting up. Please retry shortly.',
    });
  }
  next();
}, apiRouter);

app.use(notFound);
app.use(errorHandler);

export default app;
