/* ---------------------------------------------------------------------------
 * subir-a-drive.mjs — deja cada corte en el Drive de BPM.
 *
 *     GOOGLE_CUENTA_SERVICIO=<json en base64> \
 *     DRIVE_CARPETA=<id de la carpeta> \
 *       node scripts/subir-a-drive.mjs
 *
 * Por que existe. El corte queda guardado en el repositorio con todo su
 * historial —es lo que permitio encontrar varios de los errores que BPM
 * señalo—, pero BPM no mira el repositorio. Pidieron el corte en su Drive y
 * esto es el puente.
 *
 * SIN DEPENDENCIAS, como el resto del repositorio. La autenticacion de Google
 * son tres pasos que caben en cuarenta lineas con node:crypto: armar un JWT,
 * firmarlo con la clave de la cuenta de servicio y cambiarlo por un token.
 * Meter `googleapis` traeria ciento y pico de paquetes para esto.
 *
 * QUE SUBE. Dos archivos, y los dos hacen falta:
 *
 *   corte-YYYY-MM-DD.json   uno por dia, no se pisa nunca. Es el historial.
 *   corte-ultimo.json       se sobre-escribe. Es el que se enlaza.
 *
 * Y un resumen legible al lado, porque un JSON no se lee: quien abra la
 * carpeta tiene que poder ver de un vistazo de que dia es el corte y que trae.
 *
 * NO BORRA NADA. Si un archivo del dia ya existe, se actualiza su contenido;
 * nunca se elimina ni se crea un duplicado.
 * ------------------------------------------------------------------------- */
import { createSign } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const AUTH = 'https://oauth2.googleapis.com/token';
const SUBIR = 'https://www.googleapis.com/upload/drive/v3/files';
const API = 'https://www.googleapis.com/drive/v3/files';
/* Hace falta `drive` y no `drive.file`: con drive.file la cuenta de servicio
   solo ve lo que ella misma creo, y la primera corrida no podria comprobar si
   el archivo del dia ya estaba. */
const AMBITO = 'https://www.googleapis.com/auth/drive';

const b64url = (x) => Buffer.from(x).toString('base64url');

/** Lee la cuenta de servicio sin dejar rastro de la clave en ningun mensaje. */
export function leerCuenta(bruto) {
  if (!bruto) throw new Error('Falta GOOGLE_CUENTA_SERVICIO.');
  const texto = /^[A-Za-z0-9+/=\s]+$/.test(bruto.trim()) && !bruto.trim().startsWith('{')
    ? Buffer.from(bruto, 'base64').toString('utf8').trim()
    : bruto.trim();
  let c;
  try { c = JSON.parse(texto); }
  catch {
    /* El mensaje de JSON.parse incluye el texto que fallo, y ese texto es la
       clave privada. Se describe la forma y nunca el contenido. */
    throw new Error('GOOGLE_CUENTA_SERVICIO no se pudo interpretar como JSON. '
      + `Largo ${texto.length}, empieza por «${texto.slice(0, 1)}». `
      + 'Debe ser el JSON de la cuenta de servicio, en base64 o tal cual.');
  }
  for (const k of ['client_email', 'private_key']) {
    if (!c[k]) throw new Error(`A la cuenta de servicio le falta «${k}».`);
  }
  return c;
}

/** El JWT que Google cambia por un token. Separado para poder probarlo. */
export function armarJwt(cuenta, ahora = Math.floor(Date.now() / 1000)) {
  const cab = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const cuerpo = b64url(JSON.stringify({
    iss: cuenta.client_email,
    scope: AMBITO,
    aud: AUTH,
    iat: ahora,
    exp: ahora + 3600,
  }));
  const firma = createSign('RSA-SHA256').update(`${cab}.${cuerpo}`).end()
    .sign(cuenta.private_key, 'base64url');
  return `${cab}.${cuerpo}.${firma}`;
}

async function token(cuenta) {
  const r = await fetch(AUTH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: armarJwt(cuenta),
    }),
    signal: AbortSignal.timeout(30000),
  });
  const t = await r.text();
  if (!r.ok) {
    throw new Error(`Google no dio token (HTTP ${r.status}): ${t.slice(0, 200)}. `
      + 'Si dice invalid_grant, revisa que la hora del equipo este bien y que la '
      + 'cuenta de servicio no este deshabilitada.');
  }
  return JSON.parse(t).access_token;
}

/** El id del archivo con ese nombre en la carpeta, o null. */
async function buscar(tok, carpeta, nombre) {
  const q = `name='${nombre.replace(/'/g, "\\'")}' and '${carpeta}' in parents and trashed=false`;
  const u = new URL(API);
  u.searchParams.set('q', q);
  u.searchParams.set('fields', 'files(id,name)');
  u.searchParams.set('supportsAllDrives', 'true');
  u.searchParams.set('includeItemsFromAllDrives', 'true');
  const r = await fetch(u, { headers: { Authorization: `Bearer ${tok}` }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`Drive no dejo buscar (HTTP ${r.status}): ${(await r.text()).slice(0, 200)}`);
  const d = await r.json();
  return (d.files && d.files[0] && d.files[0].id) || null;
}

/** Crea o actualiza un archivo. Nunca borra ni duplica. */
async function subir(tok, carpeta, nombre, contenido, tipo) {
  const existe = await buscar(tok, carpeta, nombre);
  const meta = existe ? { name: nombre } : { name: nombre, parents: [carpeta] };
  const limite = '-----' + Math.random().toString(36).slice(2);
  const cuerpo = Buffer.concat([
    Buffer.from(`--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`),
    Buffer.from(JSON.stringify(meta)),
    Buffer.from(`\r\n--${limite}\r\nContent-Type: ${tipo}\r\n\r\n`),
    Buffer.from(contenido),
    Buffer.from(`\r\n--${limite}--\r\n`),
  ]);
  const u = new URL(existe ? `${SUBIR}/${existe}` : SUBIR);
  u.searchParams.set('uploadType', 'multipart');
  u.searchParams.set('supportsAllDrives', 'true');
  u.searchParams.set('fields', 'id,name,webViewLink');
  const r = await fetch(u, {
    method: existe ? 'PATCH' : 'POST',
    headers: { Authorization: `Bearer ${tok}`, 'Content-Type': `multipart/related; boundary=${limite}` },
    body: cuerpo,
    signal: AbortSignal.timeout(120000),
  });
  const t = await r.text();
  if (!r.ok) {
    /* El fallo tipico de una cuenta de servicio contra un Drive personal, y no
       se adivina leyendo el codigo de error: una cuenta de servicio no tiene
       almacenamiento propio, asi que el archivo que crea tiene que vivir en
       una unidad compartida. En una cuenta de Gmail normal no hay unidades
       compartidas, y Google responde esto. Se explica aqui para no perder una
       tarde averiguandolo. */
    if (/storageQuotaExceeded|storage quota/i.test(t)) {
      throw new Error('Google rechazo la subida por cuota de almacenamiento. '
        + 'No es que el Drive de BPM este lleno: una cuenta de servicio no tiene '
        + 'almacenamiento propio y solo puede crear archivos en una UNIDAD COMPARTIDA. '
        + 'Si el Drive de BPM es una cuenta de Gmail normal, no hay unidades compartidas '
        + 'y hay que subir con el usuario de BPM (OAuth con token de refresco) en vez de '
        + 'con una cuenta de servicio.');
    }
    if (/notFound|File not found/i.test(t)) {
      throw new Error(`Drive no encuentra la carpeta ${carpeta}. Comprueba que el id sea el `
        + 'de la carpeta y que este compartida como Editor con el correo de la cuenta de '
        + 'servicio: compartirla con una persona no le da acceso a ella.');
    }
    throw new Error(`Drive rechazo «${nombre}» (HTTP ${r.status}): ${t.slice(0, 300)}`);
  }
  return { ...JSON.parse(t), nuevo: !existe };
}

/** El resumen legible que acompaña al JSON. */
export function resumen(corte) {
  const nf = (n) => Number(n || 0).toLocaleString('es-CO');
  const cop = (n) => '$' + nf(Math.round(Number(n || 0)));
  const mes = (corte.meses || []).slice(-1)[0] || {};
  const l = [];
  l.push(`# Corte del tablero · ${corte.corte || '(sin fecha)'}`);
  l.push('');
  l.push(`Generado por el tablero gerencial. Regla: ${corte.regla || '—'}.`);
  l.push('');
  l.push('| | |');
  l.push('|---|---|');
  if (mes.id) l.push(`| Mes | ${mes.id} |`);
  if (mes.cert !== undefined) l.push(`| Certificaciones | ${nf(mes.cert)} |`);
  if (mes.personas !== undefined) l.push(`| Personas | ${nf(mes.personas)} |`);
  if (mes.ingreso !== undefined) l.push(`| Ingreso a precio de lista | ${cop(mes.ingreso)} |`);
  if (corte.cartera && corte.cartera.total !== undefined) l.push(`| Cartera bruta | ${cop(corte.cartera.total)} |`);
  if (corte.empresas) l.push(`| Empresas en el corte | ${nf(corte.empresas.length)} |`);
  l.push('');
  l.push('El archivo `corte-ultimo.json` de esta carpeta es este mismo corte con');
  l.push('todo el detalle. Los `corte-AAAA-MM-DD.json` son el historial: uno por');
  l.push('dia y no se sobre-escriben.');
  l.push('');
  l.push('Las cifras de un mes en curso van a medias y no se comparan contra un');
  l.push('mes cerrado. La cartera es bruta, no la neta de contabilidad.');
  return l.join('\n') + '\n';
}

async function main() {
  const carpeta = process.env.DRIVE_CARPETA;
  if (!carpeta) throw new Error('Falta DRIVE_CARPETA: el id de la carpeta del Drive de BPM.');
  const cuenta = leerCuenta(process.env.GOOGLE_CUENTA_SERVICIO);

  const crudo = await readFile(new URL('../data/corte.json', import.meta.url), 'utf8');
  const corte = JSON.parse(crudo);
  const fecha = String(corte.corte || new Date().toISOString().slice(0, 10)).slice(0, 10);

  console.log(`corte del ${fecha} · cuenta ${cuenta.client_email}`);
  const tok = await token(cuenta);
  console.log('  token obtenido');

  const partes = [
    [`corte-${fecha}.json`, crudo, 'application/json'],
    ['corte-ultimo.json', crudo, 'application/json'],
    ['LEEME-corte.md', resumen(corte), 'text/markdown'],
  ];
  for (const [nombre, contenido, tipo] of partes) {
    const r = await subir(tok, carpeta, nombre, contenido, tipo);
    console.log(`  ${r.nuevo ? 'creado  ' : 'al dia  '} ${nombre}`);
  }
  console.log('\nlisto');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error('\n' + String(e.message || e) + '\n'); process.exit(1); });
}
