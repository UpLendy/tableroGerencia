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
import { estaRetirada, empresasConMismoNit } from './vistas-derivadas.mjs';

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
/* ---------------------------------------------------------------------------
 * P90 · CUANTO CERTIFICABA ANTES DE PARAR.
 *
 * Saber que una empresa lleva dos meses parada no dice si vale la pena
 * llamarla. Una que certificaba 350 al mes y paro no es lo mismo que una que
 * certificaba 2. BPM pidio «12 meses» junto al tramo, y el corte solo
 * transporta tres: los otros nueve estan en data/historia-empresas.json, que
 * se siembra aparte para no pedirle doce meses a la plataforma cada noche.
 *
 * Aqui se unen las dos fuentes en UNA serie por empresa. El corte manda sobre
 * la historia cuando un mes esta en las dos, porque es la lectura mas
 * reciente y la plataforma mueve los meses cerrados (P39).
 * ------------------------------------------------------------------------- */

/** Une historia sembrada + ventana del corte en una sola serie por codigo.
 *  @returns {{meses: string[], por_codigo: Object, fuentes: Object}}
 */
export function serieDeCertificaciones(corte, historia, { tope = 12 } = {}) {
  const c = corte || {};
  const mesesHistoria = (historia && historia.meses) || {};
  const porCodigo = {};
  const vistos = new Set();

  const anotar = (codigo, mes, valor) => {
    if (!codigo || !mes) return;
    vistos.add(mes);
    (porCodigo[codigo] || (porCodigo[codigo] = {}))[mes] = n(valor);
  };

  /* Primero la historia, que es la mas antigua. */
  for (const [mes, reg] of Object.entries(mesesHistoria)) {
    for (const [codigo, v] of Object.entries((reg && reg.por_empresa) || {})) {
      anotar(codigo, mes, v);
    }
  }
  /* Despues el corte, que pisa: es la lectura de hoy. */
  for (const e of (Array.isArray(c.empresas) ? c.empresas : [])) {
    for (const [mes, v] of Object.entries((e && e.meses) || {})) anotar(e.codigo, mes, v);
  }

  const meses = [...vistos].sort().slice(-tope);
  return {
    meses,
    por_codigo: porCodigo,
    fuentes: {
      historia_sembrada: Object.keys(mesesHistoria).sort(),
      ventana_del_corte: Object.keys((c.empresas && c.empresas[0] && c.empresas[0].meses) || {}).sort(),
      /* Se dice cuantos meses se pidieron y cuantos hay: si BPM pide doce y
         hay diez, eso se informa, no se rellena con ceros. */
      pedidos: tope,
      publicados: meses.length,
      faltan: Math.max(0, tope - meses.length),
    },
  };
}

/** Lo que se cuelga de cada fila: la serie, su promedio y su mejor mes.
 *
 * UN MES QUE FALTA NO ES UN HUECO: ES UN CERO.
 *
 * La historia sembrada guarda, de cada mes, LAS EMPRESAS QUE CERTIFICARON.
 * El mes entero se leyo; si una empresa no aparece es porque hizo cero, no
 * porque falte la lectura. La primera version de esto los pintaba como
 * huecos y le daba a una empresa «3 meses con dato» de 10: una lista para
 * llamar que se equivoca justo en quien lleva mas tiempo parado.
 *
 * La unica excepcion de verdad es ANTES de su primer mes: ahi no es que
 * certificara cero, es que todavia no era cliente, y eso si es un hueco.
 */
export function historiaDeUna(serie, codigo, hastaMes) {
  const fila = (serie && serie.por_codigo && serie.por_codigo[codigo]) || null;
  if (!fila) return null;
  const todos = serie.meses || [];
  const primero = todos.find((m) => fila[m] !== undefined);
  if (!primero) return null;

  const meses = todos.map((m) => ({
    mes: m,
    /* Lo que trae, si lo trae. Despues de su primer mes, un mes ausente es
       un cero medido. Antes, es que no era cliente todavia. */
    cert: fila[m] !== undefined ? n(fila[m]) : (m >= primero ? 0 : null),
    ...(fila[m] === undefined && m >= primero ? { deducido: true } : {}),
    ...(m < primero ? { antes_de_ser_cliente: true } : {}),
  }));

  const medidos = meses.filter((x) => x.cert !== null);
  const activos = medidos.filter((x) => x.cert > 0);
  if (!activos.length) return null;
  const mejor = activos.reduce((a, b) => (b.cert > a.cert ? b : a));
  /* El promedio que importa es el de los meses en que SI compraba: es contra
     ese que se mide lo que se dejo de vender cuando paro. Meter los ceros
     dentro del promedio hunde a quien compra por tandas, que es casi todo
     el mundo aqui: se certifica cuando entra gente nueva, no todos los meses. */
  const promedioActivo = Math.round(activos.reduce((a, x) => a + x.cert, 0) / activos.length);
  /* Y la MEDIANA, que es la que hay que leer. Bioservicios certificaba 3, 2,
     1, 3, 12, 3 y un mes de 88: su promedio sale 16 y su mediana 3. Decir
     que «certificaba 16 al mes» por un pico es exactamente el tipo de cifra
     que BPM nos ha devuelto tres veces. El promedio se publica al lado, no
     se esconde, pero el titular es la mediana. */
  const ord = activos.map((x) => x.cert).sort((p, q) => p - q);
  const mitad = Math.floor(ord.length / 2);
  const medianaActiva = ord.length % 2
    ? ord[mitad] : Math.round((ord[mitad - 1] + ord[mitad]) / 2);
  return {
    meses,
    desde: primero,
    meses_medidos: medidos.length,
    meses_comprando: activos.length,
    promedio_cuando_compraba: promedioActivo,
    mediana_cuando_compraba: medianaActiva,
    /* Si el promedio dobla a la mediana, es que un mes suelto lo esta
       levantando, y se dice en vez de dejar que se lea como el ritmo normal. */
    promedio_levantado_por_un_pico: promedioActivo >= medianaActiva * 2,
    mejor_mes: { mes: mejor.mes, certificaciones: mejor.cert },
    total: medidos.reduce((a, x) => a + x.cert, 0),
    /* Lo que se deja de certificar al mes desde que paro, medido contra su
       propio promedio. Es la cifra que ordena a quien llamar primero. */
    deja_de_certificar_al_mes:
      hastaMes && n(fila[hastaMes]) === 0 ? medianaActiva : 0,
  };
}

export function clasificar(corte, { retirados = null, anexos = null, historia = null } = {}) {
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
  /* P90 · la serie larga se calcula UNA vez, no por empresa. */
  const serie = serieDeCertificaciones(c, historia, { tope: 12 });
  for (const e of c.empresas) {
    const ret = retirados ? estaRetirada(retirados, e.nombre, anexos, e.nit) : null;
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
      historia: historiaDeUna(serie, e.codigo, cerrado.id),
    });
  }

  /* N08 · LA MISMA EMPRESA CON DOS FICHAS.
   *
   * «Almacafé Armenia» salia en riesgo y la otra ficha del mismo NIT habia
   * certificado en diciembre: mandaba a llamar por perdido a un cliente que
   * seguia comprando. Si otra ficha del mismo NIT esta activa, esta no va a la
   * lista de llamadas. No se borra: se nombra aparte, con las dos fichas. */
  const cubiertas = [];
  for (const grupo of empresasConMismoNit(c.empresas)) {
    const suyas = filas.filter((f) => grupo.some((e) => e.codigo === f.codigo));
    const viva = suyas.find((f) => f.tramo === 'activa');
    if (!viva) continue;
    for (const f of suyas) {
      if (f.tramo === 'activa') continue;
      cubiertas.push({ codigo: f.codigo, nombre: f.nombre, ultima_compra: f.ultima_compra,
        otra_ficha: { codigo: viva.codigo, nombre: viva.nombre, ultima_compra: viva.ultima_compra } });
      f.tramo = 'activa'; f.tramo_nombre = 'Activa';
      f.activa_por_otra_ficha = viva.codigo;
    }
  }

  /* El ranking: primero las que llevan más tiempo paradas, y a igualdad de
     tiempo, las que más certificaban. Es el orden para llamar. */
  const peso = { critica: 0, inactiva: 1, en_riesgo: 2, activa: 3 };
  const volumen = (f) => {
    const e = c.empresas.find((x) => x.codigo === f.codigo) || {};
    return Object.values(e.meses || {}).reduce((a, v) => a + n(v), 0);
  };
  /* A igualdad de tramo y de tiempo parada, primero la que mas se deja de
     certificar al mes contra su propio promedio: es el orden para llamar, y
     ahora se puede calcular porque hay doce meses y no tres (P90). */
  const perdida = (f) => (f.historia && f.historia.deja_de_certificar_al_mes) || 0;
  filas.sort((a, b) =>
    peso[a.tramo] - peso[b.tramo]
    || (b.meses_sin_comprar ?? 99) - (a.meses_sin_comprar ?? 99)
    || perdida(b) - perdida(a)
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
    /* P90 · cuantos meses de historia se estan publicando de verdad. BPM
       pidio doce; si hay menos, se dice aqui y no se rellena con ceros. */
    historia_por_empresa: serie.fuentes,
    tramos: TRAMOS,
    /* Las que no entran por estar retiradas, nombradas. Se publica aunque
       este vacia: una lista que solo aparece cuando hay algo no distingue
       «ninguna retirada» de «nadie aplico el filtro». */
    fuera_por_retiro: fueraPorRetiro,
    activas_por_otra_ficha: cubiertas,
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
/**
 * P77 · El aviso de las que dejaron de certificar, por los TRES plazos.
 *
 * Esta alerta cubria el tramo de un mes y el de tres o mas, y se SALTABA
 * entero el de dos meses, que es el «mas de 60 dias» del pliego. BPM lo dijo
 * con esas palabras: «hay alerta a un mes; faltan 60/90». Tenian razon, y el
 * hueco estaba justo en medio: una empresa que llevaba dos meses parada no
 * aparecia en ningun aviso, ni como riesgo ni como critica.
 *
 * Va UNA alerta con los tres tramos, no una por tramo ni una por empresa: son
 * listas para llamar, y varios avisos seguidos no se leen, se cierran.
 *
 * La gravedad la pone el peor tramo que haya, no el numero de empresas. Una
 * sola que lleva tres meses es peor noticia que ocho que llevan uno: a los
 * tres meses ya no es una pausa.
 *
 * Y se nombra la equivalencia en dias en cada tramo, porque el pliego habla de
 * 30, 60 y 90 dias y el corte mide en meses completos: sin la equivalencia
 * delante, cada lado cuenta una cosa distinta.
 */
export function alertasDeInactivas(clasificacion) {
  const c = clasificacion;
  if (!c || !c.resumen || !Array.isArray(c.filas) || !(c.para_llamar || []).length) return [];
  const de = (clave) => c.filas.filter((f) => f.tramo === clave);
  const criticas = de('critica');
  const paradas = de('inactiva');
  const riesgo = de('en_riesgo');
  if (!criticas.length && !paradas.length && !riesgo.length) return [];

  const nombres = (l) => l.slice(0, 5).map((f) => f.nombre).join(', ')
    + (l.length > 5 ? ` y ${l.length - 5} más` : '');

  const lineas = [];
  if (criticas.length) lineas.push(`Más de 90 días (tres meses o más): ${nombres(criticas)}.`);
  if (paradas.length) lineas.push(`Más de 60 días (dos meses): ${nombres(paradas)}.`);
  if (riesgo.length) lineas.push(`De 31 a 60 días (un mes): ${nombres(riesgo)}.`);

  const titulo = criticas.length
    ? `${criticas.length} empresa(s) llevan más de 90 días sin certificar`
    : paradas.length
      ? `${paradas.length} empresa(s) llevan más de 60 días sin certificar`
      : `${riesgo.length} empresa(s) llevan un mes sin certificar`;

  return [{
    severidad: criticas.length ? 'atencion' : (paradas.length ? 'atencion' : 'aviso'),
    titulo,
    detalle: lineas.join('\n')
      + `\nSe mide contra ${c.medido_contra || 'el último mes cerrado'}, que es un mes CERRADO y `
      + 'no el mes en curso: una empresa que no ha certificado en los primeros días del mes no '
      + 'está parada, está en el mes. Las que BPM dio por retiradas no entran en esta cuenta.',
    accion: 'Repartir las llamadas de reactivación, empezando por las de arriba de la lista.',
    ir: 'inactivas',
  }];
}
