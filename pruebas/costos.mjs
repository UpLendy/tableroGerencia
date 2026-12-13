/* Pruebas de costos.mjs — el costo directo por linea y el margen bruto. */
import { REGLA, grupoDe, ES_COSTO_DE_VENTAS, porCuenta, costoPorLinea, margenPorLinea }
  from '../scripts/costos.mjs';

let fallos = 0;
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  console.log((bien ? '  ok   ' : '  FALLA ') + q);
  if (!bien) { console.log('    esperado: ' + JSON.stringify(b)); console.log('    obtenido: ' + JSON.stringify(a)); fallos++; }
};
const cierto = (v, q) => iguales(!!v, true, q);

/* Una compra como las que devuelve Siigo de verdad: cuentas del PUC en los
   renglones, y la mayoria son gastos de administracion, no costo de ventas. */
const compra = (cuenta, total, desc) => ({ items: [{ code: cuenta, total, description: desc }] });
const COMPRAS = [
  compra('61559509', 300, 'INSUMOS'),
  compra('61559503', 200, 'Servicios de laboratorio'),
  compra('61559508', 100, 'Servicios en la nube'),
  compra('51953001', 900, 'Arriendo'),          // gasto de administracion
  compra('52356001', 400, 'Publicidad'),        // gasto de ventas
];

console.log('\n-- que cuenta entra en un margen bruto --');
iguales(grupoDe('61559509'), '61', 'el grupo son las dos primeras cifras');
iguales(ES_COSTO_DE_VENTAS('61559509'), true, 'el 61 es costo de ventas: entra');
iguales(ES_COSTO_DE_VENTAS('51953001'), false, 'el 51 es gasto de administracion: NO entra');
iguales(ES_COSTO_DE_VENTAS('52356001'), false, 'el 52 es gasto de ventas: tampoco');
iguales(ES_COSTO_DE_VENTAS(''), false, 'una cuenta vacia no entra');

console.log('\n-- lo comprado, por cuenta --');
{
  const c = porCuenta(COMPRAS);
  iguales(c.length, 5, 'una fila por cuenta');
  iguales(c[0].cuenta, '51953001', 'ordenadas de mas a menos plata');
  iguales(c.find((x) => x.cuenta === '61559509').valor, 300, 'con su valor');
  iguales(porCuenta(null), [], 'sin compras, lista vacia');
  const juntas = porCuenta([compra('61559509', 100), compra('61559509', 50)]);
  iguales(juntas[0].valor, 150, 'dos compras de la misma cuenta se suman');
  iguales(juntas[0].renglones, 2, 'y se cuentan los renglones');
}

const mapa = (cuentas) => ({ version: 1, cuentas });

console.log('\n-- el costo por linea --');
{
  const completo = mapa([
    { cuenta: '61559509', linea: 'Capacitacion virtual' },
    { cuenta: '61559503', linea: 'Aptos medicos y laboratorio' },
    { cuenta: '61559508', linea: 'Capacitacion virtual' },
  ]);
  const c = costoPorLinea(COMPRAS, completo);
  iguales(c.total_costo_de_ventas, 600, 'solo suma el grupo 61: 300+200+100, sin los $1.300 de gastos');
  iguales(c.cobertura, 1, 'con todas las cuentas mapeadas, cobertura del 100 %');
  iguales(c.sin_clasificar, [], 'y nada sin clasificar');
  iguales(c.lineas.find((l) => l.linea === 'Capacitacion virtual').costo, 400, 'dos cuentas a la misma linea se suman');
  cierto(/grupo 61/.test(c.solo_costo_directo), 'y se dice que solo entra el costo directo');
}

console.log('\n-- una cuenta sin linea no se reparte, y se dice cual --');
{
  const aMedias = mapa([
    { cuenta: '61559503', linea: 'Aptos medicos y laboratorio' },
    { cuenta: '61559509', linea: null, descripcion_en_siigo: 'INSUMOS', propuesta: null },
  ]);
  const c = costoPorLinea(COMPRAS, aMedias);
  iguales(c.repartido, 200, 'solo se reparte lo que tiene linea');
  iguales(Math.round(c.cobertura * 100), 33, 'la cobertura lo dice: 200 de 600');
  iguales(c.sin_clasificar.map((x) => x.cuenta), ['61559509', '61559508'],
    'se nombran las que faltan: la que esta en null y la que ni aparece en el mapa');
  cierto(/no dijo a que linea/.test(c.sin_clasificar[0].por_que), 'con su motivo');
  cierto(/no esta en data/.test(c.sin_clasificar[1].por_que), 'y el motivo de la que ni figura');
}

console.log('\n-- repartir una cuenta entre varias lineas --');
{
  const partido = mapa([
    { cuenta: '61559509', reparto: { 'Capacitacion virtual': 0.6, 'Tramites INVIMA': 0.4 } },
    { cuenta: '61559503', linea: 'Aptos medicos y laboratorio' },
    { cuenta: '61559508', linea: 'Capacitacion virtual' },
  ]);
  const c = costoPorLinea(COMPRAS, partido);
  iguales(c.lineas.find((l) => l.linea === 'Tramites INVIMA').costo, 120, 'el 40 % de 300');
  iguales(c.lineas.find((l) => l.linea === 'Capacitacion virtual').costo, 280, 'y el 60 % mas la otra cuenta');
  iguales(c.cobertura, 1, 'repartida entera, cobertura completa');

  /* Un reparto que no suma 1 repartiria de mas o de menos sin avisar. */
  const malo = mapa([{ cuenta: '61559509', reparto: { 'A': 0.6, 'B': 0.1 } }]);
  const cm = costoPorLinea([compra('61559509', 300)], malo);
  iguales(cm.sin_clasificar.length, 1, 'un reparto que no suma 1 se rechaza entero');
  iguales(cm.repartido, 0, 'y no se reparte nada de esa cuenta');
}

console.log('\n-- el margen: no se publica con costo sin clasificar --');
{
  const ingreso = { lineas: [
    { linea: 'Capacitacion virtual', valor: 1000 },
    { linea: 'Aptos medicos y laboratorio', valor: 500 },
  ] };

  const aMedias = costoPorLinea(COMPRAS, mapa([{ cuenta: '61559503', linea: 'Aptos medicos y laboratorio' }]));
  const m = margenPorLinea(ingreso, aMedias);
  cierto(!!m.no_medible, 'con costo sin clasificar, NO hay margen');
  cierto(/inflado/.test(m.no_medible), 'y se dice por que: saldria inflado');
  cierto(m.sin_clasificar.length > 0, 'con la lista de lo que falta');
  cierto(/la Gerencia diga/.test(m.que_falta), 'y que lo resuelve la Gerencia');

  const completo = costoPorLinea(COMPRAS, mapa([
    { cuenta: '61559509', linea: 'Capacitacion virtual' },
    { cuenta: '61559503', linea: 'Aptos medicos y laboratorio' },
    { cuenta: '61559508', linea: 'Capacitacion virtual' },
  ]));
  const ok = margenPorLinea(ingreso, completo);
  iguales(ok.no_medible, undefined, 'con el costo entero, si hay margen');
  const cv = ok.lineas.find((l) => l.linea === 'Capacitacion virtual');
  iguales(cv.costo, 400, 'el costo de la linea');
  iguales(cv.margen, 600, 'el margen es ingreso menos costo');
  iguales(cv.margen_pct, 0.6, 'y su porcentaje');
  cierto(/margen BRUTO/.test(ok.es_margen_bruto), 'y se declara que es bruto, no rentabilidad');

  // Una linea con ingreso y sin ninguna cuenta de costo apuntando a ella.
  const sola = margenPorLinea({ lineas: [{ linea: 'Alimentia', valor: 100 }] }, completo);
  iguales(sola.lineas[0].margen, null, 'una linea sin costo asignado no tiene margen');
  cierto(/Ninguna cuenta de costo/.test(sola.lineas[0].no_medible), 'y se dice por que');
}

console.log('\n-- sin datos no se inventa nada --');
{
  cierto(!!costoPorLinea([], mapa([])).no_medible, 'sin compras del grupo 61, no medible');
  cierto(!!costoPorLinea(COMPRAS.slice(3), mapa([])).no_medible, 'con solo gastos de administracion, tampoco');
  cierto(!!margenPorLinea(null, null).no_medible, 'sin ingreso, no medible');
  cierto(!!margenPorLinea({ lineas: [] }, null).no_medible, 'sin costo, tampoco');
}

cierto(REGLA === 'costos-v1', 'el modulo declara su regla');
console.log(fallos ? `\n${fallos} fallos\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
