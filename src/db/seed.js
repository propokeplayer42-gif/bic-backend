import { hashPassword } from '../utils/password.js';

/** El sistema empieza de cero: solo existen estos usuarios; pedidos y etiquetas se crean desde la app. */
export const seedData = () => ({
  empleados: [
    { numero: '1000', nombre: 'Admin', apellido: 'BIC', turno: 'Matutino', rol: 'Administrador', passwordHash: hashPassword('admin123') },
    { numero: '1001', nombre: 'Alejandro', apellido: 'Briseño', turno: 'Matutino', rol: 'Operador', passwordHash: hashPassword('oper123') },
    { numero: '1002', nombre: 'María', apellido: 'López', turno: 'Vespertino', rol: 'Operador', passwordHash: hashPassword('oper123') },
  ],
  pedidos: [], // una fila = una línea de pedido (número + cliente + producto)
  etiquetas: [],
  auditoria: [],
});
