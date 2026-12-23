/* ---------------------------------------------------------------------------
 * datos.mjs — leer los archivos que dejan los procesos nocturnos.
 *
 * Vercel no garantiza desde dónde corre una función, así que se prueban los
 * dos sitios donde puede estar data/. Estaba duplicado en /api/publicado y
 * hacía falta en dos sitios más, así que vive aquí.
 * ------------------------------------------------------------------------- */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function leerDato(nombre) {
  const rutas = [
    new URL(`../data/${nombre}`, import.meta.url),
    join(process.cwd(), 'data', nombre),
  ];
  let ultimo;
  for (const r of rutas) {
    try { return JSON.parse(await readFile(r, 'utf8')); }
    catch (e) { ultimo = e; }
  }
  throw ultimo;
}

/**
 * La cartera, si está publicada. Devuelve null si no, y no lanza: la cartera
 * la produce un proceso distinto del corte, y que ese proceso no haya corrido
 * todavía no es motivo para dejar al tablero sin pintar.
 */
export async function leerCartera() {
  try { return await leerDato('cartera.json'); }
  catch { return null; }
}

/**
 * El cruce contra Siigo, si está publicado. Mismo criterio que la cartera:
 * lo produce otro proceso y que no haya corrido todavía no es motivo para
 * dejar al tablero sin pintar.
 */
export async function leerConciliacion() {
  try { return await leerDato('conciliacion.json'); }
  catch { return null; }
}

/**
 * Lo que se leyó de Trello, si está publicado. Mismo criterio que la cartera.
 */
export async function leerTrello() {
  try { return await leerDato('trello.json'); }
  catch { return null; }
}

/**
 * Las certificaciones de la plataforma de Cencosud, si están publicadas.
 * Mismo criterio que la cartera: las deja su propio proceso diario y que no
 * haya corrido no es motivo para dejar al tablero sin pintar.
 */
export async function leerCencosud() {
  try { return await leerDato('cencosud.json'); }
  catch { return null; }
}

/**
 * Los anexos que entregó BPM. Se lee desde la API para poder enseñar las
 * tarifas de los trámites, que son dato de referencia y no cambian de un día
 * para otro. Devuelve null si no está: el tablero sale igual sin ellas.
 */
export async function leerAnexos() {
  try { return await leerDato('anexos-bpm.json'); }
  catch { return null; }
}

/** Los campos que BPM pide como indicador y que hoy no se pueden informar:
 *  unos porque la plataforma no los expone y otros porque no se diligencian.
 *  Va aquí, escrito y fechado, en vez de publicarse como un cero. */
export async function leerCamposQueBpmPide() {
  try { return await leerDato('campos-que-bpm-pide.json'); }
  catch { return null; }
}

/** La deriva de los meses ya cerrados, dia a dia, reconstruida desde git por
 *  scripts/historia-deriva.mjs. Es la prueba de P39: sin la serie, la causa
 *  solo se puede afirmar; con ella se demuestra. */
export async function leerDerivaHistoria() {
  try { return await leerDato('deriva-historia.json'); }
  catch { return null; }
}

/** Las metas por mes que fija la Direccion desde el tablero (P62.3 / 4B.13).
 *  Hasta el 2026-12-23 la meta era una constante en el codigo. Si el archivo
 *  no existe todavia, metaDelMes() usa esa constante y lo DICE. */
export async function leerMetas() {
  try { return await leerDato('metas.json'); }
  catch { return null; }
}

/** La historia de certificaciones por empresa, mes a mes, que siembra
 *  scripts/sembrar-historia.mjs. El corte solo transporta tres meses; sin
 *  esto, la lista de inactivas dice que una empresa paro pero no cuanto
 *  certificaba antes de parar, que es lo que BPM pide en P90. */
export async function leerHistoriaEmpresas() {
  try { return await leerDato('historia-empresas.json'); }
  catch { return null; }
}

/** La cartera del dia anterior, para el flujo diario (P71). La guarda
 *  extraer-cartera.mjs antes de pisar la publicada, y solo si es de otro dia. */
export async function leerCarteraAyer() {
  try { return await leerDato('cartera-ayer.json'); }
  catch { return null; }
}

/** La lista de empresas que nunca se bloquean por mora. La edita la Gerencia. */
export async function leerNoSeBloquean() {
  try { return await leerDato('no-se-bloquean.json'); }
  catch { return null; }
}

/** La lista de los 39 indicadores de la revisión del 25 de octubre. */
/**
 * El directorio de empresas de la plataforma (codigo, nombre, NIT).
 *
 * Lo siembra scripts/sembrar-directorio.mjs mirando doce meses hacia atras.
 * Hace falta para traducir el NIT que da Siigo al codigo con el que la
 * plataforma bloquea: el corte solo conoce las empresas que certificaron en
 * SU mes, y una empresa morosa es justamente la que dejo de certificar.
 *
 * Mismo criterio que la cartera: si no esta, se devuelve null y el tablero
 * sigue pintando. Lo unico que se pierde es poder bloquear a las que no
 * aparecen en el mes del corte, y eso se dice en pantalla.
 */
/**
 * La constancia del vigilante, si esta publicada.
 *
 * Trae si pudo avisar o no. Mismo criterio que la cartera: si no esta, null.
 */
export async function leerVigilante() {
  try { return await leerDato('vigilante.json'); }
  catch { return null; }
}

export async function leerDirectorio() {
  try { return await leerDato('directorio-empresas.json'); }
  catch { return null; }
}

/**
 * El registro de meses cerrados. Es lo que hace que un mes informado deje de
 * moverse, y hasta el 22 de diciembre de 2026 SOLO lo leía el flujo de
 * GitHub Actions: la pantalla, el chat y el conector armaban el corte sin él
 * y publicaban la cifra viva como si fuera la del cierre. BPM leyó por el
 * conector «noviembre [mes cerrado]: 1.976» cuando el mes cerró en 1.980.
 *
 * Devuelve el registro vacío si el archivo no está, y no lanza: sin él el
 * corte sale igual que siempre, que es como salía antes de que esto se leyera.
 */
export async function leerMesesCerrados() {
  try {
    const r = await leerDato('meses-cerrados.json');
    return (r && r.meses) ? r : { version: 1, meses: {} };
  } catch { return { version: 1, meses: {} }; }
}

export async function leerIndicadores39() {
  try { return await leerDato('indicadores-39.json'); }
  catch { return null; }
}
