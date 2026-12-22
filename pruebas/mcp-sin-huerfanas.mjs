/* ---------------------------------------------------------------------------
 * mcp-sin-huerfanas.mjs — ninguna sección de la ficha queda fuera del conector.
 *
 * Por qué existe esta prueba.
 *
 * BPM no revisa el tablero por pantalla: revisa por el conector. El 22 de
 * diciembre de 2026, buscando una pregunta suya sobre el vendedor de la
 * factura, resultó que la sección «Ventas del mes por canal» no la servía
 * NINGUNA de las nueve herramientas. Al medirlo entero eran DIEZ secciones de
 * treinta y dos: ingreso por línea de negocio, lo que está en juego en
 * renovaciones, de dónde sale cada cifra de dinero, las tarifas de los
 * trámites y seis más.
 *
 * Un tercio de la ficha era invisible para la única vía por la que ellos
 * miran. Eso explica una parte de lo que nos reclaman como no entregado: está
 * hecho, se publica, y no llega.
 *
 * El error es fácil de repetir, porque añadir una sección a la ficha es un
 * `L.push` y no obliga a tocar api/mcp.mjs. Esta prueba lo vuelve imposible de
 * repetir en silencio: si mañana aparece una sección nueva y nadie la reparte,
 * la suite cae y dice cuál es.
 *
 * Se mide contra el corte publicado a propósito, no contra uno de juguete: lo
 * que se quiere garantizar es que lo que BPM tiene delante hoy se sirve entero.
 * ------------------------------------------------------------------------- */
import { readFileSync } from 'node:fs';
import { HERRAMIENTAS, secciones } from '../api/mcp.mjs';
import { fichaDelCorte } from '../api/chat.mjs';
import * as alertas from '../scripts/alertas.mjs';

let fallos = 0;
const cierto = (c, q) => { console.log((c ? '  ok   ' : '  FALLA ') + q); if (!c) fallos++; };

const leer = (f) => {
  try { return JSON.parse(readFileSync(new URL('../data/' + f, import.meta.url), 'utf8')); }
  catch { return null; }
};
const corte = leer('corte.json');

if (!corte) {
  console.log('\n(sin data/corte.json: no hay nada que repartir)\n');
  process.exit(0);
}

/* La ficha completa exige los anexos; sin ellos faltarían secciones y la
   prueba pasaría por no haber nada que repartir, que es lo contrario de lo
   que se quiere. Cada adjuntar va protegido porque un anexo ausente no debe
   tumbar la prueba, solo reducir lo que se comprueba. */
const con = (fn, ...archivos) => {
  const datos = archivos.map(leer);
  if (!alertas[fn] || datos.some((d) => d === null && archivos.length === 1)) return;
  try { alertas[fn](corte, ...datos); } catch { /* el anexo no estaba */ }
};
con('adjuntarCartera', 'cartera.json', 'conciliacion.json');
con('adjuntarCencosud', 'cencosud.json');
con('adjuntarTrello', 'trello.json');
con('adjuntarReferencias', 'anexos-bpm.json', 'campos-que-bpm-pide.json', 'deriva-historia.json');
try {
  alertas.adjuntarVistas(corte, null, leer('anexos-bpm.json'),
    leer('no-se-bloquean.json'), leer('vigilante.json'));
} catch { /* idem */ }

const titulos = [...secciones(fichaDelCorte(corte)).keys()].filter((t) => t !== '(cabecera)');

console.log('\n-- toda seccion de la ficha la sirve alguna herramienta --');
cierto(titulos.length >= 20,
  `la ficha trae ${titulos.length} secciones, suficientes para que la prueba signifique algo`);

const servidas = new Set();
for (const [nombre, h] of Object.entries(HERRAMIENTAS)) {
  let txt = '';
  try { txt = String(h.correr(corte) || ''); }
  catch (e) { cierto(false, `la herramienta ${nombre} revienta: ${e.message}`); continue; }
  for (const t of titulos) if (txt.includes('## ' + t)) servidas.add(t);
}

const huerfanas = titulos.filter((t) => !servidas.has(t));
cierto(huerfanas.length === 0,
  huerfanas.length
    ? `HAY ${huerfanas.length} SECCIONES QUE NO SIRVE NINGUNA HERRAMIENTA: ${huerfanas.join(' · ')}`
      + ' — repártelas en api/mcp.mjs, sin crear herramientas nuevas: la lista de herramientas'
      + ' se queda en cache y crear una obliga a reinstalar el conector en el Claude de Gerencia'
    : `las ${titulos.length} secciones se sirven`);

/* Y que ninguna herramienta devuelva vacio, que es la otra forma de no llegar. */
for (const [nombre, h] of Object.entries(HERRAMIENTAS)) {
  let txt = '';
  try { txt = String(h.correr(corte) || ''); } catch { /* ya se reporto */ }
  cierto(txt.trim().length > 0, `la herramienta ${nombre} devuelve algo`);
}

console.log(fallos ? `\n${fallos} FALLAN\n` : '\ntodo en verde\n');
process.exit(fallos ? 1 : 0);
