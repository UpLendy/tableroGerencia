/* ---------------------------------------------------------------------------
 * vistas-derivadas.mjs — dos cosas que BPM pidió ver y que no son un cálculo
 * nuevo, sino otra forma de mirar lo que ya está publicado.
 *
 * 6.3 · Las dos listas de cartera. Mall Plaza es tan grande que tapa todo lo
 *       demás: con el 35 % de la cartera, cualquier lista ordenada por saldo
 *       empieza y acaba hablando de Mall Plaza. BPM pidió verla sin él.
 *
 * 7.19 · Clientes nuevos contra recompra, en la cabecera. Las dos cifras ya
 *        existían, pero había que ir a dos sitios distintos a buscarlas.
 *
 * Nada de esto recalcula nada. Si una cifra de aquí no cuadra con su sección,
 * el error está en la sección, no aquí.
 * ------------------------------------------------------------------------- */

export const REGLA = 'vistas-derivadas-v1';

const n = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
const pct = (a, b) => (n(b) ? Number(((n(a) / n(b)) * 100).toFixed(2)) : null);

/** El saldo de un cliente en un tramo, o la suma de varios tramos. */
const enTramos = (fila, tramos) =>
  tramos.reduce((a, t) => a + n((fila.por_antiguedad || {})[t]), 0);

/**
 * Las dos listas que pidió BPM en el punto 6.3.
 *
 * @param cartera  data/cartera.json
 * @param excluir  nombre del cliente que tapa el resto. Si no se da, se toma
 *                 el mayor, que es lo que BPM quería ver apartado.
 */
export function listasDeCartera(cartera, excluir = null) {
  const c = cartera || {};
  const detalle = Array.isArray(c.detalle) ? c.detalle : [];
  if (!detalle.length) {
    return {
      regla: REGLA, mas_90_sin_el_mayor: null, mas_60: null,
      no_medible: 'La cartera no trae el detalle por cliente.',
    };
  }

  /* Quién es «el mayor». Si no se nombra, el de mayor saldo, que es el criterio
     con el que BPM lo planteó. Se publica el nombre para que no haya duda de a
     quién se apartó. */
  const mayor = excluir
    ? detalle.find((f) => String(f.nombre || '').toLowerCase().includes(String(excluir).toLowerCase()))
    : detalle.slice().sort((a, b) => n(b.saldo) - n(a.saldo))[0];

  const sinElMayor = detalle.filter((f) => f !== mayor);

  /* Una fila sin nombre no se deja en blanco. En Siigo hay terceros cuya razón
     social es «No aplica» o viene vacía, y una línea en blanco dentro de una
     lista de cobro parece un error del informe cuando en realidad es un dato
     que hay que corregir en Siigo. Se dice lo que pasa y se da el NIT, que es
     con lo que se puede buscar. */
  const nombrar = (f) => {
    const n0 = String(f.nombre || '').trim();
    if (n0 && !/^(no aplica|n\/?a\.?)$/i.test(n0)) return { nombre: n0, sin_razon_social: false };
    return {
      nombre: f.nit ? `Sin razón social en Siigo · NIT ${f.nit}` : 'Sin razón social ni NIT en Siigo',
      sin_razon_social: true,
    };
  };

  const lista = (filas, tramos) => filas
    .map((f) => ({ nit: f.nit, ...nombrar(f), saldo: enTramos(f, tramos), facturas: f.facturas }))
    .filter((f) => f.saldo > 0)
    .sort((a, b) => b.saldo - a.saldo);

  const de90 = lista(sinElMayor, ['mas de 90']);
  const de60 = lista(detalle, ['61 a 90', 'mas de 90']);
  const total = n(c.total);

  return {
    regla: REGLA,
    mas_90_sin_el_mayor: {
      apartado: mayor ? { nombre: mayor.nombre, saldo: n(mayor.saldo),
                          mas_90: enTramos(mayor, ['mas de 90']),
                          porcentaje_de_la_cartera: pct(mayor.saldo, total) } : null,
      clientes: de90,
      total: de90.reduce((a, f) => a + f.saldo, 0),
      sin_razon_social: de90.filter((f) => f.sin_razon_social).length,
      nota: mayor
        ? `Sin ${mayor.nombre}, que solo es el ${pct(mayor.saldo, total)} % de la cartera y `
          + 'tapa al resto en cualquier lista ordenada por saldo. Su cifra va arriba, apartada, no borrada.'
        : null,
    },
    mas_60: {
      clientes: de60,
      total: de60.reduce((a, f) => a + f.saldo, 0),
      sin_razon_social: de60.filter((f) => f.sin_razon_social).length,
      nota: 'Incluye los tramos de 61 a 90 días y de más de 90. Es la antigüedad desde '
        + 'la fecha de la factura, no desde su vencimiento.',
    },
  };
}

/**
 * Las dos cifras de cabecera del punto 7.19.
 * @param corte  el corte, con recompra_cerrada y la lista de empresas
 */
export function cabecera(corte) {
  const c = corte || {};
  const cerrado = (c.meses || []).find((m) => m && m.cerrado);
  if (!cerrado) {
    return { regla: REGLA, no_medible: 'Hace falta un mes cerrado.' };
  }

  const activas = n(cerrado.activas);
  const nuevas = n(cerrado.nuevas);
  const r = c.recompra_cerrada || null;

  return {
    regla: REGLA,
    periodo: cerrado.id,
    clientes_nuevos: {
      cuantos: nuevas,
      de_cuantas_activas: activas,
      porcentaje: pct(nuevas, activas),
      definicion: 'Nueva es la empresa que certifica por primera vez en toda la serie. '
        + 'BPM pidió revisar esta definición.',
    },
    /* La recompra de PERSONAS, que es la que el tablero sabe medir. La de
       empresas a doce meses no se puede todavía: el corte publica el detalle
       por empresa de tres meses, no de doce. Decirlo aquí evita que las dos
       se confundan, que es fácil porque se llaman parecido. */
    recompra: r ? {
      periodo: r.periodo,
      porcentaje: r.tasa_recompra === null || r.tasa_recompra === undefined
        ? null : Number((n(r.tasa_recompra) * 100).toFixed(2)),
      elegibles: n(r.elegibles),
      en_revision: r.en_revision || null,
      cerrada_en: r.cerrada_en || null,
      es_de: 'personas que renuevan su certificación, no empresas que vuelven a comprar',
    } : null,
    recompra_de_empresas: {
      porcentaje: null,
      por_que_no: 'El corte publica el detalle por empresa de los últimos tres meses, '
        + 'no de los últimos doce. La serie larga existe en la plataforma: hay que '
        + 'publicarla en el corte, y es un cambio del tablero, no un dato que falte de BPM.',
    },
  };
}

/* ---------------------------------------------------------------------------
 * 7.17 · El flujo diario de cartera: «mora que entró hoy» contra «mora
 * recuperada hoy».
 *
 * Se calcula comparando la cartera de hoy contra la última publicada, cliente
 * por cliente. No hace falta guardar nada aparte: el repositorio ya tiene la
 * versión anterior, que es la ventaja de publicar los datos como archivos.
 *
 * DOS DECISIONES QUE CONVIENE CONOCER.
 *
 * La primera: se compara el saldo VENCIDO de cada cliente —todo lo de más de
 * 30 días—, no su saldo total. Una factura nueva aumenta el saldo pero no es
 * mora; tratarla como mora que entró sería alarmar por una venta.
 *
 * La segunda: entrada y recuperación se cuentan por separado y no se netean.
 * Un día en que un cliente empeora en un millón y otro mejora en un millón no
 * es un día tranquilo, y un neto de cero lo haría parecer.
 * ------------------------------------------------------------------------- */

const VENCIDO = ['31 a 60', '61 a 90', 'mas de 90'];
const vencidoDe = (f) => VENCIDO.reduce((a, t) => a + n((f.por_antiguedad || {})[t]), 0);

/**
 * @param hoy   data/cartera.json recién calculada
 * @param ayer  la última publicada, o null si no hay
 */
export function flujoDeCartera(hoy, ayer) {
  const h = (hoy && Array.isArray(hoy.detalle)) ? hoy.detalle : null;
  if (!h) return { regla: REGLA, no_medible: 'La cartera de hoy no trae el detalle por cliente.' };
  if (!ayer || !Array.isArray(ayer.detalle)) {
    return {
      regla: REGLA, desde: null, hasta: hoy.corte || null,
      no_medible: 'No hay una cartera anterior publicada contra la cual comparar. '
        + 'El flujo diario aparece a partir del segundo corte.',
    };
  }

  const antes = new Map(ayer.detalle.map((f) => [String(f.nit), vencidoDe(f)]));
  const ahora = new Map(h.map((f) => [String(f.nit), vencidoDe(f)]));
  const nombres = new Map([...ayer.detalle, ...h].map((f) => [String(f.nit), f.nombre]));

  const entro = [], recuperada = [];
  for (const nit of new Set([...antes.keys(), ...ahora.keys()])) {
    const a = antes.get(nit) || 0;
    const b = ahora.get(nit) || 0;
    if (b === a) continue;
    const fila = { nit, nombre: nombres.get(nit) || null, antes: a, ahora: b, cambio: b - a };
    (b > a ? entro : recuperada).push(fila);
  }
  entro.sort((x, y) => y.cambio - x.cambio);
  recuperada.sort((x, y) => x.cambio - y.cambio);

  const suma = (l) => l.reduce((acc, f) => acc + Math.abs(f.cambio), 0);
  return {
    regla: REGLA,
    desde: ayer.corte || ayer.generado_en || null,
    hasta: hoy.corte || hoy.generado_en || null,
    entro:      { valor: suma(entro),      clientes: entro },
    recuperada: { valor: suma(recuperada), clientes: recuperada },
    neto: suma(entro) - suma(recuperada),
    nota: 'Se compara el saldo vencido de cada cliente —todo lo de más de 30 días— '
      + 'contra la cartera publicada anteriormente. Una factura nueva no cuenta como '
      + 'mora que entró. La entrada y la recuperación van separadas a propósito: '
      + 'netearlas haría parecer tranquilo un día en que un cliente empeoró y otro mejoró.',
  };
}
