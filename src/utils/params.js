import { HttpError } from './errors.js';

export function idParam(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw new HttpError(400, 'Id inválido');
  return id;
}
