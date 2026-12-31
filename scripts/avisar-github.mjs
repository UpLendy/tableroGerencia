/* ---------------------------------------------------------------------------
 * avisar-github.mjs — el aviso del vigilante que SI sale del tablero.
 *
 * Del 28 al 30 de diciembre de 2026 el corte no se publico. El vigilante lo vio
 * los tres dias, lo dejo escrito en data/vigilante.json y nadie se entero: el
 * unico canal era Trello, que esta apagado a proposito (P75: el tablero no
 * escribe en Trello).
 *
 * Aqui se avisa a quien mantiene el tablero, no a BPM, con un issue de este
 * repositorio que lo menciona. Usa el permiso que GitHub le da a cada corrida:
 * no hay secreto que guardar mal, y no comparte credencial con ninguna fuente,
 * que fue lo que dejo mudo al vigilante del 4 al 7 de diciembre.
 *
 * Hay UN issue abierto a la vez. Mientras siga algo caido se comenta en el, y
 * cada comentario vuelve a notificar; cuando todo corre, se cierra solo.
 * ------------------------------------------------------------------------- */
const API = 'https://api.github.com';
export const MARCA = '<!-- vigilante-del-tablero -->';

export function faltaConfiguracion(env = process.env) {
  return ['GITHUB_TOKEN', 'GITHUB_REPOSITORY', 'AVISAR_A'].filter((k) => !env[k]);
}

function cliente(env, pedirHttp) {
  return async (ruta, metodo = 'GET', cuerpo) => {
    const r = await pedirHttp(`${API}/repos/${env.GITHUB_REPOSITORY}/${ruta}`, {
      method: metodo,
      headers: {
        Accept: 'application/vnd.github+json', Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'tablero-bpm',
        ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
      signal: AbortSignal.timeout(30000),
    });
    const texto = await r.text();
    if (!r.ok) throw new Error(`GitHub ${ruta.split('?')[0]}: HTTP ${r.status} · ${texto.slice(0, 200)}`);
    return texto ? JSON.parse(texto) : null;
  };
}

/* Solo los que abrio este mismo Action: un issue de otra persona con la marca
   copiada no se toca. */
async function abierto(pedir) {
  const l = await pedir('issues?state=open&creator=github-actions%5Bbot%5D&per_page=100');
  return (l || []).find((x) => !x.pull_request && String(x.body || '').includes(MARCA)) || null;
}

/** Abre el issue, o comenta en el que ya este abierto. Devuelve su URL. */
export async function avisar({ titulo, cuerpo }, env = process.env, pedirHttp = fetch) {
  const pedir = cliente(env, pedirHttp);
  const texto = `@${env.AVISAR_A}\n\n${cuerpo}`;
  const ya = await abierto(pedir);
  if (ya) {
    await pedir(`issues/${ya.number}/comments`, 'POST', { body: `**${titulo}**\n\n${texto}` });
    return { url: ya.html_url, numero: ya.number, nuevo: false };
  }
  const n = await pedir('issues', 'POST', { title: titulo, body: `${texto}\n\n${MARCA}` });
  return { url: n.html_url, numero: n.number, nuevo: true };
}

/** Todo volvio a correr: cierra el issue si habia uno. */
export async function cerrar(motivo, env = process.env, pedirHttp = fetch) {
  const pedir = cliente(env, pedirHttp);
  const ya = await abierto(pedir);
  if (!ya) return null;
  await pedir(`issues/${ya.number}/comments`, 'POST', { body: motivo });
  await pedir(`issues/${ya.number}`, 'PATCH', { state: 'closed' });
  return { url: ya.html_url, numero: ya.number };
}
