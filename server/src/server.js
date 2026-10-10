import app from './app.js';
import { connectDatabase } from './config/database.js';
import { env } from './config/env.js';

connectDatabase().catch((error) => {
  console.error('MongoDB connection failed:', error.message);
});

app.listen(env.port, () => {
  console.info(`API listening on port ${env.port}`);
});