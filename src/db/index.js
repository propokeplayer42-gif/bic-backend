import { MemoryDb } from './memoryDb.js';
import { MongoDb } from './mongoDb.js';
import { seedIfEmpty } from './seed.js';

/** Con MONGODB_URI usa MongoDB; sin ella, un archivo JSON local (solo desarrollo). */
export async function createDb(config) {
  const db = config.mongoUri
    ? new MongoDb({ uri: config.mongoUri, dbName: config.mongoDb })
    : new MemoryDb({ file: config.dbFile });

  await db.init();
  await seedIfEmpty(db, {
    adminPassword: config.seedAdminPassword,
    operadorPassword: config.seedOperadorPassword,
    exigirPasswords: config.isProd,
  });
  return db;
}
