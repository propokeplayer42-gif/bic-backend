/** Express 4 no captura los errores de funciones async: este envoltorio los manda al manejador de errores. */
export const ah = (fn) => (req, res, next) => {
  Promise.resolve()
    .then(() => fn(req, res, next))
    .catch(next);
};
