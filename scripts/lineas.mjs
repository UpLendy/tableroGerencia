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
export function ingresoPorLinea(porCodigo, anexos) {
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
    notas_credito: { valor: valorNC, detalle: notasCredito },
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
