/* ---------------------------------------------------------------------------
 * vigilar.mjs — avisa cuando un proceso del tablero deja de correr.
 *
 * Nace de un fallo concreto: el corte estuvo detenido del 23 al 29 de
 * noviembre y nadie se enteró hasta que el cliente lo vio en pantalla. La
 * cartera sí corría, así que el tablero se veía fresco mientras el cruce se
 * hacía contra una lista de empresas de seis días antes.
 *
 * El tablero ya avisa de esto DENTRO del tablero. Eso no basta: un aviso que
 * solo se ve entrando a la pantalla no sirve para enterarse de que la
 * pantalla lleva una semana con datos viejos. BPM lo pidió explícitamente el
 * 30 de noviembre: «una alerta que le llegue a BPM, no solo a ti».
 *
 * Por eso esto corre aparte, DESPUÉS de los demás procesos, y no depende de
 * ninguno de ellos: si fallara por la misma causa que el proceso que vigila,
 * no serviría de nada. Lee únicamente las marcas de tiempo de los archivos
 * publicados, que es lo último que queda cuando algo deja de correr.
 *
 * Dos avisos distintos y a propósito:
 *   · El proceso termina con código 1, lo que hace fallar el Action. GitHub
 *     avisa a quien mantiene el repositorio. Esto no se puede desactivar.
 *   · Si hay un canal configurado hacia BPM, además se le avisa a BPM. Sin
 *     canal, se dice en el registro y se sigue: un vigilante que revienta
 *     por no poder avisar es un vigilante que tampoco avisa.
 * ------------------------------------------------------------------------- */

export const REGLA = 'vigilar-v1';

/**
 * Cada fuente con su tolerancia. Son distintas a propósito: el corte y la
 * cartera corren cada mañana y pasado mediodía ya deberían estar; Cencosud
 * y Trello corren una vez al día y aguantan algo más antes de ser noticia.
 *
 * `exigible: false` sirve para una fuente que todavía no está en marcha, y
 * tiene que ser una decisión escrita y no un olvido: mientras esté así, el
 * informe la nombra igual, dice que no se vigila y por qué.
 */
export const FUENTES = [
  { clave: 'corte', archivo: 'corte.json', nombre: 'Corte del tablero',
    aviso: 30, grave: 54, exigible: true },
  { clave: 'cartera', archivo: 'cartera.json', nombre: 'Cartera (Siigo)',
    aviso: 30, grave: 54, exigible: true },
  { clave: 'conciliacion', archivo: 'conciliacion.json', nombre: 'Cruce contra lo facturado',
    aviso: 30, grave: 54, exigible: true },
  { clave: 'trello', archivo: 'trello.json', nombre: 'Lectura de Trello',
    aviso: 36, grave: 60, exigible: true },
  { clave: 'cencosud', archivo: 'cencosud.json', nombre: 'Plataforma de Cencosud',
    aviso: 36, grave: 60, exigible: true },
];

const horas = (ms) => ms / 36e5;

/**
 * Qué está caído. Pura: se le pasan los datos ya leídos y el instante.
 *
 * `datos` es { clave: objeto | null }. Un null significa que el archivo no
 * existe, que NO es lo mismo que estar viejo: un proceso que nunca ha
 * publicado no tiene marca de tiempo que comparar, y si solo se mirara la
 * antigüedad pasaría desapercibido para siempre. Es justo lo que llevaba
 * pasando con Cencosud.
 */
export function revisar(datos, ahora = Date.now()) {
  const salida = [];
  for (const f of FUENTES) {
    if (!f.exigible) {
      salida.push({ ...f, estado: 'no-vigilada', horas: null });
      continue;
    }
    const d = datos[f.clave];
    if (!d) {
      salida.push({ ...f, estado: 'nunca', horas: null });
      continue;
    }
    const t = Date.parse(d.generado_en || '');
    if (!Number.isFinite(t)) {
      salida.push({ ...f, estado: 'sin-fecha', horas: null });
      continue;
    }
    const h = horas(ahora - t);
    const estado = h >= f.grave ? 'grave' : h >= f.aviso ? 'viejo' : 'bien';
    salida.push({ ...f, estado, horas: Math.round(h), generado_en: d.generado_en });
  }
  return salida;
}

/** Los que hay que reportar. 'bien' y 'no-vigilada' no son noticia. */
export const caidos = (r) => r.filter((x) => ['nunca', 'sin-fecha', 'viejo', 'grave'].includes(x.estado));

const COMO = {
  nunca: 'no ha publicado nunca',
  'sin-fecha': 'publicó un archivo sin fecha de generación',
  viejo: 'no corre desde hace',
  grave: 'no corre desde hace',
};

/** El texto del aviso. Se escribe para que lo lea quien no programó esto. */
export function redactar(r, hoy = new Date()) {
  const malos = caidos(r);
  const fecha = hoy.toISOString().slice(0, 10);
  if (!malos.length) {
    return { titulo: `Procesos del tablero al día · ${fecha}`, cuerpo: 'Todos los procesos corrieron.' };
  }
  const grave = malos.some((m) => m.estado === 'grave' || m.estado === 'nunca');
  const L = [];
  L.push(`Revisión automática del ${fecha}. Lo que no corrió:`);
  L.push('');
  for (const m of malos) {
    const cuanto = m.horas === null ? '' : ` ${m.horas} horas`;
    L.push(`- ${m.nombre}: ${COMO[m.estado]}${cuanto}.` +
      (m.generado_en ? ` Lo último publicado es del ${m.generado_en.slice(0, 10)}.` : ''));
  }
  L.push('');
  /* Decir qué SÍ es fiable importa tanto como decir qué falló: si no, se
     desconfía del tablero entero cuando lo que falla es una de las fuentes. */
  const bien = r.filter((x) => x.estado === 'bien');
  if (bien.length) {
    L.push(`Sí corrieron, y sus cifras están al día: ${bien.map((x) => x.nombre).join(', ')}.`);
    L.push('');
  }
  const noVig = r.filter((x) => x.estado === 'no-vigilada');
  if (noVig.length) L.push(`No se vigilan por decisión expresa: ${noVig.map((x) => x.nombre).join(', ')}.`);
  L.push('Mientras tanto, las cifras de las fuentes que no corrieron son las de su última publicación.');
  return {
    titulo: `${grave ? 'URGENTE · ' : ''}El tablero tiene ${malos.length} proceso(s) sin correr · ${fecha}`,
    cuerpo: L.join('\n'),
    grave,
  };
}
