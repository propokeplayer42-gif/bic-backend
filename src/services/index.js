import { config } from '../config.js';
import { createEmpleadosService } from './empleados.js';
import { createEtiquetasService } from './etiquetas.js';
import { createPedidosService } from './pedidos.js';

export function createServices(store) {
  const pedidos = createPedidosService(store);
  const etiquetas = createEtiquetasService(store, pedidos, { horasTurno: config.horasTurno });
  const empleados = createEmpleadosService(store);
  return { pedidos, etiquetas, empleados };
}
