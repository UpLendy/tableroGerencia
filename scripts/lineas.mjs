/* ---------------------------------------------------------------------------
 * lineas.mjs — repartir lo facturado en Siigo por línea de negocio.
 *
 * BPM entregó el 28 de noviembre un mapa de SERVICIO a línea: «APTO MÉDICO» va
 * a aptos médicos, «TRAMITE INVIMA» a trámites, y así. El mapa va por nombre y
 * no por código contable, de modo que repartir la facturación exige saber cómo
 * se llama cada renglón de cada factura, no solo su código.
 *
 * Dos cosas que conviene tener claras antes de leer una cifra de aquí:
 *
 *   · Esto es INGRESO por línea, no margen. El margen necesita el costo directo
 *     de cada línea y BPM todavía no lo ha entregado. Un ingreso presentado
 *     como margen es una cifra inventada, así que la palabra no aparece.
 *
 *   · Lo que no casa con ninguna línea NO se reparte ni se esconde: sale en
 *     «sin clasificar», con su nombre y su valor. Repartir a ojo lo que no se
 *     reconoce es la forma más rápida de que una línea parezca el doble de lo
 *     que es.
 *
 * Las notas crédito restan. BPM lo escribió así en el anexo: «NC: restan de la
 * línea de la factura que anulan». El tablero no sabe qué factura anula cada
 * nota, de modo que resta del total y lo dice; no se la imputa a una línea
 * concreta, que sería adivinar.
 * ------------------------------------------------------------------------- */

export const REGLA = 'lineas-v1';

/** Nombre de servicio en forma comparable: sin tildes, sin signos, sin dobles espacios. */
export function normalizarServicio(s) {
  return String(s ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9ñ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/* Líneas que el anexo describe con una frase en vez de con un nombre de línea.
   Se reconocen por su texto para no tratarlas como una línea de negocio más. */
const ES_NOTA_CREDITO = /^notas? cr[ée]dito/i;
const ES_POR_DEFINIR = /^por definir/i;
const ES_POR_CLIENTE = /identificar por cliente/i;

/**
 * El índice de servicio a línea, construido desde el anexo.
 * Las claves van de la más larga a la más corta: «ASESORIAS Y/O CURSOS
 * PRESENCIALES» tiene que ganarle a «ASESORIAS», que también está en el mapa.
 */
export function indexarLineas(anexos) {
  const filas = (anexos && anexos.linea_por_servicio) || [];
  const entradas = [];
  for (const f of filas) {
    const clave = normalizarServicio(f.servicio);
    if (!clave) continue;
    /* La fila de Alimentia no nombra un servicio sino una condición («facturas
       a clientes suscritos»); no hay nada que casar contra un renglón. */
    if (clave.startsWith('facturas a clientes')) continue;
    entradas.push({ clave, servicio: f.servicio, linea: f.linea });
  }
  entradas.sort((a, b) => b.clave.length - a.clave.length);
  return entradas;
}

/**
 * La línea de un renglón de factura, por su nombre.
 * Devuelve null si no casa con nada: eso es un resultado, no un fallo.
 */
export function lineaDeServicio(indice, nombre) {
  const n = normalizarServicio(nombre);
  if (!n) return null;
  for (const e of indice) {
    if (n === e.clave) return e;
    /* Una clave corta solo vale si es exacta. Si no, «nc» casaría con
       cualquier cosa que empiece por esas dos letras. */
    if (e.clave.length < 4) continue;
    /* Solo en un sentido: el renglon de la factura puede ser MAS especifico
       que la clave del anexo («TRAMITE INVIMA PRODUCTO X» es un trámite), pero
       nunca al reves. Si Siigo dijera «APTO» a secas, suponer que es «APTO
       MÉDICO» es adivinar, y adivinar aqui mueve plata de una linea a otra. */
    if (n.startsWith(e.clave + ' ')) return e;
  }
  return null;
}

/**
 * P58 · La participación de cada línea en los últimos N meses, y la meta
 * repartida por esa participación.
 *
 * BPM dio la regla el 28 de noviembre: «$75.000.000 al mes, repartidos por la
 * participación de cada línea en las ventas de los últimos 12 meses».
 *
 * Esto parecía imposible y no lo era. El tablero publicaba el ingreso por
 * línea de UN mes —el del cruce— y de ahí salió la idea de que no había
 * historia. La hay: cartera.json guarda lo facturado mes a mes con su
 * desglose por código de servicio, y son veinticinco meses, no uno.
 *
 * Por qué la regla pide doce meses y no uno, que se ve en cuanto se calcula:
 * a doce meses manda Capacitación virtual con el 48 %, pero en noviembre suelto
 * mandaba presencial. Repartir una meta anual con un mes daría una meta
 * distinta cada mes, que no es una meta.
 *
 * Cada código se asigna a la línea de su nombre MÁS FRECUENTE, que es la misma
 * regla que ya usa el reparto del mes y lo único defendible mientras un mismo
 * código sirva para servicios distintos.
 */
export function participacionPorLinea(facturadoPorMes, anexos, { meses = 12, meta = null } = {}) {
  const F = facturadoPorMes || {};
  const ids = Object.keys(F).sort();
  if (!ids.length) return { no_medible: 'No hay facturación mes a mes de la cual sacar la participación.' };
  const ventana = ids.slice(-Math.max(1, meses));
  const indice = indexarLineas(anexos);

  const porLinea = new Map();
  let total = 0;
  let sinMapear = 0;
  const noMapeados = new Map();
  for (const m of ventana) {
    for (const [, v] of Object.entries((F[m] || {}).por_codigo || {})) {
      const nombres = Object.entries(v.nombres || {}).sort((x, y) => y[1] - x[1]);
      const nom = nombres.length ? nombres[0][0] : '';
      const valor = Number(v.valor || 0);
      total += valor;
      const e = lineaDeServicio(indice, nom);
      if (!e || !e.linea) {
        sinMapear += valor;
        noMapeados.set(nom, (noMapeados.get(nom) || 0) + valor);
        continue;
      }
      porLinea.set(e.linea, (porLinea.get(e.linea) || 0) + valor);
    }
  }
  if (!total) return { no_medible: 'La ventana mirada no tiene facturación.' };

  const filas = [...porLinea]
    .map(([linea, valor]) => ({
      linea,
      valor,
      participacion: Math.round((valor / total) * 10000) / 100,
      ...(meta ? { meta_del_mes: Math.round((Number(meta) * valor) / total) } : {}),
    }))
    .sort((a, b) => b.valor - a.valor);

  return {
    regla: 'lineas-participacion-v1',
    meses_mirados: ventana.length,
    desde: ventana[0],
    hasta: ventana[ventana.length - 1],
    total,
    filas,
    meta_total: meta ? Number(meta) : null,
    sin_mapear: {
      valor: sinMapear,
      participacion: Math.round((sinMapear / total) * 10000) / 100,
      mayores: [...noMapeados].sort((a, b) => b[1] - a[1]).slice(0, 5)
        .map(([nombre, valor]) => ({ nombre, valor })),
    },
    nota: 'Cada código se asigna a la línea de su nombre más frecuente, la misma regla que usa '
      + 'el reparto del mes. Lo que no casa con ninguna línea del anexo NO se reparte: se publica '
      + 'aparte, porque repartirlo a prorrata movería plata de una línea a otra sin que nadie '
      + 'lo haya decidido.',
  };
}

/** El nombre que más veces aparece bajo un código, y si hay más de uno. */
export function nombreDelCodigo(entrada) {
  const nombres = (entrada && entrada.nombres) || {};
  const pares = Object.entries(nombres).sort((a, b) => b[1] - a[1]);
  if (!pares.length) return { nombre: null, otros: [] };
  return { nombre: pares[0][0], otros: pares.slice(1).map((p) => p[0]) };
}

/**
 * El ingreso por línea de un mes.
 *
 * @param porCodigo  facturado_por_mes[mes].por_codigo
 * @param anexos     data/anexos-bpm.json
 */
/**
 * Las líneas de UNA factura, con cuánto vale cada una.
 *
 * Una factura puede mezclar líneas —capacitación virtual y trámites en el
 * mismo documento—, así que no devuelve «la línea» sino el reparto. Lo que no
 * se puede clasificar va en `sin_linea`, con su valor, para que nadie suponga
 * que una nota crédito se restó de algún sitio cuando no se restó de ninguno.
 */
export function lineasDeFactura(factura, indice) {
  const por = new Map();
  let total = 0, sinLinea = 0;
  for (const it of (factura && factura.items) || []) {
    const valor = Number(it.total ?? (Number(it.price) || 0) * (Number(it.quantity) || 0)) || 0;
    if (!valor) continue;
    total += valor;
    const nombre = String(it.description ?? '').trim();
    const m = nombre ? lineaDeServicio(indice, nombre) : null;
    if (!m || ES_NOTA_CREDITO.test(m.linea)) { sinLinea += valor; continue; }
    const clave = ES_POR_DEFINIR.test(m.linea) ? 'Por definir con la Gerencia'
      : ES_POR_CLIENTE.test(m.linea) ? 'Alimentia' : m.linea;
    por.set(clave, (por.get(clave) || 0) + valor);
  }
  return { por, total, sin_linea: sinLinea };
}

/**
 * Las notas crédito, imputadas a la línea de la factura que anulan.
 *
 * BPM lo pidió con estas palabras en el anexo del 28 de noviembre: «NC: restan
 * de la línea de la factura que anulan». El tablero decía que no podía porque
 * «no sabe qué factura anula cada nota», y era falso: Siigo manda el campo
 * `invoice` en cada nota —lo comprobamos sobre 559 notas el 7 de diciembre, y
 * ninguna venía sin él—. Lo que faltaba era usarlo.
 *
 * Una nota contra una factura que mezcla líneas se reparte a PRORRATA de esa
 * factura, que es la única forma defendible sin inventar: si la factura era
 * mitad virtual y mitad trámites, la nota también.
 *
 * Lo que no se puede imputar NO se reparte ni se esconde: sale listado con su
 * motivo. Una nota de una factura de otro periodo es el caso normal —se anula
 * en diciembre algo facturado en octubre— y no es un error, pero resta de un
 * mes que ya está cerrado y por eso se dice aparte.
 */
export function imputarNotasCredito(notas, facturas, anexos) {
  const indice = indexarLineas(anexos);
  const porFactura = new Map();
  for (const f of facturas || []) {
    if (f && f.id) porFactura.set(String(f.id), f);
    if (f && f.name) porFactura.set(String(f.name), f);
  }

  const porLinea = new Map();
  const imputadas = [];
  const noImputadas = [];
  let total = 0, imputado = 0;

  for (const n of notas || []) {
    const valor = Math.abs(Number(n.total) || 0);
    if (!valor) continue;
    total += valor;
    const ref = n.invoice || {};
    const clave = ref.id != null ? String(ref.id) : (ref.name != null ? String(ref.name) : null);
    const factura = clave ? porFactura.get(clave) : null;

    if (!clave) {
      noImputadas.push({ nota: n.name || null, valor, motivo: 'la nota no dice a qué factura aplica' });
      continue;
    }
    if (!factura) {
      noImputadas.push({ nota: n.name || null, valor, factura: ref.name || clave,
        motivo: 'la factura que anula no está en el periodo leído' });
      continue;
    }
    const { por, total: totalFactura, sin_linea: sinLinea } = lineasDeFactura(factura, indice);
    if (!por.size || totalFactura <= 0) {
      noImputadas.push({ nota: n.name || null, valor, factura: factura.name || clave,
        motivo: 'no se pudo clasificar ninguna línea de esa factura' });
      continue;
    }
    /* A prorrata de lo clasificado, no del total: si parte de la factura no se
       pudo clasificar, repartir sobre el total mandaría a las líneas menos de
       lo que les toca y la resta se perdería sin que nadie lo note. */
    const base = totalFactura - sinLinea;
    const reparto = [];
    for (const [linea, v] of por) {
      const parte = base > 0 ? (valor * v) / base : 0;
      porLinea.set(linea, (porLinea.get(linea) || 0) + parte);
      reparto.push({ linea, valor: Math.round(parte) });
    }
    imputado += valor;
    imputadas.push({ nota: n.name || null, valor, factura: factura.name || clave, reparto });
  }

  return {
    por_linea: Object.fromEntries([...porLinea].map(([k, v]) => [k, Math.round(v)])),
    total: Math.round(total),
    imputado: Math.round(imputado),
    imputadas,
    no_imputadas: noImputadas,
    nota: 'Cada nota crédito resta de la línea de la factura que anula, como pidió BPM el '
      + '28 de noviembre. Si la factura mezcla líneas, la nota se reparte a prorrata de esa '
      + 'factura. Las que no se pudieron imputar se listan con el motivo y NO se restan de '
      + 'ninguna línea.',
  };
}

export function ingresoPorLinea(porCodigo, anexos, notas = null) {
  const indice = indexarLineas(anexos);
  const lineas = new Map();
  const sinClasificar = [];
  const sinNombre = [];
  const notasCredito = [];
  const codigosAmbiguos = [];
  let total = 0;

  for (const [codigo, e] of Object.entries(porCodigo || {})) {
    const valor = Number(e.valor) || 0;
    total += valor;
    const { nombre, otros } = nombreDelCodigo(e);

    /* Sin nombre no se puede repartir. Pasa con lo facturado ANTES de que el
       tablero empezara a guardar el nombre del servicio: esos meses se quedan
       sin reparto, y decirlo es más útil que repartirlos mal. */
    if (!nombre) { sinNombre.push({ codigo, valor }); continue; }
    if (otros.length) codigosAmbiguos.push({ codigo, nombre, otros });

    const m = lineaDeServicio(indice, nombre);
    if (!m) { sinClasificar.push({ codigo, nombre, valor }); continue; }

    if (ES_NOTA_CREDITO.test(m.linea)) { notasCredito.push({ codigo, nombre, valor }); continue; }

    const clave = ES_POR_DEFINIR.test(m.linea) ? 'Por definir con la Gerencia'
      : ES_POR_CLIENTE.test(m.linea) ? 'Alimentia' : m.linea;
    const acc = lineas.get(clave) || { linea: clave, valor: 0, codigos: [] };
    acc.valor += valor;
    acc.codigos.push({ codigo, nombre, valor });
    lineas.set(clave, acc);
  }

  /* Las notas crédito, restadas de su línea. El bruto se conserva al lado:
     BPM pidió la resta, pero ver solo el neto esconde cuánto se anuló. */
  if (notas && notas.por_linea) {
    for (const [linea, valor] of Object.entries(notas.por_linea)) {
      const acc = lineas.get(linea);
      if (!acc) continue;
      acc.bruto = acc.valor;
      acc.notas_credito = valor;
      acc.valor = acc.bruto - valor;
    }
  }

  const repartido = [...lineas.values()].sort((a, b) => b.valor - a.valor);
  const valorNC = notasCredito.reduce((a, x) => a + x.valor, 0);
  const valorSin = sinClasificar.reduce((a, x) => a + x.valor, 0);
  const valorSinNombre = sinNombre.reduce((a, x) => a + x.valor, 0);

  return {
    regla: REGLA,
    fuente: 'Mapa de servicio a línea entregado por BPM el 28 de noviembre de 2026',
    lineas: repartido,
    total,
    repartido: repartido.reduce((a, x) => a + x.valor, 0),
    /* Dos cosas distintas que se llamaban igual. `renglones_nc` son renglones
       de factura cuyo servicio mapea a la línea «NC» del anexo, que en la
       práctica nunca aparecen. `imputadas` son las notas crédito de verdad,
       documentos aparte de Siigo, restadas de la línea de su factura. */
    notas_credito: notas
      ? { ...notas, renglones_nc: { valor: valorNC, detalle: notasCredito } }
      : { valor: valorNC, detalle: notasCredito,
          por_que_no: 'No se leyeron las notas crédito del periodo, así que las líneas '
            + 'de arriba son BRUTAS: no tienen restado lo anulado.' },
    sin_clasificar: { valor: valorSin, detalle: sinClasificar },
    sin_nombre_del_servicio: { valor: valorSinNombre, detalle: sinNombre },
    codigos_ambiguos: codigosAmbiguos,
    /* El margen necesita el costo directo por línea, que BPM no ha entregado.
       Se declara aquí para que nadie presente el ingreso como si lo fuera. */
    margen: null,
    margen_por_que_no: 'El margen por línea necesita el costo directo de cada línea. '
      + 'BPM todavía no lo ha entregado, así que el tablero solo reparte el ingreso.',
  };
}

/** Lo que el reparto deja fuera, para avisarlo en vez de perderlo. */
export function loQueFalta(r) {
  const faltan = [];
  if (r.sin_nombre_del_servicio.valor > 0) {
    faltan.push(`${r.sin_nombre_del_servicio.detalle.length} código(s) sin nombre de servicio`);
  }
  if (r.sin_clasificar.valor > 0) {
    faltan.push(`${r.sin_clasificar.detalle.length} servicio(s) que no están en el mapa de BPM`);
  }
  if (r.codigos_ambiguos.length) {
    faltan.push(`${r.codigos_ambiguos.length} código(s) usados para más de un servicio`);
  }
  return faltan;
}
