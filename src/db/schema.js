/**
 * Colecciones y sus índices únicos. Las dos bases de datos (memoria/archivo y MongoDB) los aplican igual.
 *  - etiquetas {pedidoId, caja}: la caja no se repite dentro de un pedido, aunque dos operadores generen a la vez.
 *  - pedidos {numero, cliente, producto}: una línea de pedido no se duplica.
 */
export const INDICES = {
  empleados: [['numero']],
  pedidos: [['id'], ['numero', 'cliente', 'producto']],
  etiquetas: [['id'], ['pedidoId', 'caja']],
  auditoria: [['id']],
};

export const COLECCIONES = Object.keys(INDICES);
