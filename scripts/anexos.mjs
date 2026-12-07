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
/* ------------------------------------------------- tarifas de los tramites
   Lo que BPM le cobra a CENCOSUD por cada trámite, del contrato CW2346039 y
   de la cotización complementaria de agosto. Tres cosas que hay que respetar
   al usarlas, porque las tres se prestan a inflar una cifra:

     · Son de Cencosud. Aplicarlas a los trámites de otros clientes inventa
       ingreso. Por eso la función pide la categoría y no adivina ninguna.

     · La mitad son rangos («600.000 a 1.200.000 según producto»), no precios.
       Un rango no se convierte en su punto medio para que la suma quede
       bonita: se devuelve como rango y quien lo lea decide.

     · Son honorarios de BPM. Las tarifas oficiales del INVIMA y los gastos
       van aparte y no son ingreso. Lo dice el propio anexo. */

const RANGO = /^\s*([\d.,]+)\s*a\s*([\d.,]+)/i;
const aPesos = (t) => {
  const n = Number(String(t).replace(/[^\d]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Las tarifas de trámites, normalizadas. Las notas del anexo no son tarifas. */
export function tarifasDeTramites(anexos) {
  const filas = (anexos && anexos.tarifas_tramites_cencosud) || [];
  return filas
    .filter((f) => f.cobro !== null && f.cobro !== undefined && f.cobro !== ''
      && !/^nota$/i.test(String(f.categoria || '')))
    .map((f) => {
      const base = {
        categoria: f.categoria, tramite: f.tramite,
        vigente_desde: f.vigente_desde || null, fuente: f.fuente || null,
      };
      if (typeof f.cobro === 'number') return { ...base, cobro: f.cobro, desde: null, hasta: null };
      const m = RANGO.exec(String(f.cobro));
      if (m) return { ...base, cobro: null, desde: aPesos(m[1]), hasta: aPesos(m[2]) };
      const uno = aPesos(f.cobro);
      return { ...base, cobro: uno, desde: null, hasta: null };
    });
}

/** La advertencia que el propio anexo adjunta a estas tarifas, si la trae. */
export function notaDeTarifasDeTramites(anexos) {
  const n = ((anexos && anexos.tarifas_tramites_cencosud) || [])
    .find((f) => /^nota$/i.test(String(f.categoria || '')));
  return n ? String(n.tramite || '') : null;
}

/**
 * Lo que BPM le cobra a Cencosud por un trámite.
 * Devuelve { cobro } si es un precio, { desde, hasta } si es un rango, o null.
 * Exige la categoría a propósito: «Renovación» cuesta 300.000 en alimentos y
 * entre 400.000 y 900.000 en bebidas alcohólicas, y acertar por casualidad
 * una de las dos no es acertar.
 */
export function tarifaDeTramite(anexos, categoria, tramite) {
  const n = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
  const c = n(categoria), t = n(tramite);
  if (!c || !t) return null;
  return tarifasDeTramites(anexos).find((f) => n(f.categoria) === c && n(f.tramite) === t) || null;
}

/* ------------------------------------------------------------ razon social
   BPM entregó doce empresas que en la plataforma se llaman de una manera y en
   Siigo de otra. No todas son el mismo caso, y tratarlas igual produce dos
   errores distintos:

     · Las que son «Mismo NIT» son la misma empresa con dos nombres. Ahí solo
       hay que enseñar el nombre bueno; el cruce ya las casa por el NIT.

     · Las que NO son el mismo NIT son empresas a las que les factura OTRO.
       Esas tres de Sanilab son el caso que importa: la gente de Mercados Uno A
       se certifica, pero la factura va a Sanilab. El cruce, que busca facturas
       bajo el NIT de la empresa que certificó, no encuentra ninguna y la saca
       como «certificó y no se facturó». Es un falso positivo, y de los caros:
       manda a cobrar algo que ya está cobrado.

   Lo que el tablero NO hace es repartir la factura de Sanilab entre las tres.
   Una sola factura cubre varias empresas y el tablero no sabe qué parte es de
   cada una; eso tiene que separarlo BPM. Aquí se marca la fila, se dice a
   nombre de quién se factura, y se deja de contar como pendiente de cobro. */

const NO_ES_UN_NOMBRE = /no aplica|su propietario|persona natural/i;

/** Las equivalencias de razón social, una por empresa de la plataforma. */
export function indexarRazonSocial(anexos) {
  const salida = [];
  for (const f of ((anexos && anexos.razon_social) || [])) {
    const nota = String(f.nota || '');
    const enSiigo = String(f.en_siigo || '').trim();
    /* Una fila puede listar varias empresas separadas por « · ». */
    for (const nombre of String(f.en_plataforma || '').split('·')) {
      const n = nombre.trim();
      if (!n) continue;
      salida.push({
        en_plataforma: n,
        en_siigo: enSiigo,
        nota,
        /* «Mismo NIT» o «Misma empresa» lo dice el propio anexo. Sin esa
           frase se asume que es otra entidad, que es el lado prudente: como
           mucho se deja de avisar de un cobro que sí había que revisar. */
        mismo_nit: /mismo nit|misma empresa/i.test(nota),
        /* Hay dos filas donde «en Siigo» no es un nombre sino una explicación
           («No aplica», «Su propietario»). Enseñarlas como razón social haría
           que el tablero diga que la empresa se llama «No aplica». */
        es_un_nombre: !NO_ES_UN_NOMBRE.test(enSiigo),
      });
    }
  }
  return salida;
}

/** La equivalencia de una empresa, o null. Usa el mismo emparejado conservador. */
export function razonSocialDe(anexos, nombreEmpresa) {
  const idx = Array.isArray(anexos) ? anexos : indexarRazonSocial(anexos);
  return idx.find((x) => mismaEmpresa(x.en_plataforma, nombreEmpresa)) || null;
}

/**
 * A quién se le factura una empresa, cuando no es a ella misma.
 * Devuelve null si es la misma empresa con otro nombre, o si no está.
 */
export function facturadoAOtro(anexos, nombreEmpresa) {
  const f = razonSocialDe(anexos, nombreEmpresa);
  if (!f || f.mismo_nit || !f.es_un_nombre) return null;
  return { a: f.en_siigo, nota: f.nota };
}

export function sinEmparejar(anexos, nombresConocidos = []) {
  const falta = (nombre) => !nombresConocidos.some((n) => mismaEmpresa(nombre, n));
  return {
    tarifas: ((anexos && anexos.tarifas) || []).filter((t) => falta(t.empresa)).map((t) => t.empresa),
    ordenes: ((anexos && anexos.espera_orden_compra) || []).filter((o) => falta(o.cliente)).map((o) => o.cliente),
    sin_mes: indexarOrdenesDeCompra(anexos).filter((o) => !o.mes)
      .map((o) => `${o.cliente} (${o.mes_texto})`),
  };
}
