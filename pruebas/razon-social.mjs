/* Pruebas de las equivalencias de razón social que entregó BPM el 28 de
   noviembre, y de lo que cambian en el cruce.

   El caso que importa es el de Sanilab. La gente de Mercados Uno A se
   certifica en la plataforma, pero la factura va a nombre de Sanilab IPS. El
   cruce buscaba facturas bajo el NIT de quien certificó, no encontraba
   ninguna, y sacaba la fila como «certificó y no se facturó». Eso es un falso
   positivo caro: manda a cobrar algo que ya está cobrado. Y cuando la empresa
   sí tiene alguna factura propia en Siigo —un trámite, un apto médico— pero
   ningún renglón de curso, la fila salía además con toda su certificación
   sumando al indicador de «certificaciones sin facturar», que ahora tiene
   meta y semáforo.

   Lo que estas pruebas fijan es que la corrección sea estrecha. Marcar de más
   sería el error contrario y peor: una empresa que de verdad no se facturó
   dejaría de aparecer en la lista de cobro y nadie la echaría de menos. Por
   eso se comprueba, una por una, que las empresas del mismo NIT NO se marcan,
   que las que no están en el anexo NO se marcan, y que sin anexo el cruce se
   comporta exactamente como antes. */
import { indexarRazonSocial, razonSocialDe, facturadoAOtro } from '../scripts/anexos.mjs';
import { conciliar, comprasPorTercero } from '../scripts/conciliacion.mjs';
import { readFileSync } from 'node:fs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  console.log((bien ? '  ok   ' : '  FALLA ') + q);
  if (!bien) { console.log('    esperado: ' + JSON.stringify(b)); console.log('    obtenido: ' + JSON.stringify(a)); fallos++; }
};

const anexos = JSON.parse(readFileSync(new URL('../data/anexos-bpm.json', import.meta.url)));

console.log('\nLas doce filas del anexo, leídas como son');

const idx = indexarRazonSocial(anexos);
cierto(idx.length > anexos.razon_social.length,
  'una fila que lista varias empresas con «·» se abre en una por empresa');
cierto(idx.some((x) => x.en_plataforma === 'Royal Films'),
  'y Royal Films, que venía dentro de una de esas filas, queda suelta');

console.log('\nMismo NIT es la misma empresa con otro nombre: NO se marca');

for (const n of ['Cinépolis', 'Hotel Hilton Garden Inn', 'Almacafé Armenia',
  'Aladino Salas de Juegos', 'American Cheese Cakes', 'Inversiones 1ya']) {
  iguales(facturadoAOtro(anexos, n), null, `«${n}» es la misma empresa, no se le factura a otro`);
}
iguales(razonSocialDe(anexos, 'Cinépolis').en_siigo, 'Operadora Colombiana de Cines S.A.S.',
  'pero su nombre en Siigo sí se puede consultar, para enseñar los dos');

console.log('\nA estas tres les factura otra empresa: sí se marcan');

iguales(facturadoAOtro(anexos, 'Mercados Uno A').a, 'Sanilab IPS S.A.S.', 'Mercados Uno A');
iguales(facturadoAOtro(anexos, 'Compañía Lechera El Mortiño').a, 'Sanilab IPS S.A.S.', 'El Mortiño');
iguales(facturadoAOtro(anexos, 'Securicol Seguridad Privada').a, 'Gestión Acción Integral CSR S.A.S.',
  'Securicol');
cierto(/FV 6926/.test(facturadoAOtro(anexos, 'Mercados Uno A').nota),
  'y la nota trae la factura de ejemplo que dio BPM, para poder comprobarlo');

console.log('\n«No aplica» y «su propietario» no son nombres de empresa');

iguales(facturadoAOtro(anexos, 'OSYA Ocupacional'), null,
  '«No aplica» en Siigo no es una empresa a la que facturar');
iguales(facturadoAOtro(anexos, 'Camarón Paisa'), null,
  'ni «su propietario (persona natural)»');
cierto(razonSocialDe(anexos, 'OSYA Ocupacional').es_un_nombre === false,
  'pero la fila existe y queda marcada como que no trae un nombre usable');

console.log('\nLo que NO está en el anexo no se toca');

for (const n of ['ARCOS DORADOS COLOMBIA S.A.S.', 'SUCROAL S.A', 'Una empresa cualquiera']) {
  iguales(facturadoAOtro(anexos, n), null, `«${n}» no está en el anexo y no se marca`);
}

console.log('\nEn el cruce: la empresa facturada a otro deja de salir como pendiente');

const terceros = new Map([['900111111', 'MERCADOS UNO A'], ['800244387', 'ARCOS DORADOS COLOMBIA S.A.S.']]);
const empresas = [
  { codigo: 'uno', nombre: 'Mercados Uno A', nit: '900111111', certificados: 30 },
  { codigo: 'arc', nombre: 'ARCOS DORADOS COLOMBIA S.A.S.', nit: '800244387', certificados: 40 },
];
/* Ninguna de las dos tiene factura propia en el periodo. */
const sinFacturas = comprasPorTercero([]);

const conAnexo = conciliar(empresas, sinFacturas, terceros, null, null, anexos, '2026-11');
const sinAnexo = conciliar(empresas, sinFacturas, terceros);
const de = (r, c) => r.empresas.find((x) => x.codigo === c);

iguales(de(conAnexo, 'uno').estado, 'facturado_a_un_tercero',
  'Mercados Uno A sale como facturada a un tercero, no como sin facturar');
iguales(de(conAnexo, 'uno').facturado_a, 'Sanilab IPS S.A.S.', 'y se dice a nombre de quién');
iguales(de(conAnexo, 'arc').estado, 'sin_factura_en_el_periodo',
  'Arcos Dorados, que no está en el anexo, sigue saliendo como sin factura');

iguales(de(sinAnexo, 'uno').estado, 'sin_factura_en_el_periodo',
  'y SIN el anexo el cruce se comporta como antes: no se inventa la corrección');

console.log('\nY deja de inflar las certificaciones sin facturar, que tienen meta');

/* Las dos tienen factura propia en el periodo, pero de algo que no es un
   curso: un trámite. Por ahí la fila sí llegaba con toda su certificación
   contando como pendiente de cobro. */
const tramite = (nit) => ({
  name: 'FV-9-' + nit, date: '2026-11-10', annulled: false,
  customer: { identification: nit }, total: 300000, balance: 0,
  items: [{ code: '99999', description: 'TRAMITE INVIMA', quantity: 1, price: 300000, total: 300000 }],
});
const conTramite = comprasPorTercero([tramite('900111111'), tramite('800244387')]);

const antes = conciliar(empresas, conTramite, terceros);
iguales(de(antes, 'uno').estado, 'certifica_sin_facturar',
  'sin el anexo, Mercados Uno A salía como «certificó y no se facturó»');
iguales(de(antes, 'uno').sin_facturar, 30,
  'y sus 30 certificaciones sumaban al indicador que ahora tiene meta');

const r2 = conciliar(empresas, conTramite, terceros, null, null, anexos, '2026-11');
iguales(de(r2, 'uno').estado, 'facturado_a_un_tercero', 'con el anexo, ya no');
iguales(de(r2, 'uno').sin_facturar, 0,
  'y no se sale a cobrar: ya está en la factura de Sanilab');
iguales(de(r2, 'uno').sin_facturar_antes_del_tercero, 30,
  'pero no se borra: queda escrito cuánto era, porque BPM tiene que separarlo');
iguales(de(r2, 'arc').sin_facturar, 40,
  'y a Arcos Dorados, que no está en el anexo, no se le quita nada');
cierto(r2.resumen.facturado_a_un_tercero >= 1, 'el resumen las cuenta aparte');
cierto(r2.resumen.comparables >= 2,
  'y siguen contando como comparables: no desaparecen del denominador');

console.log('\nUn NIT que no está en Siigo porque paga otro no es un error de datos');

/* Este es el caso real: El Mortiño y Mercados Uno A no aparecen en Siigo, y el
   cruce los mandaba a «corregir el NIT». No hay nada que corregir: no están
   porque nunca se les emite una factura a ellos. */
const tercerosSinEllas = new Map([['800244387', 'ARCOS DORADOS COLOMBIA S.A.S.']]);
const conDesconocidas = [
  { codigo: 'mor', nombre: 'Compañía Lechera El Mortiño', nit: '900222222', certificados: 8 },
  { codigo: 'otr', nombre: 'Empresa Que No Está En El Anexo', nit: '900333333', certificados: 5 },
  { codigo: 'nin', nombre: 'Mercados Uno A', nit: null, certificados: 2 },
];
const r3 = conciliar(conDesconocidas, comprasPorTercero([]), tercerosSinEllas, null, null, anexos, '2026-11');
const d3 = (c) => r3.empresas.find((x) => x.codigo === c);

iguales(d3('mor').estado, 'facturado_a_un_tercero',
  'El Mortiño no está en Siigo porque paga Sanilab, no porque el NIT esté mal');
iguales(d3('mor').facturado_a, 'Sanilab IPS S.A.S.', 'y se dice quién paga');
iguales(d3('nin').estado, 'facturado_a_un_tercero',
  'y lo mismo si la plataforma ni siquiera tiene su NIT');
iguales(d3('otr').estado, 'nit_no_resuelto',
  'pero una empresa que no está en el anexo sigue saliendo a corregir');

const sinAnexo3 = conciliar(conDesconocidas, comprasPorTercero([]), tercerosSinEllas);
iguales(sinAnexo3.empresas.find((x) => x.codigo === 'mor').estado, 'nit_no_resuelto',
  'y sin el anexo, el cruce se comporta como antes');
iguales(sinAnexo3.empresas.find((x) => x.codigo === 'nin').estado, 'sin_nit',
  'también en el caso de la que no tiene NIT');

console.log('\nY al que paga se le suma lo que paga: el otro lado del mismo error');

/* Marcar a Mercados Uno A como facturada a Sanilab explica por qué ELLA no
   tiene factura. No explica por qué SANILAB factura de más: su factura cubre
   las certificaciones de las tres empresas que paga. Es literalmente lo que
   la Gerencia escribió sobre las 169 facturadas de más. */
const tercerosPag = new Map([['900999999', 'SANILAB IPS SAS']]);
const conPagador = [
  { codigo: 'san', nombre: 'Sanilab IPS', nit: '900999999', certificados: 6 },
  { codigo: 'mor', nombre: 'Compañía Lechera El Mortiño', nit: '900222222', certificados: 8 },
  { codigo: 'uno', nombre: 'Mercados Uno A', nit: '900111111', certificados: 2 },
];
const facturaDeSanilab = comprasPorTercero([{
  name: 'FV-1-9', date: '2026-11-10', annulled: false,
  customer: { identification: '900999999' }, total: 280000, balance: 0,
  items: [{ code: '21002', description: 'APP DE MANIPULACION DE ALIMENTOS VIRTUAL',
            quantity: 14, price: 20000, total: 280000 }],
}]);

const sinA = conciliar(conPagador, facturaDeSanilab, tercerosPag);
const conA = conciliar(conPagador, facturaDeSanilab, tercerosPag, null, null, anexos, '2026-11');
const dp = (r, c) => r.empresas.find((x) => x.codigo === c);

iguales(dp(sinA, 'san').diferencia, 8,
  'sin el anexo, Sanilab aparece facturando 8 de más');
iguales(dp(conA, 'san').diferencia, -2,
  'con el anexo, las 10 de las otras dos se suman a lo esperado y quedan -2 reales');
iguales(dp(conA, 'san').diferencia_antes_de_terceros, 8,
  'y el +8 original no se borra: queda publicado al lado');
iguales(dp(conA, 'san').certificaciones_de_terceros, 10, 'las certificaciones añadidas');
iguales(dp(conA, 'san').paga_por_otras.map((x) => x.empresa).sort(),
  ['Compañía Lechera El Mortiño', 'Mercados Uno A'],
  'con el nombre de cada empresa, para que BPM pueda comprobarlo una por una');
cierto(/El Mortiño \(8\)/.test(dp(conA, 'san').nota_pagador),
  'y la nota dice cuántas pone cada una');

/* Y lo que NO debe pasar. */
iguales(dp(conA, 'mor').diferencia_antes_de_terceros, undefined,
  'a la empresa pagada no se le toca la diferencia: no tiene factura propia');
const arcos = conciliar(
  [...conPagador, { codigo: 'arc', nombre: 'ARCOS DORADOS COLOMBIA S.A.S.', nit: '800244387', certificados: 40 }],
  facturaDeSanilab, new Map([...tercerosPag, ['800244387', 'ARCOS DORADOS COLOMBIA S.A.S.']]),
  null, null, anexos, '2026-11');
iguales(arcos.empresas.find((x) => x.codigo === 'arc').certificaciones_de_terceros, undefined,
  'y a una empresa que no paga por nadie no se le suma nada');

console.log('\nCuando el ajuste hace que cuadre, se dice que era un descuadre aparente');

const justo = conciliar(conPagador, comprasPorTercero([{
  name: 'FV-1-10', date: '2026-11-10', annulled: false,
  customer: { identification: '900999999' }, total: 320000, balance: 0,
  items: [{ code: '21002', description: 'APP', quantity: 16, price: 20000, total: 320000 }],
}]), tercerosPag, null, null, anexos, '2026-11');
iguales(dp(justo, 'san').diferencia, 0, '6 propias más 10 de terceros contra 16 facturadas: cuadra');
iguales(dp(justo, 'san').estado, 'cuadra_contando_a_quien_paga',
  'y el estado lo dice, en vez de hacerlo pasar por un cuadre normal');
cierto(justo.resumen.comparables >= 3, 'y sigue contando como comparable');

console.log(fallos ? `\n${fallos} fallos\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
