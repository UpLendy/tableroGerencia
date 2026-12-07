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

console.log(fallos ? `\n${fallos} fallos\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
