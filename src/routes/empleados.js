import { Router } from 'express';

export default function empleadosRoutes({ empleados }) {
  const r = Router();

  r.get('/', (req, res) => res.json(empleados.list()));
  r.post('/', (req, res) => res.status(201).json(empleados.create(req.body)));
  r.put('/:numero', (req, res) => res.json(empleados.update(req.params.numero, req.body)));
  r.delete('/:numero', (req, res) => {
    empleados.remove(req.params.numero, req.user);
    res.status(204).end();
  });

  return r;
}
