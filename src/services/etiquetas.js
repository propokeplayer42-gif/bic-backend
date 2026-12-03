import { HttpError } from '../utils/errors.js';

/**
 * Etiquetas. Reglas:
 *  - RF-05  caja y piezas se asignan en automático (nunca las manda el cliente)
 *  - RF-10  reimprimir, editar y eliminar; el operador solo elimina las suyas dentro de su turno
 *  - RF-21  bitácora de quién y cuándo edita, reimprime o elimina
 */
export function createEtiquetasService(db, pedidos, lock, { horasTurno }) {
  const enTurno = (e, actor) =>
    actor.rol === 'Operador' &&
    e.empleado === actor.numero &&
    Date.now() - new Date(e.fecha).getTime() < horasTurno * 3600 * 1000;

  /** `delTurno` le dice al frontend si `actor` puede eliminarla y si entra en su reporte del turno. */
  const vista = (e, actor, p, emp) => ({
    ...e,
    pedido: p?.numero,
    cliente: p?.cliente,
    producto: p?.producto,
    operador: emp ? `${emp.nombre} ${emp.apellido}` : e.empleado,
    delTurno: enTurno(e, actor),
  });

  const vistaDe = async (e, actor) =>
    vista(e, actor, await db.pedidos.findOne({ id: e.pedidoId }), await db.empleados.findOne({ numero: e.empleado }));

  const buscar = async (id) => {
    const e = await db.etiquetas.findOne({ id });
    if (!e) throw new HttpError(404, 'Etiqueta no encontrada');
    return e;
  };

  const bitacora = async (etiquetaId, accion, actor) =>
    db.auditoria.insertOne({
      id: await db.nextId('auditoria'),
      etiquetaId,
      accion,
      empleado: actor.numero,
      nombre: `${actor.nombre} ${actor.apellido}`,
      fecha: new Date().toISOString(),
    });

  return {
    async list(actor) {
      const [etiquetas, listaPedidos, empleados] = await Promise.all([db.etiquetas.find(), db.pedidos.find(), db.empleados.find()]);
      const pedidosPorId = new Map(listaPedidos.map((p) => [p.id, p]));
      const empleadosPorNumero = new Map(empleados.map((x) => [x.numero, x]));
      return etiquetas
        .map((e) => vista(e, actor, pedidosPorId.get(e.pedidoId), empleadosPorNumero.get(e.empleado)))
        .sort((a, b) => b.id - a.id);
    },

    async auditoria() {
      return (await db.auditoria.find()).sort((a, b) => b.id - a.id);
    },

    create: (pedidoId, actor) =>
      lock.run(async () => {
        const sig = await pedidos.siguiente(pedidoId);
        if (!sig) throw new HttpError(409, 'Este pedido ya tiene todas sus etiquetas generadas.');

        const nueva = {
          id: await db.nextId('etiquetas'),
          pedidoId,
          caja: sig.caja,
          piezas: sig.piezas,
          empleado: actor.numero,
          fecha: new Date().toISOString(),
        };
        await db.etiquetas.insertOne(nueva);
        return vistaDe(nueva, actor);
      }),

    /** De una etiqueta impresa solo se edita pedido, cliente y producto (documento de requerimientos). */
    update: (id, pedidoId, actor) =>
      lock.run(async () => {
        const e = await buscar(id);
        if (e.pedidoId === pedidoId) return vistaDe(e, actor);
        const sig = await pedidos.siguiente(pedidoId);
        if (!sig) throw new HttpError(409, 'El pedido elegido ya tiene todas sus etiquetas generadas.');

        const cambios = { pedidoId, caja: sig.caja, piezas: sig.piezas };
        await db.etiquetas.updateOne({ id }, cambios);
        await bitacora(id, 'Editada', actor);
        return vistaDe({ ...e, ...cambios }, actor);
      }),

    remove: (id, actor) =>
      lock.run(async () => {
        const e = await buscar(id);
        if (!enTurno(e, actor)) throw new HttpError(403, 'Solo puedes eliminar tus etiquetas generadas en tu turno.');
        await db.etiquetas.deleteOne({ id });
        await bitacora(id, 'Eliminada', actor);
      }),

    async reimprimir(id, actor) {
      await buscar(id);
      await bitacora(id, 'Reimpresa', actor);
    },
  };
}
