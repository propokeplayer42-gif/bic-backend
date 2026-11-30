import { HttpError } from '../utils/errors.js';

/**
 * Etiquetas. Reglas:
 *  - RF-05  caja y piezas se asignan en automático (nunca las manda el cliente)
 *  - RF-10  reimprimir, editar y eliminar; el operador solo elimina las suyas dentro de su turno
 *  - RF-21  bitácora de quién y cuándo edita, reimprime o elimina
 */
export function createEtiquetasService(store, pedidos, { horasTurno = 12 } = {}) {
  /** Solo el operador que la generó, dentro de su turno, puede eliminarla. */
  const enTurno = (e, actor) =>
    actor.rol === 'Operador' &&
    e.empleado === actor.numero &&
    Date.now() - new Date(e.fecha).getTime() < horasTurno * 3600 * 1000;

  /** Etiqueta con los datos de su pedido y operador; `delTurno` dice si `actor` la generó en su turno actual. */
  const vista = (
    e,
    actor,
    p = store.data.pedidos.find((x) => x.id === e.pedidoId),
    emp = store.data.empleados.find((x) => x.numero === e.empleado)
  ) => ({
    ...e,
    pedido: p?.numero,
    cliente: p?.cliente,
    producto: p?.producto,
    operador: emp ? `${emp.nombre} ${emp.apellido}` : e.empleado,
    delTurno: enTurno(e, actor),
  });

  const buscar = (id) => {
    const e = store.data.etiquetas.find((x) => x.id === id);
    if (!e) throw new HttpError(404, 'Etiqueta no encontrada');
    return e;
  };

  const bitacora = (etiquetaId, accion, actor) => {
    store.data.auditoria.push({
      id: store.nextId('auditoria'),
      etiquetaId,
      accion,
      empleado: actor.numero,
      nombre: `${actor.nombre} ${actor.apellido}`,
      fecha: new Date().toISOString(),
    });
  };

  return {
    list(actor) {
      const pedidosPorId = new Map(store.data.pedidos.map((p) => [p.id, p]));
      const empleadosPorNumero = new Map(store.data.empleados.map((x) => [x.numero, x]));
      return store.data.etiquetas
        .map((e) => vista(e, actor, pedidosPorId.get(e.pedidoId), empleadosPorNumero.get(e.empleado)))
        .sort((a, b) => b.id - a.id);
    },

    auditoria: () => [...store.data.auditoria].reverse(),

    create(pedidoId, actor) {
      const sig = pedidos.siguiente(pedidoId);
      if (!sig) throw new HttpError(409, 'Este pedido ya tiene todas sus etiquetas generadas.');

      const nueva = {
        id: store.nextId('etiquetas'),
        pedidoId,
        caja: sig.caja,
        piezas: sig.piezas,
        empleado: actor.numero,
        fecha: new Date().toISOString(),
      };
      store.data.etiquetas.push(nueva);
      store.save();
      return vista(nueva, actor);
    },

    /** Edita pedido / cliente / producto (se elige otra línea de pedido); caja y piezas se reasignan. */
    update(id, pedidoId, actor) {
      const e = buscar(id);
      if (e.pedidoId === pedidoId) return vista(e, actor);
      const sig = pedidos.siguiente(pedidoId);
      if (!sig) throw new HttpError(409, 'El pedido elegido ya tiene todas sus etiquetas generadas.');

      e.pedidoId = pedidoId;
      e.caja = sig.caja;
      e.piezas = sig.piezas;
      bitacora(id, 'Editada', actor);
      store.save();
      return vista(e, actor);
    },

    remove(id, actor) {
      const e = buscar(id);
      if (!enTurno(e, actor)) throw new HttpError(403, 'Solo puedes eliminar tus etiquetas generadas en tu turno.');
      store.data.etiquetas = store.data.etiquetas.filter((x) => x.id !== id);
      bitacora(id, 'Eliminada', actor);
      store.save();
    },

    reimprimir(id, actor) {
      buscar(id);
      bitacora(id, 'Reimpresa', actor);
      store.save();
    },
  };
}
