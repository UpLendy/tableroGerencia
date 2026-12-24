/* La moneda de la factura.
 *
 * El fallo que esto cierra lo encontro BPM el 24 de diciembre de 2026, no
 * nosotros: el tablero publicaba la factura de BARILLA como «$490» cuando lo
 * que hay son 490 DOLARES. La causa no era un calculo mal hecho sino que el
 * tablero no miraba la moneda en ninguna parte.
 *
 * La decision de la Direccion fue NO convertir: no se sabe a que tasa se
 * pacto la factura, y aplicarle la TRM de hoy a una de hace 110 dias es
 * inventarse una cifra con aspecto de medida. Se publica en su moneda y
 * fuera del total en pesos.
 *
 * Lo que puede hacer dano aqui es volver a sumar dolares como pesos sin que
 * nadie se entere, asi que lo que mas se comprueba es que la factura en otra
 * moneda NO entre en el total.
 */
import { cartera, monedaDe, tasaDe, enPesos, MONEDA_DE_CASA } from '../scripts/conciliacion.mjs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  console.log((bien ? '  ok   ' : '  FALLA ') + q);
  if (!bien) { console.log('    esperado: ' + JSON.stringify(b)); console.log('    obtenido: ' + JSON.stringify(a)); fallos++; }
};
const fv = (saldo, extra = {}) => ({
  balance: saldo, total: saldo, date: '2026-09-05', name: 'FV-' + saldo,
  customer: { identification: '900111', name: 'ACME' }, ...extra,
});

console.log('\nLa moneda se lee venga como venga, porque no se pudo sondear Siigo');
iguales(monedaDe(fv(1, { currency: { code: 'USD' } })), 'USD', 'como objeto con code');
iguales(monedaDe(fv(1, { currency: 'usd' })), 'USD', 'como texto suelto, y en mayusculas');
iguales(monedaDe(fv(1, { currency_code: 'EUR' })), 'EUR', 'como currency_code');
iguales(monedaDe(fv(1, { currencyCode: 'EUR' })), 'EUR', 'como currencyCode');
iguales(monedaDe(fv(1, { moneda: 'eur' })), 'EUR', 'y como moneda, en castellano');
iguales(monedaDe(fv(1)), null, 'y si no viene, null');
iguales(monedaDe(fv(1, { currency: '  ' })), null, 'un campo en blanco no es una moneda');

console.log('\nSin moneda se asume peso, que es el caso de 4.000 facturas de 4.064');
cierto(enPesos(fv(1)) === true, 'una factura sin moneda va en pesos');
cierto(enPesos(fv(1, { currency: { code: 'COP' } })) === true, 'y una que dice COP tambien');
cierto(enPesos(fv(1, { currency: { code: 'USD' } })) === false, 'una en USD no');
iguales(MONEDA_DE_CASA, 'COP', 'la moneda de casa es el peso');

console.log('\nLa tasa se LEE pero no se usa: es para informar, no para multiplicar');
iguales(tasaDe(fv(1, { currency: { code: 'USD', exchange_rate: 3950 } })), 3950, 'se lee exchange_rate');
iguales(tasaDe(fv(1, { currency: { code: 'USD' } })), null, 'si no viene, null');
iguales(tasaDe(fv(1, { currency: { code: 'USD', exchange_rate: 0 } })), null, 'y una tasa de cero no es una tasa');

console.log('\nLo que NO esta en pesos se queda fuera del total. Esto es lo que fallaba');
const c = cartera([
  fv(1000000),
  { ...fv(490, { currency: { code: 'USD', exchange_rate: 3950 } }),
    customer: { identification: '655069958', name: 'BARILLA' } },
], new Map(), '2026-12-24');
iguales(c.total, 1000000, 'el total en pesos es solo la factura en pesos');
iguales(c.terceros, 1, 'y BARILLA no cuenta como tercero de la cartera en pesos');
cierto(!(c.detalle || []).some((x) => x.nit === '655069958'),
  'ni aparece en el detalle, que es de donde salen las listas de cobro');
iguales(Object.values(c.por_antiguedad).reduce((a, x) => a + x, 0), 1000000,
  'y los tramos de antiguedad suman lo mismo que el total: no queda descuadre');

console.log('\nPero no se pierde: se publica en su moneda y con su documento');
const u = c.en_otra_moneda.monedas.find((m) => m.moneda === 'USD');
cierto(!!u, 'hay un grupo de USD');
iguales(u.total, 490, 'con sus 490 dolares');
iguales(u.facturas.length, 1, 'y su factura');
iguales(u.facturas[0].nit, '655069958', 'con el NIT del cliente');
iguales(u.tasas_que_declara_siigo, [3950], 'y la tasa que declara Siigo, para informar');
cierto(/no se convierten/.test(c.en_otra_moneda.nota), 'con la nota de por que no se convierte');

console.log('\nEl diagnostico: que campos mando Siigo de verdad');
iguales(c.en_otra_moneda.claves_de_moneda_que_mando_siigo, { currency: 1 },
  'cuenta las claves vistas, para poder comprobar que se lee la que es');
iguales(c.en_otra_moneda.facturas_con_saldo_revisadas, 2, 'sobre cuantas facturas se miro');

console.log('\nSin ninguna factura en otra moneda, la lista sale igual y lo dice');
const limpio = cartera([fv(1000000)], new Map(), '2026-12-24');
iguales(limpio.en_otra_moneda.monedas, [], 'la lista va vacia, no ausente');
cierto(/Ninguna factura/.test(limpio.en_otra_moneda.nota),
  'y la nota distingue «ninguna» de «nadie miro», que es lo que pasaba hasta hoy');

console.log(fallos ? `\n${fallos} FALLAN\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
