/* N08 · los tres errores que BPM vio en el tablero el 24 de diciembre de 2026
 * y que quedaban por corregir. Cada bloque prueba tambien el error contrario:
 * unir de mas, publicar a una persona o inventar una cifra. */
import { ventasDiarias, terceroEnCartera, empresasConMismoNit, recompraEnJuego }
  from '../scripts/vistas-derivadas.mjs';
import { clasificar } from '../scripts/inactivas.mjs';
import { adjuntarVistas, alertasDeNitRepetido, alertasDeCartera } from '../scripts/alertas.mjs';
import { fichaDelCorte } from '../api/chat.mjs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  cierto(bien, q);
  if (!bien) console.log('    esperado: ' + JSON.stringify(b) + '\n    obtenido: ' + JSON.stringify(a));
};

console.log('\nN08.3 · el ranking usa el nombre que ya da la cartera');
const dia = (...cs) => ({ '2026-12-22': { facturado: 1, facturas: 1,
  por_cliente: Object.fromEntries(cs.map(([nit, nombre]) => [nit, { nit, nombre, valor: 100, facturas: 1 }])) } });
const cartera = { corte: '2026-12-26', total: 100, detalle: [
  { nit: '900155107', nombre: 'CENCOSUD COLOMBIA S.A', saldo: 1, es_persona_natural: false },
  { nit: '900000001', nombre: 'No aplica', saldo: 1, es_persona_natural: false },
  { nit: '901000002', nombre: 'MARIA PRUEBA', saldo: 1, es_persona_natural: true },
] };
const primero = (nit, nombre = '') =>
  ventasDiarias(dia([nit, nombre]), { empresas: [], cartera }).mes.ranking[0];
iguales(primero('900155107').nombre, 'CENCOSUD COLOMBIA S.A', 'sin nombre en la factura, sale el de la cartera');
iguales(primero('900155107').sin_razon_social, false, 'y no se dice que falte en Siigo, porque no falta');
cierto(/^Sin razón social/.test(primero('900000001').nombre), 'un «No aplica» de la cartera no es un nombre');
cierto(/^Sin razón social/.test(primero('900155108').nombre), 'un NIT parecido no hereda el nombre');
iguales(primero('900155107', 'OTRO NOMBRE SAS').nombre, 'OTRO NOMBRE SAS', 'si la factura trae nombre, manda ese');
const pn = primero('901000002');
cierto(pn.nit === null && !/MARIA/.test(pn.nombre), 'P70: rescatar el nombre no publica a una persona natural');
iguales(terceroEnCartera(null, '900155107'), null, 'sin cartera no revienta');
const pago = { ...cartera, pagos_recibidos: { total: 5, ventana: { dias: 7 },
  terceros: [{ nit: '900155107', nombre: '', valor: 5, ultimo: '2026-12-22' }] } };
cierto(/CENCOSUD/.test(alertasDeCartera(pago).find((a) => /pago-entrante/.test(a.id)).detalle),
  'el aviso de pagos entrantes usa el mismo nombre');

console.log('\nN08.6 · la misma empresa registrada dos veces');
const alm = [
  { codigo: 'f3', nombre: 'ALMACAFE', nit: '8600109734', meses: { '2026-12': 2, '2026-11': 0, '2026-10': 0 } },
  { codigo: '70', nombre: 'ALMACAFÉ ARMENIA', nit: '860010973', meses: { '2026-12': 0, '2026-11': 0, '2026-10': 1 } },
];
const otra = { codigo: 'zz', nombre: 'OTRA SAS', nit: '860010974', meses: { '2026-12': 0, '2026-11': 0, '2026-10': 4 } };
const base = (empresas) => ({ corte: '2026-12-26', regla: 'r', empresas, meses: [
  { id: '2026-12', lbl: 'Diciembre 2026', cert: 2, personas: 2, canal: { emp: 2, par: 0 } },
  { id: '2026-11', lbl: 'Noviembre 2026', cert: 9, personas: 9, canal: { emp: 9, par: 0 }, cerrado: true }] });
iguales(empresasConMismoNit([...alm, otra]).map((g) => g.map((e) => e.codigo)), [['f3', '70']],
  'las empareja por el dígito de verificación, y no a la del NIT siguiente');
iguales(empresasConMismoNit([{ codigo: 'a', nit: null }, { codigo: 'b', nit: null }]), [],
  'dos empresas sin NIT no son la misma');
const cl = clasificar(base([...alm, otra]));
iguales(cl.para_llamar.map((f) => f.codigo), ['zz'], 'si una ficha certifica, la otra no va a la lista de llamadas');
iguales(cl.activas_por_otra_ficha.map((x) => [x.codigo, x.otra_ficha.codigo]), [['70', 'f3']], 'y se nombra aparte, con las dos');
const paradas = alm.map((e) => ({ ...e, meses: { '2026-12': 0, '2026-11': 0, '2026-10': 1 } }));
iguales(clasificar(base(paradas)).para_llamar.length, 2, 'si pararon las dos, las dos siguen en la lista');
iguales(alertasDeNitRepetido(base(alm)).length, 1, 'sale una alerta');
iguales(alertasDeNitRepetido(base([otra])).length, 0, 'y ninguna cuando no hay repetidas');

console.log('\nN08.7 · la recompra con la tarifa pactada, no con el precio promedio');
const anexos = { tarifas: [{ empresa: 'ALFA S.A.S', tarifa: 10000 }] };
const conVenc = () => ({ ...base([otra]), precioMedioObservado: 16000,
  alertas: [{ id: 'vencimientos-valor-2026-12', severidad: 'aviso', titulo: 'La recompra en juego vale $1.600.000' }],
  venc: { corte: '2026-12-26', ventana_dias: 30, total: 100, emp: 60, par: 40, por_semana: [],
    por_empresa: [{ codigo: 'a', nombre: 'ALFA S.A.S', vencen: 50 }],
    por_empresa_todas: [{ codigo: 'a', nombre: 'ALFA S.A.S', vencen: 50 }, { codigo: 'b', nombre: 'BETA S.A.S', vencen: 10 }] } });
const j = recompraEnJuego(conVenc(), anexos);
iguales(j.valor, 500000, '50 certificaciones a su tarifa de $10.000');
iguales(j.personas_valoradas + j.sin_tarifa.personas + j.sin_empresa, j.vencen_en_total,
  'valoradas, sin tarifa y particulares suman el total');
iguales(j.sin_tarifa.lista.map((e) => e.nombre), ['BETA S.A.S'], 'la que no tiene tarifa sale nombrada');
const c = adjuntarVistas(conVenc(), null, anexos);
const val = c.alertas.filter((a) => /^vencimientos-valor-/.test(a.id));
iguales(val.map((a) => a.cifra), [500000], 'la alerta vieja que trae el corte se sustituye, no se duplica');
const ficha = fichaDelCorte(c);
cierto(/VALOR DE LA RECOMPRA: \$500\.000/.test(ficha), 'la ficha da el valor con tarifa');
cierto(!/1\.600\.000/.test(ficha), 'y el total por el precio promedio ya no aparece');
const sinAnexo = adjuntarVistas(conVenc(), null, null);
cierto(!sinAnexo.alertas.some((a) => /^vencimientos-valor-/.test(a.id)), 'sin tarifas no hay alerta de valor');
cierto(/no se puede dar en este corte/.test(fichaDelCorte(sinAnexo)), 'y se dice, en vez de publicar cero');

console.log(fallos ? `\n${fallos} FALLAN\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
