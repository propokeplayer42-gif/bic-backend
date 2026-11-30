import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { seedData } from '../src/db/seed.js';
import { Store } from '../src/db/store.js';
import { createServices } from '../src/services/index.js';

let store, s, admin, op1, op2;

beforeEach(() => {
  store = new Store(null, seedData); // en memoria
  s = createServices(store, { horasTurno: 12 });
  const [a, o1, o2] = s.empleados.list().sort((x, y) => x.numero.localeCompare(y.numero));
  admin = a;
  op1 = o1;
  op2 = o2;
});

const importar = (rows) => s.pedidos.importRows(rows);
const fila = (o = {}) => ({ numero: '1', cliente: 'Cliente 1', producto: 'azul', cantidad: 1000, piezasPorCaja: 50, ...o });

describe('pedidos', () => {
  it('empieza vacío', () => assert.deepEqual(s.pedidos.list(), []));

  it('importa y calcula las cajas necesarias (RF-22)', () => {
    const r = importar([fila()]);
    assert.equal(r.agregados, 1);
    const [p] = s.pedidos.list();
    assert.equal(p.totalCajas, 20);
    assert.equal(p.estatus, 'No iniciado');
    assert.equal(p.siguienteCaja, 1);
    assert.equal(p.siguientePiezas, 50);
  });

  it('usa 50 piezas por caja si no se indica', () => {
    importar([{ numero: '9', cliente: 'C', producto: 'roja', cantidad: 120 }]);
    assert.equal(s.pedidos.list()[0].piezasPorCaja, 50);
    assert.equal(s.pedidos.list()[0].totalCajas, 3);
  });

  it('acepta cantidades como texto, como llegan de un CSV', () => {
    const r = importar([{ numero: '7', cliente: 'C', producto: ' Azul ', cantidad: '120', piezasPorCaja: '' }]);
    assert.equal(r.agregados, 1);
    const [p] = s.pedidos.list();
    assert.deepEqual([p.cantidad, p.piezasPorCaja, p.producto], [120, 50, 'azul']);
  });

  it('rechaza filas inválidas y omite duplicados', () => {
    const r = importar([fila(), fila(), fila({ numero: '' }), fila({ numero: '2', cantidad: 0 }), fila({ numero: '3', piezasPorCaja: -5 })]);
    assert.equal(r.agregados, 1);
    assert.equal(r.omitidos, 1);
    assert.equal(r.errores.length, 3);
    assert.match(r.errores[0], /Fila 4/);
  });

  it('solo elimina pedidos "No iniciado" (RF-14)', () => {
    importar([fila(), fila({ numero: '2' })]);
    const [p1, p2] = s.pedidos.list();
    s.etiquetas.create(p1.id, op1);
    assert.throws(() => s.pedidos.remove(p1.id), { status: 409 });
    s.pedidos.remove(p2.id);
    assert.equal(s.pedidos.list().length, 1);
  });
});

describe('etiquetas', () => {
  it('asigna caja y piezas en automático, y pasa No iniciado -> Progreso -> Terminado (RF-05, RF-15)', () => {
    importar([fila({ cantidad: 120 })]); // 3 cajas: 50, 50, 20
    const { id } = s.pedidos.list()[0];

    const e1 = s.etiquetas.create(id, op1);
    assert.deepEqual([e1.caja, e1.piezas], [1, 50]);
    assert.equal(s.pedidos.get(id).estatus, 'Progreso');

    s.etiquetas.create(id, op1);
    const e3 = s.etiquetas.create(id, op2);
    assert.deepEqual([e3.caja, e3.piezas], [3, 20]);
    assert.equal(s.pedidos.get(id).estatus, 'Terminado');
    assert.equal(s.pedidos.get(id).avance, 100);
  });

  it('nunca genera más etiquetas de las necesarias (RF-22)', () => {
    importar([fila({ cantidad: 100 })]);
    const { id } = s.pedidos.list()[0];
    s.etiquetas.create(id, op1);
    s.etiquetas.create(id, op1);
    assert.throws(() => s.etiquetas.create(id, op1), { status: 409 });
    assert.equal(s.etiquetas.list(op1).length, 2);
  });

  it('no reutiliza el id de una etiqueta eliminada (la bitácora sigue apuntando a la correcta)', () => {
    importar([fila()]);
    const [p] = s.pedidos.list();
    s.etiquetas.create(p.id, op1);
    const borrada = s.etiquetas.create(p.id, op1);
    s.etiquetas.remove(borrada.id, op1);
    const nueva = s.etiquetas.create(p.id, op1);
    assert.notEqual(nueva.id, borrada.id);
    assert.equal(nueva.caja, borrada.caja); // la caja liberada sí se vuelve a usar
    assert.equal(s.etiquetas.auditoria().filter((a) => a.etiquetaId === nueva.id).length, 0);
  });

  it('el operador elimina solo sus etiquetas dentro del turno; el admin no', () => {
    importar([fila()]);
    const { id } = s.pedidos.list()[0];
    const e = s.etiquetas.create(id, op1);

    assert.throws(() => s.etiquetas.remove(e.id, op2), { status: 403 });
    assert.throws(() => s.etiquetas.remove(e.id, admin), { status: 403 });

    const delTurno = (actor) => s.etiquetas.list(actor)[0].delTurno;
    assert.deepEqual([delTurno(op1), delTurno(op2), delTurno(admin)], [true, false, false]);

    store.data.etiquetas[0].fecha = new Date(Date.now() - 13 * 3600 * 1000).toISOString();
    assert.equal(delTurno(op1), false);
    assert.throws(() => s.etiquetas.remove(e.id, op1), { status: 403 }); // fuera de turno

    store.data.etiquetas[0].fecha = new Date().toISOString();
    s.etiquetas.remove(e.id, op1);
    assert.equal(s.etiquetas.list(op1).length, 0);
  });

  it('reutiliza el número de caja liberado y no repite cajas', () => {
    importar([fila()]);
    const { id } = s.pedidos.list()[0];
    s.etiquetas.create(id, op1);
    const e2 = s.etiquetas.create(id, op1);
    s.etiquetas.remove(e2.id, op1);
    assert.equal(s.etiquetas.create(id, op1).caja, 2);
  });

  it('editar cambia la línea de pedido, reasigna caja y registra en la bitácora (RF-21)', () => {
    importar([fila(), fila({ numero: '2', cliente: 'Cliente 2', producto: 'negra', cantidad: 300, piezasPorCaja: 100 })]);
    const [p1, p2] = s.pedidos.list();
    const e = s.etiquetas.create(p1.id, op1);

    const editada = s.etiquetas.update(e.id, p2.id, admin);
    assert.equal(editada.cliente, 'Cliente 2');
    assert.equal(editada.producto, 'negra');
    assert.deepEqual([editada.caja, editada.piezas], [1, 100]);

    s.etiquetas.reimprimir(e.id, op1);
    const bitacora = s.etiquetas.auditoria();
    assert.deepEqual(bitacora.map((b) => b.accion), ['Reimpresa', 'Editada']);
    assert.equal(bitacora[1].empleado, admin.numero);
  });
});

describe('empleados', () => {
  it('guarda la contraseña cifrada y nunca la expone (RNF-05)', () => {
    s.empleados.create({ numero: '2000', nombre: 'Ana', apellido: 'Ruiz', turno: 'Nocturno', rol: 'Operador', password: 'secreto1' });
    const guardado = store.data.empleados.find((e) => e.numero === '2000');
    assert.notEqual(guardado.passwordHash, 'secreto1');
    assert.ok(guardado.passwordHash.startsWith('scrypt$'));
    assert.equal(s.empleados.list().find((e) => e.numero === '2000').passwordHash, undefined);
  });

  it('valida credenciales (RF-01)', () => {
    assert.equal(s.empleados.verificarCredenciales('1000', 'admin123').rol, 'Administrador');
    assert.equal(s.empleados.verificarCredenciales('1000', 'mala'), null);
    assert.equal(s.empleados.verificarCredenciales('9999', 'admin123'), null);
  });

  it('rechaza duplicados y datos inválidos', () => {
    assert.throws(() => s.empleados.create({ numero: '1001', nombre: 'X', apellido: 'Y', turno: 'Matutino', rol: 'Operador', password: '123456' }), { status: 409 });
    assert.throws(() => s.empleados.create({ numero: '3000', nombre: 'X', apellido: 'Y', turno: 'Raro', rol: 'Operador', password: '123456' }), { status: 400 });
    assert.throws(() => s.empleados.create({ numero: '3001', nombre: 'X', apellido: 'Y', turno: 'Matutino', rol: 'Operador', password: '123' }), { status: 400 });
  });

  it('no permite borrarse a sí mismo ni dejar el sistema sin administrador', () => {
    assert.throws(() => s.empleados.remove(admin.numero, admin), { status: 409 });
    assert.throws(() => s.empleados.update(admin.numero, { rol: 'Operador' }), { status: 409 });
  });

  it('editar sin contraseña conserva la anterior', () => {
    s.empleados.update('1001', { nombre: 'Alex' });
    assert.equal(s.empleados.verificarCredenciales('1001', 'oper123').nombre, 'Alex');
  });
});
