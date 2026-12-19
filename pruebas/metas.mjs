/* Pruebas del evaluador de metas.

   Lo que se prueba aquí tiene dos partes y la primera importa más que la
   segunda. La primera es que cada meta de este tablero siga siendo la que
   aprobó BPM el 28 de noviembre, leída del propio anexo: si alguien cambia un
   umbral en el código, o BPM cambia el anexo, esta prueba falla. Un semáforo
   que no coincide con el que firmó el cliente es peor que no tener semáforo,
   porque se ve igual de verde.

   La segunda son los bordes. Un semáforo se equivoca justo en el número de
   corte —si la meta es «≤ 20 %», un 20 exacto tiene que ser verde— y en el
   dato que falta, que es el caso peligroso: una meta sin dato NO puede contar
   como cumplida. Si desaparece de la lista, se da por buena.

   Y tres definiciones que ya se leyeron mal una vez, con su prueba cada una:
   la carga de ingenieros se mide por el máximo y no por la mediana, la cartera
   vencida es todo lo de más de 30 días y no solo lo de más de 90, y la
   reposición usa el mes cerrado y no el mes en curso. */
import {
  METAS, NO_MEDIBLES, MEDIDOS_SIN_META, SOLO_ALERTA, evaluar, semaforo, diasDelMes, mesTipico, mediana, cobertura39,
} from '../scripts/metas.mjs';
import { adjuntarMetas } from '../scripts/alertas.mjs';
import { despojarParaEquipo } from '../scripts/vista.mjs';
import { fichaDelCorte } from '../api/chat.mjs';
import { HERRAMIENTAS } from '../api/mcp.mjs';
import { readFileSync } from 'node:fs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  console.log((bien ? '  ok   ' : '  FALLA ') + q);
  if (!bien) { console.log('    esperado: ' + JSON.stringify(b)); console.log('    obtenido: ' + JSON.stringify(a)); fallos++; }
};

const anexos = JSON.parse(readFileSync(new URL('../data/anexos-bpm.json', import.meta.url)));
const fila = (corte, clave) => evaluar(corte).filas.find((x) => x.clave === clave);

console.log('\nCada meta del tablero es la que aprobó BPM, leída del anexo');

const delAnexo = new Map(anexos.metas.map((m) => [m.indicador || m.nombre, m]));
for (const m of METAS) {
  const f = delAnexo.get(m.indicador);
  cierto(!!f, `«${m.indicador.slice(0, 44)}» está en el anexo`);
  if (!f) continue;
  iguales(String(f.semaforo).trim(), m.semaforo_bpm, '   y su semáforo es el que firmó BPM');
  iguales(String(f.meta).trim(), m.meta, '   y su meta también');
}

console.log('\nNinguna meta aprobada se queda sin evaluar ni sin declarar');

const cubiertas = new Set([...METAS.map((m) => m.indicador), ...SOLO_ALERTA.map((m) => m.indicador)]);
const declaradas = [/por l[íi]nea/i, /margen/i, /utilidad/i, /rentabilidad/i, /lead/i,
  /conversi[óo]n/i, /producci[óo]n de ingenieros/i, /recompra de empresas/i, /valor de la recompra/i];
const sueltas = anexos.metas
  .map((m) => m.indicador || m.nombre)
  .filter((nombre) => !cubiertas.has(nombre) && !declaradas.some((re) => re.test(nombre)));
iguales(sueltas, [], 'todas las metas del anexo se evalúan o se declaran no medibles');

console.log('\nEl semáforo, justo en el número de corte');

const alto = { mejor: 'alto', verde: 63, amarillo: 55 };
iguales(semaforo(alto, 63), 'verde', 'el 63 exacto de «≥ 63» es verde');
iguales(semaforo(alto, 62.99), 'amarillo', 'y un pelo por debajo ya es amarillo');
iguales(semaforo(alto, 55), 'amarillo', 'el 55 exacto de «55–62» es amarillo');
iguales(semaforo(alto, 54.99), 'rojo', 'y un pelo por debajo, rojo');

const bajo = { mejor: 'bajo', verde: 20, amarillo: 30 };
iguales(semaforo(bajo, 20), 'verde', 'el 20 exacto de «≤ 20 %» es verde');
iguales(semaforo(bajo, 20.01), 'amarillo', 'y un pelo por encima, amarillo');
iguales(semaforo(bajo, 30), 'amarillo', 'el 30 exacto de «21–30» es amarillo');
iguales(semaforo(bajo, 30.01), 'rojo', 'y un pelo por encima, rojo');

const cero = { mejor: 'bajo', verde: 0, amarillo: 20 };
iguales(semaforo(cero, 0), 'verde', 'una meta de cero solo está verde en cero');
iguales(semaforo(cero, 1), 'amarillo', 'una sola ya es amarillo');

console.log('\nUn dato que falta no cuenta como cumplido');

const conUmbral = { mejor: 'alto', verde: 1, amarillo: 0.8 };
for (const v of [null, undefined, NaN, '', 'ocho']) {
  iguales(semaforo(conUmbral, v), 'sin dato', `«${String(v)}» no es un valor y se dice`);
}
iguales(semaforo(conUmbral, 0), 'rojo', 'pero un cero sí es un dato, y aquí es rojo');
iguales(semaforo(conUmbral, '0'), 'rojo', 'y un cero escrito también');
iguales(semaforo(conUmbral, '   '), 'sin dato', 'en cambio unos espacios no son un cero');
iguales(semaforo({ mejor: 'bajo', verde: 0, amarillo: 20 }, ''),
  'sin dato', 'y una celda vacía contra una meta de cero no es un cumplimiento');

const vacio = evaluar({});
iguales(vacio.resumen.sin_dato, METAS.length, 'un corte vacío deja todas las metas sin dato');
iguales(vacio.resumen.verde, 0, 'y ninguna en verde');
iguales(vacio.resumen.rojo, 0, 'ni en rojo');
iguales(vacio.bajo_la_meta.length, 0, 'y nada bajo la meta, porque nada se midió');
iguales(evaluar(null).resumen.medidas, 0, 'ni siquiera con null revienta');

console.log('\nLa carga de ingenieros se mide por el máximo, no por la mediana');

const ing = fila({ tramites: { ingenieros: { carga_mediana: 3, detalle: [
  { nombre: 'Luisa', solicitudes_abiertas: 16 },
  { nombre: 'Jannis', solicitudes_abiertas: 14 },
  { nombre: 'Otro', solicitudes_abiertas: 1 },
] } } }, 'carga_ingeniero');
iguales(ing.valor, 16, 'el indicador es el máximo (16), no la mediana (3)');
iguales(ing.semaforo, 'rojo', 'con un ingeniero en 16, el indicador no puede estar verde');
cierto(/Luisa/.test(ing.nota), 'y la nota dice quién es el más cargado');
cierto(/3/.test(ing.nota), 'sin esconder la mediana, que también se informa');

console.log('\nCartera vencida es todo lo de más de 30 días');

const car = fila({ cartera: {
  por_antiguedad: { 'hasta 30': 1000, '31 a 60': 100, '61 a 90': 50, 'mas de 90': 50 },
  facturado_por_mes: { '2026-12': { facturado: 7 }, '2026-11': { facturado: 1000 },
    '2026-10': { facturado: 1000 }, '2026-09': { facturado: 1000 } },
} }, 'cartera_vencida');
iguales(car.valor, 20, '200 vencidos sobre un mes típico de 1.000 son 20 %, no 5 %');
iguales(car.semaforo, 'verde', 'y el 20 justo es verde');
cierto(/vencimiento/.test(car.nota), 'la nota avisa de que la antigüedad se mide desde la factura');

console.log('\nLa reposición usa el mes cerrado, no el mes en curso');

const rep = fila({
  meses: [{ id: '2026-12', cert: 191 }, { id: '2026-11', cert: 1980, cerrado: true }],
  venc: { total: 1123 },
}, 'reposicion');
iguales(rep.valor, 1.76, 'con noviembre cerrado da 1,76; con diciembre a medias daría 0,17');
iguales(rep.semaforo, 'verde', 'y eso está sobre la meta de 1,0');

const dia = fila({ meses: [{ id: '2026-11', cert: 1980, cerrado: true }] }, 'certificaciones_dia');
iguales(dia.valor, 66, '1.980 certificaciones en los 30 días de noviembre son 66 por día');
iguales(diasDelMes('2026-11'), 30, 'noviembre tiene 30 días');
iguales(diasDelMes('2026-02'), 28, 'febrero de un año normal, 28');
iguales(diasDelMes('2024-02'), 29, 'y de un bisiesto, 29');
iguales(diasDelMes('2026-12'), 31, 'diciembre, 31');
iguales(diasDelMes('nada'), null, 'y lo que no es un mes no devuelve un número');

console.log('\nCencosud pide dos cosas y hay que cumplir las dos');

const cen = (sinUmbral) => fila({ cencosud: {
  total: { meses: ['2026-11'] },
  por_mes: { '2026-11': { certificaciones: 100 + sinUmbral, permanencia_medida: 100,
    cumplen_permanencia: 99, permanencia_sin_umbral: sinUmbral } },
} }, 'cencosud_permanencia');

iguales(cen(0).valor, 99, 'medido todo y cumpliendo 99 de 100');
iguales(cen(0).semaforo, 'verde', 'eso sí es verde');
iguales(cen(40).valor, 99, 'el porcentaje sigue siendo sobre lo medido');
iguales(cen(40).semaforo, 'amarillo', 'pero con 40 sin medir no puede estar verde');
cierto(/OTC/.test(cen(40).nota), 'y la nota dice qué falta y por qué');

const rojo = fila({ cencosud: { total: { meses: ['2026-11'] }, por_mes: { '2026-11': {
  certificaciones: 150, permanencia_medida: 100, cumplen_permanencia: 50, permanencia_sin_umbral: 50,
} } } }, 'cencosud_permanencia');
iguales(rojo.semaforo, 'rojo', 'y el ajuste nunca mejora un rojo');

console.log('\nEl resumen cuadra con las filas');

const r = evaluar({ salud: { total: 63, comp: [{ n: 'Calidad del dato', v: 68 }] } });
const R = r.resumen;
iguales(R.verde + R.amarillo + R.rojo + R.sin_dato, r.filas.length,
  'cada fila está en exactamente un color');
iguales(R.medidas, R.verde + R.amarillo + R.rojo, 'medidas es la suma de los tres colores');
iguales(r.bajo_la_meta.length, R.amarillo + R.rojo, 'bajo la meta es amarillo más rojo');

console.log('\nLo que no se puede medir se declara con su motivo');

cierto(NO_MEDIBLES.length > 0, 'hay metas declaradas como no medibles');
for (const x of NO_MEDIBLES) {
  cierto(!!x.indicador && x.por_que && x.por_que.length > 20,
    `«${String(x.indicador).slice(0, 40)}» explica por qué no se puede medir`);
}
for (const x of SOLO_ALERTA) cierto(!!x.regla, `«${x.indicador}» dice cuál es su regla`);

console.log('\nLos auxiliares');

iguales(mediana([1, 2, 3]), 2, 'la mediana de tres');
iguales(mediana([1, 2, 3, 4]), 2.5, 'y de cuatro, el promedio de los dos del medio');
iguales(mediana([]), null, 'de nada, nada');
iguales(mediana(['a', NaN]), null, 'y lo que no es número no cuenta');
iguales(mesTipico({ facturado_por_mes: {
  '2026-12': { facturado: 1 }, '2026-11': { facturado: 100 },
  '2026-10': { facturado: 200 }, '2026-09': { facturado: 300 },
} }), 200, 'el mes típico salta el más reciente, que va a medias');
iguales(mesTipico({}), null, 'sin facturación no hay mes típico');
iguales(mesTipico(null), null, 'ni con null');

console.log('\nCada meta tiene lo que necesita para mostrarse');

for (const m of METAS) {
  const bien = !!m.clave && !!m.indicador && typeof m.leer === 'function'
    && (m.mejor === 'alto' || m.mejor === 'bajo')
    && Number.isFinite(m.verde) && Number.isFinite(m.amarillo)
    && (m.mejor === 'alto' ? m.verde > m.amarillo : m.verde < m.amarillo);
  cierto(bien, `«${m.clave}» está completa y con los umbrales en el sentido correcto`);
}
iguales(new Set(METAS.map((m) => m.clave)).size, METAS.length, 'y no hay claves repetidas');

console.log('\nLa vista de Equipo no recibe las metas de dinero');

const conTodo = {
  meses: [{ id: '2026-11', cert: 1980, cerrado: true, activas: 55, nuevas: 5, canal: { emp: 1283 } }],
  venc: { total: 1123 },
  salud: { total: 63, comp: [{ n: 'Calidad del dato', v: 68 }] },
  cartera: {
    total: 100, por_antiguedad: { 'hasta 30': 60, '31 a 60': 20, '61 a 90': 10, 'mas de 90': 10 },
    detalle: [{ nombre: 'MALL PLAZA', saldo: 50 }],
    facturado_por_mes: { '2026-12': { facturado: 7 }, '2026-11': { facturado: 1000 },
      '2026-10': { facturado: 1000 }, '2026-09': { facturado: 1000 } },
  },
};
adjuntarMetas(conTodo);
const equipo = despojarParaEquipo(conTodo);

iguales(conTodo.metas.filas.length, METAS.length, 'Gerencia ve todas las metas');
cierto(equipo.metas.filas.length < conTodo.metas.filas.length, 'y Equipo ve menos');
for (const clave of ['ventas_mes', 'cartera_vencida', 'mas_90', 'concentracion_cartera']) {
  cierto(!equipo.metas.filas.some((f) => f.clave === clave),
    `«${clave}» es de dinero y no llega a Equipo`);
  cierto(conTodo.metas.filas.some((f) => f.clave === clave),
    `   pero sí está en la vista de Gerencia`);
}
cierto(equipo.metas.filas.some((f) => f.clave === 'certificaciones_dia'),
  'las metas de operación sí llegan a Equipo');

const E = equipo.metas.resumen;
iguales(E.verde + E.amarillo + E.rojo + E.sin_dato, equipo.metas.filas.length,
  'el resumen de Equipo suma las filas que de verdad le llegan');
iguales(E.con_semaforo, equipo.metas.filas.length, 'y no anuncia más metas de las que muestra');
iguales(E.no_medibles, equipo.metas.no_medibles.length,
  'y el conteo de no medibles cuadra con la lista que recibe');

cierto(!/\$|75\.000\.000/.test(JSON.stringify(equipo.metas)),
  'no queda ninguna cifra en pesos en las metas de Equipo');
cierto(!(equipo.alertas || []).some((a) => a.ir === 'metas'),
  'y el resumen de metas, que puede nombrar la meta de ventas, no viaja a Equipo');
cierto((conTodo.alertas || []).some((a) => a.ir === 'metas'),
  'aunque sí está en el de Gerencia');

console.log('\nLas metas llegan al chat y al MCP, no se quedan en el JSON');

const ficha = fichaDelCorte(conTodo);
cierto(/^## Metas/m.test(ficha), 'la ficha del chat trae una sección «Metas»');
cierto(/aprobó BPM el 28 de noviembre/.test(ficha), 'y dice de dónde salen las metas');
cierto(/NO se pueden medir/.test(ficha), 'y nombra las que no se pueden medir');
cierto(/M[ÁA]XIMO, no por la mediana/.test(ficha),
  'y avisa de que la carga de ingenieros es el máximo, que es el error fácil');

const mcpCorte = String(HERRAMIENTAS.corte_del_mes.correr(conTodo));
cierto(/## Metas/.test(mcpCorte),
  'y la herramienta corte_del_mes del MCP las entrega, sin herramienta nueva');

console.log('\n7.22 · los 39 indicadores: se copian de la cotización, no se reinterpretan');

const lista39 = JSON.parse(readFileSync(new URL('../data/indicadores-39.json', import.meta.url)));
const cob = cobertura39(lista39, evaluar(conTodo));

iguales(cob.segun_la_cotizacion,
  { indicadores: 39, cubierto: 19, ya_existe_en_bpm: 6, depende_de_bpm: 8, sin_fuente_hoy: 6 },
  'los recuentos suman exactamente los de la cotización: 39 · 19 · 6 · 8 · 6');
iguales(cob.grupos.length, 7, 'los siete grupos');
iguales(cob.grupos.reduce((a, g) => a + g.total, 0), 39, 'y sus totales suman 39');
for (const g of cob.grupos) {
  iguales(g.cubierto + g.ya_existe_en_bpm + g.depende_de_bpm + g.sin_fuente, g.total,
    `«${g.grupo}»: sus cuatro estados suman su total`);
}

console.log('\nLo que el tablero publica se cuenta aparte de lo que dice la cotización');

cierto(cob.el_tablero_publica_hoy.con_numero_y_semaforo > 0,
  'se dice cuántos indicadores publica el tablero con número y semáforo');
cierto(cob.el_tablero_publica_hoy.declarados_no_medibles > 0,
  'y cuántos salen declarados como no medibles');

console.log('\nY NO se inventa la correspondencia uno a uno');

iguales(cob.correspondencia_uno_a_uno.disponible, false,
  'no se afirma cuál de los 39 es cada indicador del tablero');
cierto(/no los enumera/.test(cob.correspondencia_uno_a_uno.por_que_no),
  'y se dice por qué: la cotización los resume por grupo pero no los nombra');
cierto(!cob.grupos.some((g) => 'el_tablero_mide_hoy' in g),
  'ningún grupo trae un recuento propio del tablero: repartirlos a ojo daba siete medidos en un grupo de cinco');

cierto(!!cobertura39(null, null).no_medible, 'sin el archivo de los 39 se dice, no se inventa');

console.log('\n5.37 · «falta un dato de la Gerencia» de un dato que ya entrego');

/* BPM entrego el mapa de servicio a linea el 28 de noviembre y el tablero
   siguio semanas declarando «Ventas por linea de negocio» como no medible
   «porque falta un dato de la Gerencia». El reparto si salia: en 2026-11,
   $103,5 M repartidos de $112,9 M facturados y nada sin clasificar.

   Lo que amarran estas pruebas: la cifra se publica, el motivo deja de culpar
   a la Gerencia, no lleva semaforo (la meta si esta por definir), y al Equipo
   no le llega, porque son pesos. */
{
  cierto(!NO_MEDIBLES.some((x) => /ventas por l[íi]nea/i.test(x.indicador || '')),
         'ventas por línea ya NO está entre las no medibles');
  cierto(!JSON.stringify(MEDIDOS_SIN_META).includes('Falta un dato de la Gerencia'),
         'y en ninguna parte se le vuelve a echar la culpa del dato a la Gerencia');
  cierto(MEDIDOS_SIN_META.some((x) => /ventas por l[íi]nea/i.test(x.indicador || '')),
         'está entre las medidas sin meta, que es otra cosa');

  const conLineas = {
    conciliacion: { lineas: {
      regla: 'lineas-v1', periodo: '2026-11',
      lineas: [
        { linea: 'Capacitación virtual', valor: 33315800, bruto: 35799300, notas_credito: 2483500 },
        { linea: 'Trámites INVIMA', valor: 6909360 },
      ],
      total: 112911183.54, repartido: 103482843.54,
      sin_clasificar: { valor: 0, detalle: [] },
      sin_nombre_del_servicio: { valor: 0, detalle: [] },
    } },
  };
  const e = evaluar(conLineas);
  const v = (e.medidos_sin_meta || [])[0];
  cierto(!!v && !!v.valor, 'con el reparto publicado, evaluar() trae la cifra');
  iguales(v.valor.periodo, '2026-11', 'y dice de qué periodo es');
  iguales(v.valor.lineas[0].valor, 33315800, 'la línea con nota crédito viaja NETA');
  iguales(v.valor.lineas[0].bruto, 35799300, 'y el bruto se conserva al lado');
  cierto(!('semaforo' in v), 'no lleva semáforo: la meta sigue por definir');
  iguales(e.resumen.medidos_sin_meta, MEDIDOS_SIN_META.length, 'el resumen la cuenta aparte');

  /* Sin reparto no se inventa: se dice que falta el reparto, no el dato de BPM. */
  const sinLineas = (evaluar({}).medidos_sin_meta || [])[0];
  iguales(sinLineas.valor, null, 'sin reparto publicado, la cifra es null y no un cero');

  const ficha = fichaDelCorte({ ...conLineas, corte: '2026-12-19', mes: '2026-12',
    regla: 'r', origen: 'publicado', meses: [], metas: e });
  cierto(ficha.includes('Medidos, pero todavía sin meta aprobada'),
         'la pantalla tiene su propia sección, separada de las no medibles');
  cierto(/Capacitación virtual \$33\.315\.800/.test(ficha), 'y sale la cifra por línea');
  cierto(ficha.includes('NO se dice que falta un dato de la Gerencia'),
         'con la instrucción explícita de no repetir el reproche');

  /* Son pesos: al Equipo no llegan. Esto ya lo atrapo la suite una vez. */
  const equipo = despojarParaEquipo(JSON.parse(JSON.stringify({ metas: e })));
  iguales(equipo.metas.medidos_sin_meta, [], 'al Equipo no le llega ni un peso de esto');
  iguales(equipo.metas.resumen.medidos_sin_meta, 0, 'y el recuento de su vista también queda en cero');
  cierto(!JSON.stringify(equipo).includes('33315800'),
         'la cifra no se cuela por ningún otro campo de la vista de Equipo');
}

console.log(fallos ? `\n${fallos} fallos\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
