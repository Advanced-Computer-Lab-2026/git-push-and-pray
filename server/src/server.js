import app from './app.js';
import { connectDatabase } from './config/database.js';
import { env } from './config/env.js';

async function startServer() {
  try {
    await connectDatabase();
  } catch (error) {
    console.error('MongoDB connection failed:', error.message);
    if (error.code === 'ECONNREFUSED' && error.message.includes('querySrv')) {
      console.error(
        'The DNS resolver refused the MongoDB SRV lookup. Set MONGODB_DNS_SERVERS to reachable DNS server IPs and restart.',
      );
    }
    process.exitCode = 1;
    return;
  }

  app.listen(env.port, () => {
    console.info(`API listening on port ${env.port}`);
  });
}

startServer();