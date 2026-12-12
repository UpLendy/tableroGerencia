/* Pruebas de /api/bloquear — el botón del 7.1.
 *
 * No llaman a la plataforma: comprueban las tres puertas que hay ANTES de
 * llamarla, que es donde se decide si alguien puede cortarle el curso a una
 * empresa. Lo que pasa al otro lado lo verifica el despliegue.
 */
import handler from '../api/bloquear.mjs';
import { firmar, COOKIE } from '../scripts/sesion.mjs';

let fallos = 0;
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  console.log((bien ? '  ok   ' : '  FALLA ') + q);
  if (!bien) { console.log('    esperado: ' + JSON.stringify(b)); console.log('    obtenido: ' + JSON.stringify(a)); fallos++; }
};
const cierto = (v, q) => iguales(!!v, true, q);

/* Un res de mentira que solo recuerda qué le dijeron. */
const fakeRes = () => {
  const r = { codigo: null, cuerpo: null };
  r.status = (c) => { r.codigo = c; return r; };
  r.json = (x) => { r.cuerpo = x; return r; };
  return r;
};

const conRol = (rol, cuerpo = {}, metodo = 'POST') => ({
  method: metodo,
  headers: rol ? { cookie: `${COOKIE}=${firmar(rol)}` } : {},
  body: cuerpo,
});

const SECRETO_ANTES = process.env.SESION_SECRETO;
const TOKEN_ANTES = process.env.BLOQUEO_API_TOKEN;
process.env.SESION_SECRETO = 'secreto-de-prueba-que-no-se-usa-en-produccion';

const llamar = async (req) => { const res = fakeRes(); await handler(req, res); return res; };

/* Si la firma no funciona, TODAS las pruebas darían 401 y parecerían pasar las
   que esperan un rechazo. Se comprueba primero, para no probar nada en falso. */
if (!firmar('gerencia')) {
  console.log('  FALLA la firma de sesión no funciona: revisa SESION_SECRETO');
  process.exit(1);
}

console.log('\n-- quién puede apretar el botón --');
{
  process.env.BLOQUEO_API_TOKEN = 'token-de-prueba';

  const sinSesion = await llamar(conRol(null));
  iguales(sinSesion.codigo, 401, 'sin sesión, 401');

  const equipo = await llamar(conRol('equipo'));
  iguales(equipo.codigo, 403, 'la vista de Equipo NO puede bloquear');

  /* La que importa: «desarrollo» ve el tablero entero para poder arreglarlo,
     y aun así no puede bloquear. veTodo() lo dejaría pasar; aquí no. */
  const desarrollo = await llamar(conRol('desarrollo'));
  iguales(desarrollo.codigo, 403, 'y el rol de desarrollo tampoco, aunque lo vea todo');
  cierto(/solo la gerencia/i.test(desarrollo.cuerpo.error), 'y se dice por qué');
}

console.log('\n-- sin token configurado no se finge que funciona --');
{
  delete process.env.BLOQUEO_API_TOKEN;
  const r = await llamar(conRol('gerencia', { nit: '900725437', bloquear: true, motivo: 'x', actor: 'y' }));
  iguales(r.codigo, 500, 'falta BLOQUEO_API_TOKEN: 500 y se nombra la variable');
  cierto(/BLOQUEO_API_TOKEN/.test(r.cuerpo.error), 'con el nombre de la variable en el mensaje');
  process.env.BLOQUEO_API_TOKEN = 'token-de-prueba';
}

console.log('\n-- la traducción de NIT se hace ANTES de llamar a nadie --');
{
  /* Sin directorio sembrado y sin empresas del corte, no hay a quién traducir.
     Tiene que negarse, no inventar un código. */
  const r = await llamar(conRol('gerencia', { nit: '900725437', bloquear: true, motivo: 'mora', actor: 'Mónica' }));
  iguales(r.codigo, 409, 'sin con qué traducir, 409 y no se llama a la plataforma');
  cierto(typeof r.cuerpo.sin_directorio === 'boolean',
    'y se dice si el directorio está sembrado (lo de si sirve se prueba aparte)');

  const empresas = [{ codigo: 'ABC123', nombre: 'Tiendas Guayacán', nit: '900725437-1' }];
  const dupes = [...empresas, { codigo: 'ZZZ999', nombre: 'Repetida', nit: '900725437' }];
  const dup = await llamar(conRol('gerencia', {
    nit: '900725437', bloquear: true, motivo: 'mora', actor: 'Mónica', empresas_del_corte: dupes,
  }));
  iguales(dup.codigo, 409, 'un NIT en dos empresas se niega');
  iguales(dup.cuerpo.candidatas.map((c) => c.codigo), ['ABC123', 'ZZZ999'], 'y nombra las dos');

  const nadie = await llamar(conRol('gerencia', {
    nit: '999999999', bloquear: true, motivo: 'mora', actor: 'Mónica', empresas_del_corte: empresas,
  }));
  iguales(nadie.codigo, 409, 'un NIT que no está en la plataforma se niega');
}

console.log('\n-- motivo y actor son obligatorios, y se exigen aquí también --');
{
  const empresas = [{ codigo: 'ABC123', nombre: 'Tiendas Guayacán', nit: '900725437-1' }];
  const base = { nit: '900725437', empresas_del_corte: empresas };

  const sinMotivo = await llamar(conRol('gerencia', { ...base, bloquear: true, actor: 'Mónica' }));
  iguales(sinMotivo.codigo, 422, 'sin motivo, 422 y no se llama a la plataforma');

  const sinActor = await llamar(conRol('gerencia', { ...base, bloquear: true, motivo: 'mora de 60 días' }));
  iguales(sinActor.codigo, 422, 'sin actor, igual');

  const sinDecir = await llamar(conRol('gerencia', { ...base, motivo: 'mora de 60 días', actor: 'Mónica' }));
  iguales(sinDecir.codigo, 422, 'y sin decir si bloquea o desbloquea, también');
}

console.log('\n-- el NIT se lee de la query cuando es GET --');
{
  const empresas = [{ codigo: 'ABC123', nombre: 'X', nit: '900725437-1' }];
  /* Sin esto, consultar el estado respondia 409 «sin NIT» aunque el NIT
     estuviera en la URL, porque solo se miraba el cuerpo. */
  const r = await llamar({
    method: 'GET',
    headers: { cookie: `${COOKIE}=${firmar('gerencia')}` },
    query: { nit: '999999999' },
  });
  iguales(r.codigo, 409, 'en GET se lee el NIT de la query: llega a traducir y falla ahi, no antes');
  cierto(!/sin NIT|no trae NIT/i.test(r.cuerpo.error), 'y no se queja de que falte el NIT');
}

console.log('\n-- métodos --');
{
  const empresas = [{ codigo: 'ABC123', nombre: 'X', nit: '900725437-1' }];
  const r = await llamar({ ...conRol('gerencia', { nit: '900725437', empresas_del_corte: empresas }), method: 'DELETE' });
  iguales(r.codigo, 405, 'DELETE no existe');
}

if (SECRETO_ANTES === undefined) delete process.env.SESION_SECRETO; else process.env.SESION_SECRETO = SECRETO_ANTES;
if (TOKEN_ANTES === undefined) delete process.env.BLOQUEO_API_TOKEN; else process.env.BLOQUEO_API_TOKEN = TOKEN_ANTES;

console.log(fallos ? `\n${fallos} fallos\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
