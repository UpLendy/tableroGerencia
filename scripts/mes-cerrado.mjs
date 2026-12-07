/* ---------------------------------------------------------------------------
 * mes-cerrado.mjs — cuál es el último mes cerrado, en los dos caminos.
 *
 * El corte se sirve por dos rutas y NO son iguales:
 *
 *   · El corte PUBLICADO pasa por el congelado, que marca `cerrado: true` en
 *     cada mes cuya cifra ya se guardó.
 *   · El corte EN VIVO se arma consultando la plataforma al vuelo y no pasa
 *     por ahí, así que ningún mes lleva la marca.
 *
 * Varios indicadores se miden «sobre el último mes cerrado». Buscarlos con
 * `m.cerrado` a secas funcionaba con los datos publicados y fallaba en vivo:
 * seis de los diecisiete indicadores con semáforo salían «sin dato» en el
 * tablero que ve la Gerencia, mientras en local salían bien. Se descubrió
 * mirando la aplicación desplegada, no el repositorio, que es la única forma
 * de ver esta clase de diferencia.
 *
 * La regla: si hay un mes marcado, ese. Si no, el más reciente que NO sea el
 * mes en curso, porque un mes a medias no es un mes cerrado. El mes en curso
 * se deduce de la fecha del propio corte, no del reloj de quien mira.
 * ------------------------------------------------------------------------- */

export const REGLA = 'mes-cerrado-v1';

/** 'AAAA-MM' de la fecha del corte, o del reloj si el corte no la trae. */
export function mesDelCorte(corte) {
  const f = String((corte || {}).corte || '');
  if (/^\d{4}-\d{2}/.test(f)) return f.slice(0, 7);
  return new Date().toISOString().slice(0, 7);
}

/**
 * El último mes cerrado del corte, venga marcado o no.
 * Devuelve null si no hay ninguno: un corte con un solo mes, y en curso, no
 * tiene mes cerrado, y eso es un resultado y no un fallo.
 */
export function mesCerrado(corte) {
  const meses = ((corte || {}).meses || []).filter((m) => m && m.id);
  if (!meses.length) return null;

  const marcado = meses.filter((m) => m.cerrado);
  if (marcado.length) {
    return marcado.slice().sort((a, b) => String(b.id).localeCompare(String(a.id)))[0];
  }

  const enCurso = mesDelCorte(corte);
  const anteriores = meses
    .filter((m) => String(m.id) < enCurso)
    .sort((a, b) => String(b.id).localeCompare(String(a.id)));
  return anteriores[0] || null;
}

/** Si la marca vino del congelado o se dedujo de la fecha. Sirve para decirlo. */
export function comoSeSupo(corte) {
  const meses = ((corte || {}).meses || []).filter((m) => m && m.id);
  if (meses.some((m) => m.cerrado)) return 'marcado por el registro de meses cerrados';
  return `deducido: es el mes más reciente anterior a ${mesDelCorte(corte)}`;
}
