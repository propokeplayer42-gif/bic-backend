import { Router } from 'express';
import { ah } from '../utils/asyncHandler.js';

export default function empleadosRoutes({ empleados }) {
  const r = Router();

  r.get('/', ah(async (req, res) => res.json(await empleados.list())));
  r.post('/', ah(async (req, res) => res.status(201).json(await empleados.create(req.body))));
  r.put('/:numero', ah(async (req, res) => res.json(await empleados.update(req.params.numero, req.body))));
  r.delete(
    '/:numero',
    ah(async (req, res) => {
      await empleados.remove(req.params.numero, req.user);
      res.status(204).end();
    })
  );

  return r;
}
