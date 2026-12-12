/* Pruebas de qué cuenta de la plataforma de trámites es una persona.

   BPM lo marcó el 26 de noviembre: el tablero decía «14 ingenieros activos» y
   entre ellos había cuentas que no son personas. Son dos problemas distintos
   y las pruebas los separan.

   El primero es de lenguaje y es el más grave: la plataforma informa que una
   cuenta EXISTE, no que esté habilitada. Llamarlos «activos» afirma algo que
   el dato no sostiene.

   El segundo es que algunas cuentas no parecen personas. Aquí lo importante
   es lo que NO se hace: no se excluyen. Excluir a alguien del reparto de
   carga por su nombre sería decidir por la Dirección quién trabaja. */
import { revisar, resumir, EXCLUIDAS, REGLA } from '../scripts/cuentas-de-ingeniero.mjs';
import { citasDelPeriodo, armarTramites } from '../scripts/mapeo-extra.mjs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  console.log((bien ? '  ok   ' : '  FALLA ') + q);
  if (!bien) { console.log('    esperado: ' + JSON.stringify(b)); console.log('    obtenido: ' + JSON.stringify(a)); fallos++; }
};

const sinNada = (nombre) => ({ ingeniero_id: nombre, nombre, solicitudes_abiertas: 0, citas_periodo: 0 });
const conCarga = (nombre, n) => ({ ingeniero_id: nombre, nombre, solicitudes_abiertas: n, citas_periodo: 0 });

console.log('\nLas dos cuentas que senalo BPM');

cierto(revisar(sinNada('BPM BARRANQUILLA')).a_revisar,
  '«BPM BARRANQUILLA» se marca para revisar');
cierto(revisar(sinNada('Eva Llerena Aguilar  2026')).a_revisar,
  'y «Eva Llerena Aguilar 2026», por el año en el nombre');

console.log('\nY ninguna persona de verdad');

for (const n of ['Luisa Garcia', 'Jannis Quijano', 'Anny Hieraldyn Guapacha Castro',
                 'María Isabel  López Huertas ', 'Maria Fernanda  Díaz pardo']) {
  cierto(!revisar(sinNada(n)).a_revisar, `«${n}» no se marca`);
}

console.log('\nTener trabajo pesa mas que el nombre');

cierto(!revisar(conCarga('BPM BARRANQUILLA', 7)).a_revisar,
  'una cuenta con trámites a su nombre NO se marca, se llame como se llame: '
  + 'alguien está trabajando ahí');
cierto(revisar(sinNada('SEDE MEDELLIN')).a_revisar,
  'pero sin un solo trámite ni cita, y con el nombre de una sede, sí');
cierto(!revisar({ ingeniero_id: 'x', nombre: 'OFICINA CALI', solicitudes_abiertas: 0, citas_periodo: 4 }).a_revisar,
  'y las visitas en sitio también cuentan como actividad: cero trámites no es cero trabajo');

console.log('\nMarcar no es excluir');

const det = [sinNada('BPM BARRANQUILLA'), sinNada('Eva Llerena Aguilar  2026'),
             conCarga('Luisa Garcia', 16), sinNada('Mariana Lopez')];
const r = resumir(det);
iguales(r.cuentas, 4, 'se cuentan todas las cuentas');
iguales(r.a_revisar, 2, 'dos para revisar');
iguales(r.excluidas_por_bpm, 0, 'y ninguna excluida, porque BPM no ha contestado');
cierto(r.cuentas_a_revisar.every((c) => c.por_que.length),
  'cada una dice por qué se marcó, para que la decisión no sea a ciegas');
iguales(EXCLUIDAS.length, 0,
  'la lista de excluidas está vacía: se llena cuando BPM diga cuáles, no antes');

console.log('\nLo que el tablero no puede afirmar, lo dice');

cierto(/no informa si un usuario está habilitado/i.test(r.nota_activos),
  'se declara que la plataforma no dice quién está habilitado');
cierto(/CUENTAS, no ingenieros activos/i.test(r.nota_activos),
  'y que por eso se cuentan cuentas y no ingenieros activos');
cierto(REGLA === 'cuentas-ingeniero-v1', 'el módulo declara su regla');


console.log('\n-- que significa una etapa con duracion cero --');
{
  /* La prueba que faltaba el 7 de diciembre, y que nos habria ahorrado un
     error delante del cliente. El tablero marcaba estas etapas como «no
     registra duracion», y de ahi salio escrito en un documento que la
     plataforma «no guarda las fechas de inicio y cierre». Es falso: al 8 de
     diciembre hay 598 etapas completadas en produccion y las 598 tienen las
     dos fechas. Lo que vale cero es el tiempo transcurrido. */
  const t = (detalle) => armarTramites({ tr_tiempos: { regla: 'x', generado_en: 'y',
    datos: { periodo: '2026-12', etapas_medidas: detalle.length, detalle } } }).etapas;

  const r = t([
    { nombre: 'Radicacion',   dias_mediana: 0,  dias_promedio: 0, dias_max: 0,  completadas: 40 },
    { nombre: 'Estudio',      dias_mediana: 12, dias_promedio: 15, dias_max: 60, completadas: 30 },
    { nombre: 'Correcciones', dias_mediana: 0,  dias_promedio: 9,  dias_max: 90, completadas: 20 },
  ]);
  iguales(r.detalle[0].duracion_cero, true, 'todas el mismo dia: duracion cero');
  iguales(r.detalle[1].duracion_cero, false, 'una etapa que dura doce dias no es eso');
  iguales(r.detalle[2].mayoria_instantanea, true,
    'mediana cero con maximos de meses: la mayoria se cerro el mismo dia');
  iguales(r.etapas_con_duracion_cero, 1, 'se cuentan las de duracion cero');
  iguales(r.etapas_con_duracion_real, 1, 'y las que de verdad miden tiempo');

  /* Lo que la etiqueta NO puede volver a decir. El nombre viejo era
     «no_registra» y de ahi vino el error: una etapa de duracion cero tiene
     sus dos fechas, lo que no tiene es tiempo entre ellas. */
  cierto(!('no_registra' in r.detalle[0]),
    'la etiqueta «no_registra» no vuelve: confundia fecha ausente con duracion cero');
}

console.log('\n-- 7.13 · cuantas citas se cumplieron --');
{
  /* El tablero declaraba este indicador como no medible porque «la plataforma
     registra citas, pero no distingue agendado de cumplido». Era falso: el
     estado de una cita es un enum de cinco valores y el endpoint ya lo leia.
     Lo que hacia era publicar solo el total, y con el total no se puede decir
     cuantas se cumplieron. */
  const porIng = (c) => ({ citas: c });
  const agregado = { citas: { total: 8, completadas: 3, canceladas: 1, programadas: 2,
                              confirmadas: 1, en_progreso: 1, resueltas: 4, pendientes: 4,
                              cumplimiento: 0.75 } };
  iguales(citasDelPeriodo(agregado).cumplimiento, 0.75,
    'si el endpoint publica el agregado, se usa tal cual');

  const detalle = { detalle: [
    porIng({ total: 4, completadas: 2, canceladas: 1, programadas: 1, confirmadas: 0, en_progreso: 0 }),
    porIng({ total: 4, completadas: 1, canceladas: 0, programadas: 1, confirmadas: 1, en_progreso: 1 }),
  ] };
  const d = citasDelPeriodo(detalle);
  iguales(d.total, 8, 'y si no, se suma el detalle por ingeniero');
  iguales(d.resueltas, 4, 'resueltas son completadas mas canceladas');
  iguales(d.cumplimiento, 0.75,
    'el cumplimiento sale sobre las resueltas: una cita todavia programada no ha fallado');
  iguales(d.pendientes, 4, 'y las que siguen por delante van aparte, con nombre');
  cierto(d.cumplimiento <= 1,
    'la unidad es fraccion, la misma que usa el resto del API de tramites');

  /* Mientras convivan dos versiones desplegadas de la plataforma, pueden
     llegar las dos unidades. Multiplicar un 100 por cien pinta «10.000 %» en
     la pantalla de la Gerencia, asi que se normaliza a fraccion. */
  iguales(citasDelPeriodo({ citas: { total: 8, completadas: 3, canceladas: 1,
    programadas: 2, confirmadas: 1, en_progreso: 1, resueltas: 4, cumplimiento: 75 } }).cumplimiento,
    0.75, 'un cumplimiento en porcentaje de una version vieja se normaliza a fraccion');
  iguales(citasDelPeriodo({ citas: { total: 2, completadas: 2, canceladas: 0,
    programadas: 0, confirmadas: 0, en_progreso: 0, resueltas: 2, cumplimiento: 100 } }).cumplimiento,
    1, 'y el 100 de la version vieja es 1, no cien veces uno');

  /* El mes real de diciembre: 14 citas, 8 cumplidas, 0 canceladas, 6 por
     delante. Da 1, y eso NO es «se atendieron las catorce». */
  const diciembre = citasDelPeriodo({ citas: { total: 14, completadas: 8, canceladas: 0,
    programadas: 6, confirmadas: 0, en_progreso: 0, resueltas: 8, pendientes: 6, cumplimiento: 1 } });
  iguales(diciembre.cumplimiento, 1, 'ocho de ocho resueltas da 1');
  iguales(diciembre.pendientes, 6, 'con seis por delante que hay que decir');
  cierto(/no dice que se atendieran todas/.test(diciembre.como_se_mide),
    'y la nota avisa justo de esa lectura');

  /* Lo que de verdad protege: mientras la plataforma no este desplegada, NO
     se devuelven ceros. Un cero aqui se leeria como «ninguna se cumplio». */
  const viejo = { detalle: [{ citas_periodo: 9 }, { citas_periodo: 5 }] };
  const v = citasDelPeriodo(viejo);
  cierto(!!v.no_medible, 'sin el estado desplegado se declara no medible, no cero');
  iguales(v.total, 14, 'pero el total que si llega se informa igual');
  cierto(/enum de cinco valores/.test(v.no_medible),
    'y se dice que el dato existe y lo que falta es desplegar, no que no exista');
  cierto(v.cumplimiento === undefined, 'sobre todo: no inventa un porcentaje');

  const futuras = citasDelPeriodo({ detalle: [
    porIng({ total: 3, completadas: 0, canceladas: 0, programadas: 2, confirmadas: 1, en_progreso: 0 })] });
  iguales(futuras.cumplimiento, null,
    'con todas las citas por delante no hay cumplimiento que medir: sin dato');
  iguales(citasDelPeriodo({ detalle: [
    porIng({ total: 2, completadas: 0, canceladas: 2, programadas: 0, confirmadas: 0, en_progreso: 0 })] }).cumplimiento, 0,
    'y dos canceladas si son un cero de verdad');
  iguales(citasDelPeriodo(null), null, 'sin carga, nada');
  cierto(/RESUELTAS/.test(citasDelPeriodo(agregado).como_se_mide),
    'la regla viaja con la cifra, como todo lo demas del tablero');
}

console.log(fallos ? `\n${fallos} fallos\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
