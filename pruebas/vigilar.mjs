/* Pruebas del vigilante.

   Este archivo existe por un fallo concreto: el corte estuvo detenido seis
   dias y nadie se entero hasta que el cliente lo vio. Lo que se prueba aqui
   es, sobre todo, lo que NO se detectaba entonces.

   Lo mas importante es la diferencia entre «viejo» y «nunca». Un proceso que
   jamas ha publicado no tiene marca de tiempo que comparar, asi que una
   vigilancia que solo mire la antiguedad lo deja pasar para siempre. Es
   exactamente lo que estaba ocurriendo con Cencosud y con Trello mientras el
   tablero se veia perfectamente sano. */
import { FUENTES, revisar, caidos, redactar, REGLA } from '../scripts/vigilar.mjs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  console.log((bien ? '  ok   ' : '  FALLA ') + q);
  if (!bien) { console.log('    esperado: ' + JSON.stringify(b)); console.log('    obtenido: ' + JSON.stringify(a)); fallos++; }
};

const AHORA = Date.parse('2026-12-02T12:00:00Z');
const haceHoras = (h) => ({ generado_en: new Date(AHORA - h * 36e5).toISOString() });
const todoBien = () => Object.fromEntries(FUENTES.map((f) => [f.clave, haceHoras(2)]));
const de = (r, clave) => r.find((x) => x.clave === clave);

console.log('\nLo que no ha publicado nunca');

const sinCorte = { ...todoBien(), corte: null };
iguales(de(revisar(sinCorte, AHORA), 'corte').estado, 'nunca',
  'un archivo que no existe es «nunca», no «bien»');
cierto(caidos(revisar(sinCorte, AHORA)).length === 1,
  'y se reporta: sin esto, un proceso que jamas corrio pasa desapercibido para siempre');

const sinFecha = { ...todoBien(), trello: { tableros: [] } };
iguales(de(revisar(sinFecha, AHORA), 'trello').estado, 'sin-fecha',
  'un archivo sin generado_en tampoco se da por bueno');
const fechaMala = { ...todoBien(), trello: { generado_en: 'ayer por la tarde' } };
iguales(de(revisar(fechaMala, AHORA), 'trello').estado, 'sin-fecha',
  'ni una fecha que no se puede interpretar');

console.log('\nLos umbrales');

const corte = FUENTES.find((f) => f.clave === 'corte');
iguales(de(revisar({ ...todoBien(), corte: haceHoras(corte.aviso - 1) }, AHORA), 'corte').estado, 'bien',
  'una hora antes del umbral todavia esta bien');
iguales(de(revisar({ ...todoBien(), corte: haceHoras(corte.aviso) }, AHORA), 'corte').estado, 'viejo',
  'justo en el umbral ya es viejo: el limite no es estricto');
iguales(de(revisar({ ...todoBien(), corte: haceHoras(corte.grave) }, AHORA), 'corte').estado, 'grave',
  'y pasado el segundo umbral es grave');
iguales(de(revisar({ ...todoBien(), corte: haceHoras(144) }, AHORA), 'corte').horas, 144,
  'se publican las horas, para poder decir cuanto lleva');

cierto(FUENTES.find((f) => f.clave === 'trello').aviso > corte.aviso,
  'Trello aguanta mas que el corte: corre una vez al dia y no es lo mismo');

console.log('\nUn proceso caido no tumba a los demas');

const soloTrello = { ...todoBien(), trello: haceHoras(200) };
const r1 = revisar(soloTrello, AHORA);
iguales(caidos(r1).map((x) => x.clave), ['trello'], 'solo se reporta el que fallo');
cierto(r1.filter((x) => x.estado === 'bien').length === FUENTES.length - 1,
  'los demas siguen contando como buenos');

console.log('\nEl aviso se escribe para quien no programo esto');

const t = redactar(r1, new Date(AHORA));
cierto(/trello/i.test(t.cuerpo), 'nombra el proceso que fallo');
cierto(/200 horas/.test(t.cuerpo), 'dice cuanto lleva');
cierto(/Corte del tablero/.test(t.cuerpo),
  'y dice tambien lo que SI corrio: si no, se desconfia del tablero entero');
cierto(!t.grave === false, 'a 200 horas el aviso va marcado como grave');
cierto(/URGENTE/.test(t.titulo), 'y el titulo lo lleva delante, que es lo que se ve en una notificacion');

const sano = redactar(revisar(todoBien(), AHORA), new Date(AHORA));
cierto(!/URGENTE/.test(sano.titulo) && /al día/i.test(sano.titulo),
  'con todo en orden el titulo no alarma');
cierto(caidos(revisar(todoBien(), AHORA)).length === 0, 'y no hay nada que reportar');

console.log('\nNinguna fuente apagada por descuido');

cierto(FUENTES.every((f) => f.exigible === true),
  'hoy se vigilan las cinco: apagar una tiene que ser una linea escrita, no un olvido');
cierto(FUENTES.length === 5 && new Set(FUENTES.map((f) => f.clave)).size === 5,
  'y son cinco fuentes distintas, sin claves repetidas');

console.log('\nLa regla');
cierto(REGLA === 'vigilar-v1', 'el modulo declara su regla');

console.log('\n-- el vigilante que no pudo avisar --');
{
  const { alertaDeVigilanteMudo } = await import('../scripts/alertas.mjs');

  const mudo = alertaDeVigilanteMudo({
    revisado_en: '2026-12-05T15:30:00.000Z',
    caidas: ['Lectura de Trello', 'Plataforma de Cencosud'],
    aviso: { enviado: false, motivo: 'falta configurar TRELLO_TOKEN_ESCRITURA' },
  });
  iguales(!!mudo, true, 'si hay fuentes caidas y el aviso no salio, se alerta');
  iguales(mudo.severidad, 'critica', 'y es critica: nadie se entero de que algo estaba caido');
  iguales(/Lectura de Trello/.test(mudo.detalle), true, 'se nombran las fuentes caidas');
  iguales(/TRELLO_TOKEN_ESCRITURA/.test(mudo.detalle), true, 'y el motivo por el que no salio');
  iguales(/canal de respaldo/.test(mudo.detalle), true, 'y se dice que esto ES el respaldo');

  /* Las tres negativas: esta alerta solo existe para el fallo silencioso. */
  iguales(alertaDeVigilanteMudo({ caidas: ['x'], aviso: { enviado: true, url: 'u' } }), null,
    'si el aviso salio, no se alerta');
  iguales(alertaDeVigilanteMudo({ caidas: [], aviso: { enviado: false, motivo: 'nada caido' } }), null,
    'si no habia nada caido, tampoco: no avisar de nada no es un fallo');
  iguales(alertaDeVigilanteMudo(null), null, 'sin constancia no se inventa una alerta');
  iguales(alertaDeVigilanteMudo({ caidas: ['x'] }), null, 'ni sin el campo aviso');

  /* El id lleva la fecha: dos dias seguidos mudos son dos alertas, no una. */
  const otro = alertaDeVigilanteMudo({
    revisado_en: '2026-12-06T15:30:00.000Z', caidas: ['x'], aviso: { enviado: false, motivo: 'y' } });
  iguales(mudo.id !== otro.id, true, 'un dia mudo y el siguiente son dos alertas distintas');
}


/* ---------------------------------------------------------------------------
 * Canal caido frente a canal ausente: no es lo mismo y no se dice igual.
 * ------------------------------------------------------------------------- */
console.log('\n-- el vigilante distingue una averia de una ausencia --');
{
  const { alertaDeVigilanteMudo } = await import('../scripts/alertas.mjs');
  const base = { revisado_en: '2026-12-14T05:47:00Z', caidas: ['Trello', 'Cencosud'] };

  const fallo = alertaDeVigilanteMudo({ ...base,
    aviso: { enviado: false, por_que: 'fallo', motivo: '401 unauthorized' } });
  iguales(fallo.severidad, 'critica', 'un canal configurado que falla es critico');
  cierto(/FALLO/.test(fallo.titulo), 'y el titulo dice que fallo');
  cierto(/401 unauthorized/.test(fallo.detalle), 'con el motivo real dentro');

  const sinCanal = alertaDeVigilanteMudo({ ...base,
    aviso: { enviado: false, por_que: 'sin-canal', motivo: 'no hay canal', falta: ['TRELLO_TOKEN_ESCRITURA'] } });
  iguales(sinCanal.severidad, 'atencion', 'no tener canal no es una averia: no va como critica');
  cierto(/no hay canal automatico/.test(sinCanal.titulo), 'y se dice lo que es');
  cierto(/no es una averia/i.test(sinCanal.detalle), 'sin llamarlo fallo');
  cierto(/TRELLO_TOKEN_ESCRITURA/.test(sinCanal.detalle), 'nombrando que falta');
  cierto(sinCanal.id !== fallo.id, 'y con id distinto, para que no se pisen en Trello');

  cierto(alertaDeVigilanteMudo({ ...base, aviso: { enviado: false, por_que: 'solo-mirar' } }) === null,
    'un ensayo no genera alerta de silencio');
  cierto(alertaDeVigilanteMudo({ ...base, aviso: { enviado: true, url: 'x' } }) === null,
    'si el aviso salio, no hay nada que alertar');
  cierto(alertaDeVigilanteMudo({ revisado_en: 'x', caidas: [], aviso: { enviado: false, por_que: 'no-hacia-falta' } }) === null,
    'y sin fuentes caidas tampoco');
}

console.log(fallos ? `\n${fallos} fallos\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
