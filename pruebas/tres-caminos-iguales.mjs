/* ---------------------------------------------------------------------------
 * tres-caminos-iguales.mjs — la pantalla, el chat y el conector arman el corte
 * con los mismos datos.
 *
 * Esto es la raíz del punto P38, y conviene dejarla escrita porque costó cara.
 *
 * El tablero arma el corte en cuatro sitios: api/corte.mjs (la pantalla),
 * api/chat.mjs (el chat), api/mcp.mjs (el conector) y scripts/construir.mjs
 * (el Action). El 22 de diciembre de 2026 resultó que la regla de los meses
 * cerrados se aplicaba SOLO en el Action, de modo que la pantalla mostraba
 * noviembre en 1.980 y el conector servía 1.976 rotulado «[mes cerrado]».
 * BPM revisa por el conector, así que lo que leyeron fue la cifra mala.
 *
 * El error no fue de cálculo: fue que añadir un dato obliga a acordarse de
 * tocar tres archivos, y acordarse no es un mecanismo. Esta prueba lo vuelve
 * un mecanismo: si mañana alguien carga un anexo nuevo en el conector y se le
 * olvida la pantalla, la suite cae aquí y dice qué falta dónde.
 *
 * Se compara el TEXTO de los tres archivos, no su comportamiento, a propósito:
 * ejecutarlos exige red y credenciales, y lo que se quiere cazar es justo el
 * olvido al escribir, que se ve en el texto.
 * ------------------------------------------------------------------------- */
import { readFileSync } from 'node:fs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };

const CAMINOS = [
  ['la pantalla', 'api/corte.mjs'],
  ['el chat', 'api/chat.mjs'],
  ['el conector', 'api/mcp.mjs'],
];

const leer = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

/* Qué funciones de adjuntar invoca cada camino, y qué lectores de data/ usa.
   Se buscan por nombre porque es como se escriben: una llamada que no esté no
   aparece, que es justo lo que se quiere detectar. */
const adjuntosDe = (txt) =>
  [...new Set((txt.match(/\badjuntar[A-Z][A-Za-z]*(?=\s*\()/g) || []))].sort();
const lectoresDe = (txt) =>
  [...new Set((txt.match(/\bleer[A-Z][A-Za-z]*(?=\s*\(\s*\))/g) || []))].sort();

console.log('\n-- los tres caminos pegan los mismos anexos --');
const porCamino = CAMINOS.map(([nombre, f]) => [nombre, adjuntosDe(leer(f)), lectoresDe(leer(f))]);

/* Los tres leen las plataformas en cada consulta. El conector y el chat no lo
   decian, y la ficha los rotulaba «corte publicado». */
for (const [nombre, f] of CAMINOS) {
  cierto(/\.origen = 'vivo'/.test(leer(f)), `${nombre} dice que es una lectura en vivo`);
}

const [, baseAdj, baseLec] = porCamino[0];
cierto(baseAdj.length >= 5, `la pantalla pega ${baseAdj.length} anexos, suficientes para comparar`);

for (const [nombre, adj, lec] of porCamino.slice(1)) {
  const faltan = baseAdj.filter((x) => !adj.includes(x));
  const sobran = adj.filter((x) => !baseAdj.includes(x));
  cierto(faltan.length === 0 && sobran.length === 0,
    faltan.length || sobran.length
      ? `${nombre} NO pega lo mismo que la pantalla`
        + (faltan.length ? ` · le falta: ${faltan.join(', ')}` : '')
        + (sobran.length ? ` · tiene de más: ${sobran.join(', ')}` : '')
        + ' — esto es lo que causó P38: BPM lee por el conector, así que un dato'
        + ' que solo llega a la pantalla, para ellos no existe'
      : `${nombre} pega los mismos ${adj.length} anexos`);

  const faltanL = baseLec.filter((x) => !lec.includes(x));
  const sobranL = lec.filter((x) => !baseLec.includes(x));
  cierto(faltanL.length === 0 && sobranL.length === 0,
    faltanL.length || sobranL.length
      ? `${nombre} NO lee los mismos archivos de data/`
        + (faltanL.length ? ` · le falta: ${faltanL.join(', ')}` : '')
        + (sobranL.length ? ` · lee de más: ${sobranL.join(', ')}` : '')
      : `${nombre} lee los mismos ${lec.length} archivos de data/`);
}

/* Y que los tres apliquen los meses cerrados, que es el fallo concreto de P38. */
console.log('\n-- y los tres aplican la regla de los meses cerrados --');
for (const [nombre, f] of CAMINOS) {
  const txt = leer(f);
  cierto(/armarConCerrados/.test(txt),
    `${nombre} usa armarConCerrados, no armarCorte a secas`);
  cierto(/leerMesesCerrados/.test(txt), `${nombre} lee el registro de meses cerrados`);
}

/* --------------------------------------------------------------------------
 * EL Promise.all NO PUEDE TENER HUECOS.
 *
 * El 23 de diciembre se anadio un lector a los tres caminos y en los tres
 * quedo una coma doble: `leerVigilante(),, leerHistoriaEmpresas()`. En un
 * array eso es un HUECO, no un error, asi que `node --check` lo da por bueno
 * y el valor entra corrido un puesto: historiaEmpresas habria recibido
 * undefined y las inactivas se habrian publicado sin historia, en silencio.
 *
 * Por eso se cuenta: tantos nombres a la izquierda como llamadas a la derecha,
 * y cada nombre junto a la funcion que le toca.
 * ------------------------------------------------------------------------ */
console.log('\n-- el Promise.all de cada camino cuadra uno a uno --');
for (const [nombre, f] of CAMINOS) {
  const txt = leer(f);
  const m = txt.match(/const \[([^\]]+)\] = await Promise\.all\(\[([^\]]+)\]/s);
  cierto(!!m, `${nombre} tiene su Promise.all de lectores`);
  if (!m) continue;
  const nombres = m[1].split(',').map((x) => x.trim()).filter(Boolean);
  const llamadas = m[2].split(',').map((x) => x.trim()).filter(Boolean);
  cierto(!/,\s*,/.test(m[2]),
    `${nombre} no tiene comas dobles en el Promise.all`);
  cierto(nombres.length === llamadas.length,
    `${nombre}: ${nombres.length} nombres y ${llamadas.length} llamadas`
    + (nombres.length === llamadas.length ? '' : ' · DESCUADRE'));
  /* Y que cada nombre case con su lector: leerCartera -> cartera.
     Tres no casan a proposito, porque el nombre corto se lee mejor en el
     codigo que el largo del lector. Van declarados: asi el dia que aparezca
     un cuarto desparejado se entera alguien, en vez de ir subiendo un umbral
     hasta que deje de comprobar nada. */
  const DESPAREJADOS = { camposBpm: 'leerCamposQueBpmPide', lista39: 'leerIndicadores39',
                         metasPorMes: 'leerMetas' };
  const norm = (x) => String(x).toLowerCase().replace(/[^a-z0-9]/g, '');
  const sueltos = [];
  for (let i = 0; i < Math.min(nombres.length, llamadas.length); i++) {
    const esperado = (llamadas[i].match(/leer([A-Za-z0-9]+)\s*\(/) || [])[1] || '';
    const dado = nombres[i];
    if (norm(esperado) === norm(dado)) continue;
    const lector = (llamadas[i].match(/(leer[A-Za-z0-9]+)/) || [])[1] || llamadas[i];
    if (DESPAREJADOS[dado] === lector) continue;   /* declarado, y en su sitio */
    sueltos.push(`${dado} <- ${llamadas[i]}`);
  }
  cierto(sueltos.length === 0,
    sueltos.length
      ? `${nombre}: hay ${sueltos.length} nombre(s) que no casan con su lector y no estan `
        + `declarados: ${sueltos.join(' · ')}`
      : `${nombre}: los ${nombres.length} nombres casan con su lector (3 declarados aparte)`);
}

console.log(fallos ? `\n${fallos} FALLAN\n` : '\ntodo en verde\n');
process.exit(fallos ? 1 : 0);
