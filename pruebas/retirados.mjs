/* P53 · los clientes retirados salen del cruce y van en su propia lista.
 *
 * Dos errores posibles, y el segundo es el caro: que un retirado se quede
 * porque la plataforma lo llama de otra forma (OXXO), y que se retire a quien
 * si es cliente. Mallplaza cc y MALL PLAZA SERVICIOS tienen el mismo NIT.
 *
 * Se usa la lista de verdad, data/no-se-bloquean.json, porque el fallo de OXXO
 * estaba en ella y una lista inventada no lo habria visto. */
import { readFileSync } from 'node:fs';
import { apartarRetirados, cruceDeRetirados, conciliar, saldoAcumulado, comprasPorTercero, incoherencias }
  from '../scripts/conciliacion.mjs';
import { estaRetirada } from '../scripts/vistas-derivadas.mjs';
import { alertasDeConciliacion } from '../scripts/alertas.mjs';
import { despojarParaEquipo } from '../scripts/vista.mjs';
import { secciones } from '../api/mcp.mjs';
import { fichaDelCorte } from '../api/chat.mjs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  cierto(bien, q);
  if (!bien) console.log('    esperado: ' + JSON.stringify(b) + '\n    obtenido: ' + JSON.stringify(a));
};
const lista = JSON.parse(readFileSync(new URL('../data/no-se-bloquean.json', import.meta.url), 'utf8'));

console.log('\n-- quien esta retirado, con los nombres y NIT que trae la plataforma --');
const EXITO = { codigo: 'ex', nombre: 'Grupo Éxito', nit: '890900608', certificados: 0, meses: { '2026-11': 0, '2026-12': 0 } };
const OXXO = { codigo: 'ox', nombre: 'CADENA COMERCIAL OXXO COLOMBIA SAS', nit: '900236520-7', certificados: 1, meses: { '2026-11': 1, '2026-12': 1 } };
const MALLCC = { codigo: 'mc', nombre: 'Mallplaza cc', nit: '9011209433', certificados: 0, meses: { '2026-11': 0, '2026-12': 1 } };
const MALL = { codigo: 'ms', nombre: 'MALL PLAZA SERVICIOS S A S', nit: '901120943', certificados: 3, meses: {} };
const VIVA = { codigo: 'vv', nombre: 'UNA VIVA SAS', nit: '900111222', certificados: 10, meses: {} };
const todas = [EXITO, OXXO, MALLCC, MALL, VIVA];
const { vigentes, retiradas } = apartarRetirados(todas, lista);
iguales(retiradas.map((e) => e.codigo), ['ex', 'ox', 'mc'], 'las tres, tambien OXXO, que por nombre no casaba');
iguales(vigentes.map((e) => e.codigo), ['ms', 'vv'], 'MALL PLAZA SERVICIOS sigue siendo cliente aunque comparta el NIT');
cierto(!lista.retirados.empresas.some((f) => /mall/i.test(f.nombre) && f.nit),
  'y la lista no trae el NIT de Mallplaza cc: ponerlo retiraria a MALL PLAZA SERVICIOS');
iguales(estaRetirada(lista, 'OTRA SAS', null, '900236521'), null, 'un NIT parecido no retira a nadie');
iguales(apartarRetirados(todas, null).retiradas, [], 'sin lista no se aparta a nadie');

console.log('\n-- el cruce del mes y el saldo no los llevan dentro --');
const terceros = new Map([['890900608', 'ALMACENES EXITO'], ['900236520', 'OXXO'], ['901120943', 'MALL PLAZA SERVICIOS S A S'], ['900111222', 'UNA VIVA SAS']]);
const factura = (id, q) => ({ customer: { identification: id }, total: q * 100, balance: 0, items: [{ code: '21002', quantity: q, price: 100, total: q * 100 }] });
const compras = comprasPorTercero([factura('900111222', 8), factura('900236520', 5)]);
const conc = conciliar(vigentes, compras, terceros, null, null, null, '2026-11', retiradas);
iguales([conc.resumen.total, incoherencias(conc)], [2, []], 'quedan las vigentes, y el cruce sigue cuadrando consigo mismo');
iguales(conc.solo_en_siigo, [], 'la factura de un retirado no se presenta como «no esta en la plataforma»');
const historia = { meses: { '2026-10': { por_empresa: { ex: 48, mc: 1, vv: 10, ms: 2 } }, '2026-11': { por_empresa: { ox: 1 } } } };
const v = { historia, unidades: new Map([['900111222', { '2026-11': 8 }]]), terceros, hasta: '2026-11', meses: 2 };
conc.saldo = saldoAcumulado({ ...v, empresas: vigentes });
iguales(conc.saldo.resumen.sin_facturar, 4, 'el saldo suma solo a los vigentes: 2 + 2');
iguales(saldoAcumulado({ ...v, empresas: todas }).resumen.sin_facturar, 54, '(antes sumaba tambien los 50 de los retirados)');

console.log('\n-- y salen en su propia lista --');
conc.retirados = cruceDeRetirados({ ...v, retiradas, desde: lista.retirados.desde });
iguales(conc.retirados.empresas.map((e) => [e.codigo, e.certificado, e.saldo]), [['ex', 48, 48], ['ox', 1, 1], ['mc', 1, 1]], 'con sus cifras');
iguales(conc.retirados.sin_facturar, 50, 'los 50 no se pierden: estan aqui');
iguales(conc.retirados.empresas.map((e) => e.certifico_despues_del_retiro.map((x) => x.mes)), [[], ['2026-12'], ['2026-12']],
  'dice quien siguio certificando despues; noviembre no cuenta, porque el retiro fue el 28');
const sinNit = cruceDeRetirados({ ...v, retiradas: [{ ...EXITO, nit: '123', retiro: {} }] }).empresas[0];
iguales(sinNit.cruzable, false, 'si su NIT no esta en Siigo, no se afirma que se le facturo cero');

console.log('\n-- por el conector, y no a Equipo --');
conc.periodo = '2026-11';
const corte = { corte: '2026-12-28', regla: 'r', meses: [], conciliacion: conc };
const s = secciones(fichaDelCorte(corte));
const propia = s.get('Clientes retirados (P53)') || '';
cierto(/Grupo Éxito.*saldo 48/.test(propia) && /OXXO/.test(propia) && /Mallplaza cc/.test(propia), 'los tres en su seccion');
cierto(/NO CONFUNDIR «Mallplaza cc»/.test(propia), 'con el aviso de MALL PLAZA SERVICIOS');
const resto = [...s].filter(([t]) => !/^Clientes retirados/.test(t)).map(([, c]) => c).join('\n');
cierto(!/Éxito|OXXO|Mallplaza cc/.test(resto), 'y en ninguna otra parte del cruce');
cierto(!/Éxito|OXXO|Mallplaza cc/.test(JSON.stringify(alertasDeConciliacion(conc))), 'ni en las alertas de facturacion');
cierto(/'Clientes retirados'/.test(readFileSync(new URL('../api/mcp.mjs', import.meta.url), 'utf8')), 'la herramienta sin_facturar la sirve');
cierto(!/etirad|Éxito|OXXO/.test(JSON.stringify(despojarParaEquipo(corte))), 'la vista de Equipo no recibe nada');

console.log(fallos ? `\n${fallos} FALLAN\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
