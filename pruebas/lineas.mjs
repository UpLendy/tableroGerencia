/* Pruebas del reparto por línea de negocio.

   El riesgo aquí no es equivocarse en una suma: es repartir a una línea algo
   que no le toca. Si «ASESORIAS Y/O CURSOS PRESENCIALES» acabara contado como
   «ASESORIAS» de otra línea, o si un renglón desconocido se metiera en la
   línea más parecida, la Gerencia tomaría una decisión de negocio sobre una
   cifra inventada. Por eso casi todas las pruebas de abajo son de lo que NO
   debe casar y de lo que tiene que quedar fuera del reparto.

   La otra mitad es que lo que queda fuera se vea: sin nombre, sin mapa, o un
   código usado para dos servicios distintos. Un reparto que suma el total pero
   se calló tres renglones es peor que uno que avisa. */
import {
  REGLA, normalizarServicio, indexarLineas, lineaDeServicio,
  nombreDelCodigo, ingresoPorLinea, loQueFalta,
  lineasDeFactura, imputarNotasCredito, participacionPorLinea,
} from '../scripts/lineas.mjs';
import { readFileSync } from 'node:fs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  console.log((bien ? '  ok   ' : '  FALLA ') + q);
  if (!bien) { console.log('    esperado: ' + JSON.stringify(b)); console.log('    obtenido: ' + JSON.stringify(a)); fallos++; }
};

const anexos = JSON.parse(readFileSync(new URL('../data/anexos-bpm.json', import.meta.url)));
const indice = indexarLineas(anexos);
const linea = (n) => { const m = lineaDeServicio(indice, n); return m ? m.linea : null; };

console.log('\nCada servicio del anexo va a su línea');

iguales(linea('APTO MÉDICO'), 'Aptos médicos y laboratorio', 'el apto médico');
iguales(linea('TRAMITE INVIMA'), 'Trámites INVIMA', 'un trámite');
iguales(linea('INVIMA'), 'Trámites INVIMA', 'y el INVIMA a secas');
iguales(linea('CAPACITACION PRESENCIAL'), 'Capacitación presencial y servicios de ingenieros',
  'la capacitación presencial');
iguales(linea('PAQUETE MANIPULACIÓN DE ALIMENTOS'), 'Capacitación virtual', 'el paquete');
iguales(linea('APP DE MANIPULACION DE ALIMENTOS VIRTUAL'), 'Capacitación virtual', 'la app');

console.log('\nLas tildes y los signos no cambian la línea');

iguales(linea('apto medico'), 'Aptos médicos y laboratorio', 'sin tilde y en minúscula');
iguales(linea('  APTO   MÉDICO  '), 'Aptos médicos y laboratorio', 'con espacios de más');
iguales(linea('APTO-MÉDICO'), 'Aptos médicos y laboratorio', 'con un guion en medio');
iguales(normalizarServicio('ASESORÍAS Y/O CURSOS'), 'asesorias y o cursos', 'la normalización');
iguales(normalizarServicio(null), '', 'y null no revienta');

console.log('\nGana la coincidencia más específica, no la primera');

/* Las dos están en el mapa y las dos empiezan igual; si ganara la corta, el
   resultado seguiría siendo correcto por casualidad en este caso, pero no en
   el día en que BPM mande dos claves parecidas de líneas distintas. */
const m = lineaDeServicio(indice, 'ASESORIAS Y/O CURSOS PRESENCIALES');
iguales(m.servicio, 'ASESORIAS Y/O CURSOS PRESENCIALES', 'casa la clave larga, no «ASESORIAS»');
cierto(indice[0].clave.length >= indice[indice.length - 1].clave.length,
  'el índice está ordenado de la clave más larga a la más corta');

console.log('\nLo que no está en el mapa NO se reparte');

iguales(linea('SERVICIO QUE BPM NO MAPEO'), null, 'un servicio desconocido no casa');
iguales(linea(''), null, 'una cadena vacía tampoco');
iguales(linea(null), null, 'ni null');
iguales(linea('NCX'), null, 'una clave corta solo vale exacta: «NCX» no es «NC»');
iguales(linea('APTO'), null, 'y media palabra no basta: «APTO» no se supone «APTO MÉDICO»');
iguales(linea('TRAMITE INVIMA PRODUCTO X'), 'Trámites INVIMA',
  'pero un renglón MÁS específico que la clave sí casa, que es el sentido seguro');

console.log('\nEl nombre que manda es el que más se repite');

iguales(nombreDelCodigo({ nombres: { 'APTO MÉDICO': 9, 'OTRA COSA': 1 } }),
  { nombre: 'APTO MÉDICO', otros: ['OTRA COSA'] }, 'el más frecuente, y el otro se reporta');
iguales(nombreDelCodigo({ nombres: {} }), { nombre: null, otros: [] }, 'sin nombres, null');
iguales(nombreDelCodigo(null), { nombre: null, otros: [] }, 'y sin entrada, tampoco revienta');

console.log('\nEl reparto de un mes');

const mes = {
  '20001': { valor: 1000, cantidad: 10, nombres: { 'PAQUETE MANIPULACIÓN DE ALIMENTOS': 10 } },
  '21002': { valor: 500, cantidad: 5, nombres: { 'APTO MÉDICO': 5 } },
  '21007': { valor: 300, cantidad: 3, nombres: { 'TRAMITE INVIMA': 3 } },
  'NC': { valor: -50, cantidad: 1, nombres: { NC: 1 } },
  'X99': { valor: 70, cantidad: 1, nombres: { 'SERVICIO RARO': 1 } },
  'Y88': { valor: 40, cantidad: 1, nombres: {} },
};
const r = ingresoPorLinea(mes, anexos);

iguales(r.total, 1860, 'el total es todo lo facturado, repartido o no');
iguales(r.repartido, 1800, 'lo repartido son solo las líneas reconocidas');
iguales(r.lineas.map((x) => [x.linea, x.valor]),
  [['Capacitación virtual', 1000], ['Aptos médicos y laboratorio', 500], ['Trámites INVIMA', 300]],
  'cada línea con su valor, de mayor a menor');
iguales(r.notas_credito.valor, -50, 'la nota crédito resta y va aparte');
iguales(r.sin_clasificar.valor, 70, 'lo que no está en el mapa sale con su valor');
iguales(r.sin_clasificar.detalle[0].nombre, 'SERVICIO RARO', 'y con su nombre, para poder preguntarle a BPM');
iguales(r.sin_nombre_del_servicio.valor, 40, 'y lo que no tiene nombre, también');

iguales(r.repartido + r.notas_credito.valor + r.sin_clasificar.valor
  + r.sin_nombre_del_servicio.valor, r.total,
  'y las cuatro partes suman el total: no se pierde ni se inventa un peso');

console.log('\nUn código usado para dos servicios se denuncia');

const ambiguo = ingresoPorLinea({
  '20001': { valor: 100, nombres: { 'APTO MÉDICO': 5, 'TRAMITE INVIMA': 4 } },
}, anexos);
iguales(ambiguo.codigos_ambiguos.length, 1, 'se reporta');
iguales(ambiguo.codigos_ambiguos[0].otros, ['TRAMITE INVIMA'], 'con el otro nombre que apareció');
iguales(ambiguo.lineas[0].linea, 'Aptos médicos y laboratorio',
  'y se reparte por el más frecuente, que es lo único defendible sin más datos');
cierto(loQueFalta(ambiguo).some((x) => /más de un servicio/.test(x)),
  'y «lo que falta» lo nombra');

console.log('\nEl margen NO se presenta: hace falta el costo');

iguales(r.margen, null, 'el margen es null, no el ingreso disfrazado');
cierto(/costo directo/.test(r.margen_por_que_no), 'y se dice qué falta para calcularlo');

console.log('\nCasos de borde');

const vacio = ingresoPorLinea({}, anexos);
iguales(vacio.total, 0, 'un mes sin facturas da cero');
iguales(vacio.lineas, [], 'y ninguna línea');
iguales(loQueFalta(vacio), [], 'y no falta nada que avisar');
iguales(ingresoPorLinea(null, anexos).total, 0, 'y null no revienta');
iguales(ingresoPorLinea({ A: { valor: 10, nombres: { 'COMISIONES': 1 } } }, anexos).lineas[0].linea,
  'Por definir con la Gerencia', 'las comisiones van a su cajón, que BPM dejó sin definir');

cierto(REGLA === 'lineas-v1', 'el módulo declara su regla');


console.log('\n-- las notas credito restan de la linea de su factura --');
{
  /* BPM lo pidio con estas palabras el 28 de noviembre: «NC: restan de la
     linea de la factura que anulan». El tablero decia que no podia porque
     «no sabe que factura anula cada nota». Era falso: Siigo manda el campo
     `invoice` en cada nota, comprobado sobre 559 el 7 de diciembre. Mientras
     tanto el reparto por linea salia BRUTO, sin restar nada. */
  const anexos = { linea_por_servicio: [
    { servicio: 'APP DE MANIPULACION DE ALIMENTOS VIRTUAL', linea: 'Capacitación virtual' },
    { servicio: 'TRAMITE INVIMA', linea: 'Trámites INVIMA' },
    { servicio: 'NC', linea: 'Notas crédito: restan de la línea de la factura que anulan' },
  ] };
  const virtual = (total) => ({ code: 'A', description: 'APP DE MANIPULACION DE ALIMENTOS VIRTUAL', total });
  const tramite = (total) => ({ code: 'B', description: 'TRAMITE INVIMA', total });
  const facturas = [
    { id: 'i1', name: 'FV-1-100', items: [virtual(1000000)] },
    { id: 'i2', name: 'FV-1-200', items: [virtual(600000), tramite(400000)] },
  ];

  const r = imputarNotasCredito([
    { name: 'NC-1', total: 200000, invoice: { id: 'i1', name: 'FV-1-100' } },
    { name: 'NC-2', total: 100000, invoice: { id: 'i2' } },
    { name: 'NC-3', total: 50000, invoice: { name: 'FV-9-999' } },
    { name: 'NC-4', total: 30000 },
  ], facturas, anexos);

  iguales(r.por_linea['Capacitación virtual'], 260000,
    'la nota de una factura de una sola linea va entera a esa linea, y la mixta a prorrata');
  iguales(r.por_linea['Trámites INVIMA'], 40000,
    'la parte de tramites de la factura mixta se lleva su parte de la nota');
  iguales(r.imputado, 300000, 'se imputa lo que se pudo');
  iguales(r.total, 380000, 'y se informa el total, imputado o no');

  /* Lo que NO se reparte ni se esconde. Una nota contra una factura de otro
     periodo es el caso normal —se anula en diciembre algo de octubre— y resta
     de un mes ya cerrado: por eso sale listada en vez de repartirse aqui. */
  iguales(r.no_imputadas.length, 2, 'las que no se pueden imputar se listan');
  cierto(r.no_imputadas.some((x) => /no esta en el periodo/.test(x.motivo.replace(/[áéíóú]/g, (c) => 'aeiou'['áéíóú'.indexOf(c)]))),
    'una nota de una factura de otro periodo se dice, no se reparte');
  cierto(r.no_imputadas.some((x) => /no dice a que factura/.test(x.motivo.replace(/[áéíóú]/g, (c) => 'aeiou'['áéíóú'.indexOf(c)]))),
    'y una nota sin referencia tambien');

  /* El bruto no se pierde: BPM pidio la resta, pero ver solo el neto esconde
     cuanto se anulo, que es justo lo que se queria saber. */
  const porCodigo = { A: { valor: 1600000, nombres: { 'APP DE MANIPULACION DE ALIMENTOS VIRTUAL': 2 } },
                      B: { valor: 400000, nombres: { 'TRAMITE INVIMA': 1 } } };
  const l = ingresoPorLinea(porCodigo, anexos, r);
  const v = l.lineas.find((x) => x.linea === 'Capacitación virtual');
  iguales(v.bruto, 1600000, 'la linea conserva su bruto');
  iguales(v.notas_credito, 260000, 'dice cuanto se le resto');
  iguales(v.valor, 1340000, 'y el valor publicado es el neto');

  /* Y sin notas, el reparto sigue siendo bruto y lo dice: antes salia bruto
     sin avisar, que es lo que BPM llevaba reclamando. */
  const sinNotas = ingresoPorLinea(porCodigo, anexos);
  cierto(/BRUTAS/.test(sinNotas.notas_credito.por_que_no),
    'sin leer las notas, el tablero avisa de que las lineas van en bruto');
  cierto(sinNotas.lineas.every((x) => x.bruto === undefined),
    'y no finge una resta que no hizo');

  /* El reparto de UNA factura, que es la pieza de abajo. */
  const { por, total, sin_linea } = lineasDeFactura(facturas[1], indexarLineas(anexos));
  iguales(total, 1000000, 'la factura mixta suma su total');
  iguales(sin_linea, 0, 'y no deja nada sin clasificar');
  iguales(por.get('Capacitación virtual'), 600000, 'con su parte de cada linea');
}


/* ---------------------------------------------------------------------------
 * El canal particular, mes a mes (defecto que BPM encontro el 14 dic 2026).
 * ------------------------------------------------------------------------- */
{
  const { particularPorMes } = await import('../scripts/conciliacion.mjs');
  const { ventasPorCanal } = await import('../scripts/vistas-derivadas.mjs');

  const f = (date, nit, total) => ({ date, total, customer: { identification: nit } });
  const CF = '222222222';
  const facturas = [
    f('2026-09-10', CF, 5000), f('2026-09-20', CF, 1000), f('2026-09-15', '900111222', 90000),
    f('2026-10-05', CF, 7000), f('2026-10-25', '900111222', 50000),
    f('2026-11-11', CF, 3000), f('2026-11-12', '900111222', 20000),
  ];
  const pm = particularPorMes(facturas);

  console.log('\n-- el particular se separa por mes y no se repite --');
  iguales(pm['2026-09'].valor, 6000, 'septiembre suma sus dos facturas de consumidor final');
  iguales(pm['2026-10'].valor, 7000, 'octubre el suyo');
  iguales(pm['2026-11'].valor, 3000, 'noviembre el suyo');
  cierto(pm['2026-09'].valor !== pm['2026-10'].valor, 'y NO son el mismo numero en todos los meses');
  iguales(pm['2026-09'].facturas, 2, 'cuenta cuantas facturas, no solo el valor');
  cierto(pm['2026-12'] === undefined, 'un mes sin consumidor final no aparece inventado');

  console.log('\n-- la vista usa el del mes que muestra, y Empresa sale bien --');
  const corte = (mes, facturado, particularPorMesMapa) => ({
    meses: [{ id: mes, cerrado: true, canal: { emp: 1, par: 2 } }],
    cartera: { facturado_por_mes: { [mes]: { facturado } }, particular_por_mes: particularPorMesMapa },
  });
  const oct = ventasPorCanal(corte('2026-10', 57000, pm));
  iguales(oct.canales.find((x) => x.canal === 'Particular').valor, 7000, 'octubre reparte 7.000 a Particular');
  iguales(oct.canales.find((x) => x.canal === 'Empresa').valor, 50000, 'y los 50.000 restantes a Empresa');

  const nov = ventasPorCanal(corte('2026-11', 23000, pm));
  iguales(nov.canales.find((x) => x.canal === 'Particular').valor, 3000, 'noviembre reparte el suyo, no el de octubre');
  iguales(nov.canales.find((x) => x.canal === 'Empresa').valor, 20000, 'y Empresa cuadra');

  console.log('\n-- sin lectura del mes no se reparte, en vez de caer a otro periodo --');
  const dic = ventasPorCanal(corte('2026-12', 99000, pm));
  cierto(dic.no_medible, 'un mes sin particular leido se declara no medible');
  iguales(dic.total, 99000, 'pero el total del mes sigue siendo firme');
  cierto(!dic.canales, 'y no se publica un reparto inventado');
}

/* ------------------------------------------------------------------
   P58 · la participacion de cada linea en 12 meses

   La regla la dio BPM el 28 de noviembre: 75 millones al mes repartidos por la
   participacion de cada linea en las ventas de los ultimos doce meses.

   Parecia imposible porque el tablero publicaba el ingreso por linea de UN mes
   —el del cruce— y de ahi salio la idea de que no habia historia. La hay: lo
   facturado mes a mes de la cartera son veinticinco meses con su desglose por
   codigo de servicio.

   Lo que mas importa probar no es la suma, es que lo que NO casa con ninguna
   linea del anexo no se reparta a prorrata. Repartirlo moveria plata de una
   linea a otra sin que nadie lo haya decidido, y ademas taparia que falta
   clasificar esos servicios.
   ------------------------------------------------------------------ */
console.log('\n-- la participacion por linea y la meta repartida --');
{
  const anexos = { linea_por_servicio: [
    { servicio: 'CURSO VIRTUAL', linea: 'Capacitación virtual' },
    { servicio: 'CURSO PRESENCIAL', linea: 'Capacitación presencial' },
  ] };
  const F = {
    '2026-01': { por_codigo: { A: { valor: 600, nombres: { 'CURSO VIRTUAL': 3 } },
                               B: { valor: 300, nombres: { 'CURSO PRESENCIAL': 2 } },
                               C: { valor: 100, nombres: { 'ALGO RARO': 1 } } } },
    '2026-02': { por_codigo: { A: { valor: 400, nombres: { 'CURSO VIRTUAL': 2 } } } },
  };
  const r = participacionPorLinea(F, anexos, { meses: 12, meta: 75000000 });

  iguales(r.total, 1400, 'suma todo lo facturado de la ventana');
  iguales(r.meses_mirados, 2, 'y dice cuantos meses miro de verdad, no los que se le pidieron');
  iguales(r.filas[0].linea, 'Capacitación virtual', 'la linea mayor va primero');
  iguales(r.filas[0].valor, 1000, 'sumando sus codigos de todos los meses');
  iguales(r.filas[0].participacion, 71.43, 'con su participacion sobre el total');
  iguales(r.filas[0].meta_del_mes, Math.round(75000000 * 1000 / 1400),
    'y la meta repartida por esa participacion');

  /* Lo que no casa NO se reparte, y se publica aparte. */
  iguales(r.sin_mapear.valor, 100, 'lo que no casa con ninguna linea queda aparte');
  cierto(r.sin_mapear.mayores.some((x) => x.nombre === 'ALGO RARO'),
    'y se nombra, para que se pueda clasificar');
  const suma = r.filas.reduce((a, f) => a + f.meta_del_mes, 0);
  cierto(suma < 75000000,
    'por eso las metas NO suman el total: lo no clasificado no se reparte a prorrata');

  /* Cada codigo va a la linea de su nombre MAS frecuente. */
  const ambiguo = participacionPorLinea(
    { '2026-01': { por_codigo: { A: { valor: 100,
      nombres: { 'CURSO VIRTUAL': 9, 'CURSO PRESENCIAL': 1 } } } } }, anexos, { meses: 12 });
  iguales(ambiguo.filas[0].linea, 'Capacitación virtual',
    'un codigo con varios nombres va al de su nombre mas frecuente');

  /* Sin datos no se inventa un reparto. */
  cierto(!!participacionPorLinea({}, anexos, {}).no_medible,
    'sin facturacion mes a mes se dice que no se puede medir');
}

console.log(fallos ? `\n${fallos} fallos\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
