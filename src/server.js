import { createApp } from './app.js';
import { config, validarProduccion } from './config.js';
import { createDb } from './db/index.js';

validarProduccion();

const db = await createDb(config);
const app = createApp(db);

const server = app.listen(config.port, () => {
  console.log(`API BIC escuchando en el puerto ${config.port}`);
  console.log(config.mongoUri ? 'Base de datos: MongoDB (externa)' : `Base de datos local: ${config.dbFile}`);
});

const cerrar = async () => {
  server.close();
  await db.close();
  process.exit(0);
};
process.on('SIGTERM', cerrar);
process.on('SIGINT', cerrar);
