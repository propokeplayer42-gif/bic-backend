import { HttpError } from '../utils/errors.js';

export const PIEZAS_POR_CAJA_DEFAULT = 50;

/**
 * Pedidos. Reglas:
 *  - RF-22  cajas necesarias = ceil(cantidad / piezasPorCaja); nunca se generan de más
 *  - RF-15  el estatus se calcula: No iniciado -> Progreso -> Terminado
 *  - RF-14  solo se elimina un pedido "No iniciado"
 */
export function createPedidosService(store) {
  const etiquetasDe = (pedidoId) => store.data.etiquetas.filter((e) => e.pedidoId === pedidoId);
  const totalCajas = (p) => Math.ceil(p.cantidad / p.piezasPorCaja);

  /** Siguiente caja y piezas, dadas las etiquetas ya hechas del pedido; null si ya están todas. */
  function calcularSiguiente(p, hechas) {
    if (hechas.length >= totalCajas(p)) return null;

    const usadas = new Set(hechas.map((e) => e.caja));
    let caja = 1;
    while (usadas.has(caja)) caja++; // la caja no se repite dentro de un pedido

    const restantes = p.cantidad - hechas.reduce((s, e) => s + e.piezas, 0);
    const piezas = Math.min(p.piezasPorCaja, restantes);
    return piezas > 0 ? { caja, piezas } : null;
  }

  function buscar(id) {
    const p = store.data.pedidos.find((x) => x.id === id);
    if (!p) throw new HttpError(404, 'Pedido no encontrado');
    return p;
  }

  /** Siguiente caja y piezas del pedido; null si ya tiene todas sus etiquetas. 404 si no existe. */
  const siguiente = (pedidoId) => calcularSiguiente(buscar(pedidoId), etiquetasDe(pedidoId));

  const get = (id) => toView(buscar(id));

  function toView(p, hechas = etiquetasDe(p.id)) {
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

  /** Agrupa las etiquetas por pedido en una sola pasada (evita recorrerlas una vez por pedido). */
  function etiquetasPorPedido() {
    const mapa = new Map();
    for (const e of store.data.etiquetas) {
      if (!mapa.has(e.pedidoId)) mapa.set(e.pedidoId, []);
      mapa.get(e.pedidoId).push(e);
    }
    return mapa;
  }

  /** Acepta números o texto numérico (Excel y CSV llegan de las dos formas). */
  const entero = (v) => {
    const n = typeof v === 'string' ? Number(v.trim()) : v;
    return typeof n === 'number' && Number.isInteger(n) && n > 0 ? n : null;
  };

  return {
    siguiente,

    list() {
      const porPedido = etiquetasPorPedido();
      return store.data.pedidos.map((p) => toView(p, porPedido.get(p.id) ?? []));
    },

    get,

    /** RF-12: rows = [{ numero, cliente, producto, cantidad, piezasPorCaja? }] */
    importRows(rows) {
      if (!Array.isArray(rows) || rows.length === 0) throw new HttpError(400, 'El archivo no contiene filas.');
      if (rows.length > 5000) throw new HttpError(400, 'Máximo 5000 filas por importación.');

      const errores = [];
      const nuevos = [];
      let omitidos = 0;
      const clave = (r) => `${r.numero}|${r.cliente}|${r.producto}`.toLowerCase();
      const existentes = new Set(store.data.pedidos.map(clave));

      rows.forEach((r, i) => {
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
          nuevos.push({ id: store.nextId('pedidos'), ...reg, fecha: new Date().toISOString() });
        }
      });

      if (nuevos.length) {
        store.data.pedidos.push(...nuevos);
        store.save();
      }
      return { agregados: nuevos.length, omitidos, errores };
    },

    remove(id) {
      const p = get(id);
      if (p.estatus !== 'No iniciado') throw new HttpError(409, 'Solo se puede eliminar un pedido "No iniciado".');
      store.data.pedidos = store.data.pedidos.filter((x) => x.id !== id);
      store.save();
    },
  };
}
