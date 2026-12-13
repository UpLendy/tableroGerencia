/* ---------------------------------------------------------------------------
 * costos.mjs — el costo directo por linea, y el margen que sale de ahi.
 *
 * Es la otra mitad de lineas.mjs: ese reparte el INGRESO por linea, este el
 * COSTO, y juntos dan el margen bruto que BPM pidio en el 7.25 / 5.29.
 *
 * Tres decisiones, y las tres son de honestidad antes que de calculo:
 *
 * 1. SOLO EL GRUPO 61 DEL PUC. El margen bruto se calcula con el costo de
 *    ventas. Los gastos de administracion —el 69 % de lo comprado en octubre y
 *    noviembre de 2026— son costo indirecto, y como se reparten entre lineas
 *    es una decision de la Gerencia que su propio documento dejo pendiente.
 *    Meterlos aqui seria inventarse esa decision.
 *
 * 2. EL MAPA LO EDITA LA GERENCIA, no el codigo. Vive en
 *    data/costo-por-linea.json. Mismo patron que la lista de empresas que
 *    nunca se bloquean, y por la misma razon: es un criterio de negocio.
 *
 * 3. UNA LINEA CON COSTO INCOMPLETO NO TIENE MARGEN. Si parte del costo de
 *    ventas no esta clasificado, el margen de todas las lineas sale como no
 *    medible, con la cobertura al lado. Publicar un margen al que le falta
 *    costo es publicar un margen inflado, y es el error que no se puede
 *    cometer con una cifra que la Gerencia va a usar para decidir precios.
 * ------------------------------------------------------------------------- */

export const REGLA = 'costos-v1';

/** El grupo del PUC al que pertenece una cuenta: «61559509» -> «61». */
export const grupoDe = (cuenta) => String(cuenta || '').replace(/\D/g, '').slice(0, 2);

/** Costo de ventas: lo unico que entra en un margen bruto. */
export const ES_COSTO_DE_VENTAS = (cuenta) => grupoDe(cuenta) === '61';

const n = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);

/**
 * Lo comprado, sumado por cuenta contable.
 * @param compras  lo que devuelve el cliente de Siigo
 */
export function porCuenta(compras) {
  const m = new Map();
  for (const c of (Array.isArray(compras) ? compras : [])) {
    for (const i of (c.items || [])) {
      const cuenta = String(i.code || '').trim();
      if (!cuenta) continue;
      const e = m.get(cuenta) || { cuenta, valor: 0, renglones: 0, descripciones: new Set() };
      e.valor += n(i.total);
      e.renglones += 1;
      if (i.description) e.descripciones.add(String(i.description).slice(0, 60));
      m.set(cuenta, e);
    }
  }
  return [...m.values()]
    .map((e) => ({ ...e, descripciones: [...e.descripciones] }))
    .sort((a, b) => b.valor - a.valor);
}

/** El reparto de una cuenta: {linea: fraccion}, o null si no esta definido. */
function repartoDe(fila) {
  if (!fila) return null;
  if (fila.reparto && typeof fila.reparto === 'object') {
    const suma = Object.values(fila.reparto).reduce((a, v) => a + n(v), 0);
    /* Un reparto que no suma 1 repartiria de mas o de menos sin decirlo. Se
       rechaza entero en vez de normalizarlo por nuestra cuenta. */
    if (Math.abs(suma - 1) > 0.001) return null;
    return fila.reparto;
  }
  if (typeof fila.linea === 'string' && fila.linea.trim()) return { [fila.linea.trim()]: 1 };
  return null;
}

/**
 * El costo de ventas repartido por linea.
 * @param compras  lo leido de Siigo
 * @param mapa     data/costo-por-linea.json
 */
export function costoPorLinea(compras, mapa) {
  const cuentas = porCuenta(compras).filter((c) => ES_COSTO_DE_VENTAS(c.cuenta));
  if (!cuentas.length) {
    return { regla: REGLA, no_medible: 'No hay compras del grupo 61 (costo de ventas) en el periodo.' };
  }
  const filas = new Map(((mapa && mapa.cuentas) || []).map((f) => [String(f.cuenta), f]));

  const lineas = new Map();
  const sinClasificar = [];
  let total = 0, repartido = 0;

  for (const c of cuentas) {
    total += c.valor;
    const fila = filas.get(c.cuenta);
    const reparto = repartoDe(fila);
    if (!reparto) {
      sinClasificar.push({
        cuenta: c.cuenta,
        descripcion: (fila && fila.descripcion_en_siigo) || c.descripciones[0] || null,
        valor: c.valor,
        propuesta: (fila && fila.propuesta) || null,
        por_que: fila ? 'La Gerencia todavia no dijo a que linea va.'
                      : 'La cuenta no esta en data/costo-por-linea.json.',
      });
      continue;
    }
    for (const [linea, fraccion] of Object.entries(reparto)) {
      const parte = c.valor * n(fraccion);
      const acc = lineas.get(linea) || { linea, costo: 0, cuentas: [] };
      acc.costo += parte;
      acc.cuentas.push({ cuenta: c.cuenta, valor: parte });
      lineas.set(linea, acc);
      repartido += parte;
    }
  }

  const cobertura = total ? repartido / total : 0;
  return {
    regla: REGLA,
    lineas: [...lineas.values()].sort((a, b) => b.costo - a.costo),
    total_costo_de_ventas: total,
    repartido,
    cobertura,
    sin_clasificar: sinClasificar,
    solo_costo_directo: 'Solo entra el grupo 61 del PUC (costo de ventas). Los gastos de '
      + 'administracion son costo indirecto y repartirlos entre lineas es una decision de la '
      + 'Gerencia, que su propio documento dejo pendiente.',
    lo_edita_la_gerencia: 'El mapa de cuenta a linea esta en data/costo-por-linea.json y lo '
      + 'edita la Gerencia, sin tocar codigo.',
  };
}

/**
 * El margen bruto por linea: ingreso menos costo directo.
 *
 * Se niega a publicar numeros si falta costo por clasificar. No es cautela de
 * mas: con el 47 % del costo sin asignar —que es como esta hoy— el margen de
 * cualquier linea saldria inflado, y una cifra inflada de margen es con la que
 * se ponen mal los precios.
 */
export function margenPorLinea(ingreso, costo) {
  if (!ingreso || !ingreso.lineas) return { regla: REGLA, no_medible: 'No hay ingreso por linea.' };
  if (!costo || costo.no_medible) {
    return { regla: REGLA, no_medible: (costo && costo.no_medible) || 'No hay costo por linea.' };
  }
  if (costo.sin_clasificar.length) {
    const falta = costo.total_costo_de_ventas - costo.repartido;
    return {
      regla: REGLA,
      no_medible: `Falta clasificar ${(100 - costo.cobertura * 100).toFixed(1)} % del costo de ventas `
        + `(${Math.round(falta).toLocaleString('es-CO')} de `
        + `${Math.round(costo.total_costo_de_ventas).toLocaleString('es-CO')}). `
        + 'Con costo sin asignar, el margen de cualquier linea sale inflado.',
      cobertura: costo.cobertura,
      sin_clasificar: costo.sin_clasificar,
      que_falta: 'Que la Gerencia diga a que linea va cada cuenta en data/costo-por-linea.json.',
    };
  }

  const porLinea = new Map(costo.lineas.map((c) => [c.linea, c.costo]));
  const filas = ingreso.lineas.map((l) => {
    const c = porLinea.get(l.linea);
    if (c === undefined) {
      return { linea: l.linea, ingreso: l.valor, costo: null, margen: null,
               no_medible: 'Ninguna cuenta de costo apunta a esta linea.' };
    }
    const margen = l.valor - c;
    return {
      linea: l.linea, ingreso: l.valor, costo: c, margen,
      margen_pct: l.valor ? margen / l.valor : null,
    };
  });

  return {
    regla: REGLA,
    lineas: filas,
    cobertura: costo.cobertura,
    es_margen_bruto: 'Es margen BRUTO: ingreso menos costo directo. No descuenta gastos de '
      + 'administracion, que son el grueso de lo comprado y cuyo reparto entre lineas no esta '
      + 'decidido. No confundir con rentabilidad por cliente.',
  };
}
