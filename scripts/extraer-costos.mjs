/* ---------------------------------------------------------------------------
 * extraer-costos.mjs — lee las compras de Siigo y deja el costo por linea.
 *
 *     node scripts/extraer-costos.mjs --meses 2
 *
 * Escribe data/costos.json. SOLO LECTURA contra Siigo.
 *
 * Va aparte de extraer-cartera.mjs a proposito: ese ya hace cinco llamadas y
 * publica dos archivos de los que depende media pantalla. Si la lectura de
 * compras falla —y puede fallar, el plan de Siigo podria no darla—, no tiene
 * por que llevarse por delante la cartera.
 * ------------------------------------------------------------------------- */
import { readFile, writeFile } from 'node:fs/promises';
import { crearCliente, faltaConfiguracion } from './siigo.mjs';
import { costoPorLinea, porCuenta, ES_COSTO_DE_VENTAS } from './costos.mjs';

const args = process.argv.slice(2);
const valor = (f, d) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : d; };
const MESES = Math.max(1, Math.min(24, Number(valor('--meses', 2)) || 2));

const faltan = faltaConfiguracion();
if (faltan.length) {
  console.error('\nFaltan variables de entorno de Siigo: ' + faltan.join(', ') + '\n');
  process.exit(2);
}

/* MESES COMPLETOS hacia atras, nunca el mes en curso.
 *
 * El costo se compara contra el ingreso del ultimo mes CERRADO, asi que una
 * ventana que termine a mitad de diciembre mete medio mes de compras contra un
 * mes entero de ingreso. Con --meses 2 un 14 de diciembre, la ventana es
 * 2026-10-01 a 2026-11-30, que es de lo que se habla. */
const hoy = new Date();
const finDelUltimoCerrado = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), 0));
const hasta = finDelUltimoCerrado.toISOString().slice(0, 10);
const desde = new Date(Date.UTC(
  finDelUltimoCerrado.getUTCFullYear(), finDelUltimoCerrado.getUTCMonth() - MESES + 1, 1))
  .toISOString().slice(0, 10);

const cop = (x) => '$' + Math.round(Number(x) || 0).toLocaleString('es-CO');

console.log(`\nCompras desde Siigo · ${desde} a ${hasta}\n`);

const cli = await crearCliente();
console.log('  autenticado');

let compras;
try {
  compras = await cli.compras(desde, hasta);
} catch (e) {
  /* Si el plan de Siigo no da compras, se dice y se sale sin tocar nada. Un
     data/costos.json a medias seria peor que no tenerlo. */
  console.error(`\n  No se pudieron leer las compras: ${e.message}\n`);
  console.error('  Si dice 401 o 403, es permiso del plan de Siigo sobre /v1/purchases.\n');
  process.exit(1);
}
/* Lo que la API devolvio frente a lo que de verdad cae en el periodo. Siigo
   ignora las fechas, asi que esta diferencia casi nunca es cero, y verla es
   justo el control que faltaba cuando se publicaron cuatro anos como dos
   meses. */
const acotado = {
  devueltos_por_la_api: compras.devueltos_por_la_api,
  fuera_de_la_ventana: compras.fuera_de_la_ventana,
  sin_fecha: compras.sin_fecha,
  nota: 'Siigo acepta date_start y date_end en /v1/purchases y los ignora: devuelve el '
      + 'historico. El tablero acota por la fecha propia de cada compra.',
};
console.log(`  ${compras.length} compras dentro del periodo`
  + ` (la API devolvio ${compras.devueltos_por_la_api})`);

let mapa = null;
try { mapa = JSON.parse(await readFile(new URL('../data/costo-por-linea.json', import.meta.url), 'utf8')); }
catch { console.log('  (sin data/costo-por-linea.json: nada se podra repartir)'); }

const costo = costoPorLinea(compras, mapa);

const salida = {
  regla: costo.regla,
  generado_en: new Date().toISOString(),
  periodo: { desde, hasta },
  acotado,
  compras_leidas: compras.length,
  total_comprado: compras.reduce((a, c) => a + (Number(c.total) || 0), 0),
  ...costo,
  /* El detalle por cuenta, para que BPM pueda contestar el mapa mirando aqui
     en vez de teniendo que entrar a Siigo. */
  cuentas_de_costo: porCuenta(compras).filter((c) => ES_COSTO_DE_VENTAS(c.cuenta)),
};

await writeFile(new URL('../data/costos.json', import.meta.url),
  JSON.stringify(salida, null, 2) + '\n', 'utf8');

console.log('');
console.log(`  total comprado        ${cop(salida.total_comprado)}`);
console.log(`  costo de ventas (61)  ${cop(costo.total_costo_de_ventas || 0)}`);
if (costo.no_medible) {
  console.log(`  ${costo.no_medible}`);
} else {
  console.log(`  repartido             ${cop(costo.repartido)} (${Math.round(costo.cobertura * 100)} %)`);
  for (const l of costo.lineas) console.log(`    ${l.linea.padEnd(46)} ${cop(l.costo)}`);
  if (costo.sin_clasificar.length) {
    console.log('\n  SIN LINEA, y por eso no hay margen todavia:');
    for (const c of costo.sin_clasificar) {
      console.log(`    ${c.cuenta}  ${cop(c.valor).padStart(14)}  ${c.descripcion || ''}`);
    }
    console.log('\n  Lo resuelve la Gerencia en data/costo-por-linea.json, sin tocar codigo.');
  }
}
console.log('\nescrito en data/costos.json\n');
