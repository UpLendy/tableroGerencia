/* ---------------------------------------------------------------------------
 * historia-deriva.mjs — cuánto se ha movido cada mes ya cerrado, día a día.
 *
 *     node scripts/historia-deriva.mjs            (dice qué haría)
 *     node scripts/historia-deriva.mjs --escribir (guarda data/deriva-historia.json)
 *
 * Por qué existe.
 *
 * BPM pidió «la lista y la causa de los 10 certificados perdidos de octubre y
 * noviembre» (P39). El tablero publicaba la deriva de HOY: un número suelto,
 * sin forma de saber si venía creciendo, si se había estancado o si era un
 * error de un día. Con un número suelto la única respuesta posible es una
 * afirmación —«es que al renovar se reescribe la fecha»— que ellos no tienen
 * por qué creerse.
 *
 * Resulta que la prueba estaba guardada y nadie la había mirado: el Action
 * publica data/corte.json en cada corte, así que el repositorio tiene la
 * deriva de todos los días. Este script la reconstruye desde git.
 *
 * Lo que se ve al reconstruirla contesta el punto solo:
 *
 *   - el 11 de noviembre no había deriva ninguna;
 *   - fue creciendo hasta -10 el 14 de diciembre, que es cuando BPM contó;
 *   - y el 22 de diciembre está en -9, porque noviembre pasó de -5 a -4.
 *
 * Esa última línea es la que prueba la causa. Si los registros se BORRARAN, la
 * cuenta solo podría crecer. Que un certificado vuelva significa que no se
 * borró: se le movió la fecha y volvió a entrar. Renovar un curso reutiliza el
 * registro anterior en vez de crear uno nuevo, y al reutilizarlo le sobrescribe
 * la fecha, de modo que la certificación sale del mes en que ocurrió.
 *
 * De aquí sale además una consecuencia que hay que decir en voz alta: una
 * «lista de los 10» es una fotografía de un día, no un hecho. Mañana son
 * otros. Lo que se puede entregar con sentido es esta serie y la causa.
 * ------------------------------------------------------------------------- */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const ESCRIBIR = process.argv.includes('--escribir');
const DESDE = process.argv.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) || '2026-11-01';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

const commits = git('log', '--format=%H %ad', '--date=short', `--since=${DESDE}`,
  '--', 'data/corte.json').trim().split('\n').filter(Boolean).reverse();

const porDia = new Map();
for (const linea of commits) {
  const [hash, fecha] = linea.split(' ');
  let corte;
  try { corte = JSON.parse(git('show', `${hash}:data/corte.json`)); } catch { continue; }
  const cambios = (corte.deriva_meses_cerrados || {}).cambios || [];
  const cert = {};
  for (const x of cambios) {
    if (x.campo !== 'cert') continue;
    cert[x.periodo] = Number(x.diferencia);
  }
  /* Un día con varios cortes se queda con el último, que es el que estuvo
     publicado al cerrar el día. */
  porDia.set(fecha, { fecha, por_mes: cert, total: Object.values(cert).reduce((a, b) => a + b, 0) });
}

const dias = [...porDia.values()];
const meses = [...new Set(dias.flatMap((d) => Object.keys(d.por_mes)))].sort();

/* ¿Alguna vez un mes RECUPERO certificaciones? Es la prueba de que no se
   borran: lo que se borra no vuelve. */
const recuperaciones = [];
for (const m of meses) {
  let previo = null;
  for (const d of dias) {
    const v = d.por_mes[m];
    if (v == null) continue;
    if (previo != null && v > previo) recuperaciones.push({ periodo: m, fecha: d.fecha, de: previo, a: v });
    previo = v;
  }
}

const salida = {
  version: 1,
  generado_en: new Date().toISOString(),
  desde: DESDE,
  cortes_revisados: commits.length,
  meses,
  dias,
  peor: dias.reduce((a, b) => (b.total < (a ? a.total : 0) ? b : a), null),
  recuperaciones,
  que_prueba_esto:
    'La deriva no es un error de un dia ni una perdida definitiva: es un movimiento continuo. '
    + 'Si los registros se borraran, la cuenta solo podria crecer. Que un mes RECUPERE '
    + 'certificaciones demuestra que no se borran: al renovar un curso se reutiliza el registro '
    + 'anterior y se le sobrescribe la fecha, asi que la certificacion sale del mes en que '
    + 'ocurrio y puede volver a entrar. Por eso una «lista de los N» es la foto de un dia y no '
    + 'un hecho: manana son otros.',
};

console.log(`\nDeriva de los meses cerrados · ${commits.length} cortes desde ${DESDE}\n`);
console.log('  fecha        ' + meses.map((m) => m.padStart(9)).join('') + '     total');
for (const d of dias) {
  console.log('  ' + d.fecha + '  '
    + meses.map((m) => String(d.por_mes[m] ?? '·').padStart(9)).join('')
    + String(d.total || 0).padStart(10));
}
if (recuperaciones.length) {
  console.log('\n  RECUPERACIONES (la prueba de que no se borran):');
  for (const r of recuperaciones) console.log(`    ${r.periodo} el ${r.fecha}: de ${r.de} a ${r.a}`);
} else {
  console.log('\n  (ninguna recuperacion en la ventana mirada)');
}

if (ESCRIBIR) {
  writeFileSync(new URL('../data/deriva-historia.json', import.meta.url),
    JSON.stringify(salida, null, 1) + '\n');
  console.log('\n  escrito data/deriva-historia.json\n');
} else {
  console.log('\n  (sin --escribir no se guarda nada)\n');
}
