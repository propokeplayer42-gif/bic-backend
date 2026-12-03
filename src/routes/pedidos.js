import { Router } from 'express';
import { requireRole } from '../middleware/auth.js';
import { ah } from '../utils/asyncHandler.js';
import { idParam } from '../utils/params.js';

export default function pedidosRoutes({ pedidos }) {
  const r = Router();
  const admin = requireRole('Administrador');

  r.get('/', ah(async (req, res) => res.json(await pedidos.list())));

  r.post('/import', admin, ah(async (req, res) => res.json(await pedidos.importRows(req.body?.rows))));

  r.delete(
    '/:id',
    admin,
    ah(async (req, res) => {
      await pedidos.remove(idParam(req));
      res.status(204).end();
    })
  );

  return r;
}
