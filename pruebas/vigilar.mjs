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

/* ------------------------------------------------------------------
   EL DIA SALTADO · lo que paso el 17 de diciembre de 2026

   El corte no corrio ese dia. El vigilante lo reviso a las 19:50, midio 24
   horas de antiguedad, lo dio por «bien» —el umbral son 30— y no aviso. Al
   dia siguiente el corte ya habia vuelto a correr, asi que el dia perdido no
   salio en ninguna revision. BPM lo reporto como «el canal de alertas se
   queda mudo cuando falla»; no era el canal: el vigilante no tenia nada que
   avisar porque la regla de horas no podia ver una sola corrida perdida.
   ------------------------------------------------------------------ */
console.log('\n-- una corrida perdida no llega al umbral de horas --');
{
  const base = (cuando) => ({
    cartera: { generado_en: cuando, corte: cuando.slice(0, 10) },
    conciliacion: { generado_en: cuando },
    trello: { generado_en: cuando },
    cencosud: { generado_en: cuando },
  });
  const delCorte = (r) => r.find((x) => x.clave === 'corte');

  /* El caso real, con las cifras que quedaron en data/vigilante.json. */
  const ahora = Date.parse('2026-12-17T19:50:24.901Z');
  const r = revisar({ ...base('2026-12-17T16:12:00.000Z'),
    corte: { generado_en: '2026-12-16T19:50:00.000Z', corte: '2026-12-16' } }, ahora);
  const c = delCorte(r);
  iguales(c.horas, 24, 'el archivo tiene 24 horas, por debajo del umbral de 30');
  iguales(c.estado, 'dia-saltado', 'y aun asi NO se da por bien: falto la corrida del dia');
  iguales(c.dias_de_atraso, 1, 'el dato va un dia atras');
  iguales(c.dia_del_dato_leido, '2026-12-16', 'y se dice de que dia es el dato');
  iguales(caidos(r).length, 1, 'cuenta como caida, asi que se avisa');
  const a = redactar(r, new Date(ahora));
  cierto(/sin correr/.test(a.titulo), 'el titulo dice que hay un proceso sin correr');
  cierto(/falt[o\u00f3] la corrida del d[i\u00ed]a/i.test(a.cuerpo), 'el cuerpo nombra la corrida que falto');
  cierto(/2026-12-16/.test(a.cuerpo), 'y el dia del dato que trae');
  cierto(/NO est.* viejo por horas/.test(a.cuerpo),
    'y explica por que esto no se veia antes');
  cierto(!/a tiempo/.test(a.cuerpo),
    'sin decir que el archivo se escribio a tiempo, que era la frase que se contradecia');

  /* De madrugada el dato de ayer es LO CORRECTO: la corrida de hoy no ha
     pasado todavia. Si esto avisara, el vigilante gritaria todas las noches. */
  const temprano = revisar({ ...base('2026-12-17T03:00:00.000Z'),
    corte: { generado_en: '2026-12-16T19:50:00.000Z', corte: '2026-12-16' } },
  Date.parse('2026-12-17T03:00:00.000Z'));
  iguales(delCorte(temprano).estado, 'bien', 'a las 03:00 UTC el dato de ayer es normal');
  iguales(caidos(temprano).length, 0, 'y no se avisa de madrugada');

  /* Dos dias de atraso no esperan a ninguna hora. */
  const dosDias = revisar({ ...base('2026-12-18T03:00:00.000Z'),
    corte: { generado_en: '2026-12-16T19:50:00.000Z', corte: '2026-12-16' } },
  Date.parse('2026-12-18T03:00:00.000Z'));
  cierto(caidos(dosDias).length >= 1, 'dos dias de atraso se reportan a cualquier hora');

  /* Un dia normal sigue estando bien: esto no puede volverse ruido. */
  const normal = revisar({ ...base('2026-12-18T19:54:00.000Z'),
    corte: { generado_en: '2026-12-18T15:26:00.000Z', corte: '2026-12-18' } },
  Date.parse('2026-12-18T19:54:00.000Z'));
  iguales(delCorte(normal).estado, 'bien', 'con el corte del dia, bien');
  iguales(delCorte(normal).dias_de_atraso, 0, 'y sin atraso');
  iguales(caidos(normal).length, 0, 'ninguna caida en un dia normal');

  /* Una fuente que no declara dia propio no cambia de comportamiento. */
  cierto(delCorte(normal).dia_del_dato === 'corte', 'el corte declara su dia propio');
  const sinDia = normal.find((x) => x.clave === 'trello');
  cierto(sinDia.dias_de_atraso === undefined,
    'una fuente sin dia propio se sigue midiendo solo por horas');
  /* Y las dos fuentes que si lo declaran, lo declaran con holgura. */
  for (const f of FUENTES.filter((x) => x.dia_del_dato)) {
    cierto(Number.isFinite(f.esperada_hasta_utc) && f.esperada_hasta_utc >= 12,
      `«${f.nombre}» da holgura hasta las ${f.esperada_hasta_utc}:00 UTC por los retrasos de Actions`);
  }
}

console.log(fallos ? `\n${fallos} fallos\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
