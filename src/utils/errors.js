export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** La base de datos rechazó un registro por violar un índice único. */
export class DuplicateKeyError extends Error {
  constructor(message = 'Registro duplicado') {
    super(message);
  }
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'El archivo es demasiado grande' });
  if (err instanceof DuplicateKeyError) {
    return res.status(409).json({ error: 'Ese registro ya existe o alguien más lo generó al mismo tiempo. Intenta de nuevo.' });
  }

  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Error interno del servidor' : err.message });
}
