/**
 * Candado de escritura: las operaciones que leen y luego escriben (generar una caja, importar pedidos…)
 * se ejecutan una a la vez dentro de este proceso. El índice único de la base de datos es la segunda defensa.
 */
export function createLock() {
  let cola = Promise.resolve();
  return {
    run(fn) {
      const resultado = cola.then(fn);
      cola = resultado.catch(() => {});
      return resultado;
    },
  };
}
