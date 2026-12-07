/* Pruebas de la ficha de procedencia (5.33, 5.38 y 6.10) y del aviso de días
   hábiles sin facturar (7.15).

   La ficha de procedencia no calcula nada, así que lo que hay que probar no es
   aritmética: es que no se calle lo que no existe. Tres de las cinco cifras de
   dinero que BPM preguntó NO tienen fuente, y el valor de este módulo está
   justo en decirlo. Una ficha que listara solo las dos que sí existen sería
   peor que no tener ficha, porque parecería completa. */
import { REGLA, procedencia, reglasDeConteo, deDondeSaleElDinero } from '../scripts/procedencia.mjs';
import { alertasDeFacturacion } from '../scripts/alertas.mjs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  console.log((bien ? '  ok   ' : '  FALLA ') + q);
  if (!bien) { console.log('    esperado: ' + JSON.stringify(b)); console.log('    obtenido: ' + JSON.stringify(a)); fallos++; }
};

const corte = {
  meses: [{ id: '2026-11', cerrado: true, ingreso: 33560551.5 }],
  serie_realineada: [{ periodo: '2026-12', serie: 215, resumen: 239 }],
  ventas_por_canal: { total: 112911183.54 },
};

console.log('\n5.33 · las dos reglas de conteo, y cuál manda dónde');

const r = reglasDeConteo(corte);
iguales(r.reglas.length, 2, 'son dos reglas, no una unificada a la fuerza');
iguales(r.reglas.map((x) => x.clave), ['serie', 'resumen'], 'con sus claves');
for (const x of r.reglas) {
  cierto(x.manda_en.length > 0, `«${x.nombre}» dice en qué pantallas manda`);
  cierto(!!x.ojo, 'y cuál es su trampa');
}
iguales(r.ejemplo, { periodo: '2026-12', segun_la_plataforma: 215, devuelta_a_su_mes: 239, diferencia: 24 },
  'y se da un ejemplo real con la diferencia');
cierto(/preguntas distintas/.test(r.por_que_no_se_unifican),
  'se explica por qué NO se unifican en una sola: responden cosas distintas');
cierto(/meses cerrados/.test(r.reglas[1].manda_en.join(' ')),
  'la regla que manda en los meses cerrados es la que devuelve cada certificado a su mes');

console.log('\nSin serie no se inventa un ejemplo');

iguales(reglasDeConteo({}).ejemplo, null, 'sin serie realineada no hay ejemplo');
iguales(reglasDeConteo(null).reglas.length, 2, 'pero las dos reglas se siguen describiendo');

console.log('\n5.38 y 6.10 · de dónde sale cada cifra de dinero');

const d = deDondeSaleElDinero(corte);
iguales(d.cifras.length, 5, 'las cinco cifras que preguntó BPM');

const por = (t) => d.cifras.find((x) => x.cifra === t);
iguales(por('Valor del servicio del mes').valor, 33560551.5, 'el valor del servicio sale del corte');
cierto(/NO son ventas/.test(por('Valor del servicio del mes').es),
  'y se dice que NO son ventas, que es la confusión que BPM señaló');
iguales(por('Ventas del mes').valor, 112911183.54, 'las ventas salen de Siigo');
cierto(/no es comparable/.test(por('Ventas del mes').ojo),
  'y se avisa de que las dos cifras no son comparables');

console.log('\nLo que no tiene fuente se dice, que es el punto del módulo');

for (const t of ['Valor de cada servicio al entrar', 'Pago recibido de cada servicio']) {
  iguales(por(t).donde_sale, null, `«${t}» no tiene de dónde salir`);
  cierto(/NO EXISTE/.test(por(t).es), '   y se dice con todas las letras');
  cierto(!!por(t).ojo, '   con qué hay que hacer para que exista');
}
cierto(/F29/.test(por('Valor de cada servicio al entrar').ojo),
  'el del valor del servicio remite al punto del pliego donde está pedido');
cierto(/B8/.test(por('Pago recibido de cada servicio').ojo),
  'y el del pago, al dato que falta de BPM');

cierto(/promedio aplasta/.test(d.por_que_el_precio_de_lista_salia_igual_para_todos),
  'y se explica por qué el precio de lista salía igual para todas las empresas');

console.log('\nLa ficha completa se cuelga del corte');

const p = procedencia(corte);
cierto(!!p.reglas_de_conteo && !!p.de_donde_sale_el_dinero, 'trae las dos partes');
iguales(p.regla, REGLA, 'y declara su regla');
cierto(!!procedencia(null).reglas_de_conteo, 'con un corte vacío tampoco revienta');

console.log('\n7.15 · el aviso de días hábiles sin facturar');

iguales(alertasDeFacturacion({}), [], 'sin el dato no hay alerta');
iguales(alertasDeFacturacion({ sin_facturar_desde: { no_medible: 'todavía no' } }), [],
  'y si el dato se declara no medible, tampoco: no se avisa de lo que no se sabe');
iguales(alertasDeFacturacion({ sin_facturar_desde: { hay_que_avisar: false, dias_habiles: 2 } }), [],
  'dentro del umbral no se avisa');

const al = alertasDeFacturacion({ sin_facturar_desde: {
  hay_que_avisar: true, dias_habiles: 4,
  ultima_factura: { fecha: '2026-12-01', facturas_ese_dia: 3 },
} });
iguales(al.length, 1, 'pasado el umbral sale una alerta');
iguales(al[0].severidad, 'aviso', 'con cuatro días es un aviso');
cierto(/2026-12-01/.test(al[0].detalle), 'que dice de cuándo es la última factura');
cierto(/festivos/.test(al[0].detalle), 'y avisa de que no se descuentan los festivos');
iguales(al[0].para, 'gerencia', 'y es de Gerencia: habla de facturación');

const grave = alertasDeFacturacion({ sin_facturar_desde: {
  hay_que_avisar: true, dias_habiles: 7, ultima_factura: { fecha: '2026-11-26' },
} });
iguales(grave[0].severidad, 'atencion', 'con siete días ya es de atención');

console.log(fallos ? `\n${fallos} fallos\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
