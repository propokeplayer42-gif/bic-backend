import { HttpError } from './errors.js';

/** Id numérico de la ruta (`/:id`), o 400 si no lo es. */
export function idParam(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw new HttpError(400, 'Id inválido');
  return id;
}
