/* ---------------------------------------------------------------------------
 * cohortes.mjs — el registro de las cohortes de renovación ya cerradas.
 *
 * Es el mismo problema que resuelve congelado.mjs con los meses, y se
 * descubrió de la misma forma: mirando qué publicó el tablero día a día.
 *
 * La cohorte de julio de 2026 se publicó por primera vez con su ventana ya
 * cerrada el 11 de noviembre, con 1.878 elegibles. El 23 de noviembre el mismo
 * tablero publicaba 1.876. Los que renovaron no se movieron —107 anticipadas y
 * 235 tarde las dos veces—, de modo que la tasa subió del 18,21 % al 18,23 %
 * sin que nadie renovara nada: lo que cambió fue el denominador. Dos
 * certificaciones elegibles desaparecieron de una cohorte que ya estaba
 * cerrada.
 *
 * Es poco —dos de mil ochocientas— pero es exactamente lo que la Dirección nos
 * reclamó: «una medición de un periodo cerrado no se recalcula nunca». Dos
 * décimas de punto no cambian ninguna decisión; que la cifra se mueva, sí,
 * porque obliga a desconfiar de todas las demás.
 *
 * La causa es la misma que la de los meses: renovar un curso reutiliza el
 * registro anterior y le sobre-escribe la fecha, así que una certificación
 * puede salir del conjunto de elegibles de su cohorte original. No se puede
 * impedir desde aquí; lo que sí se puede es dejar de perseguirla.
 *
 * Qué hace este módulo: la primera vez que una cohorte aparece con la ventana
 * cerrada, guarda sus cifras y la fecha en que se cerró. A partir de ahí el
 * tablero muestra esas, y si la plataforma empieza a reportar otras lo dice en
 * voz alta en vez de recalcular en silencio.
 *
 * El archivo es data/cohortes-cerradas.json y va al repositorio: es el único
 * sitio donde queda la cifra original.
 * ------------------------------------------------------------------------- */

export const ARCHIVO = '../data/cohortes-cerradas.json';

/** Lo que se compara para detectar deriva. El resto es contexto. */
export const CAMPOS = ['elegibles', 'renovaron_a_tiempo', 'renovaron_tarde', 'no_renovaron'];

export const registroVacio = () => ({ version: 1, cohortes: {} });

const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : null);

/**
 * Guarda una cohorte cuya ventana ya cerró, si no estaba guardada.
 * Devuelve el registro (nuevo objeto, no muta el que entra) y qué se cerró.
 */
export function congelarCohorte(reg, recompra) {
  const base = reg && reg.cohortes ? reg : registroVacio();
  const r = recompra;
  /* Una cohorte con la ventana abierta todavía puede cambiar legítimamente:
     a quien le quedan días para renovar, le quedan días. Guardarla ahora
     sería congelar una foto a mitad de camino. */
  if (!r || !r.periodo || r.ventana_abierta !== false) {
    return { registro: base, nueva: null };
  }
  if (base.cohortes[r.periodo]) return { registro: base, nueva: null };

  const hoy = new Date().toISOString().slice(0, 10);
  const guardada = {
    periodo: r.periodo,
    elegibles: num(r.elegibles),
    renovaron_a_tiempo: num(r.renovaron_a_tiempo),
    renovaron_tarde: num(r.renovaron_tarde),
    no_renovaron: num(r.no_renovaron),
    tasa_recompra: num(r.tasa_recompra),
    ventana_cierra: r.ventana_cierra || null,
    cerrada_en: hoy,
    /* De donde salio la cifra. Las de julio y agosto lo llevaban escrito a
       mano y las que se congelan solas no: el 29 de diciembre de 2026 cerro la
       de septiembre, la prueba que lo exige cayo y el corte dejo de publicarse. */
    origen: `Publicado en data/corte.json del ${hoy}, primer corte con la ventana de ${r.periodo} ya cerrada.`,
  };
  return {
    registro: { ...base, cohortes: { ...base.cohortes, [r.periodo]: guardada } },
    nueva: guardada,
  };
}

/** En qué se diferencia hoy la plataforma de lo que se cerró. */
export function derivaDeCohorte(reg, recompra) {
  const base = reg && reg.cohortes ? reg : registroVacio();
  const r = recompra;
  if (!r || !r.periodo) return [];
  const g = base.cohortes[r.periodo];
  if (!g) return [];
  const cambios = [];
  for (const campo of CAMPOS) {
    const antes = num(g[campo]);
    const ahora = num(r[campo]);
    if (antes === null || ahora === null || antes === ahora) continue;
    cambios.push({ periodo: r.periodo, campo, cerrado: antes, ahora, diferencia: ahora - antes });
  }
  return cambios;
}

/**
 * Pone en el corte la cohorte cerrada tal como se guardó, y adjunta la deriva.
 * El objeto que entra NO se muta: se devuelve uno nuevo.
 */
export function aplicarCohorte(recompra, reg) {
  const base = reg && reg.cohortes ? reg : registroVacio();
  if (!recompra || !recompra.periodo) return recompra;
  const g = base.cohortes[recompra.periodo];
  if (!g) return recompra;

  const cambios = derivaDeCohorte(base, recompra);
  const salida = {
    ...recompra,
    elegibles: g.elegibles, renovaron_a_tiempo: g.renovaron_a_tiempo,
    renovaron_tarde: g.renovaron_tarde, no_renovaron: g.no_renovaron,
    tasa_recompra: g.tasa_recompra,
    cerrada_en: g.cerrada_en,
    nota_cerrada: `Cifras tal como se cerraron el ${g.cerrada_en}. Una cohorte cerrada `
      + 'no se vuelve a calcular, aunque la plataforma reporte otra cosa.',
  };

  /* Si la plataforma reporta otra cosa, se dice. Esto es lo que convierte un
     número que se movía en un dato auditable: aquí está lo que se cerró, aquí
     lo que dice hoy la plataforma, y aquí la diferencia. */
  if (cambios.length) {
    salida.deriva = {
      cambios,
      nota: 'La plataforma reporta hoy cifras distintas de las que se cerraron. '
        + 'El tablero muestra las cerradas. La causa conocida es que renovar un curso '
        + 'reutiliza el registro anterior y le sobre-escribe la fecha, de modo que una '
        + 'certificación puede salir del conjunto de elegibles de su cohorte original.',
    };
    /* La banda en revisión se recalcula sobre el denominador cerrado: si no,
       el tablero enseñaría una tasa cerrada y una banda calculada con otro
       número, y las dos cosas no cuadrarían a ojo. */
    if (salida.en_revision && g.elegibles > 0) {
      const tarde = g.renovaron_tarde, aTiempo = g.renovaron_a_tiempo;
      salida.en_revision = {
        ...salida.en_revision,
        desde: Math.round((tarde / g.elegibles) * 10000) / 10000,
        hasta: Math.round(((tarde + aTiempo) / g.elegibles) * 10000) / 10000,
        anticipadas: aTiempo,
      };
    }
  }
  return salida;
}

/** El resumen en una línea, para el registro del proceso. */
export function resumirDerivaDeCohorte(cambios) {
  return cambios.map((x) =>
    `cohorte ${x.periodo} · ${x.campo}: cerrada en ${x.cerrado} → hoy ${x.ahora} `
    + `(${x.diferencia > 0 ? '+' : ''}${x.diferencia})`);
}
