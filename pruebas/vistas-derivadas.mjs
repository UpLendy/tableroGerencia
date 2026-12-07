/* Pruebas de las dos vistas derivadas: las listas de cartera (6.3) y las
   cifras de cabecera (7.19).

   Estas vistas no calculan nada nuevo: reordenan lo publicado. El riesgo no es
   equivocarse en una suma, es que una fila desaparezca sin que nadie lo note.
   Apartar a Mall Plaza de una lista es exactamente el tipo de operación en la
   que se pierde dinero de vista, así que se comprueba que lo apartado siga
   saliendo, con su cifra, y no simplemente borrado. */
import { REGLA, listasDeCartera, cabecera, flujoDeCartera } from '../scripts/vistas-derivadas.mjs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  console.log((bien ? '  ok   ' : '  FALLA ') + q);
  if (!bien) { console.log('    esperado: ' + JSON.stringify(b)); console.log('    obtenido: ' + JSON.stringify(a)); fallos++; }
};

const cli = (nombre, nit, t) => ({ nit, nombre, facturas: 1,
  saldo: (t['hasta 30'] || 0) + (t['31 a 60'] || 0) + (t['61 a 90'] || 0) + (t['mas de 90'] || 0),
  por_antiguedad: { 'hasta 30': 0, '31 a 60': 0, '61 a 90': 0, 'mas de 90': 0, ...t } });

const cartera = {
  total: 1000,
  detalle: [
    cli('MALL PLAZA', '901120943', { 'hasta 30': 600, 'mas de 90': 40 }),
    cli('TIENDAS GUAYACAN', '900111', { 'mas de 90': 200 }),
    cli('', '900641156', { 'mas de 90': 100 }),
    cli('No aplica', '900222', { '61 a 90': 50 }),
    cli('AL DIA', '900333', { 'hasta 30': 10 }),
  ],
};

console.log('\n6.3 · la lista de más de 90 sin el mayor');

const l = listasDeCartera(cartera);
const m90 = l.mas_90_sin_el_mayor;

iguales(m90.apartado.nombre, 'MALL PLAZA', 'se aparta al de mayor saldo');
iguales(m90.apartado.porcentaje_de_la_cartera, 64, 'y se dice cuánto pesa en la cartera');
iguales(m90.apartado.mas_90, 40, 'con SU cifra de más de 90, que no se pierde');
cierto(/no borrada/.test(m90.nota), 'y la nota lo dice: apartada, no borrada');

iguales(m90.clientes.map((c) => c.saldo), [200, 100],
  'quedan los demás con mora, de mayor a menor');
iguales(m90.total, 300, 'y el total es solo el de ellos');
cierto(!m90.clientes.some((c) => c.nombre === 'MALL PLAZA'), 'el apartado no sale en la lista');
cierto(!m90.clientes.some((c) => c.nit === '900333'),
  'y quien no debe nada a más de 90 tampoco: la lista es de mora, no de clientes');

console.log('\nUna fila sin razón social dice qué pasa, no se queda en blanco');

const anonima = m90.clientes.find((c) => c.nit === '900641156');
cierto(/Sin razón social en Siigo/.test(anonima.nombre), 'se nombra el problema');
cierto(/900641156/.test(anonima.nombre), 'y va el NIT, que es con lo que se puede buscar');
iguales(anonima.sin_razon_social, true, 'queda marcada para poder contarlas');
iguales(m90.sin_razon_social, 1, 'y el bloque dice cuántas hay');

console.log('\n6.3 · la lista de más de 60 incluye los dos tramos');

iguales(l.mas_60.clientes.map((c) => c.saldo).sort((a, b) => b - a), [200, 100, 50, 40],
  'de 61 a 90 y más de 90, de todos los clientes, el mayor incluido');
iguales(l.mas_60.total, 390, 'y su total');
const noAplica = l.mas_60.clientes.find((c) => c.nit === '900222');
cierto(/Sin razón social/.test(noAplica.nombre), '«No aplica» también se trata como sin nombre');
cierto(/desde la fecha de la factura/.test(l.mas_60.nota),
  'y se avisa de que la antigüedad se mide desde la factura, no desde el vencimiento');

console.log('\nSe puede apartar a otro cliente, si BPM lo pide');

const otra = listasDeCartera(cartera, 'guayacan');
iguales(otra.mas_90_sin_el_mayor.apartado.nombre, 'TIENDAS GUAYACAN', 'se aparta al que se nombre');
cierto(otra.mas_90_sin_el_mayor.clientes.some((c) => c.nombre === 'MALL PLAZA'),
  'y entonces Mall Plaza sí sale en la lista');

console.log('\nSin detalle no se inventa una lista');

const vacia = listasDeCartera({ total: 100 });
iguales(vacia.mas_90_sin_el_mayor, null, 'sin detalle por cliente no hay lista');
cierto(!!vacia.no_medible, 'y se dice por qué');
iguales(listasDeCartera(null).mas_90_sin_el_mayor, null, 'null tampoco revienta');

console.log('\n7.19 · clientes nuevos y recompra en la cabecera');

const corte = {
  meses: [{ id: '2026-12', cert: 191 },
          { id: '2026-11', cert: 1980, cerrado: true, activas: 55, nuevas: 5 }],
  recompra_cerrada: { periodo: '2026-08', tasa_recompra: 0.0733, elegibles: 1146 },
};
const h = cabecera(corte);

iguales(h.periodo, '2026-11', 'se mide sobre el mes cerrado');
iguales(h.clientes_nuevos.porcentaje, 9.09, '5 nuevas de 55 activas son el 9,09 %');
iguales(h.recompra.porcentaje, 7.33, 'la recompra se presenta en porcentaje, no en fracción');
cierto(/personas/.test(h.recompra.es_de),
  'y se dice que es de personas, no de empresas: se llaman parecido y se confunden');

console.log('\nLa recompra de EMPRESAS se declara, no se calcula a medias');

iguales(h.recompra_de_empresas.porcentaje, null, 'no se da un número');
cierto(/tres meses/.test(h.recompra_de_empresas.por_que_no),
  'y se dice exactamente qué falta: la serie larga por empresa');
cierto(/cambio del tablero/.test(h.recompra_de_empresas.por_que_no),
  'y de quién es la tarea, que no es de BPM');

console.log('\nSin mes cerrado no hay cabecera');

cierto(!!cabecera({ meses: [{ id: '2026-12', cert: 10 }] }).no_medible,
  'un corte sin mes cerrado lo dice');
cierto(!!cabecera({}).no_medible, 'y uno vacío también');
iguales(cabecera(corte).clientes_nuevos.porcentaje !== null, true, 'con datos, sí sale');
/* Una división por cero no puede dar un porcentaje. */
iguales(cabecera({ meses: [{ id: '2026-11', cerrado: true, activas: 0, nuevas: 0 }] })
  .clientes_nuevos.porcentaje, null, 'sin empresas activas el porcentaje es null, no cero');

console.log('\n7.17 · el flujo diario de cartera');

const dia = (clientes) => ({ corte: '2026-12-06', detalle: clientes });
const ayer = dia([
  cli('EMPEORA', '1', { 'hasta 30': 100, '31 a 60': 50 }),
  cli('MEJORA',  '2', { 'mas de 90': 300 }),
  cli('IGUAL',   '3', { '61 a 90': 70 }),
  cli('SE VA',   '4', { 'mas de 90': 20 }),
]);
const hoy = { corte: '2026-12-07', detalle: [
  cli('EMPEORA', '1', { 'hasta 30': 100, '31 a 60': 50, '61 a 90': 80 }),
  cli('MEJORA',  '2', { 'mas de 90': 100 }),
  cli('IGUAL',   '3', { '61 a 90': 70 }),
  cli('LLEGA',   '5', { '31 a 60': 40 }),
] };
const f = flujoDeCartera(hoy, ayer);

iguales(f.entro.valor, 120, 'entró: 80 del que empeoró más 40 del que aparece');
iguales(f.recuperada.valor, 220, 'recuperada: 200 del que mejoró más 20 del que desaparece');
iguales(f.neto, -100, 'y el neto');
iguales(f.entro.clientes.map((c) => c.nombre), ['EMPEORA', 'LLEGA'], 'quién entró');
iguales(f.recuperada.clientes.map((c) => c.nombre), ['MEJORA', 'SE VA'], 'quién bajó');
cierto(!f.entro.clientes.some((c) => c.nombre === 'IGUAL'), 'el que no se movió no aparece');

console.log('\nUna factura nueva no es mora que entró');

const conVenta = { corte: '2026-12-07', detalle: [
  cli('EMPEORA', '1', { 'hasta 30': 5000, '31 a 60': 50 }),   // vendió, no empeoró
  cli('MEJORA',  '2', { 'mas de 90': 300 }),
  cli('IGUAL',   '3', { '61 a 90': 70 }),
  cli('SE VA',   '4', { 'mas de 90': 20 }),
] };
const g = flujoDeCartera(conVenta, ayer);
iguales(g.entro.valor, 0, 'el saldo subió 4.900 pero nada de eso está vencido');
iguales(g.recuperada.valor, 0, 'y nada se recuperó: el día fue plano en mora');
cierto(/no cuenta como mora que entró/.test(g.nota), 'y la nota lo explica');

console.log('\nEntrada y recuperación no se netean');

const mismoDia = flujoDeCartera({ corte: '2026-12-07', detalle: [
  cli('UNO', '1', { 'mas de 90': 1000 }),
  cli('DOS', '2', { 'mas de 90': 0 }),
] }, { corte: '2026-12-06', detalle: [
  cli('UNO', '1', { 'mas de 90': 0 }),
  cli('DOS', '2', { 'mas de 90': 1000 }),
] });
iguales(mismoDia.neto, 0, 'el neto es cero');
iguales([mismoDia.entro.valor, mismoDia.recuperada.valor], [1000, 1000],
  'pero se ve que hubo mil de entrada y mil de recuperación, no un día tranquilo');

console.log('\nSin cartera anterior se dice, no se da cero');

const sinAyer = flujoDeCartera(hoy, null);
cierto(!!sinAyer.no_medible, 'sin cartera anterior no hay flujo');
iguales(sinAyer.entro, undefined, 'y no se publica un cero que parezca un resultado');
cierto(/segundo corte/.test(sinAyer.no_medible), 'se dice cuándo aparecerá');
cierto(!!flujoDeCartera(null, ayer).no_medible, 'y sin cartera de hoy, tampoco revienta');

cierto(REGLA === 'vistas-derivadas-v1', 'el módulo declara su regla');

console.log(fallos ? `\n${fallos} fallos\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
