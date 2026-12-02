import { HttpError } from '../utils/errors.js';

export const PIEZAS_POR_CAJA_DEFAULT = 50;

/**
 * Pedidos. Reglas:
 *  - RF-22  cajas necesarias = ceil(cantidad / piezasPorCaja); nunca se generan de más
 *  - RF-15  el estatus se calcula: No iniciado -> Progreso -> Terminado
 *  - RF-14  solo se elimina un pedido "No iniciado"
 */
export function createPedidosService(db, lock) {
  const totalCajas = (p) => Math.ceil(p.cantidad / p.piezasPorCaja);

  function calcularSiguiente(p, hechas) {
    if (hechas.length >= totalCajas(p)) return null;

    const usadas = new Set(hechas.map((e) => e.caja));
    let caja = 1;
    while (usadas.has(caja)) caja++; // la caja no se repite dentro de un pedido

    const restantes = p.cantidad - hechas.reduce((s, e) => s + e.piezas, 0);
    const piezas = Math.min(p.piezasPorCaja, restantes);
    return piezas > 0 ? { caja, piezas } : null;
  }

  async function buscar(id) {
    const p = await db.pedidos.findOne({ id });
    if (!p) throw new HttpError(404, 'Pedido no encontrado');
    return p;
  }

  function toView(p, hechas) {
    const total = totalCajas(p);
    const cajasGeneradas = hechas.length;
    const sig = calcularSiguiente(p, hechas);
    return {
      ...p,
      totalCajas: total,
      cajasGeneradas,
      avance: Math.min(100, Math.round((cajasGeneradas / total) * 100)),
      estatus: cajasGeneradas === 0 ? 'No iniciado' : cajasGeneradas >= total ? 'Terminado' : 'Progreso',
      siguienteCaja: sig?.caja ?? null,
      siguientePiezas: sig?.piezas ?? null,
    };
  }

  /** Acepta números o texto numérico (Excel y CSV llegan de las dos formas). */
  const entero = (v) => {
    const n = typeof v === 'string' ? Number(v.trim()) : v;
    return typeof n === 'number' && Number.isInteger(n) && n > 0 ? n : null;
  };

  const get = async (id) => {
    const p = await buscar(id);
    return toView(p, await db.etiquetas.find({ pedidoId: p.id }));
  };

  return {
    /** Siguiente caja y piezas del pedido, o null si ya tiene todas sus etiquetas. */
    async siguiente(pedidoId) {
      const p = await buscar(pedidoId);
      return calcularSiguiente(p, await db.etiquetas.find({ pedidoId: p.id }));
    },

    async list() {
      const [pedidos, etiquetas] = await Promise.all([db.pedidos.find(), db.etiquetas.find()]);
      const porPedido = new Map();
      for (const e of etiquetas) {
        if (!porPedido.has(e.pedidoId)) porPedido.set(e.pedidoId, []);
        porPedido.get(e.pedidoId).push(e);
      }
      return pedidos.sort((a, b) => a.id - b.id).map((p) => toView(p, porPedido.get(p.id) ?? []));
    },

    get,

    /** RF-12: rows = [{ numero, cliente, producto, cantidad, piezasPorCaja? }] */
    importRows: (rows) =>
      lock.run(async () => {
        if (!Array.isArray(rows) || rows.length === 0) throw new HttpError(400, 'El archivo no contiene filas.');
        if (rows.length > 5000) throw new HttpError(400, 'Máximo 5000 filas por importación.');

        const errores = [];
        const nuevos = [];
        let omitidos = 0;
        const clave = (r) => `${r.numero}|${r.cliente}|${r.producto}`.toLowerCase();
        const existentes = new Set((await db.pedidos.find()).map(clave));

        for (const [i, r] of rows.entries()) {
          const fila = i + 2; // la fila 1 son los encabezados
          const reg = {
            numero: String(r?.numero ?? '').trim(),
            cliente: String(r?.cliente ?? '').trim(),
            producto: String(r?.producto ?? '').trim().toLowerCase(),
            cantidad: entero(r?.cantidad),
            piezasPorCaja: r?.piezasPorCaja == null || r.piezasPorCaja === '' ? PIEZAS_POR_CAJA_DEFAULT : entero(r.piezasPorCaja),
          };

          if (!reg.numero || !reg.cliente || !reg.producto) {
            errores.push(`Fila ${fila}: faltan pedido, cliente o producto.`);
          } else if (!reg.cantidad) {
            errores.push(`Fila ${fila}: la cantidad debe ser un entero mayor que cero.`);
          } else if (!reg.piezasPorCaja) {
            errores.push(`Fila ${fila}: las piezas por caja deben ser un entero mayor que cero.`);
          } else if (existentes.has(clave(reg))) {
            omitidos++;
          } else {
            existentes.add(clave(reg));
            nuevos.push({ id: await db.nextId('pedidos'), ...reg, fecha: new Date().toISOString() });
          }
        }

        await db.pedidos.insertMany(nuevos);
        return { agregados: nuevos.length, omitidos, errores };
      }),

    remove: (id) =>
      lock.run(async () => {
        const p = await get(id);
        if (p.estatus !== 'No iniciado') throw new HttpError(409, 'Solo se puede eliminar un pedido "No iniciado".');
        await db.pedidos.deleteOne({ id });
      }),
  };
}
