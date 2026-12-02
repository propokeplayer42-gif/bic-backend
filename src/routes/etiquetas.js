import { Router } from 'express';
import { requireRole } from '../middleware/auth.js';
import { ah } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/errors.js';
import { idParam } from '../utils/params.js';

const pedidoIdDe = (req) => {
  const id = Number(req.body?.pedidoId);
  if (!Number.isInteger(id)) throw new HttpError(400, 'Selecciona cliente, pedido y producto.');
  return id;
};

export default function etiquetasRoutes({ etiquetas }) {
  const r = Router();

  r.get('/', ah(async (req, res) => res.json(await etiquetas.list(req.user))));

  r.get('/auditoria', requireRole('Administrador'), ah(async (req, res) => res.json(await etiquetas.auditoria())));

  // RF-07: guardar la etiqueta (solo el operador las genera)
  r.post(
    '/',
    requireRole('Operador'),
    ah(async (req, res) => {
      res.status(201).json(await etiquetas.create(pedidoIdDe(req), req.user));
    })
  );

  r.put('/:id', ah(async (req, res) => res.json(await etiquetas.update(idParam(req), pedidoIdDe(req), req.user))));

  r.delete(
    '/:id',
    requireRole('Operador'),
    ah(async (req, res) => {
      await etiquetas.remove(idParam(req), req.user);
      res.status(204).end();
    })
  );

  r.post(
    '/:id/reimpresion',
    ah(async (req, res) => {
      await etiquetas.reimprimir(idParam(req), req.user);
      res.status(204).end();
    })
  );

  return r;
}
