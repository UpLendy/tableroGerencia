/* Pruebas de la conciliación. Sin red: los datos van escritos aquí, con la
   forma real que devuelve Siigo. Lo que se comprueba no es que el código
   corra, sino que NO afirme cosas que no puede saber. */
import { fichaDelCorte } from '../api/chat.mjs';
import { readFileSync } from 'node:fs';
import { incoherencias, ESTADOS_DE_EMPRESA, ESTADOS_COMPARABLES, facturaDelRenglon } from '../scripts/conciliacion.mjs';
import { resolverNit, comprasPorTercero, conciliar, cartera, CONSUMIDOR_FINAL,
         unidadesPorTerceroYMes, saldoAcumulado, UMBRAL_MENUDO, mejorNombre, nombreInservible, esViaConsumidorFinal, VIA_CONSUMIDOR_FINAL, coberturaViaConsumidorFinal, saldosAFavor, carteraNeta, pagosRecibidos } from '../scripts/conciliacion.mjs';

import { alertasDeCartera } from '../scripts/alertas.mjs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  console.log((bien ? '  ok   ' : '  FALLA ') + q);
  if (!bien) { console.log('    esperado: ' + JSON.stringify(b)); console.log('    obtenido: ' + JSON.stringify(a)); fallos++; }
};

const terceros = new Map([
  ['800244387', 'ARCOS DORADOS COLOMBIA S.A'],
  ['900445797', 'PRODUEMPAK S.A.S'],
  ['891300959', 'SUCROAL S.A'],
  ['900000001', 'OTRA EMPRESA SAS'],
]);

console.log('\n-- el dígito de verificación --');
iguales(resolverNit('800244387', terceros), '800244387', 'sin dígito, tal cual');
iguales(resolverNit('8002443871', terceros), '800244387', 'con dígito pegado, se quita');
iguales(resolverNit('900445797-6', terceros), '900445797', 'con guion, se limpia y se quita');
iguales(resolverNit('7897879879789', terceros), null, 'documento mal escrito: no se empareja');
iguales(resolverNit('', terceros), null, 'sin documento: no se empareja');
iguales(resolverNit('999999999', terceros), null, 'no está en Siigo: no se inventa');

const factura = (nit, lineas, extra = {}) => ({
  name: 'FV-1-1', date: '2026-10-15', annulled: false,
  customer: { identification: nit },
  total: lineas.reduce((a, l) => a + l.price * l.quantity, 0),
  balance: 0,
  items: lineas.map((l) => ({ ...l, total: l.price * l.quantity })),
  ...extra,
});

console.log('\n-- la comparación --');
{
  const facturas = [
    factura('800244387', [{ code: '21002', quantity: 207, price: 10500 }]),
    factura('891300959', [{ code: '21002', quantity: 25, price: 14500 }]),
    factura('900445797', [{ code: '21007', quantity: 3, price: 45000 }]),
    factura('900000001', [{ code: '20001', quantity: 2, price: 80000 }]),
  ];
  const empresas = [
    { codigo: '8ac087', nombre: 'ARCOS DORADOS COLOMBIA S.A.S.', nit: '8002443871', certificados: 353 },
    { codigo: '7016fa', nombre: 'SUCROAL S.A', nit: '8913009598', certificados: 25 },
    { codigo: '9b149c', nombre: 'Produempak EFC', nit: '900445797-6', certificados: 6 },
    { codigo: '1f2ad1', nombre: 'Centro Aseo', nit: null, certificados: 39 },
    { codigo: 'xxxxxx', nombre: 'Fantasma SAS', nit: '7897879879789', certificados: 4 },
  ];
  const r = conciliar(empresas, comprasPorTercero(facturas), terceros);
  const de = (c) => r.empresas.find((x) => x.codigo === c);

  iguales(de('7016fa').estado, 'cuadra', '25 certificaciones y 25 unidades: cuadra');
  iguales(de('8ac087').estado, 'difiere', '353 contra 207: difiere');
  iguales(de('8ac087').diferencia, -146, 'y la diferencia es -146');
  iguales(de('9b149c').estado, 'no_comparable_por_paquetes',
          'con paquetes NO se declara cuadrada ni descuadrada');
  iguales(de('9b149c').diferencia, null, 'y la diferencia se deja en null, no en cero');
  iguales(de('1f2ad1').estado, 'sin_nit', 'sin documento: se reporta, no se adivina');
  iguales(de('xxxxxx').estado, 'nit_no_resuelto', 'documento mal escrito: tampoco se adivina');
  iguales(r.resumen.solo_en_siigo, 0, 'una compra que no es curso no cuenta como huérfana');
}

console.log('\n-- el canal particular --');
{
  const facturas = [
    factura(CONSUMIDOR_FINAL, [{ code: '21002', quantity: 1, price: 1572008 }]),
    factura(CONSUMIDOR_FINAL, [{ code: '21002', quantity: 1, price: 168000 }]),
  ];
  const r = conciliar([], comprasPorTercero(facturas), terceros);
  iguales(r.particular.valor_facturado, 1740008, 'se suma por valor');
  iguales(r.empresas.length, 0, 'y consumidor final no entra como empresa');
  iguales(/valor y no por cantidad/.test(r.particular.nota), true, 'y queda dicho por qué');
}

console.log('\n-- facturó curso y no es empresa del tablero --');
{
  const facturas = [factura('900000001', [{ code: '21002', quantity: 9, price: 16000 }])];
  const r = conciliar([], comprasPorTercero(facturas), terceros);
  iguales(r.solo_en_siigo.length, 1, 'se reporta aparte');
  iguales(r.solo_en_siigo[0].unidades, 9, 'con sus unidades');
}

console.log('\n-- las anuladas --');
{
  const facturas = [
    factura('891300959', [{ code: '21002', quantity: 25, price: 14500 }]),
    { ...factura('891300959', [{ code: '21002', quantity: 99, price: 14500 }]), annulled: true },
  ];
  /* conciliar() recibe ya filtradas; esto comprueba que el filtro es del
     llamador y que si llega una anulada, se nota. */
  const soloVivas = facturas.filter((f) => f.annulled !== true);
  const r = conciliar([{ codigo: 'a', nombre: 'SUCROAL S.A', nit: '891300959', certificados: 25 }],
                      comprasPorTercero(soloVivas), terceros);
  iguales(r.empresas[0].estado, 'cuadra', 'la anulada no entra');
}

console.log('\n-- la cartera --');
{
  const f = [
    { name: 'FV-1-1', date: '2026-10-01', customer: { identification: '800244387' }, total: 100000, balance: 100000, items: [] },
    { name: 'FV-1-2', date: '2026-11-10', customer: { identification: '800244387' }, total: 50000, balance: 20000, items: [] },
    { name: 'FV-1-3', date: '2026-11-10', customer: { identification: '891300959' }, total: 80000, balance: 0, items: [] },
  ];
  const c = cartera(f, terceros, '2026-11-20');
  iguales(c.total, 120000, 'solo suma lo que tiene saldo');
  iguales(c.terceros, 1, 'y solo los terceros que deben');
  iguales(c.por_antiguedad['mas de 90'], 0, 'octubre a noviembre no es más de 90 días');
  iguales(c.por_antiguedad['31 a 60'], 100000, 'la del 1 de octubre cae en 31 a 60');
  iguales(c.por_antiguedad['hasta 30'], 20000, 'la del 10 de noviembre, en hasta 30');
  iguales(c.mayores[0].mas_vieja_dias, 50, 'y se reporta la más vieja de cada tercero');
}

/* ------------------------------------------------------------------
   Los veinte centavos de MALL PLAZA: un cliente que ya pagó no puede
   seguir en la lista de quien debe (lo que reportó BPM el 21 de diciembre)
   ------------------------------------------------------------------ */
console.log('\n-- el residuo de redondeo no es deuda --');
{
  const f = [
    /* Pagada del todo salvo veinte centavos, que es lo que paso de verdad. */
    { name: 'FV-9-1', date: '2026-11-22', customer: { identification: '900155107' }, total: 37468340, balance: 0.2, items: [] },
    /* Y un cliente que si debe, para que se vea que no se borra de mas. */
    { name: 'FV-9-2', date: '2026-11-22', customer: { identification: '800244387' }, total: 500000, balance: 500000, items: [] },
  ];
  const c = cartera(f, terceros, '2026-12-21');
  iguales(c.terceros, 1, 'el que dejó veinte centavos sale de la lista de deudores');
  iguales(c.detalle.length, 1, 'y tampoco queda en el detalle por tercero');
  iguales(c.detalle.some((d) => d.nit === '900155107'), false, 'por NIT: el que pagó no está');
  iguales(c.total, 500000, 'el total no arrastra los centavos');
  iguales(c.residuos_de_redondeo, 1, 'se cuenta el residuo descartado');
  iguales(Math.round(c.valor_de_los_residuos * 100) / 100, 0.2, 'y se publica cuánto valía');
  iguales(c.detalle.every((d) => d.saldo >= 1), true, 'ningún tercero publicado con saldo de centavos');
  /* El que SI debe no se toca: un peso es el limite, no mil. */
  const g = cartera([{ name: 'FV-9-3', date: '2026-11-22', customer: { identification: '800244387' }, total: 490, balance: 490, items: [] }],
    terceros, '2026-12-21');
  iguales(g.terceros, 1, 'cuatrocientos noventa pesos sí son deuda y se publican');
  iguales(g.residuos_de_redondeo, 0, 'y no se cuentan como residuo');
  /* La suma de los tramos tiene que seguir cuadrando con el total. */
  const suma = Object.values(c.por_antiguedad).reduce((a, x) => a + x, 0);
  iguales(Math.round(suma), Math.round(c.total), 'los tramos siguen cuadrando con el total');
}

console.log('');


console.log('-- la cartera no puede llegar a la vista de Equipo --');
{
  const { despojarParaEquipo, fugasDeEquipo } = await import('../scripts/vista.mjs');
  const corte = {
    corte: '2026-11-18', regla: 'r',
    meses: [{ id: '2026-11', cert: 10, personas: 9, ingreso: 200000, canal: { emp: 5, par: 5 } }],
    cartera: {
      total: 18713373, terceros: 14,
      por_antiguedad: { 'hasta 30': 1000, 'mas de 90': 17713373 },
      mayores: [{ nit: '900155107', nombre: 'UN CLIENTE SAS', saldo: 6383160, facturas: 7, mas_vieja_dias: 95 }],
    },
    alertas: [],
  };
  const equipo = despojarParaEquipo(corte);
  iguales(equipo.cartera, undefined, 'se quita el bloque entero, no campo por campo');
  iguales(corte.cartera.total, 18713373, 'y no se muta el original: Gerencia la sigue viendo');
  /* El detector recorre el corte buscando cualquier cosa con aspecto de
     dinero. Si mañana alguien mete la cartera en otro sitio, lo encuentra. */
  const fugas = fugasDeEquipo(equipo);
  iguales(fugas.length, 0, 'y el detector de fugas no encuentra dinero suelto');
  iguales(fugasDeEquipo(corte).length > 0, true, 'que sí lo encuentra si la cartera se cuela');
}

console.log('');


console.log('-- lo facturado mes a mes --');
{
  const { facturadoPorMes } = await import('../scripts/conciliacion.mjs');
  const f = [
    { date: '2026-10-05', total: 100000, balance: 0,
      items: [{ code: '21002', quantity: 5, price: 20000, total: 100000 }] },
    { date: '2026-10-20', total: 50000, balance: 50000,
      items: [{ code: '20001', quantity: 1, price: 50000, total: 50000 }] },
    { date: '2026-09-01', total: 30000, balance: 0, items: [] },
    { date: '', total: 999, balance: 0, items: [] },
  ];
  const r = facturadoPorMes(f);
  iguales(r['2026-10'].facturado, 150000, 'suma lo facturado del mes');
  iguales(r['2026-10'].cobrado, 100000, 'y lo cobrado es lo facturado menos el saldo de hoy');
  iguales(r['2026-10'].facturas, 2, 'cuenta las facturas');
  iguales(r['2026-10'].por_codigo['21002'].cantidad, 5, 'y guarda el desglose por código');
  iguales(Object.keys(r).sort(), ['2026-09', '2026-10'], 'una factura sin fecha no inventa un mes');
}

console.log('');

if (fallos) { console.log('  ' + fallos + ' fallo(s)\n'); process.exit(1); }

console.log('\n-- facturacion a mes vencido --');
{
  /* El caso de Arcos Dorados: certifica 353 en octubre, en octubre se le
     facturan 207 y en noviembre 329. Cruzar por fecha de factura lo declara
     descuadrado en 146; lo que pasa es que se le factura a mes vencido. */
  const octubre = [factura('800244387', [{ code: '21002', quantity: 207, price: 10500 }])];
  const noviembre = [factura('800244387', [{ code: '21002', quantity: 329, price: 10500 }])];
  const emp = [{ codigo: '8ac087', nombre: 'ARCOS DORADOS', nit: '800244387', certificados: 353 }];
  const t = new Map([['800244387', 'ARCOS DORADOS COLOMBIA S.A']]);

  const sinSiguiente = conciliar(emp, comprasPorTercero(octubre), t);
  iguales(sinSiguiente.empresas[0].diferencia, -146, 'sin el mes siguiente, la diferencia es -146');
  iguales(sinSiguiente.empresas[0].posible_desfase, undefined, 'y no se señala nada, porque no hay con que');

  const con = conciliar(emp, comprasPorTercero(octubre), t, comprasPorTercero(noviembre));
  const e = con.empresas[0];
  iguales(e.unidades_mes_siguiente, 329, 'con el mes siguiente, se publica lo facturado en noviembre');
  iguales(e.posible_desfase, true, 'y se marca como posible desfase');
  iguales(e.diferencia_si_mes_vencido, -24, 'con la diferencia que quedaria: -24');
  iguales(e.diferencia, -146, 'la diferencia por fecha de factura se conserva, no se reescribe');
  iguales(con.resumen.posible_desfase, 1, 'y el resumen los cuenta');
}
{
  /* Si el mes siguiente NO explica la diferencia, no se marca nada. Esto es
     lo que evita que la señal se dispare siempre y deje de significar algo. */
  const octubre = [factura('900111222', [{ code: '21002', quantity: 50, price: 14000 }])];
  const noviembre = [factura('900111222', [{ code: '21002', quantity: 3, price: 14000 }])];
  const emp = [{ codigo: 'abc123', nombre: 'OTRA', nit: '900111222', certificados: 100 }];
  const t = new Map([['900111222', 'OTRA SAS']]);
  const c = conciliar(emp, comprasPorTercero(octubre), t, comprasPorTercero(noviembre));
  iguales(c.empresas[0].posible_desfase, undefined, 'si el mes siguiente no lo explica, no se marca');
  iguales(c.resumen.posible_desfase, 0, 'y el resumen no lo cuenta');
}
{
  /* Una empresa que cuadra en su propio mes no se marca aunque el mes
     siguiente traiga algo: ya cuadraba. */
  const octubre = [factura('900111222', [{ code: '21002', quantity: 100, price: 14000 }])];
  const noviembre = [factura('900111222', [{ code: '21002', quantity: 100, price: 14000 }])];
  const emp = [{ codigo: 'abc123', nombre: 'OTRA', nit: '900111222', certificados: 100 }];
  const t = new Map([['900111222', 'OTRA SAS']]);
  const c = conciliar(emp, comprasPorTercero(octubre), t, comprasPorTercero(noviembre));
  iguales(c.empresas[0].estado, 'cuadra', 'sigue cuadrando');
  iguales(c.empresas[0].posible_desfase, undefined, 'y no se marca desfase');
}

{
  /* El falso positivo que casi se publica: una empresa a la que se le factura
     DE MAS en su mes y nada al siguiente. Cero queda cerca de cualquier
     numero pequeno, asi que una regla de distancias la marcaba como desfase y
     presentaba un -91 inventado en vez del +95 real. */
  const octubre = [factura('900333444', [{ code: '21002', quantity: 186, price: 11000 }])];
  const noviembre = [];
  const emp = [{ codigo: 'rf', nombre: 'ROYAL FILMS', nit: '900333444', certificados: 91 }];
  const t = new Map([['900333444', 'ROYAL FILMS S.A.S']]);
  const c = conciliar(emp, comprasPorTercero(octubre), t, comprasPorTercero(noviembre));
  iguales(c.empresas[0].posible_desfase, undefined, 'sin facturacion el mes siguiente no hay desfase que valga');
  iguales(c.empresas[0].diferencia, 95, 'y la diferencia real se conserva');
}
{
  /* Parecido no es igual: 7 contra 9 es un 22 % de diferencia y eso ya no es
     un desfase limpio, es otra cosa que hay que mirar. */
  const octubre = [factura('900555666', [{ code: '21002', quantity: 31, price: 11500 }])];
  const noviembre = [factura('900555666', [{ code: '21002', quantity: 7, price: 11500 }])];
  const emp = [{ codigo: 'cp', nombre: 'CINEPOLIS', nit: '900555666', certificados: 9 }];
  const t = new Map([['900555666', 'Cinepolis']]);
  const c = conciliar(emp, comprasPorTercero(octubre), t, comprasPorTercero(noviembre));
  iguales(c.empresas[0].posible_desfase, undefined, 'una diferencia del 22 % no se declara desfase');
}

{
  /* El caso que BPM pidio probar: una empresa facturada a mes vencido a la
     que, aun asi, le queda faltando. Arcos Dorados certifica 353, se le
     facturan 207 en octubre y 329 en noviembre: el desfase explica 122, pero
     quedan 24 sin facturar y esos 24 NO se pueden perdonar.
     Descontar la empresa entera por estar marcada como mes vencido fue
     exactamente el error que nos señalaron. */
  const octubre = [factura('800244387', [{ code: '21002', quantity: 207, price: 10500 }])];
  const noviembre = [factura('800244387', [{ code: '21002', quantity: 329, price: 10500 }])];
  const emp = [{ codigo: '8ac087', nombre: 'ARCOS DORADOS', nit: '800244387', certificados: 353 }];
  const t = new Map([['800244387', 'ARCOS DORADOS COLOMBIA S.A']]);
  const c = conciliar(emp, comprasPorTercero(octubre), t, comprasPorTercero(noviembre));
  const e = c.empresas[0];
  iguales(e.posible_desfase, true, 'se marca el mes vencido');
  iguales(e.sin_facturar, 24, 'pero le siguen faltando 24, no cero');
  iguales(e.valor_sin_facturar, 252000, 'y 24 a $10.500 son $252.000');
  iguales(c.resumen.sin_facturar, 24, 'el resumen cuenta el residuo, no el bruto de 146');
  iguales(c.resumen.valor_sin_facturar, 252000, 'y su valor');
}
{
  /* Y cuando el mes vencido lo explica entero, no queda nada. */
  const octubre = [factura('900111222', [{ code: '21002', quantity: 0, price: 14000 }])];
  const noviembre = [factura('900111222', [{ code: '21002', quantity: 40, price: 14000 }])];
  const emp = [{ codigo: 'x', nombre: 'EXACTA', nit: '900111222', certificados: 40 }];
  const t = new Map([['900111222', 'EXACTA SAS']]);
  const c = conciliar(emp, comprasPorTercero(octubre), t, comprasPorTercero(noviembre));
  iguales(c.empresas[0].sin_facturar, 0, 'si el mes siguiente lo cubre entero, no falta nada');
}
{
  /* Las filas que no tienen diferencia —sin NIT, o paquete— no pueden
     envenenar el total con un NaN. */
  const emp = [{ codigo: 'y', nombre: 'SIN DOC', nit: null, certificados: 50 }];
  const c = conciliar(emp, new Map(), new Map(), new Map());
  iguales(c.empresas[0].sin_facturar, 0, 'una empresa sin NIT no suma al faltante');
  iguales(Number.isFinite(c.resumen.sin_facturar), true, 'y el total sigue siendo un numero');
}

console.log('\n-- la cartera publica a todos, no a quince --');
{
  const fs = [];
  for (let i = 0; i < 20; i++)
    fs.push(factura('90000000' + i, [{ code: '21002', quantity: 1, price: 1000 }],
      { balance: 1000 * (20 - i), date: '2026-10-15' }));
  const c = cartera(fs, new Map(), '2026-11-18');
  iguales(c.detalle.length, 20, 'el detalle trae los veinte terceros');
  iguales(c.mayores.length, 15, 'y mayores sigue siendo el top quince');
  iguales(c.detalle[0].por_antiguedad['31 a 60'], 20000, 'cada tercero trae su reparto por tramo');
  const suma = c.detalle.reduce((a, x) => a + x.saldo, 0);
  iguales(Math.round(suma), Math.round(c.total), 'el detalle suma exactamente el total');
}



console.log('\n-- las que van dentro de la factura a consumidor final --');
{
  /* BPM confirmo que Punto Empleo, Normandy y GESA no se facturan aparte.
     Buscarles factura propia es buscar algo que no existe, asi que no pueden
     salir como "sin factura en el mes" ni como "NIT no resuelto". */
  const emp = [
    { codigo: 'pe', nombre: 'PUNTO EMPLEO S.A.S.', nit: null, certificados: 12 },
    { codigo: '14f27a', nombre: 'GESA GESTIONES ADMINISTRATIVAS', nit: '9017939810', certificados: 15 },
    { codigo: 'nm', nombre: 'Normandy S.A.', nit: null, certificados: 7 },
    { codigo: 'ok', nombre: 'OTRA SAS', nit: null, certificados: 5 },
  ];
  const c = conciliar(emp, new Map(), new Map());
  const por = (cod) => c.empresas.find((e) => e.codigo === cod).estado;
  iguales(por('pe'), 'via_consumidor_final', 'Punto Empleo no se busca aparte');
  iguales(por('14f27a'), 'via_consumidor_final', 'GESA tampoco, aunque tenga un NIT invalido');
  iguales(por('nm'), 'via_consumidor_final', 'Normandy tampoco');
  iguales(por('ok'), 'sin_nit', 'pero una empresa normal sin NIT sigue saliendo como tal');
  iguales(c.resumen.via_consumidor_final, 3, 'y el resumen las cuenta aparte');
  iguales(c.resumen.sin_nit, 1, 'sin inflar el conteo de las que hay que corregir');
}

{
  /* Cada empresa tiene que caer en exactamente un estado, y el resumen tiene
     que sumarlos todos. Añadir un estado nuevo y olvidarlo en el resumen fue
     un error real; esto lo caza sin depender de que alguien se acuerde. */
  const emp = [
    { codigo: 'a', nombre: 'CUADRA', nit: '800244387', certificados: 10 },
    { codigo: 'b', nombre: 'SIN DOC', nit: null, certificados: 5 },
    { codigo: 'c', nombre: 'GESA', nit: null, certificados: 3 },
    { codigo: 'd', nombre: 'NO ESTA', nit: '999999999', certificados: 2 },
  ];
  const fs = [factura('800244387', [{ code: '21002', quantity: 10, price: 10500 }])];
  const c = conciliar(emp, comprasPorTercero(fs), new Map([['800244387', 'ARCOS']]));
  const r = c.resumen;
  const suma = r.cuadran + r.difieren + r.no_comparables + r.certifican_sin_facturar +
               r.sin_factura_en_el_periodo + r.sin_nit + r.nit_no_resuelto +
               (r.via_consumidor_final || 0);
  iguales(suma, r.total, 'los estados del resumen suman el total de empresas');
  iguales(c.empresas.length, r.total, 'y hay una fila por empresa');
}

console.log('\n-- el caso simetrico: facturado de mas --');
{
  /* Royal Films: certifica 91 en octubre y se le facturan 186. BPM pregunta
     si eso es el servicio de septiembre facturado en octubre, o
     certificaciones hechas por fuera de la plataforma. Si en septiembre
     certifico ~186, es lo primero. */
  const octubre = [factura('900333444', [{ code: '21002', quantity: 186, price: 11000 }])];
  const emp = [{ codigo: 'rf', nombre: 'ROYAL FILMS', nit: '900333444', certificados: 91 }];
  const t = new Map([['900333444', 'ROYAL FILMS S.A.S']]);

  const sinAnterior = conciliar(emp, comprasPorTercero(octubre), t);
  iguales(sinAnterior.empresas[0].certificado_mes_anterior, undefined,
    'sin el mes anterior no se afirma nada');

  const cuadra = conciliar(emp, comprasPorTercero(octubre), t, new Map(), new Map([['rf', 180]]));
  iguales(cuadra.empresas[0].certificado_mes_anterior, 180, 'se publica lo certificado en septiembre');
  iguales(cuadra.empresas[0].facturado_corresponde_al_mes_anterior, true,
    '186 facturadas contra 180 certificadas el mes anterior: cuadra');

  const noCuadra = conciliar(emp, comprasPorTercero(octubre), t, new Map(), new Map([['rf', 20]]));
  iguales(noCuadra.empresas[0].facturado_corresponde_al_mes_anterior, undefined,
    'si en septiembre certifico 20, lo facturado no viene de alli');
  iguales(noCuadra.empresas[0].certificado_mes_anterior, 20,
    'pero el dato se publica igual, para que se vea');
}
{
  /* Sin dato del mes anterior no se inventa una explicacion. */
  const octubre = [factura('900333444', [{ code: '21002', quantity: 186, price: 11000 }])];
  const emp = [{ codigo: 'rf', nombre: 'ROYAL FILMS', nit: '900333444', certificados: 91 }];
  const t = new Map([['900333444', 'ROYAL FILMS']]);
  const c = conciliar(emp, comprasPorTercero(octubre), t, new Map(), new Map());
  iguales(c.empresas[0].facturado_corresponde_al_mes_anterior, undefined,
    'empresa sin historia el mes anterior: no se marca');
}

console.log('\n-- la serie de unidades facturadas por mes --');
{
  const fs = [
    factura('800244387', [{ code: '21002', quantity: 207, price: 10500 }], { date: '2026-10-20' }),
    factura('800244387', [{ code: '21002', quantity: 329, price: 10500 }], { date: '2026-11-14' }),
    factura('800244387', [{ code: '21002', quantity: 100, price: 10500 }], { date: '2026-09-10' }),
    factura('800244387', [{ code: '21002', quantity: 50,  price: 10500 }], { date: '2026-09-25' }),
    /* Una anulada no cuenta, y una linea que no es curso tampoco. */
    factura('800244387', [{ code: '21002', quantity: 999, price: 10500 }], { date: '2026-10-05', annulled: true }),
    factura('800244387', [{ code: '21010', quantity: 7,   price: 1000  }], { date: '2026-10-05' }),
  ];
  const m = unidadesPorTerceroYMes(fs);
  const s = m.get('800244387');
  iguales(s['2026-09'], 150, 'suma las dos facturas de septiembre');
  iguales(s['2026-10'], 207, 'octubre, sin la anulada ni la linea que no es curso');
  iguales(s['2026-11'], 329, 'y noviembre');
  iguales(m.size, 1, 'un solo tercero');
}
{
  const m = unidadesPorTerceroYMes([
    factura('900111222', [{ code: '21002', quantity: 5, price: 1000 }], { date: '' }),
  ]);
  iguales(m.size, 0, 'una factura sin fecha no entra en ninguna serie');
}

console.log('\n-- el saldo, medido en meses --');
{
  /* Dos empresas con el MISMO saldo en unidades y gravedad muy distinta. */
  const historia = { meses: {} };
  for (const m of ['2026-08', '2026-09', '2026-10']) {
    historia.meses[m] = { por_empresa: { grande: 300, chica: 10 } };
  }
  const unidades = new Map([
    ['800000001', { '2026-09': 300, '2026-10': 300, '2026-11': 0 }],   // le falta un mes
    ['800000002', { '2026-09': 0, '2026-10': 0, '2026-11': 0 }],       // no se le factura nunca
  ]);
  const empresas = [
    { codigo: 'grande', nombre: 'GRANDE', nit: '800000001' },
    { codigo: 'chica', nombre: 'CHICA', nit: '800000002' },
  ];
  const t = new Map([['800000001', 'G'], ['800000002', 'C']]);
  const r = saldoAcumulado({ historia, unidades, empresas, terceros: t, hasta: '2026-10', meses: 3 });
  const de = (c) => r.empresas.find((x) => x.codigo === c);
  iguales(de('grande').saldo, 300, 'la grande arrastra 300 unidades');
  iguales(de('grande').meses_sin_facturar, 1, 'que es un mes de su volumen');
  iguales(de('chica').saldo, 30, 'la chica solo 30');
  iguales(de('chica').meses_sin_facturar, 3, 'pero son tres meses enteros sin facturarle');
  iguales(r.empresas[0].codigo, 'chica', 'y por eso la chica va primero, aunque deba menos');
}

console.log('\n-- el saldo: quien queda fuera y por que --');
{
  const historia = { meses: { '2026-10': { por_empresa: { gesa: 78, sinnit: 107, mort: 49, merc: 54, sani: 4, normal: 100 } } } };
  const unidades = new Map([
    ['901216537', { '2026-11': 60 }],   // la factura del grupo Sanilab
    ['900111222', { '2026-11': 100 }],
  ]);
  const empresas = [
    { codigo: 'gesa', nombre: 'GESA GESTIONES', nit: '9017939810' },
    { codigo: 'sinnit', nombre: 'Bioservicios S.A.S', nit: null },
    { codigo: 'mort', nombre: 'COMPAÑIA LECHERA DE EL MORTIÑO', nit: '8320084649' },
    { codigo: 'merc', nombre: 'MERCADOS  UNO A', nit: '793998765' },
    { codigo: 'sani', nombre: 'SANILAB IPS SAS', nit: '901216537' },
    { codigo: 'normal', nombre: 'NORMAL SAS', nit: '900111222' },
  ];
  const terceros = new Map([['901216537', 'No aplica'], ['900111222', 'NORMAL SAS']]);
  const r = saldoAcumulado({ historia, unidades, empresas, terceros, hasta: '2026-10', meses: 1 });
  const de = (c) => r.empresas.find((x) => x.codigo === c);

  iguales(de('gesa'), undefined, 'GESA no entra: va en la factura a consumidor final');
  iguales(r.resumen.fuera_via_consumidor_final, 1, 'y se cuenta aparte');
  iguales(de('sinnit'), undefined, 'la que no tiene NIT no entra: la pintaria como la peor deudora');
  iguales(r.resumen.fuera_sin_nit, 1, 'y tambien se cuenta aparte');

  /* Mortiño, Mercados y Sanilab son un solo grupo de facturacion: su
     certificado se suma y la factura del grupo se cuenta UNA vez. */
  const grupo = r.empresas.find((x) => x.nit_siigo === '901216537');
  iguales(grupo.certificado, 107, 'el grupo suma las certificaciones de las tres');
  iguales(grupo.facturado, 60, 'y cuenta su factura una sola vez, no tres');
  iguales(grupo.saldo, 47, 'con el saldo del grupo entero');

  iguales(de('normal').saldo, 0, 'una empresa normal sigue saliendo como siempre');
  iguales(r.resumen.saldo, 47, 'el total solo cuenta lo comparable');
}

console.log('\n-- el saldo acumulado --');
{
  /* El fallo que casi se publica: la plataforma guarda el NIT con digito de
     verificacion y Siigo sin el, asi que buscar la serie por el documento
     crudo no encuentra nada y TODA empresa sale con cero facturado, como si
     no se le hubiera facturado nunca. */
  const historia = { meses: { '2026-10': { por_empresa: { a: 353 } } } };
  const unidades = new Map([['800244387', { '2026-11': 329 }]]);
  const empresas = [{ codigo: 'a', nombre: 'ARCOS', nit: '8002443871' }];
  const terceros = new Map([['800244387', 'ARCOS DORADOS COLOMBIA S.A']]);

  const sinMaestro = saldoAcumulado({ historia, unidades, empresas, hasta: '2026-10', meses: 1 });
  iguales(sinMaestro.empresas[0].facturado, 0, 'sin el maestro de terceros no encuentra la serie');

  const con = saldoAcumulado({ historia, unidades, empresas, terceros, hasta: '2026-10', meses: 1 });
  iguales(con.empresas[0].facturado, 329, 'con el maestro resuelve el digito y encuentra las 329');
  iguales(con.empresas[0].saldo, 24, 'y el saldo son 24, no 353');
}
{
  const historia = { meses: {
    '2026-08': { por_empresa: { a: 100, b: 50 } },
    '2026-09': { por_empresa: { a: 100, b: 50 } },
    '2026-10': { por_empresa: { a: 100, b: 50 } },
  } };
  /* A la empresa a se le factura a mes vencido y completo: cert de agosto en
     septiembre, etc. Saldo cero aunque mes contra mes nunca cuadre. */
  const unidades = new Map([
    ['800000001', { '2026-09': 100, '2026-10': 100, '2026-11': 100 }],
    ['800000002', { '2026-09': 50, '2026-10': 0, '2026-11': 0 }],
  ]);
  const empresas = [
    { codigo: 'a', nombre: 'AL DIA SAS', nit: '800000001' },
    { codigo: 'b', nombre: 'DEBE SAS', nit: '800000002' },
  ];
  const r = saldoAcumulado({ historia, unidades, empresas, hasta: '2026-10', meses: 3 });
  const de = (c) => r.empresas.find((x) => x.codigo === c);
  iguales(de('a').saldo, 0, 'facturada a mes vencido y completa: saldo cero');
  iguales(de('a').certificado, 300, 'con sus 300 certificadas');
  iguales(de('b').saldo, 100, 'la que dejo de facturar dos meses arrastra 100');
  iguales(r.resumen.saldo, 100, 'el resumen solo suma los saldos positivos');
  iguales(r.resumen.con_saldo, 1, 'y cuenta una sola empresa debiendo');
}
{
  /* Un mes sin historia no se cuenta como cero: eso inventaria un saldo. */
  const historia = { meses: { '2026-10': { por_empresa: { a: 100 } } } };
  const unidades = new Map([['800000001', { '2026-11': 100, '2026-10': 999 }]]);
  const empresas = [{ codigo: 'a', nombre: 'A', nit: '800000001' }];
  const r = saldoAcumulado({ historia, unidades, empresas, hasta: '2026-10', meses: 6 });
  iguales(r.meses, ['2026-10'], 'solo entra el mes del que hay historia');
  iguales(r.meses_sin_historia.length, 5, 'y se dice cuales faltan');
  iguales(r.empresas[0].saldo, 0, '100 certificadas contra 100 facturadas en noviembre');
}
{
  /* La ventana de facturas va corrida: si se compararan los mismos meses,
     esta empresa saldria debiendo 100 cuando esta al dia. */
  const historia = { meses: { '2026-10': { por_empresa: { a: 100 } } } };
  const unidades = new Map([['800000001', { '2026-10': 0, '2026-11': 100 }]]);
  const r = saldoAcumulado({ historia, unidades,
    empresas: [{ codigo: 'a', nombre: 'A', nit: '800000001' }], hasta: '2026-10', meses: 1 });
  iguales(r.empresas[0].facturado, 100, 'se mira la factura del mes siguiente, no la del mismo mes');
}

console.log('\n-- a igual atraso, primero el que mas pesa --');
{
  /* El tope de la ventana son seis meses, de modo que ahi se amontona todo
     lo que no se ha facturado nunca. Con cinco empresas empatadas a seis, el
     desempate decidia quien encabeza la tabla y quien sale en la tarjeta de
     «el que mas atrasado va»: con el dato del 20 de noviembre salia Sedial
     Group, con 4 certificaciones, y Grupo Exito, con 48, quedaba debajo. */
  const historia = { meses: { '2026-10': { por_empresa: { chica: 1, grande: 48, media: 4 } } } };
  const unidades = new Map();
  const empresas = [
    { codigo: 'chica',  nombre: 'Chica',   nit: '800000001' },
    { codigo: 'grande', nombre: 'Grande',  nit: '800000002' },
    { codigo: 'media',  nombre: 'Mediana', nit: '800000003' },
  ];
  const t = new Map([['800000001','A'],['800000002','B'],['800000003','C']]);
  const r = saldoAcumulado({ historia, unidades, empresas, terceros: t, hasta: '2026-10', meses: 1 });
  const deben = r.empresas.filter((e) => e.saldo > 0);
  iguales(deben.map((e) => e.nombre), ['Grande', 'Mediana', 'Chica'],
    'con el mismo atraso, mandan las unidades: primero la de 48, al final la de 1');
}

console.log('\n-- pero los meses siguen mandando sobre el tamano --');
{
  /* Ojo con el tamano de los numeros aqui: meses_sin_facturar es el saldo
     medido en meses del volumen de ESA empresa, asi que una de 500 con la
     mitad sin facturar lleva un mes, y una de una certificacion al mes con
     dos sin facturar lleva dos. La grande tiene que quedar debajo. */
  const historia = { meses: {
    '2026-09': { por_empresa: { vieja: 1 } },
    '2026-10': { por_empresa: { vieja: 1, nueva: 500 } },
  } };
  const unidades = new Map([['800000002', { '2026-11': 250 }]]);
  const empresas = [
    { codigo: 'vieja', nombre: 'Vieja y chica',  nit: '800000001' },
    { codigo: 'nueva', nombre: 'Nueva y grande', nit: '800000002' },
  ];
  const t = new Map([['800000001','A'],['800000002','B']]);
  const r = saldoAcumulado({ historia, unidades, empresas, terceros: t, hasta: '2026-10', meses: 2 });
  const deben = r.empresas.filter((e) => e.saldo > 0);
  iguales(deben[0].nombre, 'Vieja y chica',
    'la que lleva mas meses va primero aunque deba quinientas veces menos');
}

console.log('\n-- donde esta el saldo, no solo cuantas empresas --');
{
  /* «35 empresas con saldo» se lee como 35 problemas iguales. Con el dato
     del 20 de noviembre, cinco concentraban el 77 % y diecisiete tenian
     cinco o menos, cuarenta y cinco entre todas. */
  const por = (cod, n) => [cod, n];
  const h = new Map([['grande', 400], ['media', 50], ['a', 2], ['b', 1], ['c', 1]]);
  const historia = { meses: { '2026-10': { por_empresa: Object.fromEntries(h) } } };
  const empresas = [...h.keys()].map((k, i) => ({ codigo: k, nombre: k.toUpperCase(), nit: '80000000' + i }));
  const t = new Map(empresas.map((e) => [e.nit, e.nombre]));
  const r = saldoAcumulado({ historia, unidades: new Map(), empresas, terceros: t, hasta: '2026-10', meses: 1 });
  const cc = r.concentracion;
  iguales(cc.mayores, 5, 'mide las cinco mayores');
  iguales(cc.saldo_mayores, 454, 'que aqui son todas, y suman 454');
  iguales(cc.umbral_menudo, UMBRAL_MENUDO, 'el umbral de lo menudo viaja con el dato');
  iguales(cc.menudas, 3, 'tres empresas por debajo del umbral');
  iguales(cc.saldo_menudas, 4, 'y suman cuatro certificaciones entre las tres');
  iguales(cc.pct_mayores, 100, 'el porcentaje se calcula sobre el saldo total');
}

console.log('\n-- la fila de un grupo se nombra por quien factura --');
{
  /* Se llamaba «Compañia Lechera de El Mortiño» cuando quien emite la
     factura es Sanilab, y quien fuera a buscarla a Siigo no la encontraria
     a ese nombre. */
  const historia = { meses: { '2026-10': { por_empresa: { mort: 21, merc: 2, sani: 4 } } } };
  const empresas = [
    { codigo: 'mort', nombre: 'COMPAÑIA LECHERA DE EL MORTIÑO  S.A.S', nit: '8320084649' },
    { codigo: 'merc', nombre: 'MERCADOS  UNO A', nit: '793998765' },
    { codigo: 'sani', nombre: 'SANILAB IPS SAS', nit: '901216537' },
  ];
  const terceros = new Map([['901216537', 'No aplica']]);
  const r = saldoAcumulado({ historia, unidades: new Map(), empresas, terceros, hasta: '2026-10', meses: 1 });
  const fila = r.empresas.find((e) => e.nit_siigo === '901216537');
  iguales(fila.nombre, 'Grupo Sanilab', 'la fila del grupo se llama por quien emite la factura');
  iguales(fila.certificado, 27, 'y suma lo que certifican las tres');
  iguales((fila.agrupa || []).length >= 2, true, 'guardando de quienes se compone');
  iguales(r.empresas.filter((e) => e.nit_siigo === '901216537').length, 1, 'y es una sola fila, no tres');
}

console.log('\n-- el nombre del tercero: nunca «No aplica» --');

/* Cuatro NIT concretos salian asi en la cartera, y BPM los listo el 26 de
   noviembre. El dato no faltaba: esas empresas estan en la plataforma con su
   razon social. Se arregla en el dato y no al pintar, porque tapandolo en
   pantalla el chat y el conector seguian diciendo «No aplica». */
cierto(nombreInservible('No aplica') && nombreInservible('no aplica  '),
  '«No aplica» no es un nombre, venga como venga');
cierto(nombreInservible('') && nombreInservible('   ') && nombreInservible(null),
  'ni el vacio');
cierto(nombreInservible('N/A') && nombreInservible('---'),
  'ni los rellenos tipicos de un maestro de terceros');
cierto(!nombreInservible('OSYA OCUPACIONAL IPS S.A.S'),
  'un nombre de verdad si sirve');
cierto(!nombreInservible('No Aplica Ltda'),
  'y una empresa que de verdad se llame asi no se descarta: el patron es exacto');

iguales(mejorNombre('ARCOS DORADOS', 'Arcos'), 'ARCOS DORADOS',
  'manda el de Siigo, que es el del documento contable');
iguales(mejorNombre('No aplica', 'OSYA OCUPACIONAL IPS S.A.S'), 'OSYA OCUPACIONAL IPS S.A.S',
  'si el de Siigo no sirve, entra el de la plataforma');
iguales(mejorNombre('No aplica', null), null,
  'si ninguno sirve se devuelve null, para que quien pinte muestre el NIT');
iguales(mejorNombre(null, 'Grupo Sanilab'), 'Grupo Sanilab',
  'tambien cuando Siigo no trae nada');
iguales(mejorNombre('  Royal Films  ', 'otro'), 'Royal Films',
  'y se recorta, que los maestros vienen con espacios');

/* La cartera completa, con un tercero de cada clase. */
const facturasN = [
  { customer: { identification: '900641156' }, balance: 100, date: '2026-11-01', number: 1 },
  { customer: { identification: '800244387' }, balance: 200, date: '2026-11-01', number: 2 },
  { customer: { identification: '999999999' }, balance: 300, date: '2026-11-01', number: 3 },
];
const tercerosN = new Map([['900641156', 'No aplica'], ['800244387', 'ARCOS DORADOS'], ['999999999', 'No aplica']]);
const platN = new Map([['900641156', 'OSYA OCUPACIONAL IPS S.A.S']]);
const cN = cartera(facturasN, tercerosN, '2026-12-04', platN);
const porNitN = Object.fromEntries(cN.detalle.map((x) => [x.nit, x.nombre]));
iguales(porNitN['900641156'], 'OSYA OCUPACIONAL IPS S.A.S', 'el que estaba en la plataforma sale con su nombre');
iguales(porNitN['800244387'], 'ARCOS DORADOS', 'el que ya venia bien no se toca');
iguales(porNitN['999999999'], null, 'el que no esta en ninguna parte queda en null, no en «No aplica»');
cierto(!JSON.stringify(cN).includes('No aplica'),
  'y en TODO el bloque de cartera no queda ni un «No aplica»');

cierto(cartera(facturasN, tercerosN, '2026-12-04').detalle.length === 3,
  'sin los nombres de la plataforma la cartera sigue saliendo igual que antes');
cierto((cN.mayores[0].por_antiguedad || null) !== null,
  'y los mayores conservan su desglose por tramo, que la alerta de mora necesita');

console.log('\n-- las partes del cruce suman su total --');

/* BPM lo vio el 26 de noviembre: «27 + 20 + 2 + 5 = 54, no 57». Tenian razon,
   y por dos motivos a la vez. El primero: `total` cuenta TODAS las filas del
   cruce, incluidas las que quedaron fuera de la comparacion —NIT que no
   resuelve contra Siigo y las que facturan via consumidor final—, de modo que
   presentarlo como «empresas comparables» da una cuenta que no puede cuadrar.
   El segundo: las que se explican por mes vencido son un subconjunto de las
   que difieren, no una categoria mas, y sumarlas aparte cuenta doble. */
{
  const todas = new Map([
    ['A', { nombre: 'Cuadra SAS', nit: '900000001', certificados: 10 }],
    ['B', { nombre: 'Difiere SAS', nit: '891300959', certificados: 10 }],
    ['C', { nombre: 'Punto Empleo', nit: '900000003', certificados: 5 }],
  ]);
  const comprasC = new Map([
    ['900000001', { sueltas: 10, paquetes: 0, valor: 100, porCodigo: new Map() }],
    ['891300959', { sueltas: 3, paquetes: 0, valor: 30, porCodigo: new Map() }],
  ]);
  const k = conciliar([...todas.values()].map((e, i) => ({ ...e, codigo: 'C' + i })),
    comprasC, terceros, null, null);
  const r = k.resumen;
  const fuera = r.sin_nit + r.nit_no_resuelto + (r.via_consumidor_final || 0);
  cierto(typeof r.comparables === 'number', 'el resumen publica cuantas son comparables');
  iguales(r.comparables + fuera, r.total,
    'comparables + las que quedan fuera dan el total del cruce');
  iguales(r.cuadran + r.difieren + r.no_comparables + r.certifican_sin_facturar +
          r.sin_factura_en_el_periodo, r.comparables,
    'y las cinco categorias de comparacion suman exactamente las comparables');
  cierto(r.comparables <= r.total,
    'comparables nunca es mayor que el total: es un subconjunto');
}

console.log('\n-- el saldo acumulado: dos columnas y el neto --');

/* «Certificado 5.125, facturado 4.433, saldo 1.115» invita a restar, y la
   resta da 692. BPM lo marco el 26 de noviembre. El saldo no es la resta:
   suma solo lo que FALTA por facturar, empresa por empresa, sin descontar lo
   que a otras se les facturo de mas, porque una cosa no paga la otra. El
   criterio esta bien; lo que faltaba era publicar las dos columnas. */
{
  const histo = new Map([
    ['2026-10', [{ codigo: 'A', nombre: 'Falta SAS', nit: '900000001', certificados: 100 },
                 { codigo: 'B', nombre: 'Sobra SAS', nit: '891300959', certificados: 10 }]],
  ]);
  const uds = new Map([
    ['900000001', new Map([['2026-11', { sueltas: 60, paquetes: 0 }]])],
    ['891300959', new Map([['2026-11', { sueltas: 30, paquetes: 0 }]])],
  ]);
  const sa = saldoAcumulado({
    historia: histo, unidades: uds,
    empresas: [{ codigo: 'A', nombre: 'Falta SAS', nit: '900000001', certificados: 100 },
               { codigo: 'B', nombre: 'Sobra SAS', nit: '891300959', certificados: 10 }],
    terceros, hasta: '2026-10', meses: 1,
  });
  const r = sa.resumen;
  cierto(typeof r.sin_facturar === 'number' && typeof r.facturado_de_mas === 'number'
    && typeof r.neto === 'number', 'se publican las tres cifras, no solo una');
  iguales(r.neto, r.sin_facturar - r.facturado_de_mas,
    'el neto es exactamente sin facturar menos facturado de mas');
  cierto(r.sin_facturar >= 0 && r.facturado_de_mas >= 0,
    'las dos columnas son positivas: una dice lo que falta, la otra lo que sobra');
  cierto(r.sin_facturar !== r.certificado - r.facturado || r.facturado_de_mas === 0,
    'y «sin facturar» NO es certificado menos facturado cuando alguien tiene de mas');
  iguales(r.saldo, r.sin_facturar,
    'el campo viejo sigue existiendo y vale lo mismo que la columna nueva');
}

console.log('\n-- el NIT con y sin digito de verificacion --');

/* BPM pidio el 26 de noviembre «normalizar el NIT antes de cruzar con Siigo»,
   y senalo ALMACAFE como una empresa duplicada con y sin digito.

   Comprobado contra el corte publicado: ALMACAFE aparece UNA sola vez, con
   NIT 860010973. Lo que se ve como dos empresas es la misma nombrada distinto
   en cada sistema —«ALMACAFE ARMENIA» en la plataforma, «ALMACENES GENERALES
   DE DEPOSITOS DE CAFE» en Siigo— y el cruce las empareja por NIT, asi que
   cuadra. No hay nada que unificar.

   Y la normalizacion ya existe: resolverNit prueba el documento tal cual y,
   si no aparece, quitandole el digito de verificacion. Estas pruebas la fijan
   para que no se pierda. Las empresas que hoy no resuelven no son un fallo de
   formato: su documento no existe en Siigo, y eso se corrige en el dato. */
{
  const maestro = new Map([['860010973', 'ALMACENES GENERALES DE DEPOSITOS DE CAFE'],
                           ['900082907', 'SECURICOL']]);
  iguales(resolverNit('860010973', maestro), '860010973',
    'un NIT que ya viene sin digito se encuentra tal cual');
  iguales(resolverNit('8600109734', maestro), '860010973',
    'y con el digito pegado tambien: se prueba quitandoselo');
  iguales(resolverNit('860010973-4', maestro), '860010973',
    'el guion no estorba: se limpia antes de buscar');
  iguales(resolverNit('9000829070', maestro), '900082907',
    'mismo caso con otra empresa, para que no sea una coincidencia');
  iguales(resolverNit('8320084649', maestro), null,
    'y lo que no esta en Siigo devuelve null en vez de inventar un emparejamiento');
  iguales(resolverNit('', maestro), null, 'sin documento, null');
  iguales(resolverNit(null, maestro), null, 'y sin dato tampoco revienta');

  /* La prueba de que NO se unifica de mas: dos NIT distintos que comparten
     los primeros digitos no son la misma empresa. */
  const m2 = new Map([['900445797', 'PRODUEMPAK'], ['900445798', 'OTRA DISTINTA']]);
  iguales(resolverNit('900445798', m2), '900445798',
    'dos NIT parecidos siguen siendo dos empresas distintas');
}

console.log('\n-- las que facturan via consumidor final --');

/* BPM dijo el 18 de noviembre que son tres: Punto Empleo, Normandy y GESA, y
   el 26 senalo que el tablero solo mostraba dos.

   Comprobado: las tres estan en la lista desde entonces. Normandy no sale en
   pantalla porque NO CERTIFICO en el periodo, no porque falte configurarla.
   El tablero muestra las que tienen actividad; en cuanto Normandy certifique,
   aparece. Esta prueba lo deja fijado, que es lo que se puede ensenar. */
for (const nombre of ['NORMANDY S.A.S', 'Normandy', 'normandy ltda',
                      'PUNTO EMPLEO S.A.S.', 'GESA GESTIONES ADMINISTRATIVAS']) {
  cierto(esViaConsumidorFinal({ nombre, codigo: 'xxxx' }),
    `«${nombre}» se reconoce como vía consumidor final`);
}
cierto(esViaConsumidorFinal({ nombre: 'otra cosa', codigo: '14f27a' }),
  'y GESA tambien por su codigo, no solo por el nombre');
cierto(!esViaConsumidorFinal({ nombre: 'ARCOS DORADOS', codigo: '8ac087' }),
  'una empresa normal no se marca por error');
iguales(VIA_CONSUMIDOR_FINAL.nombres.length, 3,
  'son exactamente las tres que confirmo BPM: ni una mas, ni una menos');

console.log('\n-- lo que espera orden de compra no es facturacion no hecha --');

/* BPM lo marco el 26 de noviembre y entrego la lista el 28. Hay empresas que
   salian como atrasadas en el tablero cuando lo que pasa es que el cliente
   todavia no ha emitido su orden de compra. Son dos cosas distintas y
   mezclarlas hace que alguien llame a reclamar algo que no corresponde. */
{
  const anexos = {
    espera_orden_compra: [
      { cliente: 'Arcos Dorados', mes_servicio: 'Octubre 2026', personas: 100,
        valor_sin_iva: 1000000, estado: 'Espera OC' },
      { cliente: 'Arcos Dorados', mes_servicio: 'Julio 2026', personas: 500,
        valor_sin_iva: 5000000, estado: 'Espera OC de julio' },
    ],
    tarifas: [{ empresa: 'ARCOS DORADOS COLOMBIA', tarifa: 10500 }],
  };
  const emp = [{ codigo: 'A1', nombre: 'ARCOS DORADOS COLOMBIA S.A.S.', nit: '800244387', certificados: 150 }];
  /* porCodigo con un codigo de certificacion real: las sueltas se cuentan de
     ahi, no del campo «sueltas». Un Map vacio significa cero facturado. */
  const comprasDe = (n) => new Map([['800244387',
    { sueltas: n, paquetes: 0, valor: n * 10500,
      porCodigo: new Map([['21002', { cant: n, valor: n * 10500, precios: new Set([10500]) }]]) }]]);

  const sinAnexo = conciliar(emp, comprasDe(30), terceros, null, null);
  const conAnexo = conciliar(emp, comprasDe(30), terceros, null, null, anexos, '2026-10');

  iguales(sinAnexo.resumen.sin_facturar, 120, 'sin el anexo faltan 120 por facturar');
  iguales(conAnexo.resumen.sin_facturar, 20,
    'con el anexo quedan 20: las 100 de octubre esperan orden de compra');
  iguales(conAnexo.empresas[0].espera_orden_compra, 100, 'y se dice cuantas esperan');
  iguales(conAnexo.empresas[0].sin_facturar_antes_de_oc, 120,
    'conservando lo que faltaba antes de descontar, para poder auditarlo');
  iguales(conAnexo.resumen.espera_orden_compra.personas, 100,
    'el resumen publica el total en espera: no desaparece de la vista');
  cierto(/NO cuenta como facturación pendiente/i.test(conAnexo.resumen.espera_orden_compra.nota),
    'y dice expresamente que no es facturación pendiente de BPM');

  /* El mes importa: una OC de julio no explica lo que falta en octubre. */
  const julio = conciliar(emp, comprasDe(30), terceros, null, null, anexos, '2026-09');
  iguales(julio.resumen.sin_facturar, 120,
    'una orden de compra de otro mes NO descuenta en este');

  /* Y nunca se descuenta mas de lo que falta. */
  const mucho = conciliar(emp, comprasDe(30), terceros, null, null,
    { espera_orden_compra: [{ cliente: 'Arcos Dorados', mes_servicio: 'Octubre 2026', personas: 9999 }] }, '2026-10');
  iguales(mucho.resumen.sin_facturar, 0,
    'si la orden cubre mas de lo que falta, el resultado es cero y no un negativo');
}

console.log('\n-- la tarifa pactada manda sobre el precio observado --');

{
  const emp = [{ codigo: 'A1', nombre: 'ARCOS DORADOS COLOMBIA S.A.S.', nit: '800244387', certificados: 100 }];
  const compras = new Map([['800244387',
    { sueltas: 10, paquetes: 0, valor: 50000, porCodigo: new Map([['21002', { cant: 10, valor: 50000, precios: new Set([5000]) }]]) }]]);

  const sin = conciliar(emp, compras, terceros, null, null);
  const con = conciliar(emp, compras, terceros, null, null,
    { tarifas: [{ empresa: 'ARCOS DORADOS COLOMBIA', tarifa: 10500 }] }, '2026-10');

  const fSin = sin.empresas[0], fCon = con.empresas[0];
  iguales(fCon.tarifa_pactada, 10500, 'se toma la tarifa que entrego BPM');
  iguales(fCon.origen_tarifa, 'pactada con BPM', 'y se dice de donde salio');
  iguales(fSin.origen_tarifa, 'observada en las facturas',
    'sin anexo se usa la observada y tambien se dice');
  cierto(fCon.valor_sin_facturar > fSin.valor_sin_facturar,
    'el valor cambia: con 5.000 observados y 10.500 pactados, no es lo mismo');
  cierto(fCon.tarifa_observada === 5000,
    'la observada se conserva publicada, para poder comparar las dos');

  const nula = conciliar(emp, compras, terceros, null, null,
    { tarifas: [{ empresa: 'ARCOS DORADOS COLOMBIA', tarifa: null }] }, '2026-10');
  iguales(nula.empresas[0].tarifa_pactada, null,
    'una tarifa que BPM dejo en blanco no vale cero: se cae al precio observado');
  iguales(nula.empresas[0].origen_tarifa, 'observada en las facturas',
    'y se dice que se uso la observada');
}

console.log('\n-- 6.16 · saldos a favor y cartera neta --');
{
  /* Lo que cuenta aqui es UNA distincion: el dinero aplicado a una factura no
     es un saldo a favor, es la factura pagandose. Sumarlo todo dio el 8 de
     diciembre «saldos a favor» de $1.418.992.876 contra una cartera bruta de
     $103.607.813, y una cartera neta de menos 795 millones. */
  const recibo = (nit, items) => ({ customer: { identification: nit }, items });
  const aplicado = (v, factura) => ({ account: { code: '130505' }, value: v, due: { consecutive: factura } });
  const anticipo = (v) => ({ account: { code: '130505' }, value: v });

  const r = saldosAFavor([
    recibo('800244387', [aplicado(900000, 5641), anticipo(500000)]),
    recibo('800244387', [anticipo(200000)]),
    recibo('891300959', [{ account: { code: '280505' }, value: 999999 }]),  // otra cuenta
    recibo('900445797', [{ account: { code: '130505' }, value: 0 }]),       // recibo en cero
  ], { desde: '2026-11-01', hasta: '2026-11-30' });

  iguales(r.cuenta, '1305', 'se lee la cuenta de clientes, la 1305');
  iguales(r.total, 700000, 'se suman los anticipos del mismo tercero');
  iguales(r.renglones_aplicados_a_factura, 1,
    'y lo que pago una factura NO se cuenta: eso no es un saldo a favor');
  iguales(r.terceros.length, 1, 'y solo hay un tercero con saldo a favor');
  iguales(r.renglones_de_otras_cuentas, 1, 'el renglón de la 2805 se cuenta aparte, no se suma');
  iguales(r.renglones_en_cero, 1, 'y el recibo en cero también: no es un pago');
  cierto(!!r.ventana, 'la ventana consultada viaja con el dato');
  cierto(!!saldosAFavor({ error: 'no se pudo' }).no_medible, 'si Siigo falla se declara');

  cierto(facturaDelRenglon(aplicado(1, 5641)) === '5641', 'la factura del renglón se lee del recibo');
  cierto(facturaDelRenglon(anticipo(1)) === null, 'y un anticipo no tiene ninguna');

  /* El caso que de verdad mordio: si la lectura NO trae la factura imputada en
     ningun renglon, no es que no haya pagos aplicados; es que no se puede
     saber. Entonces no se publica una cifra, se dice que falta. */
  const sinDato = saldosAFavor([recibo('800244387', [anticipo(500000)]),
                                recibo('891300959', [anticipo(900000)])]);
  cierto(!!sinDato.no_medible, 'sin la factura imputada en ningún renglón, no se publica cifra');
  cierto(/anticipo de un pago corriente/.test(sinDato.no_medible), 'y se dice por qué');
  iguales(sinDato.renglones_sin_factura_imputada, 2, 'con cuántos renglones se quedó sin poder decidir');
  cierto(sinDato.total === undefined, 'y sobre todo: no inventa un total');

  const cartera = { detalle: [
    { nit: '800244387', nombre: 'ARCOS', saldo: 2000000 },
    { nit: '891300959', nombre: 'SUCROAL', saldo: 500000 },
  ] };
  const neta = carteraNeta(cartera, r);
  iguales(neta.bruta, 2500000, 'la bruta es la suma de lo que deben');
  iguales(neta.a_favor, 700000, 'el saldo a favor que cruzó');
  iguales(neta.neta, 1800000, 'y la neta es la resta');
  iguales(neta.terceros.length, 1, 'solo sale el que tiene saldo a favor');
  cierto(/BRUTA/.test(neta.nota), 'y se recuerda que el resto del tablero publica la bruta');
  cierto(!!carteraNeta(cartera, null).no_medible, 'sin saldos a favor no se inventa una neta');

  /* EL CERO QUE NO ERA UNA MEDICION (BPM, 14 dic 2026).
     Si todos los renglones de la 1305 estan aplicados a su factura, no queda
     ninguno suelto y el total da cero. Publicar «$0 a favor de 0 clientes»
     presenta como medido lo que solo es el limite de esta via: el balance por
     tercero de BPM daba $22,92 M donde el tablero decia cero. */
  const todoAplicado = saldosAFavor([
    recibo('800244387', [aplicado(900000, 5641)]),
    recibo('891300959', [aplicado(400000, 5642)]),
  ], { desde: '2024-12-01', hasta: '2026-12-13' });
  cierto(!!todoAplicado.no_medible, 'con todo aplicado NO se publica un cero medido');
  cierto(todoAplicado.total === undefined, 'y no hay total: ni cero');
  cierto(!todoAplicado.terceros, 'ni una lista vacia de terceros que parezca una medicion');
  iguales(todoAplicado.renglones_aplicados_a_factura, 2, 'se dice cuantos estaban aplicados');
  iguales(todoAplicado.renglones_sin_aplicar, 0, 'y que no quedo ninguno suelto');
  cierto(/balance por tercero/i.test(todoAplicado.no_medible), 'y se dice donde esta la cifra de verdad');
  cierto(/BRUTA/.test(todoAplicado.no_medible), 'y que mientras tanto la cartera publicada es bruta');
  cierto(!!carteraNeta(cartera, todoAplicado).no_medible,
    'y la cartera neta se declara no medible en vez de salir igual a la bruta');
  cierto(!!carteraNeta(null, r).no_medible, 'ni sin cartera');

  /* El cable trampa, por si algun dia vuelve a entrar basura por aqui: un
     saldo a favor mayor que toda la cartera no es un dato raro, es un dato
     mal medido, y una neta negativa de 795 millones no se publica. */
  const absurda = carteraNeta(cartera, { terceros: [{ nit: '800244387', a_favor: 99000000 }] });
  cierto(!!absurda.no_medible, 'un saldo a favor mayor que la cartera entera no se publica');
  cierto(/no son saldos a favor/.test(absurda.no_medible), 'y se dice que el dato está mal, no el cliente');
}

console.log('\n-- 7.1 · el aviso de pago entrante --');
{
  const pago = (nit, fecha, valor, nombre, cuenta = '130505') => ({
    customer: { identification: nit, name: nombre }, date: fecha,
    items: [{ account: { code: cuenta }, value: valor }],
  });
  const cartera = { corte: '2026-12-06', detalle: [
    { nit: '900155107', nombre: 'CENCOSUD', saldo: 17000000, mas_vieja_dias: 95 },
    { nit: '800244387', nombre: 'ARCOS', saldo: 3000000, mas_vieja_dias: 12 },
  ] };
  const r = pagosRecibidos([
    pago('900155107', '2026-12-05', 5000000, 'CENCOSUD COLOMBIA'),
    pago('900155107', '2026-12-02', 1000000, 'CENCOSUD COLOMBIA'),
    pago('800244387', '2026-12-04', 800000, 'ARCOS DORADOS'),
    pago('891300959', '2026-10-01', 9000000, 'VIEJO'),            // fuera de la ventana
    pago('891300959', '2026-12-04', 400000, 'OTRA CUENTA', '280505'),
    pago('900445797', '2026-12-03', 0, 'EN CERO'),
    { customer: { identification: '900999999' }, items: [{ account: { code: '130505' }, value: 1 }] }, // sin fecha
  ], { hasta: '2026-12-06', cartera });

  iguales(r.total, 6800000, 'suma solo los pagos de la ventana y de la cuenta 1305');
  iguales(r.terceros.length, 2, 'dos clientes pagaron');
  iguales(r.terceros[0].nit, '900155107', 'el mayor va primero');
  iguales(r.terceros[0].recibos, 2, 'con sus dos recibos juntos');
  iguales(r.terceros[0].ultimo, '2026-12-05', 'y la fecha del último');
  iguales(r.terceros[0].debia_dias, 95, 'dice que venía con 95 días de mora');
  iguales(r.terceros[0].saldo_en_el_corte, 17000000, 'y el saldo que tenía en el corte');
  iguales(r.fuera_de_la_ventana, 1, 'el pago de octubre queda fuera y se cuenta aparte');
  iguales(r.recibos_sin_fecha, 1, 'un recibo sin fecha no se cuela: se cuenta aparte');
  iguales(r.renglones_en_cero, 1, 'y el renglón en cero tampoco es un pago');
  iguales(r.ventana.dias, 7, 'la ventana va declarada');
  cierto(/puede ser anterior al pago/.test(r.nota),
    'y se advierte que el saldo del corte puede ser anterior al pago');
  cierto(!!pagosRecibidos({ error: 'Siigo no respondió' }).no_medible, 'si Siigo falla se declara');
  iguales(pagosRecibidos([], { hasta: '2026-12-06' }).terceros.length, 0, 'sin recibos, lista vacía');

  /* La alerta: es la unica buena noticia del tablero y aun asi tiene que
     decir de cuando es el saldo con el que se compara. */
  const a = alertasDeCartera({ ...cartera, total: 20000000, pagos_recibidos: r });
  const av = a.find((x) => x.id.startsWith('cartera-pago-entrante'));
  cierto(!!av, 'sale la alerta de pago entrante');
  iguales(av.severidad, 'aviso', 'es un aviso: no hay que hacer nada, hay que saberlo');
  cierto(/6\.800\.000/.test(av.titulo), 'el título trae el total que entró');
  cierto(/venían con más de 30 días de mora/.test(av.detalle), 'y señala a los que venían en mora');
  cierto(/lista de cobro/.test(av.accion), 'la acción es sacarlos de la lista de cobro de hoy');
  iguales(av.id, 'cartera-pago-entrante-2026-12-06', 'el id lleva el día, no el mes');

  const sinPagos = alertasDeCartera({ ...cartera, total: 20000000,
    pagos_recibidos: pagosRecibidos([], { hasta: '2026-12-06' }) });
  iguales(sinPagos.filter((x) => x.id.startsWith('cartera-pago-entrante')).length, 0,
    'sin pagos no se inventa una alerta');
}

console.log('\n-- lo que impide publicar un cruce --');
{
  /* El 8 de diciembre la cartera no se publico en todo el dia: dos empresas
     pasaron a «cuadra_contando_a_quien_paga» —un descuadre que desaparece al
     contar a quien paga por otras— y la comprobacion, que tenia su propia
     lista de estados escrita a mano, sumo 53 contra 55. La comprobacion hizo
     bien en parar. Lo que estaba mal era tener la lista dos veces. */
  const fila = (estado, extra = {}) => ({ nombre: 'E', estado, diferencia: 0, ...extra });
  const resumenDe = (filas) => {
    const r = { total: filas.length };
    for (const [estado, clave] of Object.entries(ESTADOS_DE_EMPRESA)) {
      r[clave] = filas.filter((f) => f.estado === estado).length;
    }
    r.comparables = filas.filter((f) => ESTADOS_COMPARABLES.includes(f.estado)).length;
    return r;
  };
  const cruce = (filas) => ({ empresas: filas, resumen: resumenDe(filas) });

  const sanas = [fila('cuadra'), fila('difiere', { diferencia: 3 }),
                 fila('cuadra_contando_a_quien_paga'), fila('sin_nit', { diferencia: null }),
                 fila('via_consumidor_final', { diferencia: null })];
  iguales(incoherencias(cruce(sanas)), [], 'un cruce bien armado no tiene nada que decir');

  /* El caso real de ese dia, exacto: el estado existe y se publica, pero el
     que comprueba no lo conoce. Con la lista en un solo sitio no puede pasar. */
  cierto(ESTADOS_DE_EMPRESA.cuadra_contando_a_quien_paga !== undefined,
    'cuadra_contando_a_quien_paga esta en la lista de estados');
  cierto(ESTADOS_DE_EMPRESA.facturado_a_un_tercero !== undefined,
    'y facturado_a_un_tercero tambien, que era el otro que faltaba');

  const conInventado = cruce(sanas.concat(fila('estado_que_nadie_declaro')));
  cierto(incoherencias(conInventado).some((m) => /no sabe contar/.test(m)),
    'un estado que nadie declaro no se publica en silencio');

  const contadorViejo = cruce(sanas);
  contadorViejo.resumen.cuadran = 0;
  cierto(incoherencias(contadorViejo).some((m) => /el resumen dice 0/.test(m)),
    'un contador que se quedo atras tambien para la publicacion');

  const totalMalo = cruce(sanas);
  totalMalo.resumen.total = 99;
  cierto(incoherencias(totalMalo).some((m) => /los estados suman/.test(m)),
    'y si los estados no suman el total, se dice con las dos cifras');

  const comparablesMal = cruce(sanas);
  comparablesMal.resumen.comparables += 1;
  cierto(incoherencias(comparablesMal).some((m) => /comparables dejan/.test(m)),
    'presentar como comparable algo que quedo fuera tampoco pasa');

  cierto(incoherencias(cruce([fila('cuadra', { diferencia: 7 })]))
    .some((m) => /cuadra con diferencia distinta de cero/.test(m)),
    'una empresa que «cuadra» con diferencia no es una empresa que cuadra');
  cierto(incoherencias(cruce([fila('no_comparable_por_paquetes', { diferencia: 2 })]))
    .some((m) => /no comparable con diferencia/.test(m)),
    'ni un no comparable con una diferencia que no se puede saber');

  /* Lo que de verdad protege: que los dos sitios que usan la lista usen LA
     MISMA. Si alguien añade un estado al cruce y no lo declara, la prueba de
     arriba lo caza; si lo declara pero no lo cuenta, esta. */
  for (const clave of Object.values(ESTADOS_DE_EMPRESA)) {
    cierto(resumenDe(sanas)[clave] !== undefined, `el resumen cuenta «${clave}»`);
  }
}
/* ---------------------------------------------------------------------------
 * La fecha de vencimiento: existe en parte de las facturas, y eso se declara.
 * ------------------------------------------------------------------------- */
console.log('\n-- el vencimiento se lee donde esta y no se inventa donde no --');
{
  const fac = (nit, fecha, saldo, vencs) => ({
    customer: { identification: nit }, name: 'FV-' + fecha, date: fecha, balance: saldo,
    payments: (vencs || []).map((d, i) => ({ id: i, value: saldo, ...(d ? { due_date: d } : {}) })),
  });
  /* Corte el 2026-12-14. Una factura con vencimiento, una con dos cuotas y una
     sin ninguno: los tres casos que trae Siigo de verdad. */
  const c = cartera([
    fac('900111', '2026-09-01', 1000, ['2026-10-01']),
    fac('900111', '2026-10-01', 500, ['2026-11-01', '2026-12-01']),
    fac('900222', '2026-09-15', 300, [null]),
  ], new Map(), '2026-12-14');

  const a = c.detalle.find((x) => x.nit === '900111');
  const b = c.detalle.find((x) => x.nit === '900222');

  iguales(a.mas_vieja_dias, 104, 'desde la factura sigue contandose igual');
  iguales(a.mas_vieja_vencida_dias, 74, 'y desde el vencimiento son menos dias: 2026-10-01 a 2026-12-14');
  cierto(a.mas_vieja_vencida_dias < a.mas_vieja_dias,
    'contar desde el vencimiento SIEMPRE da menos mora, que es el sesgo prudente para bloquear');
  iguales(a.facturas_sin_vencimiento, 0, 'las dos de este cliente traen vencimiento');

  iguales(b.mas_vieja_vencida_dias, null, 'sin vencimiento NO se inventa un numero');
  iguales(b.facturas_sin_vencimiento, 1, 'se cuenta cuantas no lo traen');
  iguales(b.saldo_sin_vencimiento, 300, 'y cuanto saldo queda sin poder medirse asi');

  console.log('\n-- de varias cuotas se toma la mas tardia, que es el sesgo prudente --');
  /* Una sola factura con dos cuotas: 2026-11-01 y 2026-12-01. Si se tomara la
     primera serian 43 dias de mora; tomando la ultima son 13. Importa porque
     de este numero cuelga bloquearle el curso a una empresa. */
  const cuotas = cartera([fac('900333', '2026-10-01', 500, ['2026-11-01', '2026-12-01'])],
    new Map(), '2026-12-14');
  const d = cuotas.detalle.find((x) => x.nit === '900333');
  iguales(d.mas_vieja_vencida_dias, 13, 'se cuenta desde la ULTIMA cuota (2026-12-01), no desde la primera');
  cierto(d.mas_vieja_vencida_dias !== 43, 'y no desde la primera, que daria 30 dias de mas');

  console.log('\n-- la cobertura se publica, para que nadie mezcle dos bases sin saberlo --');
  iguales(c.cobertura_vencimiento.facturas, 3, 'cuenta todas las facturas con saldo');
  iguales(c.cobertura_vencimiento.con_vencimiento, 2, 'y cuantas traen vencimiento');
  iguales(c.cobertura_vencimiento.sin_vencimiento, 1, 'y cuantas no');
  iguales(c.cobertura_vencimiento.saldo_sin_vencimiento, 300, 'con su saldo');
  iguales(c.base_de_los_tramos, 'fecha de la factura',
    'y los tramos siguen declarando su base, que no cambia');
  cierto(/no en todas las facturas/.test(c.cobertura_vencimiento.nota),
    'y se dice que Siigo SI la da, pero no siempre');
}


console.log('\n  -- el cero afirmado de los pagos entrantes (lo que reporto BPM) --');

/* Al 18 de diciembre de 2026 el tablero publicaba:

     «PAGOS ENTRANTES: ninguno en los ultimos 7 dias. No es que falte el dato:
      no entro ningun pago en ese plazo.»

   Y la aritmetica del propio corte lo desmentia: de 1.833 recibos leidos,
   1.804 quedaron fuera de la ventana y ninguno sin fecha. Entraron 29, y los
   29 se cayeron en un `continue` sin contador. Cero recibos, cero pesos, y una
   afirmacion que el tablero no podia sostener.

   Es el mismo cero del punto 5.25 en la funcion de al lado: alli saldosAFavor
   publicaba $0 donde iba «no medible», y pagosRecibidos no recibio el arreglo.

   La regla que amarran estas pruebas: cero recibos EN la ventana es un dato;
   recibos en la ventana que no dejan valor en la cuenta 1305 es una laguna. */
{
  const rec = (date, items, nit = '900123456') => ({
    date, customer: { identification: nit, name: 'Cliente' }, items,
  });
  const de1305 = (v) => ({ value: v, account: { code: '13050501' } });
  const deOtra = (v) => ({ value: v, account: { code: '11100501' } });

  /* 1 · ningun recibo en la ventana: el cero ES el dato. */
  const vacio = pagosRecibidos([rec('2026-11-01', [de1305(500000)])], { hasta: '2026-12-18', dias: 7 });
  cierto(!vacio.no_medible, 'sin recibos en la ventana, no se declara laguna');
  iguales(vacio.total, 0, 'el total es cero');
  iguales(vacio.recibos_en_la_ventana, 0, 'y se dice que no entro ninguno');
  iguales(vacio.fuera_de_la_ventana, 1, 'con el que quedo fuera contado aparte');

  /* 2 · el caso real: entran recibos y ninguno toca la cuenta de clientes. */
  const laguna = pagosRecibidos(
    [rec('2026-12-15', [deOtra(300000)]), rec('2026-12-16', [deOtra(120000)])],
    { hasta: '2026-12-18', dias: 7 });
  cierto(!!laguna.no_medible, 'con recibos dentro y nada en 1305, se declara NO MEDIBLE');
  iguales(laguna.recibos_en_la_ventana, 2, 'se dice cuantos entraron');
  iguales(laguna.sin_renglon_de_clientes, 2, 'y cuantos no tenian renglon de clientes');
  cierto(/no se puede afirmar que no entró ningún pago/.test(laguna.no_medible),
         'y el motivo dice exactamente lo que el tablero NO puede afirmar');
  cierto(/balance por tercero/i.test(laguna.no_medible), 'con el lugar donde si esta la cifra');

  /* 3 · un recibo sin NIT tampoco desaparece en silencio. */
  const sinNit = pagosRecibidos([rec('2026-12-16', [de1305(400000)], '')], { hasta: '2026-12-18', dias: 7 });
  cierto(!!sinNit.no_medible, 'un pago sin tercero identificado no se publica como cero');
  iguales(sinNit.sin_nit, 1, 'y queda contado');

  /* 4 · cuando si hay pago, nada de esto estorba. */
  const bien = pagosRecibidos([rec('2026-12-16', [de1305(400000), deOtra(50000)])],
    { hasta: '2026-12-18', dias: 7 });
  cierto(!bien.no_medible, 'con un pago de verdad no se declara laguna');
  iguales(bien.total, 400000, 'y se suma solo el renglon de la cuenta de clientes');
  iguales(bien.recibos, 1, 'con su recibo contado');

  /* 5 · la pantalla deja de afirmar lo que no sabe. */
  const ficha = fichaDelCorte({ corte: '2026-12-19', mes: '2026-12', regla: 'r', origen: 'publicado',
    meses: [], cartera: { corte: '2026-12-18', total: 1000, terceros: 1, detalle: [],
                          por_antiguedad: {}, pagos_recibidos: laguna } });
  cierto(/no se pueden medir por esta vía/.test(ficha), 'la pantalla lo dice como laguna');
  cierto(!/no entró ningún pago en ese plazo/.test(ficha),
         'y ya NO afirma que no entro ningun pago');
}

/* ------------------------------------------------------------------
   EL RECAUDO DE LA SEMANA · el filtro que descartaba todos los recibos

   El tablero publicaba cero pagos entrantes teniendo 23 recibos por
   $41.400.745 en la ventana, con los $37.468.340 de MALL PLAZA dentro. La
   causa no era que faltara el dato: era que pagosRecibidos() solo reconocia
   un renglon como pago de cliente si estaba en la cuenta 1305, y desde
   agosto-septiembre de 2026 los recibos de BPM se registran APLICADOS a cada
   factura, sin renglon de cuenta. Medido sobre dos anios: los renglones con
   cuenta caen de 121 de 164 en julio a 0 de 130 en noviembre.

   Que se registren asi no es un error de BPM: es la forma correcta de
   registrar el pago de un cliente en Siigo, y `due` dice ademas QUE factura
   se pago, que es mejor prueba que un codigo de cuenta.
   ------------------------------------------------------------------ */
console.log('\n-- el recaudo se lee por la cuenta O por la factura aplicada --');
{
  /* La forma real que devuelve Siigo hoy, tomada del recibo RC-1-3135. */
  const recientes = [
    { name: 'RC-1-3143', date: '2026-12-17', customer: { identification: '901120943', name: 'MALL PLAZA' },
      items: [{ due: { prefix: 'FV-3', consecutive: 7228, date: '2026-12-31' }, value: 8199100 }] },
    { name: 'RC-1-900', date: '2026-12-16', customer: { identification: '900155107', name: 'CENCOSUD' },
      items: [{ account: { code: '130505' }, value: 952000 }] },
  ];
  const r = pagosRecibidos(recientes, { hasta: '2026-12-22', dias: 7 });
  iguales(r.no_medible, undefined, 'con recibos aplicados a factura YA no se declara no medible');
  iguales(r.total, 9151100, 'suma las dos vias');
  iguales(r.recibos, 2, 'y cuenta los dos recibos');
  iguales(r.por_cuenta_1305, 952000, 'dice cuanto vino por la cuenta contable');
  iguales(r.por_factura_aplicada, 8199100, 'y cuanto por factura aplicada');
  const mp = r.terceros.find((t) => t.nit === '901120943');
  iguales(mp.valor, 8199100, 'MALL PLAZA aparece con su pago');
  iguales(mp.facturas, ['FV-3-7228'], 'y se guarda QUE factura pago, que el codigo de cuenta no dice');

  /* El recibo viejo, con cuenta y sin due, sigue funcionando igual. */
  const viejo = pagosRecibidos(
    [{ name: 'RC-1-1', date: '2026-12-16', customer: { identification: '900155107' },
       items: [{ account: { code: '130505' }, value: 500000 }] }],
    { hasta: '2026-12-22', dias: 7 });
  iguales(viejo.total, 500000, 'un recibo con cuenta 1305 y sin factura se sigue contando');
  iguales(viejo.por_factura_aplicada, 0, 'y no se le atribuye a la via nueva');

  /* Lo que NO puede pasar: contar un renglon que no es ni lo uno ni lo otro. */
  const ajeno = pagosRecibidos(
    [{ name: 'RC-1-2', date: '2026-12-16', customer: { identification: '900155107' },
       items: [{ account: { code: '110505' }, value: 700000 }] }],
    { hasta: '2026-12-22', dias: 7 });
  iguales(ajeno.total, 0, 'un renglon de otra cuenta y sin factura no se cuenta');
  cierto(/ni por la cuenta 1305 ni por una factura aplicada/.test(ajeno.no_medible || ''),
    'y se dice que no se pudo atribuir, nombrando las dos vias');

  /* Y el cero de verdad sigue siendo un dato, no una laguna. */
  const vacio = pagosRecibidos([], { hasta: '2026-12-22', dias: 7 });
  iguales(vacio.no_medible, undefined, 'sin recibos en la ventana, el cero es un dato y no una laguna');
  iguales(vacio.total, 0, 'y vale cero');
}

/* ------------------------------------------------------------------
   P51 · un nombre de la regla que no casa con nada se DICE

   BPM pidio incluir a Normandy en Consumidor Final y reporto que «sigue sin
   aparecer». Normandy estaba en la regla desde antes: lo que no hay es
   ninguna empresa con ese nombre en la plataforma. Callarlo deja al que
   revisa pensando que el tablero la ignora.
   ------------------------------------------------------------------ */
console.log('\n-- la regla de consumidor final dice que nombres no casan --');
{
  const empresas = [
    { codigo: '14f27a', nombre: 'GESA GESTIONES ADMINISTRATIVAS & TALENTO HUMANO SAS' },
    { codigo: '564a3b', nombre: 'PUNTO EMPLEO S.A.S.' },
    { codigo: 'zzz', nombre: 'UNA EMPRESA CUALQUIERA SAS' },
  ];
  const v = coberturaViaConsumidorFinal(empresas);
  iguales(v.sin_empresa, ['normandy'], 'normandy esta en la regla y no casa con ninguna empresa');
  iguales(v.con_empresa.map((x) => x.nombre_en_la_regla).sort(), ['gesa', 'punto empleo'],
    'gesa y punto empleo si casan');
  cierto(/normandy/.test(v.nota), 'la nota nombra el que falta');
  cierto(/hace falta el codigo o el NIT/.test(v.nota),
    'y dice que hace falta para arreglarlo, en vez de dejarlo en el aire');
  /* Con todos presentes, no se inventa un problema. */
  const todos = coberturaViaConsumidorFinal([...empresas, { codigo: 'n1', nombre: 'NORMANDY SAS' }]);
  iguales(todos.sin_empresa, [], 'si estan todos, no sobra ninguno');
  cierto(/Todos los nombres de la regla casan/.test(todos.nota), 'y se dice asi');
}


/* --------------------------------------------------------------------------
 * N08 · EL DESGLOSE TIENE QUE SUMAR EL TOTAL, Y HAY QUE COMPROBARLO.
 *
 * El 24 de diciembre BPM vio que la ficha publicaba «De 52 empresas
 * comparables: 24 cuadran, 18 difieren, 8 no tienen factura» y que eso suma
 * 50. Faltaban dos estados que SI entran en `comparables` y que la ficha no
 * listaba: facturado_a_un_tercero y cuadra_contando_a_quien_paga.
 *
 * Lo peor no era el 2 de diferencia: era que la misma frase terminaba
 * diciendo «estas partes suman el total; si te piden la cuenta, cuadra». Una
 * promesa escrita a mano al lado de una cuenta que no se comprobaba.
 *
 * Esta prueba es estructural a proposito: no mira las cifras de hoy, mira que
 * la ficha nombre TODOS los estados comparables. Asi, el dia que se anada un
 * estado nuevo, falla aqui y no en una reunion.
 * ------------------------------------------------------------------------ */
console.log('\n-- la ficha lista todos los estados que entran en comparables --');
{
  const texto = readFileSync(new URL('../api/chat.mjs', import.meta.url), 'utf8');
  const bloque = (texto.match(/const trozos = \[([\s\S]*?)\];/) || [])[1] || '';
  cierto(!!bloque, 'la ficha arma el desglose del cruce en una lista llamada `trozos`');
  const CLAVE = {
    cuadra: 'cuadran', difiere: 'difieren',
    no_comparable_por_paquetes: 'no_comparables',
    certifica_sin_facturar: 'certifican_sin_facturar',
    sin_factura_en_el_periodo: 'sin_factura_en_el_periodo',
    facturado_a_un_tercero: 'facturado_a_un_tercero',
    cuadra_contando_a_quien_paga: 'cuadra_contando_a_quien_paga',
  };
  const faltan = ESTADOS_COMPARABLES.filter((e) => !bloque.includes('r.' + CLAVE[e]));
  cierto(faltan.length === 0,
    faltan.length
      ? `la ficha NO lista ${faltan.length} estado(s) comparable(s): ${faltan.join(', ')} · `
        + 'el desglose no sumará el total'
      : `la ficha lista los ${ESTADOS_COMPARABLES.length} estados comparables`);
  cierto(/suma === Number\(comp\)/.test(texto),
    'y comprueba la suma de verdad en vez de prometer que cuadra');
  cierto(/OJO: estas partes suman/.test(texto),
    'y si no cuadra lo dice, en vez de afirmar lo contrario');
}

/* Y la cuenta sobre el dato publicado de hoy. */
console.log('\n-- y sobre la conciliación publicada, la cuenta cuadra --');
{
  let conc = null;
  try { conc = JSON.parse(readFileSync(new URL('../data/conciliacion.json', import.meta.url), 'utf8')); }
  catch { /* sin archivo no hay nada que comprobar */ }
  if (conc && conc.resumen) {
    const r = conc.resumen;
    const suma = ['cuadran', 'difieren', 'no_comparables', 'certifican_sin_facturar',
      'sin_factura_en_el_periodo', 'facturado_a_un_tercero', 'cuadra_contando_a_quien_paga']
      .reduce((a, k) => a + (Number(r[k]) || 0), 0);
    cierto(suma === Number(r.comparables),
      `las partes suman ${suma} y comparables dice ${r.comparables}`);
  } else {
    console.log('  --   sin data/conciliacion.json, no se comprueba la cuenta de hoy');
  }
}

console.log(fallos ? `\n  ${fallos} FALLO(S)\n` : '\n  todo bien\n');
process.exit(fallos ? 1 : 0);
