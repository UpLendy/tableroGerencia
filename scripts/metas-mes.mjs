/* ---------------------------------------------------------------------------
 * P62.3 (4B.13) · LA META DE CADA MES, EDITABLE POR LA DIRECCION.
 *
 * Hasta el 23 de diciembre de 2026 la meta de ventas era UNA CONSTANTE EN EL
 * CODIGO: `META_VENTAS_MES = 75000000`, el mismo numero para enero que para
 * diciembre. De ahi salia tambien el reparto por linea, asi que las cuatro
 * metas por linea heredaban el error. Cambiarla exigia un despliegue.
 *
 * BPM pidio «metas editables por Gerencia desde el tablero». Esto es la mitad
 * de abajo: donde viven las metas y con que reglas. La mitad de arriba es
 * api/metas.mjs, que es quien deja escribir, y solo a gerencia.
 *
 * DOS REGLAS, y las dos son de la Direccion, no mias:
 *
 *   · UNA META POR MES. No todos los meses son iguales y el tablero no tiene
 *     por que fingir que si.
 *
 *   · UN MES CERRADO NO CAMBIA DE META. Si en enero se pudiera reescribir la
 *     meta de noviembre, el semaforo de noviembre cambiaria hacia atras y el
 *     historial dejaria de querer decir nada. Es la misma regla que ya rige
 *     las cifras de un mes cerrado, aplicada a lo que se les exige.
 * ------------------------------------------------------------------------- */

/** El valor con el que arranco todo, por si no hay archivo de metas.
 *  Es el que estaba escrito en el codigo hasta el 2026-12-23. */
export const META_HEREDADA = 75000000;

/* El mes 13 pasa un /^\d{4}-\d{2}$/ sin despeinarse, y una meta en 2026-13 no
   la reclamaria nadie hasta que alguien buscase por que no sale en pantalla. */
const esMes = (m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(m || ''));
const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/**
 * La meta que le toca a un mes.
 *
 * Nunca devuelve solo un numero: devuelve de DONDE sale. Una meta heredada y
 * una meta que la Direccion fijo para ese mes valen lo mismo en la resta y no
 * valen lo mismo cuando alguien pregunta por que el semaforo esta en rojo.
 */
export function metaDelMes(metas, mesId) {
  const base = (metas && metas.meses && metas.meses[mesId]) || null;
  if (base && Number.isFinite(Number(base.ventas))) {
    return {
      ventas: n(base.ventas),
      origen: 'fijada',
      fijada_en: base.fijada_en || null,
      por: base.por || null,
      congelada: !!base.congelada,
      nota: base.nota || null,
    };
  }
  const porDefecto = metas && Number.isFinite(Number(metas.por_defecto))
    ? n(metas.por_defecto) : META_HEREDADA;
  return {
    ventas: porDefecto,
    origen: metas ? 'por_defecto' : 'heredada_del_codigo',
    fijada_en: null,
    por: null,
    congelada: false,
    nota: metas
      ? `Nadie ha fijado meta para ${mesId}: se usa la meta por defecto del tablero.`
      : `Nadie ha fijado meta para ${mesId} y todavia no hay archivo de metas: se usa `
        + `${META_HEREDADA.toLocaleString('es-CO')}, que es el valor que estuvo escrito en el `
        + 'codigo hasta el 23 de diciembre de 2026.',
  };
}

/**
 * Si un mes admite que se le cambie la meta, y si no, por que no.
 *
 * `cerrados` es el registro de meses-cerrados.json. Se pasa entero en vez de
 * una lista de ids para no tener que saber aqui como esta hecho: solo se
 * mira si el mes figura.
 */
export function sePuedeFijar(metas, cerrados, mesId) {
  if (!esMes(mesId)) {
    return { puede: false, motivo: `«${mesId}» no es un mes. Se escribe AAAA-MM.` };
  }
  const reg = (cerrados && (cerrados.meses || cerrados)) || {};
  const estaCerrado = Array.isArray(reg)
    ? reg.some((x) => (x && (x.id || x)) === mesId)
    : Object.prototype.hasOwnProperty.call(reg, mesId);
  if (estaCerrado) {
    return {
      puede: false,
      motivo: `${mesId} ya esta cerrado. La meta de un mes cerrado no se cambia: si se `
        + 'pudiera, su semaforo cambiaria hacia atras y el historial dejaria de querer decir '
        + 'nada. Es la misma regla que rige sus cifras.',
    };
  }
  const actual = metaDelMes(metas, mesId);
  if (actual.congelada) {
    return { puede: false, motivo: `La meta de ${mesId} se congelo expresamente el `
      + `${actual.fijada_en || 'sin fecha'}.` };
  }
  return { puede: true, motivo: null };
}

/**
 * Deja la meta de un mes dentro del registro y devuelve el registro NUEVO.
 * No toca el que le pasan: quien escribe el archivo es el llamador.
 */
export function fijarMeta(metas, { mes, ventas, por, cuando = null, nota = null, congelar = false }) {
  if (!esMes(mes)) throw new Error(`«${mes}» no es un mes. Se escribe AAAA-MM.`);
  const v = Number(ventas);
  if (!Number.isFinite(v) || v <= 0) throw new Error('La meta tiene que ser un numero mayor que cero.');
  /* Un tope de cordura: una meta de mil millones al mes es un dedo de mas en
     el teclado, no una decision. Se rechaza en vez de pintar un semaforo rojo
     durante un mes entero. */
  if (v > 2000000000) throw new Error('Esa meta pasa de dos mil millones al mes: revisa el numero.');
  if (!String(por || '').trim()) throw new Error('Falta quien la fija: queda en el historial.');

  const base = metas && typeof metas === 'object' ? metas : { version: 1, meses: {} };
  return {
    ...base,
    version: base.version || 1,
    por_defecto: Number.isFinite(Number(base.por_defecto)) ? Number(base.por_defecto) : META_HEREDADA,
    meses: {
      ...(base.meses || {}),
      [mes]: {
        ventas: Math.round(v),
        fijada_en: cuando || new Date().toISOString(),
        por: String(por).trim(),
        congelada: !!congelar,
        ...(nota ? { nota: String(nota).trim() } : {}),
        /* Lo que habia antes, para que el cambio se pueda leer sin ir a git. */
        ...(metas && metas.meses && metas.meses[mes]
          ? { anterior: metas.meses[mes].ventas } : {}),
      },
    },
    actualizado_en: new Date().toISOString(),
  };
}

/** Lo que se publica del registro entero, para la pantalla y la ficha. */
export function resumenDeMetas(metas, mesActual) {
  const meses = Object.entries((metas && metas.meses) || {})
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([id, m]) => ({
      mes: id, ventas: n(m.ventas), fijada_en: m.fijada_en || null,
      por: m.por || null, congelada: !!m.congelada,
      ...(m.anterior !== undefined ? { anterior: n(m.anterior) } : {}),
    }));
  return {
    del_mes: mesActual ? metaDelMes(metas, mesActual) : null,
    fijadas: meses,
    por_defecto: metas && Number.isFinite(Number(metas.por_defecto))
      ? n(metas.por_defecto) : META_HEREDADA,
    regla: 'Una meta por mes. La fija la Direccion desde el tablero y queda con fecha y con '
      + 'quien la puso. Un mes ya cerrado no admite cambio de meta.',
  };
}
