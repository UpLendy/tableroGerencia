/* ---------------------------------------------------------------------------
 * sembrar-directorio.mjs — el directorio de empresas de la plataforma.
 *
 *     TABLERO_API_TOKEN=... node scripts/sembrar-directorio.mjs --meses 12
 *
 * Escribe data/directorio-empresas.json. SOLO LECTURA contra la plataforma.
 *
 * Por que existe. El boton de bloqueo (7.1) tiene que traducir el NIT que da
 * Siigo al codigo de empresa de la plataforma. Esa traduccion sale de
 * /v1/metrics/empresas, que responde POR MES: trae las empresas que
 * certificaron en ese mes y nadie mas.
 *
 * Y ahi esta el problema, medido el 12 de diciembre de 2026: de las 46
 * empresas que cumplen el criterio de bloqueo a 60 dias, solo 15 aparecian en
 * el mes del corte. Las otras 31 no salen por una razon que al pensarla es
 * obvia: una empresa que lleva meses sin pagar es justamente una que dejo de
 * certificar. El dato que hace falta para cobrarle es el que falta.
 *
 * El directorio lo arregla mirando hacia atras una sola vez y guardando
 * codigo, nombre y NIT de todas las que aparezcan en cualquier mes. Despues se
 * mantiene solo: cada corte añade las del mes en curso.
 *
 * Una empresa ya registrada NO se pisa con --rehacer de por medio. Si cambia
 * de razon social en la plataforma, el codigo sigue siendo el mismo y es el
 * codigo lo que importa aqui.
 * ------------------------------------------------------------------------- */
import { readFile, writeFile } from 'node:fs/promises';
import { pedir, BASE_POR_DEFECTO, REGLA_ESPERADA } from './llamadas.mjs';

const args = process.argv.slice(2);
const valor = (f, d) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : d; };
const MESES = Math.max(1, Math.min(24, Number(valor('--meses', 12)) || 12));
const REHACER = args.includes('--rehacer');

if (!process.env.TABLERO_API_TOKEN) {
  console.error('\nFalta TABLERO_API_TOKEN.\n' +
    '  TABLERO_API_TOKEN=$(node ~/respaldo_bpm/diag/token-estado.mjs --solo-token) \\\n' +
    '    node scripts/sembrar-directorio.mjs --meses 12\n');
  process.exit(2);
}

const ARCHIVO = new URL('../data/directorio-empresas.json', import.meta.url);
const nf = (n) => Number(n).toLocaleString('es-CO');

let reg = { version: 1, empresas: {} };
try {
  reg = JSON.parse(await readFile(ARCHIVO, 'utf8'));
  console.log(`\n  directorio existente: ${Object.keys(reg.empresas).length} empresa(s)`);
} catch { console.log('\n  sin directorio previo · se crea'); }

const hoy = new Date();
const pedidos = [];
for (let i = 0; i < MESES; i++) {
  const d = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - i, 1));
  pedidos.push({ periodo: d.toISOString().slice(0, 7),
                 year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 });
}

console.log(`  pidiendo ${pedidos.length} mes(es): ${pedidos.map((x) => x.periodo).join(', ')}\n`);

let nuevas = 0, yaEstaban = 0, fallos = 0;
for (const { periodo, year, month } of pedidos) {
  try {
    const r = await pedir({
      base: process.env.TABLERO_API_BASE || BASE_POR_DEFECTO,
      token: process.env.TABLERO_API_TOKEN,
      /* `certificaciones`, no `empresas`. La ruta `empresas` solo devuelve
         cuantas estuvieron activas; la lista con codigo, nombre y NIT viene
         en `certificaciones.datos.por_empresa`, que es de donde la saca
         armarEmpresas() en mapeo.mjs. La primera version de este script pidio
         `empresas` y escribio un directorio VACIO sin quejarse: de ahi la
         comprobacion del final, que ahora se niega a dejarlo asi en silencio. */
      ruta: 'certificaciones',
      params: { year, month },
      reglaEsperada: REGLA_ESPERADA,
    });
    const filas = (r?.datos?.por_empresa || [])
      .filter((x) => x && x.codigo && x.codigo !== '(particular)');
    let n = 0;
    for (const e of filas) {
      const k = String(e.codigo);
      if (reg.empresas[k] && !REHACER) { yaEstaban++; continue; }
      if (!reg.empresas[k]) { nuevas++; n++; }
      reg.empresas[k] = {
        codigo: k,
        nombre: e.nombre ?? null,
        nit: e.nit ?? null,
        visto_en: periodo,
      };
    }
    console.log(`  ${periodo}  ${String(filas.length).padStart(4)} empresas · ${String(n).padStart(3)} nuevas`);
  } catch (e) {
    fallos++;
    console.log(`  ${periodo}  !! ${String(e.message).slice(0, 90)}`);
  }
}

reg.actualizado_en = new Date().toISOString();
await writeFile(ARCHIVO, JSON.stringify(reg, null, 2) + '\n', 'utf8');

const total = Object.keys(reg.empresas).length;
const conNit = Object.values(reg.empresas).filter((e) => e.nit).length;
console.log(`\n  directorio: ${nf(total)} empresas · ${nf(conNit)} con NIT · ${nuevas} nuevas en esta corrida`);
if (fallos) console.log(`  ${fallos} mes(es) fallaron: el directorio quedo incompleto`);

/* Un directorio vacio o sin NIT no sirve para nada, y es exactamente lo que
   pasa cuando se pide la ruta equivocada. Antes se escribia igual y el fallo
   aparecia despues, al no poder bloquear a nadie. */
if (!total || !conNit) {
  console.error('\n  !! El directorio quedo ' + (total ? 'SIN NINGUN NIT' : 'VACIO') + '.');
  console.error('     Asi no sirve para traducir de NIT a codigo. Revisa la respuesta de la');
  console.error('     plataforma antes de subirlo: algo cambio en lo que devuelve.');
  process.exit(1);
}
console.log('\nFalta subirlo:');
console.log('  git add data/directorio-empresas.json');
console.log('  git commit -m "directorio de empresas para la traduccion NIT a codigo"');
console.log('  git push\n');
