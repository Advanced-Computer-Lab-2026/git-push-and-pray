import cors from 'cors';
import express from 'express';
import { errorHandler, notFound } from './middleware/errorMiddleware.js';
import apiRouter from './routes/index.js';
import { devAuth } from './middleware/devAuth.js';

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use(devAuth);
app.get('/health', (req, res) => res.json({ success: true, message: 'GUC Schedule API is running.' }));
app.use('/api', apiRouter);
app.use(notFound); app.use(errorHandler);
export default app;
