/* Pruebas de cuál es el último mes cerrado.

   Este módulo existe por un fallo que solo se vio en producción. El corte se
   sirve por dos caminos: el publicado, que pasa por el congelado y marca
   `cerrado: true`, y el que se arma en vivo, que no pasa por ahí. Varios
   indicadores se miden «sobre el último mes cerrado» y los buscaban con
   `m.cerrado` a secas: en local salían bien y en el tablero que ve la
   Gerencia salían seis de diecisiete como «sin dato».

   Por eso estas pruebas comprueban los DOS caminos, y que el mes en curso no
   se cuele nunca como cerrado. */
import { REGLA, mesCerrado, mesDelCorte, comoSeSupo } from '../scripts/mes-cerrado.mjs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  console.log((bien ? '  ok   ' : '  FALLA ') + q);
  if (!bien) { console.log('    esperado: ' + JSON.stringify(b)); console.log('    obtenido: ' + JSON.stringify(a)); fallos++; }
};

console.log('\nEl camino publicado: hay un mes marcado');

const publicado = { corte: '2026-12-07', meses: [
  { id: '2026-11', cert: 1980, cerrado: true },
  { id: '2026-12', cert: 271 },
] };
iguales(mesCerrado(publicado).id, '2026-11', 'se toma el que viene marcado');
cierto(/registro de meses cerrados/.test(comoSeSupo(publicado)), 'y se dice que vino marcado');

console.log('\nEl camino en vivo: no hay ninguno marcado');

const vivo = { corte: '2026-12-07', meses: [
  { id: '2026-11', cert: 1977 },
  { id: '2026-12', cert: 271 },
] };
iguales(mesCerrado(vivo).id, '2026-11',
  'se deduce: el más reciente anterior al mes del corte. Este es el fallo que se vio en producción');
iguales(mesCerrado(vivo).cert, 1977, 'y viene el mes entero, no solo su id');
cierto(/deducido/.test(comoSeSupo(vivo)), 'y se dice que se dedujo');

console.log('\nEl mes en curso NO se cuela como cerrado');

iguales(mesCerrado({ corte: '2026-12-07', meses: [{ id: '2026-12', cert: 271 }] }), null,
  'un corte con solo el mes en curso no tiene mes cerrado');
iguales(mesCerrado({ corte: '2026-12-01', meses: [{ id: '2026-12', cert: 5 }] }), null,
  'ni el día 1, que es cuando más tentador sería');

console.log('\nCon varios meses se toma el más reciente, no el primero de la lista');

iguales(mesCerrado({ corte: '2026-12-07', meses: [
  { id: '2026-09' }, { id: '2026-11' }, { id: '2026-10' }, { id: '2026-12' },
] }).id, '2026-11', 'sin marcas, el más reciente anterior al corte');
iguales(mesCerrado({ corte: '2026-12-07', meses: [
  { id: '2026-09', cerrado: true }, { id: '2026-11', cerrado: true }, { id: '2026-12' },
] }).id, '2026-11', 'y con varias marcas, la más reciente de las marcadas');

console.log('\nUna marca manda sobre la deducción');

iguales(mesCerrado({ corte: '2026-12-07', meses: [
  { id: '2026-10', cerrado: true }, { id: '2026-11' }, { id: '2026-12' },
] }).id, '2026-10',
  'si el registro dice que el último cerrado es octubre, se respeta aunque noviembre ya pasara');

console.log('\nEl mes del corte sale del propio corte, no del reloj');

iguales(mesDelCorte({ corte: '2026-12-07' }), '2026-12', 'de la fecha del corte');
iguales(mesDelCorte({ corte: '2026-07-31' }), '2026-07', 'aunque sea el último día del mes');
cierto(/^\d{4}-\d{2}$/.test(mesDelCorte({})), 'y sin fecha se cae al reloj, con el formato correcto');

console.log('\nCasos de borde');

iguales(mesCerrado({}), null, 'sin meses, null');
iguales(mesCerrado(null), null, 'con null tampoco revienta');
iguales(mesCerrado({ meses: [{ cert: 5 }] }), null, 'un mes sin id no cuenta');
cierto(REGLA === 'mes-cerrado-v1', 'el módulo declara su regla');

console.log(fallos ? `\n${fallos} fallos\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
