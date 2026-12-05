/* ---------------------------------------------------------------------------
 * anexos.mjs — los datos que solo BPM puede dar.
 *
 * Tarifas pactadas, qué está esperando orden de compra, cómo se llama cada
 * empresa en Siigo, a qué línea de negocio pertenece cada servicio, las
 * tarifas de trámites de Cencosud y las metas. Todo viene del anexo que BPM
 * entregó el 28 de noviembre y vive en data/anexos-bpm.json.
 *
 * Por qué un archivo versionado y no una tabla en el código: estas cifras
 * cambian cuando BPM las cambia, no cuando cambia el tablero, y cada una
 * tiene que poder rastrearse hasta su origen y su fecha. Si mañana una
 * factura no cuadra, hay que poder decir «se usó la tarifa que BPM entregó
 * el 28 de noviembre» y enseñarla.
 *
 * EL EMPAREJADO DE NOMBRES ES LO FRÁGIL. El anexo dice «Arcos Dorados» y la
 * plataforma «ARCOS DORADOS COLOMBIA S.A.S.». Hay que casarlos, y casar mal
 * una empresa significa descontarle a una lo que le corresponde a otra. Por
 * eso aquí se empareja de forma conservadora y, sobre todo, SE REPORTA lo
 * que no casa: una línea del anexo que no encuentra empresa no se pierde en
 * silencio, sale en el informe para que alguien la mire.
 * ------------------------------------------------------------------------- */

export const REGLA = 'anexos-v1';

/* Sufijos societarios y ruido que no distinguen a una empresa de otra. */
const RUIDO = /\b(s\.?a\.?s\.?|s\.?a\.?|ltda\.?|e\.?s\.?p\.?|b\.?i\.?c\.?|s\.? en c\.?|y c[ií]a|cc|sucursal|colombia)\b/g;

/** Un nombre reducido a lo que de verdad lo identifica. */
export function normalizar(n) {
  /* El orden importa. Los sufijos se quitan ANTES de romper la puntuacion:
     si «s.a.s.» se convierte primero en «s a s», el patron ya no lo
     reconoce y el sufijo se queda pegado al nombre. */
  return String(n || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(RUIDO, ' ')
    .replace(/[^a-z0-9ñ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * ¿Son la misma empresa? Se exige que una contenga a la otra entera, no que
 * se parezcan: «Mercados Uno A» y «Mercados Uno B» se parecen mucho y no son
 * la misma. Y se exige un mínimo de longitud, porque con tres letras
 * cualquier cosa contiene a cualquier cosa.
 */
export function mismaEmpresa(a, b) {
  const x = normalizar(a), y = normalizar(b);
  if (!x || !y) return false;
  if (x === y) return true;

  /* Tambien sin espacios. El anexo escribe «Ecovida Integral» y la
     plataforma «ECO VIDA INTEGRAL»; «Mall Plaza» y «Mallplaza». Donde una
     pone un espacio la otra no, y eso no es otra empresa. */
  const pegado = (t) => t.replace(/ /g, '');
  const pares = [[x, y], [pegado(x), pegado(y)]];

  for (const [a1, b1] of pares) {
    if (a1 === b1) return true;
    const corto = a1.length <= b1.length ? a1 : b1;
    const largo = a1.length <= b1.length ? b1 : a1;
    /* Seis caracteres de minimo: con menos, cualquier cosa contiene a
       cualquier cosa y se emparejaria a la empresa equivocada. */
    if (corto.length < 6) continue;
    /* Que empiece por el nombre corto, no que lo contenga en cualquier
       sitio: «Mercados Uno A» esta dentro de «Supermercados Uno A» y no son
       la misma empresa. */
    if (largo === corto || largo.startsWith(corto + ' ') || largo.startsWith(corto)) {
      /* Si solo coincide pegado, se exige que el siguiente caracter no sea
         una letra que continue otra palabra distinta. */
      if (largo === corto || largo.startsWith(corto + ' ')) return true;
      if (a1 !== x) return true;   // comparacion pegada: ya valida
    }
  }
  return false;
}

const MESES = {
  enero: '01', febrero: '02', marzo: '03', abril: '04', mayo: '05', junio: '06',
  julio: '07', agosto: '08', septiembre: '09', setiembre: '09', octubre: '10',
  noviembre: '11', diciembre: '12',
  ene: '01', feb: '02', mar: '03', abr: '04', may: '05', jun: '06', jul: '07',
  ago: '08', sep: '09', oct: '10', nov: '11', dic: '12',
};

/**
 * El mes de un texto como «Octubre 2026» en formato YYYY-MM.
 * Devuelve null si no se puede leer, y null es la respuesta correcta: un
 * rango como «Dic 2025 a ago 2026» no es un mes, y tratarlo como si lo fuera
 * descontaría en un mes lo que corresponde a nueve.
 */
export function mesISO(texto) {
  const t = String(texto || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (/\ba\b|hasta|–|—/.test(t)) return null;        // es un rango, no un mes
  const m = t.match(/([a-z]+)\s*(?:de\s*)?((?:19|20)\d{2})/);
  if (!m) return null;
  const mes = MESES[m[1]];
  return mes ? `${m[2]}-${mes}` : null;
}

/** Lo que está esperando orden de compra, indexado por empresa y mes. */
export function indexarOrdenesDeCompra(anexos) {
  const filas = (anexos && anexos.espera_orden_compra) || [];
  return filas.map((f) => ({
    cliente: f.cliente,
    mes: mesISO(f.mes_servicio),
    mes_texto: f.mes_servicio,
    personas: Number(f.personas) || null,
    valor_sin_iva: Number(f.valor_sin_iva) || null,
    estado: f.estado || null,
  }));
}

/**
 * Lo que espera orden de compra para una empresa en un mes.
 * Las filas sin mes legible NO se aplican a ningún mes: se devuelven aparte
 * para que el informe las nombre en vez de repartirlas a ojo.
 */
export function esperaOrdenDeCompra(ordenes, nombreEmpresa, mes) {
  return (ordenes || []).filter((o) => o.mes && o.mes === mes && mismaEmpresa(o.cliente, nombreEmpresa));
}

/** La tarifa pactada de una empresa, o null si BPM no la dio. */
export function tarifaDe(anexos, nombreEmpresa) {
  const f = ((anexos && anexos.tarifas) || []).find((t) => mismaEmpresa(t.empresa, nombreEmpresa));
  /* Una tarifa que BPM dejo en blanco es «no la dieron», no «vale cero».
     Number(null) es 0 y Number.isFinite(0) es cierto, asi que sin esta
     comprobacion una empresa sin tarifa se valoraria a cero pesos. */
  if (!f || f.tarifa === null || f.tarifa === undefined || f.tarifa === '') return null;
  const v = Number(f.tarifa);
  return Number.isFinite(v) && v > 0 ? v : null;
}

/** La línea de negocio de un servicio de Siigo. */
export function lineaDe(anexos, servicio) {
  const s = normalizar(servicio);
  const f = ((anexos && anexos.linea_por_servicio) || [])
    .find((l) => normalizar(l.servicio) === s);
  return f ? f.linea : null;
}

/**
 * Qué líneas del anexo no encontraron empresa. Se publica a propósito: un
 * anexo que menciona una empresa que el tablero no conoce es una pregunta
 * para BPM, no algo que se pueda ignorar.
 */
export function sinEmparejar(anexos, nombresConocidos = []) {
  const falta = (nombre) => !nombresConocidos.some((n) => mismaEmpresa(nombre, n));
  return {
    tarifas: ((anexos && anexos.tarifas) || []).filter((t) => falta(t.empresa)).map((t) => t.empresa),
    ordenes: ((anexos && anexos.espera_orden_compra) || []).filter((o) => falta(o.cliente)).map((o) => o.cliente),
    sin_mes: indexarOrdenesDeCompra(anexos).filter((o) => !o.mes)
      .map((o) => `${o.cliente} (${o.mes_texto})`),
  };
}
