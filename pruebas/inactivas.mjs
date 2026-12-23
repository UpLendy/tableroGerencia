/* Pruebas de la clasificación de empresas inactivas (punto 7.5).

   Lo que puede hacer daño aquí es marcar a alguien como inactivo cuando no lo
   está, o al revés. Las dos cosas cuestan: la primera hace perder una llamada
   y queda mal con el cliente, la segunda deja escapar al que se estaba yendo.

   Dos trampas concretas, y las dos tienen su prueba:

     · Medir contra el mes EN CURSO. Una empresa que no ha certificado en los
       cuatro primeros días de diciembre no está en riesgo, está en diciembre.
       Se mide contra el último mes cerrado.

     · Confundir «no compró en la ventana publicada» con «no compró nunca». El
       corte publica tres meses; de una empresa sin compras en esos tres solo
       se puede decir que lleva al menos tres, no cuántos. */
import { REGLA, TRAMOS, clasificar, mesesEntre, ultimoMesConCompra, alertasDeInactivas }
  from '../scripts/inactivas.mjs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  console.log((bien ? '  ok   ' : '  FALLA ') + q);
  if (!bien) { console.log('    esperado: ' + JSON.stringify(b)); console.log('    obtenido: ' + JSON.stringify(a)); fallos++; }
};

const corte = (empresas) => ({
  meses: [
    { id: '2026-12', cert: 191 },
    { id: '2026-11', cert: 1980, cerrado: true },
  ],
  empresas,
});

console.log('\nLa distancia entre dos meses');

iguales(mesesEntre('2026-11', '2026-11'), 0, 'el mismo mes son cero');
iguales(mesesEntre('2026-10', '2026-11'), 1, 'un mes');
iguales(mesesEntre('2025-11', '2026-11'), 12, 'un año son doce');
iguales(mesesEntre('2026-12', '2026-11'), -1, 'y hacia atrás, negativo');
iguales(mesesEntre('nada', '2026-11'), null, 'lo que no es un mes no da número');

console.log('\nLa última compra es el último mes con algo, no el último mes que aparece');

iguales(ultimoMesConCompra({ meses: { '2026-09': 5, '2026-10': 0, '2026-11': 0 } }), '2026-09',
  'un mes en cero no cuenta como compra');
iguales(ultimoMesConCompra({ meses: { '2026-11': 3, '2026-09': 5 } }), '2026-11',
  'y no importa el orden en que vengan');
iguales(ultimoMesConCompra({ meses: {} }), null, 'sin meses, null');
iguales(ultimoMesConCompra(null), null, 'y sin empresa, tampoco revienta');

console.log('\nSe mide contra el último mes CERRADO, no contra el mes en curso');

const r = clasificar(corte([
  { codigo: 'a', nombre: 'Al día',      meses: { '2026-11': 20, '2026-10': 15, '2026-09': 10 } },
  { codigo: 'b', nombre: 'Un mes',      meses: { '2026-11': 0,  '2026-10': 15, '2026-09': 10 } },
  { codigo: 'c', nombre: 'Dos meses',   meses: { '2026-11': 0,  '2026-10': 0,  '2026-09': 10 } },
  { codigo: 'd', nombre: 'Ni una',      meses: { '2026-11': 0,  '2026-10': 0,  '2026-09': 0 } },
]));
const de = (c) => r.filas.find((x) => x.codigo === c);

iguales(r.medido_contra, '2026-11', 'se mide contra noviembre, no contra diciembre');
iguales(de('a').tramo, 'activa', 'la que certificó en el mes cerrado está activa');
iguales(de('b').tramo, 'en_riesgo', 'un mes sin certificar: en riesgo');
iguales(de('c').tramo, 'inactiva', 'dos meses: inactiva');
iguales(de('d').tramo, 'critica', 'sin ninguna en la ventana: crítica');

console.log('\nDe la que no compró en la ventana se dice lo que se sabe, y no más');

iguales(de('d').ultima_compra, null, 'no hay última compra conocida');
iguales(de('d').meses_sin_comprar, null, 'y no se inventa un número de meses');
cierto(/al menos/.test(de('d').nota), 'la nota dice «al menos», que es lo único cierto');
cierto(/3 meses/.test(de('d').nota), 'y cuántos meses publica el corte');
iguales(de('a').nota, undefined, 'las demás no llevan nota: no hace falta');

console.log('\nEl ranking pone primero a quien hay que llamar antes');

const orden = r.para_llamar.map((f) => f.codigo);
iguales(orden, ['d', 'c', 'b'], 'de más parada a menos, y las activas no entran');
iguales(r.filas[r.filas.length - 1].codigo, 'a', 'la activa queda al final de la lista completa');

console.log('\nA igualdad de tiempo parado, primero la que más certificaba');

const r2 = clasificar(corte([
  { codigo: 'chica',  nombre: 'Chica',  meses: { '2026-11': 0, '2026-10': 2,   '2026-09': 1 } },
  { codigo: 'grande', nombre: 'Grande', meses: { '2026-11': 0, '2026-10': 300, '2026-09': 200 } },
]));
iguales(r2.para_llamar.map((f) => f.codigo), ['grande', 'chica'],
  'las dos llevan un mes, pero se llama antes a la que más pesaba');

console.log('\nEl resumen cuadra y los tramos están declarados');

iguales(r.resumen, { total: 4, activas: 1, en_riesgo: 1, inactivas: 1, criticas: 1 },
  'uno de cada');
iguales(r.resumen.activas + r.resumen.en_riesgo + r.resumen.inactivas + r.resumen.criticas,
  r.filas.length, 'y la suma de los tramos son todas las filas');
iguales(r.para_llamar.length, 3, 'para llamar son todas menos las activas');
for (const t of TRAMOS) cierto(!!t.equivale, `el tramo «${t.nombre}» dice a qué días del pliego equivale`);

console.log('\nLo que no se puede medir se dice');

cierto(/mes, no por fecha/.test(r.nota_precision),
  'se avisa de que la precisión es de meses y no de días');
cierto(/contacto/.test(r.falta), 'y de que falta el contacto de cada empresa');

console.log('\nSin datos no se inventa una clasificación');

const vacio = clasificar({});
iguales(vacio.filas, [], 'un corte vacío no clasifica nada');
iguales(vacio.resumen, null, 'y no da un resumen con ceros, que parecería un resultado');
cierto(!!vacio.no_medible, 'dice por qué no se pudo');
iguales(clasificar(null).filas, [], 'y null tampoco revienta');
/* Un corte sin mes cerrado: diciembre a medias y nada más. */
iguales(clasificar({ meses: [{ id: '2026-12', cert: 10 }], empresas: [] }).resumen, null,
  'sin ningún mes cerrado no hay contra qué medir');

console.log('\nLa alerta solo sale cuando hay a quién llamar');

iguales(alertasDeInactivas(vacio), [], 'sin clasificación no hay alerta');
const soloActivas = clasificar(corte([
  { codigo: 'a', nombre: 'Al día', meses: { '2026-11': 20, '2026-10': 15, '2026-09': 10 } },
]));
iguales(alertasDeInactivas(soloActivas), [], 'si están todas activas, tampoco');
const al = alertasDeInactivas(r);
iguales(al.length, 1, 'con empresas paradas sale una sola alerta, no una por empresa');
iguales(al[0].severidad, 'atencion', 'con críticas es de atención');
cierto(/Ni una/.test(al[0].detalle), 'y nombra a las críticas');

cierto(REGLA === 'inactivas-v1', 'el módulo declara su regla');

/* ------------------------------------------------------------------
   P53 · las empresas RETIRADAS no entran en la lista para llamar

   BPM dio por retirados a Grupo Exito, Mallplaza cc y OXXO el 28 de noviembre
   de 2026 y el 22 de diciembre reporto que seguian apareciendo. El riesgo al
   arreglarlo es el emparejamiento: «Mallplaza cc» no puede arrastrar a «MALL
   PLAZA SERVICIOS S A S», que SI es cliente, debe $37 M y esta en la lista de
   empresas que no se bloquean.
   ------------------------------------------------------------------ */
console.log('\n-- las retiradas no entran, y no arrastran a quien se les parece --');
{
  const retirados = {
    retirados: { empresas: [
      { nombre: 'Grupo Éxito', motivo: 'Retirado por BPM el 28 nov' },
      { nombre: 'Mallplaza cc', motivo: 'Retirado por BPM el 28 nov' },
      { nombre: 'OXXO', motivo: 'Retirado por BPM el 28 nov' },
    ] },
  };
  const corte = {
    meses: [{ id: '2026-10', cerrado: true }, { id: '2026-11', cerrado: true }],
    meses_cerrados: ['2026-11'],
    empresas: [
      { codigo: 'a1', nombre: 'Grupo Éxito', meses: { '2026-10': 5, '2026-11': 0 } },
      { codigo: 'a2', nombre: 'MALL PLAZA  SERVICIOS  S A S', meses: { '2026-10': 3, '2026-11': 0 } },
      { codigo: 'a3', nombre: 'UNA EMPRESA CUALQUIERA SAS', meses: { '2026-10': 7, '2026-11': 2 } },
    ],
  };
  const r = clasificar(corte, { retirados });
  const nombres = r.filas.map((f) => f.nombre);
  cierto(!nombres.includes('Grupo Éxito'), 'Grupo Éxito no entra en la clasificación');
  cierto(nombres.includes('MALL PLAZA  SERVICIOS  S A S'),
    'pero MALL PLAZA SERVICIOS sí entra: «Mallplaza cc» no lo arrastra');
  cierto(nombres.includes('UNA EMPRESA CUALQUIERA SAS'), 'y el resto sigue igual');
  iguales(r.fuera_por_retiro.map((x) => x.nombre), ['Grupo Éxito'],
    'las que quedan fuera se publican con su nombre, no se pierden');
  cierto(/Grupo Éxito/.test(r.nota_retirados), 'y la nota las menciona');

  /* Sin lista, todo sigue como antes: esto no puede cambiar el comportamiento
     de quien no use la lista. */
  const sin = clasificar(corte);
  iguales(sin.filas.length, 3, 'sin lista de retirados entran las tres');
  iguales(sin.fuera_por_retiro, [], 'y no queda ninguna fuera');
  cierto(/Ninguna empresa quedó fuera/.test(sin.nota_retirados),
    'la nota lo dice aunque este vacia, para distinguir «ninguna» de «no se aplico»');
}

/* ------------------------------------------------------------------
   P77 · el aviso cubre los TRES plazos, no dos

   La alerta cubria el tramo de un mes y el de tres o mas, y se saltaba entero
   el de DOS meses, que es el «mas de 60 dias» del pliego. BPM lo dijo asi:
   «hay alerta a un mes; faltan 60/90». El hueco estaba justo en medio: una
   empresa parada dos meses no aparecia en ningun aviso.

   Se prueba el caso que antes se perdia —solo empresas de dos meses— porque
   es el que demuestra el fallo.
   ------------------------------------------------------------------ */
console.log('\n-- el aviso de inactivas cubre los tres plazos --');
{
  const f = (nombre, tramo) => ({ nombre, tramo, ultima_compra: '2026-09' });
  const arma = (filas) => ({ medido_contra: '2026-11', resumen: {}, filas,
    para_llamar: filas.filter((x) => x.tramo !== 'activa') });

  /* EL CASO QUE ANTES SE PERDIA: solo empresas de dos meses. */
  const soloDos = alertasDeInactivas(arma([f('DOS MESES S.A.S', 'inactiva')]));
  cierto(soloDos.length === 1, 'con solo empresas de dos meses SI hay aviso (antes no salia ninguno)');
  cierto(/más de 60 días/.test(soloDos[0].titulo), 'y el titulo habla de los 60 dias del pliego');
  cierto(soloDos[0].severidad === 'atencion',
    'y no sale como simple aviso: dos meses parada ya no es una pausa');

  /* Los tres juntos: uno solo con los tres tramos, no tres alertas. */
  const tres = alertasDeInactivas(arma([
    f('TRES MESES', 'critica'), f('DOS MESES', 'inactiva'), f('UN MES', 'en_riesgo')]));
  cierto(tres.length === 1, 'los tres tramos van en UNA alerta, no en tres');
  cierto(/Más de 90 días/.test(tres[0].detalle) && /Más de 60 días/.test(tres[0].detalle)
    && /De 31 a 60 días/.test(tres[0].detalle), 'y los tres salen nombrados con su equivalencia en dias');
  cierto(/más de 90 días/.test(tres[0].titulo),
    'el titulo lo pone el peor tramo, no el que mas empresas tenga');

  /* Un mes solo sigue siendo un aviso, no una urgencia. */
  const unMes = alertasDeInactivas(arma([f('UN MES', 'en_riesgo')]));
  cierto(unMes[0].severidad === 'aviso', 'un mes sigue siendo aviso y no atencion');

  /* Y si no hay ninguna parada, no se inventa una alerta. */
  cierto(alertasDeInactivas(arma([f('VIVA', 'activa')])).length === 0,
    'sin empresas paradas no hay alerta');
  cierto(/no entran en esta cuenta/.test(tres[0].detalle),
    'y se recuerda que las retiradas no cuentan, que es lo que BPM reclamo dos veces');
}

console.log(fallos ? `\n${fallos} fallos\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
