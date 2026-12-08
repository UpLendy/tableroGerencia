/* Pruebas del aviso ANTES del plazo (punto 5.44).

   Hasta el 7 de diciembre el tablero solo sabía decir lo que YA estaba
   vencido: al 4 de diciembre, 118 tarjetas en los dos tableros, y de ninguna
   avisó nadie el día antes. Una alerta que llega después del plazo no sirve
   para cumplirlo, sirve para explicar por qué no se cumplió.

   Las tres decisiones que estas pruebas amarran:

     · una tarjeta ya vencida NO cuenta como «por vencer». Si contara, la
       cifra crecería cada día que nadie hace nada, que es al revés de lo que
       la alerta quiere lograr.
     · el día del plazo es «hoy», no «mañana»: una tarjeta que vence esta
       tarde falta 0 días.
     · el id de la alerta lleva el DÍA. Con el id mensual, el aviso del lunes
       habría impedido el del martes, que es justo el que llega a tiempo. */
import { resumirTablero, armarTrello, tramoPorVencer, VENTANA_AVISO } from '../scripts/trello.mjs';
import { alertasDeTrello, UMBRALES } from '../scripts/alertas.mjs';
import { despojarParaEquipo } from '../scripts/vista.mjs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  console.log((bien ? '  ok   ' : '  FALLA ') + q);
  if (!bien) { console.log('    esperado: ' + JSON.stringify(b)); console.log('    obtenido: ' + JSON.stringify(a)); fallos++; }
};

/* Mediodía y no medianoche: con el conteo por fecha, la hora del día no debe
   cambiar cuántos días faltan, y una hora cercana al corte lo destaparía. */
const AHORA = Date.parse('2026-12-07T14:00:00Z');
const enDias = (d) => new Date(AHORA + d * 864e5).toISOString();
const haceDias = (d) => new Date(AHORA - d * 864e5).toISOString();

const LISTAS = [
  { id: 'L1', name: 'Ana ( empresas, soporte empresas y cotizaciones )' },
  { id: 'L2', name: 'Pendientes seguimiento invima' },
  { id: 'L3', name: '🗂️ Historial – cerradas y unificadas' },
];
const tarjeta = (id, idList, extra) => ({
  id, name: 'tarea ' + id, idList, due: null, dueComplete: false,
  dateLastActivity: haceDias(1), shortUrl: 'https://trello.com/c/' + id, ...extra,
});

console.log('\n-- los tramos --');
iguales(tramoPorVencer(0), 'hoy', 'el día del plazo es hoy');
iguales(tramoPorVencer(-0), 'hoy', 'cero negativo también');
iguales(tramoPorVencer(1), '1 a 2 días', 'mañana');
iguales(tramoPorVencer(2), '1 a 2 días', 'pasado mañana');
iguales(tramoPorVencer(3), '3 a 7 días', 'tres días ya es el tramo largo');
iguales(tramoPorVencer(7), '3 a 7 días', 'el borde de la ventana');
iguales(VENTANA_AVISO, 7, 'la ventana es de siete días y está declarada');

console.log('\n-- qué entra y qué no --');
{
  const tarjetas = [
    tarjeta('hoy', 'L1', { due: enDias(0.1) }),              // vence esta tarde
    tarjeta('man', 'L1', { due: enDias(0.9) }),              // mañana (8 dic)
    tarjeta('sem', 'L2', { due: enDias(6) }),                // dentro de la ventana
    tarjeta('fue', 'L2', { due: enDias(9) }),                // fuera de la ventana
    tarjeta('ven', 'L2', { due: haceDias(3) }),              // YA vencida
    tarjeta('hec', 'L1', { due: enDias(1), dueComplete: true } ), // hecha
    tarjeta('nof', 'L1', { due: null }),                     // sin fecha
    tarjeta('his', 'L3', { due: enDias(1) }),                // en historial
  ];
  const r = resumirTablero({ id: 'B1', nombre: 'Operación', url: 'u', listas: LISTAS, tarjetas },
                           { ahora: AHORA });

  iguales(r.por_vencer, 3, 'tres por vencer: hoy, mañana y la de la semana');
  iguales(r.vencidas, 1, 'la vencida sigue contando como vencida');
  iguales(r.lista_por_vencer.map((v) => v.nombre), ['tarea hoy', 'tarea man', 'tarea sem'],
          'ordenadas por lo que falta, lo más urgente primero');
  iguales(r.lista_por_vencer.map((v) => v.faltan), [0, 1, 6],
          'los días que faltan, contados por fecha y no por horas');
  iguales(r.lista_por_vencer.map((v) => v.tramo), ['hoy', '1 a 2 días', '3 a 7 días'], 'su tramo');
  cierto(!r.lista_por_vencer.some((v) => v.nombre === 'tarea ven'),
         'una tarjeta YA vencida no cuenta como por vencer');
  cierto(!r.lista_por_vencer.some((v) => v.nombre === 'tarea hec'),
         'una marcada como hecha tampoco');
  cierto(!r.lista_por_vencer.some((v) => v.nombre === 'tarea his'),
         'ni una del historial, aunque tenga fecha');
  iguales(r.lista_por_vencer[0].vence, enDias(0.1).slice(0, 10), 'publica la fecha del plazo');
  cierto(!!r.lista_por_vencer[0].url, 'y el enlace a la tarjeta, para ir a mirarla');

  const col = r.columnas.find((c) => c.id === 'L1');
  iguales(col.por_vencer, 2, 'la columna lleva su propio contador');
}

console.log('\n-- la hora del día no cambia cuántos días faltan --');
{
  /* El mismo plazo, mirado a las 02:00 y a las 23:00 del mismo día, tiene que
     decir lo mismo. Con el conteo por horas decía 4 por la mañana y 3 por la
     noche, y la pantalla mostraba la misma fecha en los dos casos. */
  const plazo = '2026-12-11T12:00:00Z';
  const uno = resumirTablero({ id: 'B', nombre: 'T', url: 'u', listas: LISTAS,
    tarjetas: [tarjeta('x', 'L1', { due: plazo })] },
    { ahora: Date.parse('2026-12-07T02:00:00Z') });
  const otro = resumirTablero({ id: 'B', nombre: 'T', url: 'u', listas: LISTAS,
    tarjetas: [tarjeta('x', 'L1', { due: plazo })] },
    { ahora: Date.parse('2026-12-07T23:00:00Z') });
  iguales(uno.lista_por_vencer[0].faltan, 4, 'del 7 al 11 son cuatro días, mirado de madrugada');
  iguales(otro.lista_por_vencer[0].faltan, 4, 'y cuatro también por la noche');
  iguales(uno.lista_por_vencer[0].vence, '2026-12-11', 'la fecha que se muestra es la del plazo');
}

console.log('\n-- el bloque entero --');
{
  const t1 = resumirTablero({ id: 'B1', nombre: 'Operación', url: 'u', listas: LISTAS,
    tarjetas: [tarjeta('a', 'L1', { due: enDias(0.2) }), tarjeta('b', 'L2', { due: enDias(4.9) })] },
    { ahora: AHORA });
  const t2 = resumirTablero({ id: 'B2', nombre: 'Oficina 2', url: 'u', listas: LISTAS,
    tarjetas: [tarjeta('c', 'L1', { due: enDias(1.9) })] }, { ahora: AHORA });
  const b = armarTrello([t1, t2], { generado_en: '2026-12-07T15:00:00.000Z' });

  iguales(b.resumen.por_vencer, 3, 'suma los dos tableros');
  iguales(b.resumen.por_vencer_pronto, 1, 'y aparte lo que vence hoy o mañana');
  iguales(b.por_vencer.map((v) => v.faltan), [0, 2, 5], 'la lista va mezclada y ordenada por urgencia');
  iguales(b.por_vencer.map((v) => v.tablero), ['Operación', 'Oficina 2', 'Operación'],
          'cada una dice de qué tablero sale');
  iguales(b.tramos_por_vencer, [
    { tramo: 'hoy', tarjetas: 1 },
    { tramo: '1 a 2 días', tarjetas: 1 },
    { tramo: '3 a 7 días', tarjetas: 1 },
  ], 'los tres tramos, con su cuenta');
  iguales(b.ventana_aviso, 7, 'el bloque declara su ventana');
  cierto(!('lista_por_vencer' in b.tableros[0]),
         'la lista no se repite dentro de cada tablero');

  const vacio = armarTrello([resumirTablero(
    { id: 'B3', nombre: 'Vacío', url: 'u', listas: LISTAS, tarjetas: [] }, { ahora: AHORA })],
    { generado_en: '2026-12-07T15:00:00.000Z' });
  iguales(vacio.tramos_por_vencer.map((t) => t.tarjetas), [0, 0, 0],
          'los tramos se publican en cero en vez de desaparecer');
}

console.log('\n-- la alerta --');
{
  const base = (faltan) => ({
    regla: 'trello-v1', generado_en: '2026-12-07T15:00:00.000Z',
    resumen: { tableros: 1, vivas: 1, vencidas: 0, por_vencer: faltan.length, sin_fecha: 4,
               columnas_paradas: 0, excluidas: 0 },
    vencidas: [], columnas_paradas: [],
    por_vencer: faltan.map((f, i) => ({
      tablero: 'Operación', columna: i === 0 ? 'Ana ( empresas )' : 'Pendientes invima',
      nombre: 'renovar el registro', faltan: f, tramo: tramoPorVencer(f),
      vence: '2026-12-10', url: null,
    })),
  });

  const a0 = alertasDeTrello(base([0, 4]), {}, AHORA);
  const av = a0.find((x) => x.id.startsWith('trello-por-vencer'));
  cierto(!!av, 'con algo que vence hoy, sale la alerta');
  iguales(av.severidad, 'critica', 'lo que vence hoy es crítico: ya no hay margen');
  iguales(av.cifra, 1, 'solo cuenta lo que cae dentro de los tres días del umbral');
  cierto(/vence hoy/.test(av.titulo), 'el título dice que vence hoy');
  cierto(/Ninguna de estas está vencida todavía/.test(av.detalle),
         'el detalle aclara que todavía no se ha incumplido nada');
  cierto(/4 tarjetas no llevan fecha/.test(av.detalle),
         'y declara el piso: de las que no llevan fecha no se puede avisar');
  cierto(/ANTES del plazo/.test(av.accion), 'la acción es avisar antes, no explicar después');

  const a3 = alertasDeTrello(base([3]), {}, AHORA);
  const av3 = a3.find((x) => x.id.startsWith('trello-por-vencer'));
  iguales(av3.severidad, 'atencion', 'a tres días es atención, no crítica');
  cierto(/dentro de 3 días/.test(av3.titulo), 'y el título dice el plazo');

  iguales(alertasDeTrello(base([5, 6]), {}, AHORA).filter((x) => x.id.startsWith('trello-por-vencer')).length, 0,
          'a cinco días todavía no se avisa: el ruido mata la alerta');
  iguales(alertasDeTrello(base([]), {}, AHORA).filter((x) => x.id.startsWith('trello-por-vencer')).length, 0,
          'sin nada por vencer, no hay alerta');

  /* El id tiene que cambiar de un día al otro. Con el id mensual el aviso del
     lunes bloquea el del martes en trello-avisar.mjs, y el del martes es el
     que llega a tiempo. */
  const lunes = alertasDeTrello(base([0]), {}, AHORA)[0].id;
  const martes = alertasDeTrello({ ...base([0]), generado_en: '2026-12-08T15:00:00.000Z' }, {}, AHORA)[0].id;
  cierto(lunes !== martes, 'el id lleva el día, así que el aviso de mañana no queda bloqueado');
  iguales(lunes, 'trello-por-vencer-2026-12-07', 'y se lee de un vistazo');

  iguales(av.para, 'gerencia', 'es de Gerencia: las columnas llevan nombre de persona');
}

console.log('\n-- el Equipo no ve nombres de persona --');
{
  const corte = { mes: '2026-12', trello: armarTrello([resumirTablero(
    { id: 'B1', nombre: 'Operación', url: 'u', listas: LISTAS,
      tarjetas: [tarjeta('a', 'L1', { due: enDias(0) })] }, { ahora: AHORA })],
    { generado_en: '2026-12-07T15:00:00.000Z' }) };
  const equipo = despojarParaEquipo(JSON.parse(JSON.stringify(corte)));
  cierto(!equipo.trello, 'el bloque de Trello entero no viaja a la vista de Equipo');
  cierto(!JSON.stringify(equipo).includes('Ana'),
         'y con él se va el nombre de la columna, que es el de una persona');
}

console.log(fallos ? `\n${fallos} FALLA(S)\n` : '\nTodo bien.\n');
process.exit(fallos ? 1 : 0);
