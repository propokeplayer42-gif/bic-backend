import { Router } from 'express';
import { requireRole } from '../middleware/auth.js';
import { idParam } from '../utils/params.js';

export default function pedidosRoutes({ pedidos }) {
  const r = Router();
  const admin = requireRole('Administrador');

  r.get('/', (req, res) => res.json(pedidos.list()));

  r.post('/import', admin, (req, res) => res.json(pedidos.importRows(req.body?.rows)));

  r.delete('/:id', admin, (req, res) => {
    pedidos.remove(idParam(req));
    res.status(204).end();
  });

  return r;
}
