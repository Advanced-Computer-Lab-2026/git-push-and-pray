import cors from 'cors';
import express from 'express';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { errorHandler, notFound } from './middleware/errorMiddleware.js';
import apiRouter from './routes/index.js';

const app = express();
app.use(cors({
  origin: true, // Allow any origin for development
  credentials: true
}));
app.use(cookieParser());
app.use(express.json());
app.get('/health', (req, res) => res.json({ success: true, message: 'GUC Schedule API is running.' }));
app.use('/api', apiRouter);
app.use(notFound); app.use(errorHandler);
export default app;
