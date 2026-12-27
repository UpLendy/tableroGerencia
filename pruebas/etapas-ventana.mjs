/* P99 y N09 · las etapas de los tramites con sus fechas, y los cinco
 * indicadores de ingenieros que hoy no se pueden dar.
 *
 * Las cifras de noviembre y diciembre son las que entrego la plataforma, segun
 * los cortes publicados el 23 de noviembre y el 27 de diciembre de 2026: siete
 * etapas en diciembre, diez en noviembre, y diez distintas entre los dos. */
import { readFileSync } from 'node:fs';
import { llamadasTramites, MESES_DE_ETAPAS } from '../scripts/fuentes.mjs';
import { armarTramites, etapasDeLaVentana } from '../scripts/mapeo-extra.mjs';
import { fichaDelCorte } from '../api/chat.mjs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  cierto(bien, q);
  if (!bien) console.log('    esperado: ' + JSON.stringify(b) + '\n    obtenido: ' + JSON.stringify(a));
};
const e = (etapa_id, nombre, completadas, dias_mediana, dias_promedio, dias_max) =>
  ({ etapa_id, nombre, completadas, dias_mediana, dias_promedio, dias_max });
const mes = (periodo, detalle) => ({ regla: 'r', generado_en: 'x', datos: { periodo, etapas_medidas: detalle.length, detalle } });
const DIC = mes('2026-12', [
  e('rad', 'RADICADO INVIMA', 1, 88, 88, 88), e('ini', 'INICIO DE TRÁMITE PROVEEDOR', 2, 51.6, 51.6, 103.3),
  e('sol', 'SOLICITUD INICIO DE TRÁMITE', 4, 0, 25.8, 103.3), e('ver', 'VERIFICACIÓN DOCUMENTAL', 3, 0, 0, 0),
  e('res', 'TIEMPO DE RESPUESTA RESOLUCIÓN INVMAGIL', 7, 0, 14.7, 52.7),
  e('env', 'ENVÍO INFORME RESOLUCIÓN', 8, 0, 11, 88), e('ela', 'ELABORACIÓN ANTICIPO', 1, 0, 0, 0)]);
const NOV = mes('2026-11', [
  e('rad', 'RADICADO INVIMA', 7, 0, 0, 0), e('ini', 'INICIO DE TRÁMITE PROVEEDOR', 8, 0, 0, 0),
  e('sol', 'SOLICITUD INICIO DE TRÁMITE', 9, 0, 0, 0), e('ver', 'VERIFICACIÓN DOCUMENTAL', 12, 0, 18.8, 106.5),
  e('res', 'TIEMPO DE RESPUESTA RESOLUCIÓN INVMAGIL', 14, 0, 13, 52.7),
  e('env', 'ENVÍO INFORME RESOLUCIÓN', 10, 0, 3.3, 32.9), e('ela', 'ELABORACIÓN ANTICIPO', 9, 0, 17.6, 117.6),
  e('pag', 'PAGO ANTICIPO', 10, 0, 13.5, 124.8), e('for', 'ELABORACIÓN DE FORMULARIOS', 9, 0, 0, 0),
  e('rev', 'REVISIÓN / APROBACIÓN FORMULARIOS', 8, 0, 0, 0)]);

console.log('\n-- se piden varios meses, y el cambio de año no se equivoca --');
const ll = llamadasTramites('2027-02').filter((x) => x.ruta === 'tiempos-etapa');
iguales(ll.map((x) => `${x.params.year}-${x.params.month}`), ['2027-2', '2027-1', '2026-12', '2026-11', '2026-10', '2026-9'],
  `${MESES_DE_ETAPAS} meses seguidos hacia atras`);
iguales(new Set(llamadasTramites('2026-12').map((x) => x.nombre)).size, llamadasTramites('2026-12').length,
  'cada llamada tiene su nombre: con dos iguales, una pisaria a la otra');

console.log('\n-- las diez etapas --');
const v = etapasDeLaVentana({ tr_tiempos: DIC, tr_tiempos_1: NOV });
iguales(v.etapas.length, 10, 'siete en diciembre, pero diez distintas en la ventana');
iguales([v.desde, v.hasta, v.meses_leidos], ['2026-11', '2026-12', 2], 'dice de que meses habla, en orden');
const rad = v.etapas.find((x) => x.etapa_id === 'rad');
iguales([rad.completadas, rad.dias_promedio, rad.dias_max], [8, 11, 88],
  'el promedio se pondera: 1 de 88 dias y 7 de cero son 11, no 44');
iguales(rad.por_mes.map((p) => [p.periodo, p.dias_mediana]), [['2026-11', 0], ['2026-12', 88]],
  'la mediana se da mes a mes, porque la de los dos juntos no se puede calcular');
cierto(!('dias_mediana' in rad), 'y no se publica ninguna mediana de la ventana');
iguales(v.sin_tiempo_transcurrido, 2, 'dos etapas no tuvieron tiempo entre inicio y cierre');
iguales(etapasDeLaVentana({ tr_tiempos: DIC }), null, 'con un solo mes no hay ventana');
iguales(etapasDeLaVentana({ tr_tiempos: DIC, tr_tiempos_1: undefined, tr_tiempos_2: NOV }).meses_leidos, 2,
  'si un mes no responde, se cuentan los que si');

console.log('\n-- lo que lee BPM por el conector --');
const campos = JSON.parse(readFileSync(new URL('../data/campos-que-bpm-pide.json', import.meta.url), 'utf8'));
const base = { corte: '2026-12-27', regla: 'r', meses: [], campos_que_bpm_pide: campos };
const ficha = fichaDelCorte({ ...base, tramites: armarTramites({ tr_tiempos: DIC, tr_tiempos_1: NOV,
  tr_retrabajo: { datos: { periodo: '2026-12', etapas_eliminadas: 0, etapas_iniciadas: 21 } } }) });
cierto(!/NUNCA registran|A VECES|no registra duración/.test(ficha), 'no vuelve a decir que no se registran las fechas');
cierto(/10 etapas distintas con inicio y cierre/.test(ficha), 'dice que son diez');
cierto(/N25\).*identificador res /.test(ficha), 'da el identificador de la etapa mal escrita');
cierto(/NO documentos por corregir/.test(ficha), 'el retrabajo no se presenta como documentos por corregir');
const n09 = campos.campos.filter((x) => /\bN09\b/.test(x.punto_bpm));
iguales(n09.length, 5, 'los cinco de N09 estan en el registro');
cierto(n09.every((x) => x.medido && x.medido.fecha && x.medido.hallazgos.length && x.que_haria_falta && x.donde_vive),
  'cada uno con su medicion, su fecha, donde vive y que haria falta');
cierto(n09.every((x) => ficha.includes(`### ${x.id}`)), 'y los cinco llegan al conector');
cierto(/HOY NO SE PUEDEN DAR \(N09\)/.test(ficha), 'y se dicen tambien donde se pregunta por los ingenieros');
cierto(!/Resultado: sin dato en total/.test(ficha), 'sin un «sin dato en total» donde no habia nada que contar');
const viejo = fichaDelCorte({ ...base, tramites: armarTramites({ tr_tiempos: DIC }) });
cierto(!/LAS ETAPAS CON FECHAS/.test(viejo), 'un corte de un solo mes no presume de ventana');

console.log(fallos ? `\n${fallos} FALLAN\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
