import { config } from '../config.js';
import { createEmpleadosService } from './empleados.js';
import { createEtiquetasService } from './etiquetas.js';
import { createPedidosService } from './pedidos.js';

export function createServices(store, opciones = {}) {
  const pedidos = createPedidosService(store);
  const etiquetas = createEtiquetasService(store, pedidos, { horasTurno: config.horasTurno, ...opciones });
  const empleados = createEmpleadosService(store);
  return { pedidos, etiquetas, empleados };
}
