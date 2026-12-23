/* P94 · ranking y comparativo de ventas diarias.
 *
 * Lo que puede hacer dano aqui son tres cosas, y las tres tienen su prueba:
 *
 *   · Leer el ultimo dia como un dia completo. Se saca a media manana: si se
 *     publica como cerrado, cualquiera lee una caida donde hay media jornada.
 *
 *   · Promediar sobre los dias del calendario en vez de sobre los dias CON
 *     factura. Un mes con cuatro domingos sale un 13 % peor sin que pase nada.
 *
 *   · Comparar un mes a medias contra el mes anterior ENTERO. Es el error que
 *     BPM nos ha devuelto ya con otras cifras.
 */
import { ventasDiarias } from '../scripts/vistas-derivadas.mjs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  console.log((bien ? '  ok   ' : '  FALLA ') + q);
  if (!bien) { console.log('    esperado: ' + JSON.stringify(b)); console.log('    obtenido: ' + JSON.stringify(a)); fallos++; }
};
const dia = (facturado, clientes) => ({
  facturado, facturas: clientes.length,
  por_cliente: Object.fromEntries(clientes.map((c) => [c.nit, c])),
});
const emp = (nit, nombre, valor) => ({ nit, nombre, valor, facturas: 1 });

console.log('\nSin facturacion por dia lo dice, no desaparece');
const vacio = ventasDiarias({});
cierto(!!vacio.no_medible, 'con el objeto vacio da un motivo escrito');
cierto(/23 de diciembre/.test(vacio.no_medible), 'y dice desde cuando se empieza a guardar');
cierto(!!ventasDiarias(null).no_medible, 'y con null tampoco revienta');

console.log('\nEl ultimo dia va SIEMPRE marcado como parcial');
const d = {
  '2026-11-02': dia(1000, [emp('900111', 'ACME SAS', 1000)]),
  '2026-11-03': dia(3000, [emp('900111', 'ACME SAS', 2000), emp('900222', 'BETA SAS', 1000)]),
  '2026-12-01': dia(5000, [emp('900222', 'BETA SAS', 5000)]),
  '2026-12-02': dia(400, [emp('900111', 'ACME SAS', 400)]),
};
const v = ventasDiarias(d, { hasta: '2026-12-02', empresas: [] });
cierto(v.ultimo_dia.parcial === true, 'el ultimo dia se marca parcial');
cierto(/a medias/.test(v.ultimo_dia.nota), 'y lleva pegada la advertencia, no en una nota al pie');
cierto(v.serie[v.serie.length - 1].parcial === true, 'y tambien en la serie');
cierto(!v.serie.slice(0, -1).some((x) => x.parcial), 'los demas dias NO van marcados');

console.log('\nEl ranking ordena de mayor a menor y suma el mes entero');
iguales(v.ultimo_dia.ranking.map((x) => x.nombre), ['ACME SAS'], 'el del dia, solo quien facturo ese dia');
iguales(v.mes.ranking.map((x) => [x.nombre, x.valor]), [['BETA SAS', 5000], ['ACME SAS', 400]],
  'el del mes suma los dias del mes y ordena por valor');
iguales(v.mes.dias_con_factura, 2, 'cuenta los dias CON factura');
iguales(v.mes.promedio_por_dia_con_factura, 2700, 'y promedia sobre esos, (5000+400)/2');
iguales(v.mes.mejor_dia, { dia: '2026-12-01', facturado: 5000 }, 'y nombra el mejor dia del mes');

console.log('\nLa comparacion se hace contra los MISMOS dias, no contra el mes entero');
const k = v.comparativo;
iguales(k.contra, '2026-11', 'compara contra el mes anterior');
iguales(k.promedio_mes_anterior_completo, 2000, 'da el promedio del mes anterior completo');
iguales(k.promedio_mes_anterior_mismos_dias, 2000, 'y el de sus primeros 2 dias, que aqui coinciden');
cierto(/2 dia\(s\)/.test(k.nota), 'y escribe cuantos dias se estan comparando');

/* El caso que de verdad separa las dos cifras: el mes anterior tuvo mas dias. */
const d2 = {
  '2026-11-01': dia(100, [emp('900111', 'A', 100)]),
  '2026-11-02': dia(100, [emp('900111', 'A', 100)]),
  '2026-11-03': dia(4000, [emp('900111', 'A', 4000)]),
  '2026-12-01': dia(150, [emp('900111', 'A', 150)]),
};
const k2 = ventasDiarias(d2, { hasta: '2026-12-01', empresas: [] }).comparativo;
iguales(k2.promedio_mes_anterior_completo, 1400, 'noviembre completo promedia 1.400');
iguales(k2.promedio_mes_anterior_mismos_dias, 100, 'pero su primer dia fue 100');
iguales(k2.diferencia_contra_mismos_dias, 50,
  'asi que diciembre va +50 contra el mismo dia, no -1.250 contra el mes entero');

console.log('\nSin mes anterior se dice, no se inventa una comparacion');
const solo = ventasDiarias({ '2026-12-01': dia(100, [emp('900111', 'A', 100)]) }, { empresas: [] });
cierto(!!solo.comparativo.no_medible, 'con un solo mes, el comparativo da su motivo');

console.log('\nP70 · a una persona natural no se le publica el nombre en un ranking de ventas');
const pn = ventasDiarias(
  { '2026-12-01': dia(900, [emp('1098765432', 'JUAN PEREZ GOMEZ', 900)]) }, { empresas: [] });
const fila = pn.ultimo_dia.ranking[0];
cierto(fila.nit === null, 'el documento no se publica');
cierto(!/PEREZ/i.test(fila.nombre), 'y el nombre tampoco: ' + fila.nombre);
cierto(fila.es_persona_natural === true, 'va marcada como persona natural');
iguales(fila.valor, 900, 'pero la cifra si se publica: se dice cuanto, no quien');

/* Y al reves: a una empresa no se le tapa nada. */
const sas = ventasDiarias({ '2026-12-01': dia(900, [emp('900555', 'GAMMA S.A.S.', 900)]) }, { empresas: [] });
iguales(sas.ultimo_dia.ranking[0].nombre, 'GAMMA S.A.S.', 'a una empresa se le publica el nombre');
cierto(sas.ultimo_dia.ranking[0].nit === '900555', 'y su NIT');

console.log(fallos ? `\n${fallos} FALLAN\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
