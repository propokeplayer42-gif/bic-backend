import { config } from '../config.js';
import { createLock } from '../utils/lock.js';
import { createEmpleadosService } from './empleados.js';
import { createEtiquetasService } from './etiquetas.js';
import { createPedidosService } from './pedidos.js';

export function createServices(db, { horasTurno = config.horasTurno } = {}) {
  const lock = createLock();
  const pedidos = createPedidosService(db, lock);
  const etiquetas = createEtiquetasService(db, pedidos, lock, { horasTurno });
  const empleados = createEmpleadosService(db, lock);
  return { pedidos, etiquetas, empleados };
}
