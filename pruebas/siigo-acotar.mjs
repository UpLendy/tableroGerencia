/* Pruebas de acotarPorFecha — el filtro que Siigo dice aceptar y no aplica.
 *
 * Esta prueba existe por un error concreto: el 13 de diciembre de 2026 se le
 * informo a BPM un costo de ventas de «octubre y noviembre» de $64.822.219 que
 * eran cuatro anos de compras. La API acepta date_start y date_end y los
 * ignora. Nada comprobaba que lo devuelto cayera dentro de lo pedido.
 *
 * Lo que se prueba aqui es justo esa comprobacion. */
import { acotarPorFecha, ventanaDeReintentosMs } from '../scripts/siigo.mjs';

let fallos = 0;
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  console.log((bien ? '  ok   ' : '  FALLA ') + q);
  if (!bien) { console.log('    esperado: ' + JSON.stringify(b)); console.log('    obtenido: ' + JSON.stringify(a)); fallos++; }
};
const cierto = (v, q) => iguales(!!v, true, q);

const doc = (date, id) => ({ id, date });

console.log('\n-- lo de fuera de la ventana no entra --');
/* Tal cual lo que devolvio Siigo: se pidio un dia y vinieron cuatro anos. */
const historico = [
  doc('2023-01-01', 'viejisimo'),
  doc('2025-12-31', 'el dia antes'),
  doc('2026-10-01', 'primer dia dentro'),
  doc('2026-10-29', 'el del ejemplo real'),
  doc('2026-11-30', 'ultimo dia dentro'),
  doc('2026-12-01', 'el dia despues'),
  doc('2026-12-04', 'el ultimo del volcado'),
];
const dentro = acotarPorFecha(historico, '2026-10-01', '2026-11-30', '/v1/purchases');
iguales(dentro.map((d) => d.id), ['primer dia dentro', 'el del ejemplo real', 'ultimo dia dentro'],
  'solo quedan los tres de la ventana, con los bordes incluidos');
iguales(dentro.length, 3, 'tres de siete');
iguales(dentro.fuera_de_la_ventana, 4, 'y se CUENTAN los cuatro que se descartan');
iguales(dentro.devueltos_por_la_api, 7, 'queda constancia de cuantos devolvio la API');
iguales(dentro.ventana, { desde: '2026-10-01', hasta: '2026-11-30' }, 'y de que ventana se pidio');

console.log('\n-- los bordes son inclusivos, que es como se cuenta un mes --');
iguales(acotarPorFecha([doc('2026-11-01')], '2026-11-01', '2026-11-30').length, 1, 'el primero del mes entra');
iguales(acotarPorFecha([doc('2026-11-30')], '2026-11-01', '2026-11-30').length, 1, 'el ultimo del mes entra');
iguales(acotarPorFecha([doc('2026-10-31')], '2026-11-01', '2026-11-30').length, 0, 'la vispera no');
iguales(acotarPorFecha([doc('2026-12-01')], '2026-11-01', '2026-11-30').length, 0, 'el dia siguiente tampoco');

console.log('\n-- una fecha con hora se compara por el dia, no por la cadena entera --');
iguales(acotarPorFecha([{ date: '2026-11-30T23:59:00' }], '2026-11-01', '2026-11-30').length, 1,
  'un documento del ultimo dia con hora sigue siendo del ultimo dia');

console.log('\n-- un documento sin fecha no se cuela --');
const sinFecha = acotarPorFecha([doc('2026-11-10', 'bueno'), { id: 'sin fecha' }, { id: 'nula', date: null }],
  '2026-11-01', '2026-11-30');
iguales(sinFecha.map((d) => d.id), ['bueno'], 'el que no dice cuando ocurrio se queda fuera');
iguales(sinFecha.sin_fecha, 2, 'y se cuenta aparte, no mezclado con los de fuera de ventana');
iguales(sinFecha.fuera_de_la_ventana, 0, 'sin fecha no es lo mismo que fuera de la ventana');

console.log('\n-- el caso que importa: que no se pueda sumar un periodo que no se pidio --');
/* Si la API devuelve el historico y nadie acota, el total es el de cuatro anos.
   Es exactamente lo que paso. */
const conValor = [
  { date: '2025-06-01', total: 60000000 },
  { date: '2026-10-15', total: 1153480 },
  { date: '2026-11-20', total: 2884630 },
];
const suma = (l) => l.reduce((a, x) => a + x.total, 0);
iguales(suma(conValor), 64038110, 'sin acotar se suman cuatro anos');
iguales(suma(acotarPorFecha(conValor, '2026-10-01', '2026-11-30')), 4038110,
  'acotado quedan los dos meses de verdad');

console.log('\n-- casos de borde que no deben reventar --');
iguales(acotarPorFecha([], '2026-11-01', '2026-11-30').length, 0, 'una lista vacia da vacio');
iguales(acotarPorFecha(null, '2026-11-01', '2026-11-30').length, 0, 'null no revienta');
iguales(acotarPorFecha(undefined, '2026-11-01', '2026-11-30').length, 0, 'undefined tampoco');
cierto(acotarPorFecha([doc('2026-11-10')], '2026-11-01', '2026-11-30').fuera_de_la_ventana === 0,
  'si no se descarta nada, el contador es cero y no undefined');

/* ------------------------------------------------------------------
   La ventana de reintentos, fijada

   El 22 de diciembre de 2026 el Action de la cartera murio con HTTP 500 en
   /v1/invoices tras 64 segundos de barrido. El reintento existia; lo que no
   alcanzaba era la ventana: 30 segundos en un proceso que corre cada dos
   horas. Aqui a nadie le urge — es un proceso de fondo — y rendirse en medio
   minuto solo sirve para perder el barrido entero.

   Esta prueba fija el piso. Si alguien vuelve a bajar los reintentos, cae
   aqui y no en un Action muerto que nadie mira hasta semanas despues. */
console.log('\n-- la ventana de reintentos aguanta un parpadeo de Siigo --');
{
  const ms = ventanaDeReintentosMs();
  cierto(ms >= 240000,
    `la ventana es de ${Math.round(ms / 1000)} s, al menos cuatro minutos`);
  cierto(ms < 15 * 60 * 1000,
    'y no tanta como para comerse el hueco hasta la siguiente corrida');
}

console.log(fallos ? `\n${fallos} FALLAN\n` : '\ntodo en verde\n');
process.exit(fallos ? 1 : 0);
