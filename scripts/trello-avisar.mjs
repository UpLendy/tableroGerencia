/* ---------------------------------------------------------------------------
 * trello-avisar.mjs — el ÚNICO archivo de este repositorio que escribe en
 * Trello. Está separado de trello.mjs a propósito.
 *
 * trello.mjs lee los tableros y es de solo lectura por construcción: su
 * pedir() emite GET y no acepta otro método. Esa garantía vale porque se
 * puede comprobar de un vistazo, y dejaría de valer si se le añadiera una
 * función de escritura «solo para avisos». Así que la escritura vive aquí,
 * sola, y se ve en el nombre del archivo.
 *
 * Qué puede hacer, y nada más: crear una tarjeta en una lista concreta y
 * comentar en una tarjeta. No mueve tarjetas, no las cierra, no las borra y
 * no toca las que ya existen salvo para comentarlas. BPM fue explícita el 30
 * de noviembre: ninguna tarjeta se mueve ni se marca; se comenta y ellos
 * cierran cuando verifican.
 *
 * LA CUENTA IMPORTA. El token con el que se escriba decide de quién
 * aparecen las tarjetas y los comentarios. Si se usa el de la Gerencia, las
 * pruebas de UpLendy aparecerán firmadas por BPM, que es exactamente lo
 * contrario de lo que sirve como prueba. El token de este módulo tiene que
 * ser de una cuenta de UpLendy invitada al tablero.
 * ------------------------------------------------------------------------- */

const BASE = 'https://api.trello.com/1';

export const CONFIG = {
  clave: () => process.env.TRELLO_CLAVE,
  /* Un token distinto del de lectura, y a propósito: el de lectura puede y
     debe tener scope=read. Este necesita escritura, así que se guarda
     aparte y se puede revocar sin dejar al tablero sin datos. */
  token: () => process.env.TRELLO_TOKEN_ESCRITURA,
  lista: () => process.env.TRELLO_LISTA_AVISOS,
};

export function faltaConfiguracion() {
  const faltan = [];
  if (!CONFIG.clave()) faltan.push('TRELLO_CLAVE');
  if (!CONFIG.token()) faltan.push('TRELLO_TOKEN_ESCRITURA');
  if (!CONFIG.lista()) faltan.push('TRELLO_LISTA_AVISOS');
  return faltan;
}

const RUTAS = new Set(['cards', 'comments']);

async function escribir(ruta, params) {
  if (!RUTAS.has(ruta)) throw new Error(`ruta no permitida: "${ruta}"`);
  const url = ruta === 'cards'
    ? `${BASE}/cards`
    : `${BASE}/cards/${params.idCard}/actions/comments`;

  const q = new URLSearchParams({ key: CONFIG.clave(), token: CONFIG.token() });
  for (const [k, v] of Object.entries(params)) {
    if (k !== 'idCard' && v !== undefined && v !== null) q.set(k, String(v));
  }

  const res = await fetch(`${url}?${q}`, {
    method: 'POST',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(30000),
  });
  const texto = await res.text();
  if (!res.ok) throw new Error(`Trello ${ruta}: HTTP ${res.status} · ${texto.slice(0, 200)}`);
  try { return JSON.parse(texto); } catch { return {}; }
}

/** Una tarjeta nueva en la lista de avisos. Devuelve su URL. */
export async function crearTarjeta({ titulo, cuerpo }) {
  const faltan = faltaConfiguracion();
  if (faltan.length) throw new Error(`falta configurar: ${faltan.join(', ')}`);
  const t = await escribir('cards', { idList: CONFIG.lista(), name: titulo, desc: cuerpo, pos: 'top' });
  return { id: t.id, url: t.shortUrl || t.url };
}

/** Un comentario en una tarjeta existente. Para cerrar un punto con su prueba. */
export async function comentar(idTarjeta, texto) {
  const faltan = faltaConfiguracion().filter((f) => f !== 'TRELLO_LISTA_AVISOS');
  if (faltan.length) throw new Error(`falta configurar: ${faltan.join(', ')}`);
  await escribir('comments', { idCard: idTarjeta, text: texto });
  return true;
}
