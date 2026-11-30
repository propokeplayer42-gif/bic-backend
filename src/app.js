import cors from 'cors';
import express from 'express';
import { config } from './config.js';
import { authenticate, requireRole } from './middleware/auth.js';
import authRoutes from './routes/auth.js';
import empleadosRoutes from './routes/empleados.js';
import etiquetasRoutes from './routes/etiquetas.js';
import pedidosRoutes from './routes/pedidos.js';
import { createServices } from './services/index.js';
import { errorHandler, HttpError } from './utils/errors.js';

export function createApp(store) {
  const services = createServices(store);
  const auth = authenticate(services.empleados);

  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', config.trustProxy);
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (req, res) => res.json({ ok: true }));

  app.use('/api/auth', authRoutes(services, auth));
  app.use('/api/pedidos', auth, pedidosRoutes(services));
  app.use('/api/etiquetas', auth, etiquetasRoutes(services));
  app.use('/api/empleados', auth, requireRole('Administrador'), empleadosRoutes(services));

  app.use((req, res, next) => next(new HttpError(404, 'Ruta no encontrada')));
  app.use(errorHandler);
  return app;
}
