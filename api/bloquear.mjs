/* ---------------------------------------------------------------------------
 * /api/bloquear — el botón del 7.1.
 *
 * Esta función existe por la misma razón que /api/corte: el token que bloquea
 * vive como variable de entorno del proyecto y NUNCA llega al navegador. Si el
 * tablero llamara a la plataforma desde la página, cualquiera que abriera las
 * herramientas del navegador se llevaría una credencial que corta cursos.
 *
 * Tres cosas que hace, en este orden, y ninguna se puede saltar:
 *
 *   1. Comprueba que quien pide es GERENCIA. No «quien ve todo»: gerencia.
 *      El rol `desarrollo` ve el tablero entero para poder arreglarlo, y eso
 *      no es lo mismo que poder cortarle el curso a una empresa. BPM dijo
 *      «solo Gerencia» y aquí se cumple al pie de la letra.
 *   2. Traduce el NIT al código de empresa con el directorio, y se niega si no
 *      hay exactamente una. Nunca manda un código que no haya resuelto él.
 *   3. Llama a la plataforma, que vuelve a validar por su cuenta.
 *
 * El tablero decide a quién; la plataforma ejecuta sobre el código que reciba.
 * ------------------------------------------------------------------------- */
import { rolDe } from '../scripts/sesion.mjs';
import { leerDirectorio } from '../scripts/datos.mjs';
import { codigoDeEmpresa, directorioDeEmpresas } from '../scripts/vistas-derivadas.mjs';

export const config = { maxDuration: 30 };

const BASE = process.env.BLOQUEO_API_BASE || 'https://virtual.bpmsas.co/api/v1/empresas';

const mal = (res, codigo, mensaje, extra = {}) =>
  res.status(codigo).json({ ok: false, error: mensaje, ...extra });

export default async function handler(req, res) {
  /* 1 · Quién pide. Estrictamente gerencia. */
  const rol = rolDe(req);
  if (!rol) return mal(res, 401, 'Hay que entrar al tablero.');
  if (rol !== 'gerencia') {
    return mal(res, 403, 'Solo la Gerencia puede bloquear empresas. '
      + 'Es la condición que puso BPM y el tablero la respeta.');
  }

  if (!process.env.BLOQUEO_API_TOKEN) {
    return mal(res, 500, 'El proyecto no tiene configurada la variable BLOQUEO_API_TOKEN.');
  }

  const cuerpo = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const nit = String(cuerpo.nit || '').trim();
  const motivo = String(cuerpo.motivo || '').trim();
  const actor = String(cuerpo.actor || '').trim();

  /* 2 · De NIT a código. Si no hay UNA empresa, no se llama a nadie. */
  const directorio = await leerDirectorio();
  /* Vacio cuenta como ausente. El directorio se escribio vacio una vez, por
     pedirle a la plataforma la ruta equivocada, y «existe» no es lo mismo que
     «sirve»: quien vea el error tiene que saber que hay que sembrarlo. */
  const sinDirectorio = !directorio || !Object.keys(directorio.empresas || {}).length;
  const lista = directorioDeEmpresas(directorio, (cuerpo.empresas_del_corte || null));
  const hallada = codigoDeEmpresa(lista, nit);
  if (!hallada.codigo) {
    return mal(res, 409, hallada.no_medible, {
      candidatas: hallada.candidatas || undefined,
      sin_directorio: sinDirectorio,
    });
  }

  if (req.method === 'GET') {
    return await reenviar(res, `${BASE}/${encodeURIComponent(hallada.codigo)}/bloqueo`, {
      method: 'GET',
    }, hallada);
  }

  if (req.method !== 'POST') return mal(res, 405, 'Solo GET y POST.');

  /* El motivo y el actor los exige la plataforma, pero se validan también
     aquí: así el error llega antes y sin gastar una llamada. */
  if (motivo.length < 3) return mal(res, 422, 'Falta el motivo: queda en la bitácora.');
  if (actor.length < 2) return mal(res, 422, 'Falta quién lo pide: queda en la bitácora.');
  if (typeof cuerpo.bloquear !== 'boolean') return mal(res, 422, 'Falta decir si se bloquea o se desbloquea.');

  return await reenviar(res, `${BASE}/${encodeURIComponent(hallada.codigo)}/bloqueo`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bloquear: cuerpo.bloquear, motivo, actor }),
  }, hallada);
}

/**
 * Llama a la plataforma y traduce su respuesta.
 *
 * Los códigos de la plataforma se repiten tal cual en vez de aplanarlos a un
 * 500: un 409 por código duplicado y un 404 por empresa inexistente se
 * arreglan en sitios distintos, y quien esté mirando la pantalla necesita
 * saber cuál de los dos le tocó.
 */
async function reenviar(res, url, opciones, hallada) {
  let r, texto;
  try {
    r = await fetch(url, {
      ...opciones,
      headers: { ...(opciones.headers || {}), 'X-API-Token': process.env.BLOQUEO_API_TOKEN },
      signal: AbortSignal.timeout(20000),
    });
    texto = await r.text();
  } catch (e) {
    return mal(res, 502, 'La plataforma de formación no respondió. '
      + 'No se sabe si el cambio se aplicó: consulta el estado antes de volver a intentarlo. '
      + `Detalle: ${String(e.message).slice(0, 160)}`);
  }

  let datos;
  try { datos = JSON.parse(texto); }
  catch { return mal(res, 502, 'La plataforma respondió algo que no es JSON.'); }

  if (r.status === 401 || r.status === 403) {
    return mal(res, 500, 'El token de bloqueo del tablero no sirve para esta operación '
      + `(la plataforma respondió ${r.status}). Hay que revisar BLOQUEO_API_TOKEN y su habilidad.`);
  }

  return res.status(r.status).json({
    ok: r.ok && datos.success !== false,
    empresa: { codigo: hallada.codigo, nombre_en_plataforma: datos.nombre ?? hallada.nombre },
    ...datos,
  });
}
