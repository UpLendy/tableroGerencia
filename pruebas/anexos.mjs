/* Pruebas de los anexos que entregó BPM el 28 de noviembre.

   Lo que se prueba aquí es sobre todo el emparejado de nombres, porque es lo
   que puede hacer daño de verdad: el anexo dice «Arcos Dorados» y la
   plataforma «ARCOS DORADOS COLOMBIA S.A.S.», y casar mal una empresa
   significa descontarle a una lo que le corresponde a otra. Un falso
   positivo aquí produce una cifra equivocada en una factura.

   Por eso la regla es conservadora y las pruebas incluyen, sobre todo, los
   casos que NO deben casar. Preferimos quedarnos cortos —y reportar lo que
   no casó— a emparejar de más. */
import {
  normalizar, mismaEmpresa, mesISO, indexarOrdenesDeCompra,
  esperaOrdenDeCompra, tarifaDe, lineaDe, sinEmparejar, REGLA,
} from '../scripts/anexos.mjs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  console.log((bien ? '  ok   ' : '  FALLA ') + q);
  if (!bien) { console.log('    esperado: ' + JSON.stringify(b)); console.log('    obtenido: ' + JSON.stringify(a)); fallos++; }
};

console.log('\nLa misma empresa escrita de dos maneras');

for (const [a, b] of [
  ['Arcos Dorados', 'ARCOS DORADOS COLOMBIA S.A.S.'],
  ['Royal Films', 'ROYAL FILMS S.A.S'],
  ['Logística Circular', 'LOGISTICA CIRCULAR S.A.S'],
  ['Reciservicios La Costa', 'RECISERVICIOS LA COSTA S.A.S'],
  ['Grupo Empresarial Puerto de Barranquilla', 'GRUPO EMPRESARIAL PUERTO DE BARRANQUILLA S.A'],
  ['CELEMA', 'CELEMA CENTRAL LECHERA DE MANIZALES'],
]) cierto(mismaEmpresa(a, b), `«${a}» es «${b}»`);

cierto(mismaEmpresa('Ecovida Integral', 'ECO VIDA INTEGRAL'),
  'donde una pone espacio y la otra no, sigue siendo la misma');
cierto(mismaEmpresa('Mall Plaza – áreas comunes', 'Mallplaza cc'),
  'y con guion y sufijo distintos también');

console.log('\nY las que NO son la misma, que es lo que puede hacer daño');

cierto(!mismaEmpresa('Mercados Uno A', 'SUPERMERCADOS UNO A'),
  '«Mercados Uno A» NO es «Supermercados Uno A», aunque una contenga a la otra');
cierto(!mismaEmpresa('Malta', 'COMERCIALIZADORA MALTA SAS'),
  'un nombre corto dentro de otro no basta: haría falta que empezara por él');
cierto(!mismaEmpresa('OSYA', 'OSYA OCUPACIONAL IPS S.A.S'),
  'con menos de seis caracteres no se empareja, aunque fuera correcto: '
  + 'preferimos quedarnos cortos y reportarlo');
cierto(!mismaEmpresa('', 'ARCOS DORADOS') && !mismaEmpresa(null, 'X'),
  'y un nombre vacío no casa con nada');

console.log('\nEl mes del servicio');

iguales(mesISO('Octubre 2026'), '2026-10', 'un mes con su año');
iguales(mesISO('Septiembre 2026'), '2026-09', 'con nombre largo');
iguales(mesISO('Julio 2026'), '2026-07', 'y otro');
iguales(mesISO('Dic 2025 a ago 2026'), null,
  'un RANGO no es un mes: devuelve null en vez de descontar nueve meses en uno');
iguales(mesISO('sin fecha'), null, 'lo que no se entiende no se adivina');
iguales(mesISO(''), null, 'ni lo vacío');

console.log('\nLo que espera orden de compra');

const anexos = {
  espera_orden_compra: [
    { cliente: 'Arcos Dorados', mes_servicio: 'Octubre 2026', personas: 312, valor_sin_iva: 3276000, estado: 'Espera OC' },
    { cliente: 'Royal Films', mes_servicio: 'Septiembre 2026', personas: 95, valor_sin_iva: 1045000, estado: 'Espera OC' },
    { cliente: 'Royal Films', mes_servicio: 'Octubre 2026', personas: 88, valor_sin_iva: 968000, estado: 'Espera OC' },
    { cliente: 'Mall Plaza – áreas comunes', mes_servicio: 'Dic 2025 a ago 2026', personas: null, valor_sin_iva: 7282800, estado: 'Espera OC' },
  ],
  tarifas: [{ empresa: 'ARCOS DORADOS COLOMBIA', tarifa: 10500 }, { empresa: 'MALLPLAZA', tarifa: null }],
  linea_por_servicio: [{ servicio: 'INVIMA', linea: 'Trámites INVIMA' }],
};
const oc = indexarOrdenesDeCompra(anexos);
iguales(oc.length, 4, 'se indexan las cuatro filas');
iguales(oc.filter((o) => o.mes).length, 3, 'tres tienen mes legible y una no');

const arcosOct = esperaOrdenDeCompra(oc, 'ARCOS DORADOS COLOMBIA S.A.S.', '2026-10');
iguales(arcosOct.length, 1, 'Arcos en octubre: una orden en espera');
iguales(arcosOct[0].personas, 312, 'con sus 312 personas');
iguales(esperaOrdenDeCompra(oc, 'ARCOS DORADOS COLOMBIA S.A.S.', '2026-09').length, 0,
  'y en septiembre ninguna: el mes importa');

const royal = esperaOrdenDeCompra(oc, 'ROYAL FILMS S.A.S', '2026-10');
iguales(royal[0].personas, 88, 'Royal Films tiene una por mes y se toma la del mes pedido');

cierto(esperaOrdenDeCompra(oc, 'Mallplaza cc', '2026-03').length === 0,
  'la fila con un rango de nueve meses no se aplica a ninguno: '
  + 'descontarla en uno solo sería inventar');

console.log('\nTarifas y líneas');

iguales(tarifaDe(anexos, 'ARCOS DORADOS COLOMBIA S.A.S.'), 10500, 'la tarifa pactada se encuentra');
iguales(tarifaDe(anexos, 'MALLPLAZA'), null,
  'una empresa cuya tarifa BPM dejó en blanco devuelve null, no cero');
iguales(tarifaDe(anexos, 'EMPRESA QUE NO ESTA'), null, 'y una que no está, tampoco');
iguales(lineaDe(anexos, 'INVIMA'), 'Trámites INVIMA', 'la línea de negocio de un servicio');
iguales(lineaDe(anexos, 'OTRA COSA'), null, 'y null si no está mapeado');

console.log('\nLo que no casa se reporta, no se pierde');

const s = sinEmparejar(anexos, ['ARCOS DORADOS COLOMBIA S.A.S.', 'ROYAL FILMS S.A.S']);
cierto(s.ordenes.includes('Mall Plaza – áreas comunes'),
  'una orden cuya empresa no está en el corte sale en el informe');
cierto(s.sin_mes.length === 1 && /Dic 2025/.test(s.sin_mes[0]),
  'y la que no tiene mes legible, también, con su texto original');
cierto(s.tarifas.includes('MALLPLAZA'), 'lo mismo con las tarifas');

cierto(REGLA === 'anexos-v1', 'el módulo declara su regla');
cierto(normalizar('  ARCOS   DORADOS,  S.A.S. ') === 'arcos dorados',
  'la normalización quita sufijos, puntuación y espacios de más');

console.log(fallos ? `\n${fallos} fallos\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
