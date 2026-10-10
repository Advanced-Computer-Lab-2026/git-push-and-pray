import { fileURLToPath } from 'node:url';
import { seedDatabase } from '../../../scripts/seed.mjs';

export const seedNotifications = seedDatabase;

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  seedDatabase().catch((error) => {
    console.error('Database seeding failed:', error);
    process.exitCode = 1;
  });
}
