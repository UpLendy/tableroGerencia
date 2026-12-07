/* ---------------------------------------------------------------------------
 * festivos.mjs — los días festivos de Colombia, calculados.
 *
 * Existe por una advertencia que el propio tablero traía escrita: el aviso de
 * «días hábiles sin emitir una factura» contaba sábados y domingos pero no
 * los festivos, y decía de sí mismo que «después de un puente este aviso
 * puede sonar de más». Una alerta que avisa de más se deja de mirar, que es
 * la única forma de que una alerta falle del todo.
 *
 * No se trae una lista escrita a mano año por año, que caduca y que nadie
 * recuerda actualizar. Se calculan con las reglas, que no cambian:
 *
 *   · Seis fechas fijas: 1 de enero, 1 de mayo, 20 de julio, 7 de agosto,
 *     8 de diciembre y 25 de diciembre. Caigan donde caigan.
 *
 *   · Siete que se trasladan al lunes siguiente por la Ley 51 de 1983, la
 *     «Ley Emiliani»: Reyes, San José, San Pedro y San Pablo, la Asunción, el
 *     Día de la Raza, Todos los Santos y la Independencia de Cartagena. Si ya
 *     caen en lunes, se quedan.
 *
 *   · Tres que dependen de la Pascua y TAMBIÉN se trasladan al lunes: la
 *     Ascensión (Pascua + 43), el Corpus Christi (+64) y el Sagrado Corazón
 *     (+71). Al contarse desde un domingo, el traslado siempre les suma un
 *     día.
 *
 *   · Dos que dependen de la Pascua y NO se trasladan: el Jueves Santo
 *     (Pascua − 3) y el Viernes Santo (Pascua − 2).
 *
 * Son dieciocho celebraciones al año, pero NO siempre dieciocho días. Cuando
 * la Pascua cae tarde, el Sagrado Corazón (Pascua + 71, trasladado) aterriza
 * en el mismo lunes que San Pedro y San Pablo (29 de junio, trasladado) y el
 * año tiene diecisiete días no laborales en vez de dieciocho. Pasa en 2025,
 * 2030 y 2038. Las dos celebraciones se publican por separado porque son dos,
 * y para contar días hay `diasNoLaborales`, que devuelve las fechas distintas.
 * Confundir las dos cosas restaría un día hábil de más.
 *
 * Todo en UTC, como el resto del tablero.
 * ------------------------------------------------------------------------- */

export const REGLA = 'festivos-co-v1';

/** El domingo de Pascua, por el algoritmo de Butcher (calendario gregoriano). */
export function pascua(anio) {
  const a = anio % 19;
  const b = Math.floor(anio / 100), c = anio % 100;
  const d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);     // 3 = marzo, 4 = abril
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(anio, mes - 1, dia));
}

const iso = (d) => d.toISOString().slice(0, 10);
const masDias = (d, n) => new Date(d.getTime() + n * 864e5);

/** Al lunes siguiente; si ya es lunes, se queda donde está. */
export function alLunes(d) {
  const dia = d.getUTCDay();                 // 0 domingo … 6 sábado
  return dia === 1 ? d : masDias(d, (8 - dia) % 7);
}

/** Los dieciocho festivos del año, en orden, cada uno con su nombre. */
export function festivosDe(anio) {
  const y = Number(anio);
  if (!Number.isInteger(y) || y < 1983 || y > 2200) return [];
  const p = pascua(y);
  const fijo = (mes, dia, nombre) => ({ fecha: iso(new Date(Date.UTC(y, mes - 1, dia))), nombre, traslada: false });
  const lunes = (mes, dia, nombre) => ({ fecha: iso(alLunes(new Date(Date.UTC(y, mes - 1, dia)))), nombre, traslada: true });
  const dePascua = (n, nombre, traslada) => ({
    fecha: iso(traslada ? alLunes(masDias(p, n)) : masDias(p, n)), nombre, traslada,
  });

  return [
    fijo(1, 1, 'Año nuevo'),
    lunes(1, 6, 'Reyes Magos'),
    lunes(3, 19, 'San José'),
    dePascua(-3, 'Jueves Santo', false),
    dePascua(-2, 'Viernes Santo', false),
    fijo(5, 1, 'Día del trabajo'),
    dePascua(43, 'Ascensión del Señor', true),
    dePascua(64, 'Corpus Christi', true),
    dePascua(71, 'Sagrado Corazón', true),
    lunes(6, 29, 'San Pedro y San Pablo'),
    fijo(7, 20, 'Independencia'),
    fijo(8, 7, 'Batalla de Boyacá'),
    lunes(8, 15, 'Asunción de la Virgen'),
    lunes(10, 12, 'Día de la Raza'),
    lunes(11, 1, 'Todos los Santos'),
    lunes(11, 11, 'Independencia de Cartagena'),
    fijo(12, 8, 'Inmaculada Concepción'),
    fijo(12, 25, 'Navidad'),
  ].sort((a, b) => a.fecha.localeCompare(b.fecha));
}

/** Las fechas distintas en que no se trabaja. Diecisiete o dieciocho. */
export function diasNoLaborales(anio) {
  return [...new Set(festivosDe(anio).map((f) => f.fecha))].sort();
}

/* Un año se calcula una vez. El corte pregunta por el mismo rango muchas
   veces y recalcular la Pascua en cada vuelta no aporta nada. */
const cache = new Map();
function delAnio(y) {
  if (!cache.has(y)) cache.set(y, new Set(festivosDe(y).map((f) => f.fecha)));
  return cache.get(y);
}

/** ¿Es festivo esta fecha? Acepta un Date o un 'YYYY-MM-DD'. */
export function esFestivo(fecha) {
  const s = fecha instanceof Date ? iso(fecha) : String(fecha || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return delAnio(Number(s.slice(0, 4))).has(s);
}

/** El nombre del festivo, o null. Para poder decir POR QUÉ no se contó un día. */
export function nombreDelFestivo(fecha) {
  const s = fecha instanceof Date ? iso(fecha) : String(fecha || '').slice(0, 10);
  const f = festivosDe(Number(s.slice(0, 4))).find((x) => x.fecha === s);
  return f ? f.nombre : null;
}
