/* ---------------------------------------------------------------------------
 * inactivas.mjs — qué empresas dejaron de comprar, y desde cuándo.
 *
 * Es el punto 7.5 del pliego: clasificar en Activas, En riesgo e Inactivas
 * críticas, con su ranking, para poder llamar a tiempo.
 *
 * UNA LIMITACIÓN QUE HAY QUE DECIR. El pliego pide los cortes en días —30, 60
 * y 90—, pero el corte publica las certificaciones por MES, no por fecha. De
 * modo que la última compra se conoce con precisión de mes, no de día. Aquí se
 * clasifica por meses completos sin certificar y se dice así en el propio
 * dato, en vez de inventar un día dentro del mes para que la cifra parezca más
 * exacta de lo que es.
 *
 * Y OTRA. El pliego pide el contacto de cada empresa en el ranking. El corte
 * no lo trae: la plataforma no lo expone en su capa de métricas. Sale el hueco
 * declarado en vez de una columna vacía que parezca un olvido.
 * ------------------------------------------------------------------------- */

import { mesCerrado } from './mes-cerrado.mjs';
import { estaRetirada } from './vistas-derivadas.mjs';

export const REGLA = 'inactivas-v1';

/* Los cortes, en meses completos sin certificar. Con la equivalencia que pide
   el pliego al lado, para que se vea de dónde sale cada uno. */
export const TRAMOS = [
  { clave: 'activa',   nombre: 'Activa',             hasta: 0, equivale: 'certificó en el último mes cerrado' },
  { clave: 'en_riesgo', nombre: 'En riesgo',          hasta: 1, equivale: 'un mes sin certificar · los 31 a 60 días del pliego' },
  { clave: 'inactiva',  nombre: 'Inactiva',           hasta: 2, equivale: 'dos meses sin certificar · más de 60 días' },
  { clave: 'critica',   nombre: 'Inactiva crítica',   hasta: Infinity, equivale: 'tres meses o más · más de 90 días' },
];

const n = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);

/** Distancia en meses entre dos periodos 'AAAA-MM'. Null si alguno no lo es. */
export function mesesEntre(desde, hasta) {
  const a = /^(\d{4})-(\d{2})$/.exec(String(desde || ''));
  const b = /^(\d{4})-(\d{2})$/.exec(String(hasta || ''));
  if (!a || !b) return null;
  return (Number(b[1]) - Number(a[1])) * 12 + (Number(b[2]) - Number(a[2]));
}

/** El último mes en que una empresa certificó algo. */
export function ultimoMesConCompra(empresa) {
  const meses = Object.entries((empresa && empresa.meses) || {})
    .filter(([, v]) => n(v) > 0)
    .map(([k]) => k)
    .sort();
  return meses.length ? meses[meses.length - 1] : null;
}

const tramoDe = (meses) => TRAMOS.find((t) => meses <= t.hasta) || TRAMOS[TRAMOS.length - 1];

/**
 * La clasificación de todas las empresas del corte.
 * @param corte  data/corte.json
 */
export function clasificar(corte, { retirados = null, anexos = null } = {}) {
  const c = corte || {};
  /* Se mide contra el último mes CERRADO, no contra el mes en curso: una
     empresa que no ha certificado en los cuatro primeros días de diciembre no
     está en riesgo, está en diciembre. */
  const cerrado = mesCerrado(c);
  if (!cerrado || !Array.isArray(c.empresas)) {
    return {
      regla: REGLA, medido_contra: null, filas: [], resumen: null,
      no_medible: 'Hace falta un mes cerrado y la lista de empresas del corte.',
    };
  }

  const ventana = Object.keys((c.empresas[0] || {}).meses || {}).length;
  const filas = [];
  /* LAS RETIRADAS NO ENTRAN.
   *
   * BPM dio por retirados a Grupo Exito, Mallplaza cc y OXXO el 28 de
   * noviembre de 2026, y el 22 de diciembre reporto que seguian apareciendo.
   * Una empresa retirada en una lista para llamar no es un dato: es trabajo
   * perdido para quien la lee. Se sacan aqui, en el origen, y se publican
   * aparte para que se vea que no se perdieron. */
  const fueraPorRetiro = [];
  for (const e of c.empresas) {
    const ret = retirados ? estaRetirada(retirados, e.nombre, anexos) : null;
    if (ret) {
      fueraPorRetiro.push({ codigo: e.codigo, nombre: e.nombre, motivo: ret.motivo || 'Retirada por BPM' });
      continue;
    }
    const ultimo = ultimoMesConCompra(e);
    /* Sin ninguna compra en la ventana publicada no se puede decir cuántos
       meses lleva parada: solo que lleva al menos los de la ventana. */
    const meses = ultimo === null ? null : mesesEntre(ultimo, cerrado.id);
    const t = tramoDe(meses === null ? Infinity : meses);
    filas.push({
      codigo: e.codigo, nombre: e.nombre,
      ultima_compra: ultimo,
      meses_sin_comprar: meses,
      tramo: t.clave, tramo_nombre: t.nombre,
      ...(meses === null
        ? { nota: `Sin certificaciones en los ${ventana} meses que publica el corte. ` +
                  'Lleva al menos ese tiempo sin comprar; cuánto más, no se puede saber desde aquí.' }
        : {}),
      certificaciones_ultimo_mes: n((e.meses || {})[cerrado.id]),
    });
  }

  /* El ranking: primero las que llevan más tiempo paradas, y a igualdad de
     tiempo, las que más certificaban. Es el orden para llamar. */
  const peso = { critica: 0, inactiva: 1, en_riesgo: 2, activa: 3 };
  const volumen = (f) => {
    const e = c.empresas.find((x) => x.codigo === f.codigo) || {};
    return Object.values(e.meses || {}).reduce((a, v) => a + n(v), 0);
  };
  filas.sort((a, b) =>
    peso[a.tramo] - peso[b.tramo]
    || (b.meses_sin_comprar ?? 99) - (a.meses_sin_comprar ?? 99)
    || volumen(b) - volumen(a));

  const cuenta = (k) => filas.filter((f) => f.tramo === k).length;
  return {
    regla: REGLA,
    medido_contra: cerrado.id,
    ventana_meses: ventana,
    filas,
    para_llamar: filas.filter((f) => f.tramo !== 'activa'),
    resumen: {
      total: filas.length,
      activas: cuenta('activa'),
      en_riesgo: cuenta('en_riesgo'),
      inactivas: cuenta('inactiva'),
      criticas: cuenta('critica'),
    },
    tramos: TRAMOS,
    /* Las que no entran por estar retiradas, nombradas. Se publica aunque
       este vacia: una lista que solo aparece cuando hay algo no distingue
       «ninguna retirada» de «nadie aplico el filtro». */
    fuera_por_retiro: fueraPorRetiro,
    nota_retirados: fueraPorRetiro.length
      ? `${fueraPorRetiro.length} empresa(s) no entran por estar retiradas: `
        + fueraPorRetiro.map((x) => x.nombre).join(', ') + '.'
      : 'Ninguna empresa quedó fuera por retiro en este corte.',
    nota_precision: 'El corte publica las certificaciones por mes, no por fecha, '
      + 'así que la antigüedad se mide en meses completos y no en días. '
      + 'La equivalencia con los 30, 60 y 90 días del pliego va en cada tramo.',
    falta: 'El contacto de cada empresa. La capa de métricas de la plataforma no lo expone.',
  };
}

/** La alerta: solo las que cambiaron de tramo hacia peor merecen interrumpir. */
export function alertasDeInactivas(clasificacion) {
  const c = clasificacion;
  if (!c || !c.resumen || !c.para_llamar.length) return [];
  const criticas = c.filas.filter((f) => f.tramo === 'critica');
  const riesgo = c.filas.filter((f) => f.tramo === 'en_riesgo');
  if (!criticas.length && !riesgo.length) return [];

  const nombres = (l) => l.slice(0, 5).map((f) => f.nombre).join(', ')
    + (l.length > 5 ? ` y ${l.length - 5} más` : '');

  return [{
    severidad: criticas.length ? 'atencion' : 'aviso',
    titulo: criticas.length
      ? `${criticas.length} empresa(s) llevan tres meses o más sin certificar`
      : `${riesgo.length} empresa(s) llevan un mes sin certificar`,
    detalle: (criticas.length ? `Críticas: ${nombres(criticas)}.\n` : '')
      + (riesgo.length ? `En riesgo: ${nombres(riesgo)}.` : ''),
    accion: 'Repartir las llamadas de reactivación, empezando por las de arriba de la lista.',
    ir: 'inactivas',
  }];
}
