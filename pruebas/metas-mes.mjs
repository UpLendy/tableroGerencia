/* P62.3 · la meta de cada mes.
 *
 * Lo que puede hacer dano aqui es una sola cosa, y es la que tiene mas
 * pruebas: que se pueda reescribir la meta de un mes YA CERRADO. Si eso pasa,
 * el semaforo de un mes pasado cambia hacia atras y todo el historial de
 * cumplimiento deja de querer decir nada. Es exactamente el fallo que BPM nos
 * lleva denunciando desde noviembre con las certificaciones (P39), aplicado
 * ahora a lo que se les exige.
 */
import { metaDelMes, sePuedeFijar, fijarMeta, resumenDeMetas, META_HEREDADA }
  from '../scripts/metas-mes.mjs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  console.log((bien ? '  ok   ' : '  FALLA ') + q);
  if (!bien) { console.log('    esperado: ' + JSON.stringify(b)); console.log('    obtenido: ' + JSON.stringify(a)); fallos++; }
};
const revienta = (f, q) => { try { f(); cierto(false, q + ' (NO reviento)'); } catch { cierto(true, q); } };

console.log('\nSin archivo de metas se usa la del codigo, y se DICE que es esa');
const sin = metaDelMes(null, '2026-12');
iguales(sin.ventas, META_HEREDADA, 'da los 75 millones que estaban escritos en el codigo');
iguales(sin.origen, 'heredada_del_codigo', 'y dice que viene de ahi, no que alguien la fijo');
cierto(/23 de diciembre/.test(sin.nota), 'con la fecha hasta la que estuvo en el codigo');

console.log('\nUna meta fijada manda sobre la de por defecto, y dice quien la puso');
const m1 = fijarMeta(null, { mes: '2027-01', ventas: 80000000, por: 'Monica Noriega' });
const v1 = metaDelMes(m1, '2027-01');
iguales(v1.ventas, 80000000, 'la meta de enero son 80 millones');
iguales(v1.origen, 'fijada', 'y consta que la fijaron');
iguales(v1.por, 'Monica Noriega', 'con quien la puso');
cierto(!!v1.fijada_en, 'y cuando');
iguales(metaDelMes(m1, '2027-02').ventas, META_HEREDADA,
  'y febrero, que nadie toco, sigue con la de por defecto');

console.log('\nAl cambiarla se guarda lo que habia antes, sin tener que ir a git');
const m2 = fijarMeta(m1, { mes: '2027-01', ventas: 90000000, por: 'Monica Noriega' });
iguales(m2.meses['2027-01'].ventas, 90000000, 'queda la nueva');
iguales(m2.meses['2027-01'].anterior, 80000000, 'y la anterior al lado');
cierto(m1.meses['2027-01'].ventas === 80000000, 'y el registro que le pasaron NO se toco');

console.log('\nUn mes CERRADO no admite que le cambien la meta');
const cerrados = { meses: { '2026-11': { cert: 1980 }, '2026-10': { cert: 1755 } } };
const no = sePuedeFijar(m1, cerrados, '2026-11');
cierto(no.puede === false, 'noviembre, que esta cerrado, no se puede tocar');
cierto(/hacia atras/.test(no.motivo), 'y el motivo explica por que: ' + String(no.motivo).slice(0, 48) + '...');
cierto(sePuedeFijar(m1, cerrados, '2026-12').puede === true, 'diciembre, que esta en curso, si');
cierto(sePuedeFijar(m1, cerrados, '2027-03').puede === true, 'y un mes futuro tambien');
/* Y el registro de cerrados tambien puede venir como lista. */
cierto(sePuedeFijar(m1, [{ id: '2026-11' }], '2026-11').puede === false,
  'da igual que los cerrados vengan como lista o como objeto');
cierto(sePuedeFijar(m1, null, '2026-11').puede === true,
  'sin registro de cerrados no se inventa un cierre');

console.log('\nUna meta congelada a mano tampoco se toca');
const mc = fijarMeta(null, { mes: '2027-05', ventas: 100000000, por: 'Monica', congelar: true });
cierto(sePuedeFijar(mc, null, '2027-05').puede === false, 'congelada es congelada');

console.log('\nLo que no es una meta se rechaza en vez de publicarse');
revienta(() => fijarMeta(null, { mes: 'enero', ventas: 1, por: 'x' }), '«enero» no es un mes');
revienta(() => fijarMeta(null, { mes: '2027-01', ventas: 0, por: 'x' }), 'cero no es una meta');
revienta(() => fijarMeta(null, { mes: '2027-01', ventas: -5, por: 'x' }), 'ni un negativo');
revienta(() => fijarMeta(null, { mes: '2027-01', ventas: 'mucho', por: 'x' }), 'ni un texto');
revienta(() => fijarMeta(null, { mes: '2027-01', ventas: 9e9, por: 'x' }),
  'ni nueve mil millones, que es un dedo de mas en el teclado');
revienta(() => fijarMeta(null, { mes: '2027-01', ventas: 80000000, por: '' }),
  'y sin decir quien la fija, tampoco');
cierto(sePuedeFijar(null, null, '2026-13').puede === false, 'el mes 13 no existe');

console.log('\nEl resumen ordena de mas nuevo a mas viejo y no se calla el por defecto');
const r = resumenDeMetas(m2, '2027-01');
iguales(r.fijadas.map((x) => x.mes), ['2027-01'], 'lista los meses con meta propia');
iguales(r.del_mes.ventas, 90000000, 'y da la del mes que se le pide');
iguales(r.por_defecto, META_HEREDADA, 'con la de por defecto al lado');

/* --------------------------------------------------------------------------
 * EL PERIMETRO DE /api/metas.
 *
 * Esta es la primera ruta del tablero que escribe en el repositorio a peticion
 * de una persona. Lo que le decimos a BPM es que el tablero es de solo lectura
 * CONTRA SIIGO Y CONTRA LA PLATAFORMA, y eso se sostiene solo mientras esta
 * ruta no llame a ninguna de las dos y no pueda tocar mas que su archivo.
 *
 * Se comprueba sobre el texto, que es lo unico que no se puede saltar un dia
 * con prisa.
 * ------------------------------------------------------------------------ */
import { readFileSync } from 'node:fs';
console.log('\nLa ruta que escribe no puede salirse de su archivo ni de su rol');
const rutaEntera = readFileSync(new URL('../api/metas.mjs', import.meta.url), 'utf8');
/* Los comentarios se quitan antes de mirar: la cabecera de esa ruta EXPLICA
   por que no toca Siigo, y nombrarlo para explicarlo no es llamarlo. Un test
   que confunde las dos cosas obliga a escribir peor para pasarlo. */
const ruta = rutaEntera.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

cierto(/rol !== 'gerencia'/.test(ruta), 'rechaza a quien no sea gerencia');
cierto(/req\.method !== 'POST'/.test(ruta), 'y solo deja POST para escribir');
cierto(/sePuedeFijar/.test(ruta), 'comprueba que el mes se pueda tocar antes de escribir');

/* Un solo archivo, y escrito una sola vez. */
const archivos = [...ruta.matchAll(/'(data\/[A-Za-z0-9._-]+)'/g)].map((m) => m[1]);
iguales([...new Set(archivos)], ['data/metas.json'],
  'el unico archivo que nombra la ruta es data/metas.json');
cierto(/archivos: \{ \[UNICO_ARCHIVO\]/.test(ruta),
  'y lo que manda a publicar es esa constante, no una ruta armada al vuelo');

/* Y que no toque Siigo ni la plataforma, que es la promesa entera. */
cierto(!/siigo/i.test(ruta), 'no toca Siigo en ninguna linea de codigo');
cierto(!/virtual\.bpmsas\.co/.test(ruta), 'ni llama a la plataforma de formacion');
cierto(!/\bfetch\s*\(/.test(ruta),
  'ni hace un fetch suyo: lo unico que sale de aqui pasa por publicarArchivos()');

console.log(fallos ? `\n${fallos} FALLAN\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
