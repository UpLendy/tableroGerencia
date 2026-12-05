/* ---------------------------------------------------------------------------
 * cuentas-de-ingeniero.mjs — qué cuenta de la plataforma de trámites es una
 * persona y cuál no.
 *
 * BPM lo señaló el 26 de noviembre: el tablero informa «14 ingenieros
 * activos» y entre ellos hay cuentas que no son personas, como «BPM
 * BARRANQUILLA». Nueve de los catorce no tienen ni un trámite.
 *
 * Hay dos problemas distintos ahí dentro y conviene no mezclarlos:
 *
 *   1. ACTIVO no es lo que el tablero dice que es. La plataforma no expone si
 *      un usuario está habilitado; solo expone que existe. Llamar «activos» a
 *      los que existen es afirmar algo que el dato no sostiene. Mientras la
 *      plataforma no entregue ese campo, se publica «cuentas» y se dice que
 *      no se puede saber cuáles están habilitadas.
 *
 *   2. Hay cuentas que claramente no son una persona. Esas NO se excluyen por
 *      nuestra cuenta: se marcan para que BPM decida, que fue exactamente lo
 *      que pidió. Excluir a alguien del reparto de carga por su nombre sería
 *      decidir por la Dirección quién trabaja y quién no.
 *
 * La lista EXCLUIDAS está vacía a propósito. Se llena cuando BPM conteste
 * cuáles se desactivan, y cada entrada lleva su motivo, igual que en
 * no-son-empresa.mjs.
 * ------------------------------------------------------------------------- */

export const REGLA = 'cuentas-ingeniero-v1';

/**
 * Cuentas que BPM ya confirmó que no son un ingeniero. Vacía hasta que
 * conteste; se llena con { id, nombre, motivo }.
 */
export const EXCLUIDAS = [];

const idsExcluidos = new Set(EXCLUIDAS.map((x) => x.id));

/** ¿BPM ya dijo que esta cuenta no es un ingeniero? */
export const estaExcluida = (ing) => idsExcluidos.has(String(ing && ing.ingeniero_id));

/* Señales de que una cuenta no parece una persona. Son indicios para que
   alguien mire, NUNCA un motivo para excluir: un nombre raro puede ser una
   persona y una cuenta compartida puede llamarse como alguien. */
const SENALES = [
  { clave: 'sin_apellido', prueba: (n) => n.trim().split(/\s+/).filter(Boolean).length < 2,
    dice: 'un solo nombre, sin apellido' },
  { clave: 'todo_mayusculas', prueba: (n) => n === n.toUpperCase() && /[A-ZÁÉÍÓÚÑ]{3}/.test(n),
    dice: 'escrito todo en mayúsculas' },
  { clave: 'lleva_anio', prueba: (n) => /\b(19|20)\d{2}\b/.test(n),
    dice: 'lleva un año en el nombre' },
  { clave: 'nombre_de_sede', prueba: (n) => /\b(bpm|sede|oficina|sucursal|barranquilla|bogota|bogotá|medellin|medellín|cali|manizales)\b/i.test(n),
    dice: 'contiene el nombre de la empresa o de una ciudad' },
];

/**
 * Qué le pasa a una cuenta: las señales que tiene y si hay que revisarla.
 * Pura y sin efectos: devuelve información, no decisiones.
 */
export function revisar(ing) {
  const nombre = String((ing && ing.nombre) || '').trim();
  const senales = SENALES.filter((s) => s.prueba(nombre));
  const sinCarga = Number((ing && ing.solicitudes_abiertas) || 0) === 0
    && Number((ing && ing.citas_periodo) || 0) === 0;
  return {
    nombre,
    excluida: estaExcluida(ing),
    senales: senales.map((s) => s.clave),
    por_que: senales.map((s) => s.dice),
    sin_actividad: sinCarga,
    /* Se marca para revisar cuando hay una señal Y además no tiene nada de
       actividad. Una cuenta con trámites a su nombre es alguien trabajando,
       se llame como se llame. */
    a_revisar: senales.length > 0 && sinCarga,
  };
}

/** El resumen del grupo, para publicarlo con el dato. */
export function resumir(detalle = []) {
  const revisadas = detalle.map((x) => ({ ...x, revision: revisar(x) }));
  const aRevisar = revisadas.filter((x) => x.revision.a_revisar && !x.revision.excluida);
  return {
    regla: REGLA,
    cuentas: revisadas.length,
    excluidas_por_bpm: revisadas.filter((x) => x.revision.excluida).length,
    a_revisar: aRevisar.length,
    cuentas_a_revisar: aRevisar.map((x) => ({
      id: x.ingeniero_id, nombre: x.revision.nombre, por_que: x.revision.por_que,
    })),
    /* Lo que el tablero NO puede afirmar, dicho donde se lee la cifra. */
    nota_activos:
      'La plataforma de trámites no informa si un usuario está habilitado, solo que existe. '
      + 'Por eso aquí se cuentan CUENTAS, no ingenieros activos. Las marcadas para revisar '
      + 'no se excluyen de ninguna cifra: esperan a que BPM confirme cuáles se desactivan.',
  };
}
