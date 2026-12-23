/* ---------------------------------------------------------------------------
 * /api/metas — la Direccion fija la meta de un mes desde el tablero.
 *
 * Es lo que pidio BPM en 4B.13 («metas editables por Gerencia desde el
 * tablero»), y hasta hoy la meta era una constante en el codigo que exigia un
 * despliegue para cambiarse.
 *
 * POR QUE ESTO NO ROMPE EL «SOLO LECTURA» QUE LE DECIMOS A BPM:
 *
 *   El tablero es de solo lectura CONTRA SIIGO Y CONTRA LA PLATAFORMA, y eso
 *   no cambia: esta ruta no llama a ninguna de las dos. Lo unico que escribe
 *   es UN archivo del propio repositorio, data/metas.json, y ni siquiera
 *   puede escribir otro: la lista de archivos esta fija aqui abajo.
 *
 *   Escribir en el repositorio ya lo hacia api/publicar.mjs cada noche. La
 *   diferencia es quien dispara, y por eso esta ruta exige sesion de gerencia
 *   y no una clave de cron.
 *
 * LO QUE SE GANA GUARDANDOLO EN GIT y no en una base de datos: cada cambio de
 * meta queda con su commit, su fecha y su autor. Para una auditoria eso es
 * mejor que una fila que se puede editar sin dejar rastro, y es justo lo que
 * BPM viene reclamando de todo lo demas.
 * ------------------------------------------------------------------------- */
import { rolDe } from '../scripts/sesion.mjs';
import { leerMetas, leerMesesCerrados } from '../scripts/datos.mjs';
import { metaDelMes, sePuedeFijar, fijarMeta, resumenDeMetas } from '../scripts/metas-mes.mjs';
import { publicarArchivos } from '../scripts/github.mjs';

export const config = { maxDuration: 30, includeFiles: ['data/**'] };

/* El perimetro, escrito y no deducido: esta ruta solo puede tocar esto. */
const UNICO_ARCHIVO = 'data/metas.json';

const mal = (res, codigo, mensaje, extra = {}) =>
  res.status(codigo).json({ ok: false, error: mensaje, ...extra });

const mesDeHoy = () => new Date().toISOString().slice(0, 7);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');

  /* 1 · Quien pide. Leer la meta lo puede hacer cualquiera que haya entrado;
     cambiarla, solo gerencia. Son dos permisos distintos a proposito. */
  const rol = rolDe(req);
  if (!rol) return mal(res, 401, 'Hay que entrar al tablero.');

  const metas = await leerMetas();
  const cerrados = await leerMesesCerrados();

  if (req.method === 'GET') {
    const mes = String((req.query && req.query.mes) || mesDeHoy());
    return res.status(200).json({
      ok: true,
      puede_editar: rol === 'gerencia',
      mes,
      meta: metaDelMes(metas, mes),
      se_puede_fijar: sePuedeFijar(metas, cerrados, mes),
      resumen: resumenDeMetas(metas, mes),
    });
  }

  if (req.method !== 'POST') return mal(res, 405, 'Solo GET y POST.');

  if (rol !== 'gerencia') {
    return mal(res, 403, 'Solo la Direccion puede cambiar una meta. '
      + 'El rol de equipo ve la meta y su semaforo, pero no la fija.');
  }

  const cuerpo = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const mes = String(cuerpo.mes || '').trim();
  const por = String(cuerpo.por || '').trim();

  /* 2 · Se puede tocar ese mes? Antes de validar el numero, porque de nada
     sirve decirle que la cifra esta bien si el mes esta cerrado. */
  const permiso = sePuedeFijar(metas, cerrados, mes);
  if (!permiso.puede) return mal(res, 409, permiso.motivo);

  /* 3 · El numero. fijarMeta lanza con un mensaje legible y se repite tal cual:
     quien esta en la pantalla necesita saber que escribio mal. */
  let nuevo;
  try {
    nuevo = fijarMeta(metas, {
      mes, ventas: cuerpo.ventas, por,
      nota: cuerpo.nota || null,
      congelar: cuerpo.congelar === true,
    });
  } catch (e) {
    return mal(res, 422, String(e.message));
  }

  /* 4 · Si no hay token de GitHub no se finge que se guardo: se devuelve el
     archivo armado para que alguien lo commitee a mano. Mismo criterio que
     api/publicar.mjs con ?devolver=1. */
  /* Mismo defecto que api/publicar.mjs: alli GITHUB_REPO es opcional y si
     aqui fuera obligatorio, la ruta fallaria en un entorno donde publicar
     funciona, que es la clase de diferencia que nadie encuentra. */
  const repo = process.env.GITHUB_REPO || 'UpLendy/tableroGerencia';
  const token = process.env.GITHUB_TOKEN;
  if (!repo || !token) {
    return res.status(503).json({
      ok: false,
      error: 'El proyecto no tiene configurado GITHUB_REPO y GITHUB_TOKEN, asi que la meta '
        + 'NO se ha guardado. Abajo va el archivo ya armado para commitearlo a mano.',
      archivo: UNICO_ARCHIVO,
      contenido: JSON.stringify(nuevo, null, 2),
    });
  }

  const antes = metaDelMes(metas, mes).ventas;
  let r;
  try {
    r = await publicarArchivos({
      repo, token,
      rama: process.env.GITHUB_RAMA || 'main',
      archivos: { [UNICO_ARCHIVO]: JSON.stringify(nuevo, null, 2) },
      mensaje: `meta de ${mes}: ${antes} -> ${Math.round(Number(cuerpo.ventas))} · la fija `
        + `${por} desde el tablero`,
    });
  } catch (e) {
    return mal(res, 502, 'GitHub no acepto el cambio, asi que la meta NO se guardo. '
      + `Detalle: ${String(e.message).slice(0, 200)}`);
  }

  return res.status(200).json({
    ok: true,
    mes,
    anterior: antes,
    meta: metaDelMes(nuevo, mes),
    commit: r.commit || null,
    cambios: r.cambios !== false,
    nota: r.cambios === false
      ? 'La meta ya era esa, asi que no se hizo ningun commit.'
      : 'Guardada. El despliegue tarda un minuto en recoger el cambio.',
  });
}
