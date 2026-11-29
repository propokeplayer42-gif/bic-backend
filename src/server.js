import { createApp } from './app.js';
import { config } from './config.js';
import { seedData } from './db/seed.js';
import { Store } from './db/store.js';

if (!process.env.JWT_SECRET) {
  console.warn('⚠  JWT_SECRET no está definido; usando un secreto de desarrollo. Crea el archivo .env.');
}

const store = new Store(config.dbFile, seedData);
const app = createApp(store);

app.listen(config.port, () => {
  console.log(`API BIC escuchando en http://localhost:${config.port}`);
  console.log(`Base de datos local: ${config.dbFile}`);
});
