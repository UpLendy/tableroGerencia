/* Pruebas de los 39 indicadores de Direccion (punto 7.22 / P107).

   Existe por un reclamo concreto: BPM pidio el 25 de octubre de 2026 que los
   39 se vieran «cada uno con su estado», y en su revision del 22 de diciembre
   conto 4 completos, 10 en parte y 25 que NO se ven. Tenian razon, y la causa
   no era que faltaran los datos: data/indicadores-39.json guardaba conteos por
   grupo y no nombraba ni uno solo de los 39.

   Lo que se prueba aqui es, sobre todo, lo que no puede volver a pasar: que un
   indicador desaparezca de la lista por no tener cifra. */
import { evaluar39, LECTORES } from '../scripts/indicadores39.mjs';
import { readFileSync } from 'node:fs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const iguales = (a, b, q) => cierto(JSON.stringify(a) === JSON.stringify(b),
  q + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  (esperaba ${JSON.stringify(b)}, dio ${JSON.stringify(a)})`));

const lista = JSON.parse(readFileSync(new URL('../data/indicadores-39.json', import.meta.url), 'utf8'));

console.log('\n-- la lista de los 39 esta completa y bien formada --');
{
  iguales(lista.lista.length, 39, 'son exactamente 39, ni uno mas ni uno menos');
  const ns = lista.lista.map((x) => x.n);
  iguales(ns, Array.from({ length: 39 }, (_, i) => i + 1), 'numerados del 1 al 39, sin saltos ni repetidos');
  cierto(lista.lista.every((x) => x.indicador && x.grupo && x.clave),
    'todos traen nombre, grupo y clave');
  const claves = lista.lista.map((x) => x.clave);
  iguales(claves.length, new Set(claves).size, 'ninguna clave repetida');
  /* P57 · El que no se puede medir tiene que decir POR QUE, no de quien es.
     BPM pidio quitar los textos que les atribuian los datos que faltan, y
     tenian razon: una atribucion solo dice de quien es la culpa, mientras un
     motivo dice que hay que cambiar para que el indicador exista. */
  const sinMotivo = lista.lista.filter((x) => x.estado !== 'cubierto' && !x.por_que_no_se_puede_medir);
  iguales(sinMotivo.map((x) => x.n), [],
    'todo indicador que no esta cubierto dice POR QUE no se puede medir');
  const senalan = lista.lista.filter((x) => /^BPM\b|^La Gerencia\b/.test(String(x.por_que_no_se_puede_medir || '')));
  iguales(senalan.map((x) => x.n), [],
    'y ninguno empieza señalando a BPM ni a la Gerencia');
  const viejos = lista.lista.filter((x) => x.quien_debe_el_dato);
  iguales(viejos.map((x) => x.n), [],
    'y no queda ninguno con el campo viejo, que seria decir lo mismo por otra puerta');
  /* Y los lectores que existen apuntan a claves reales. */
  const huerfanos = Object.keys(LECTORES).filter((k) => !claves.includes(k));
  iguales(huerfanos, [], 'ningun lector apunta a una clave que no esta en la lista');
}

console.log('\n-- ningun indicador desaparece por no tener cifra --');
{
  /* Un corte vacio: NADA se puede medir, y aun asi tienen que estar los 39. */
  const r = evaluar39({}, lista);
  iguales(r.total, 39, 'con un corte vacio siguen saliendo los 39');
  iguales(r.se_ven + r.sin_cifra, 39, 'cada indicador cae en uno de los dos lados, sin perderse');
  /* La unica excepcion, y queda fijada aqui: el 29 no es una cifra del corte
     sino un hecho de como esta construido el tablero —las dos vistas existen
     y se sirven por separado—, asi que se ve aunque no haya datos. Si algun
     dia aparece otro indicador «visible» con el corte vacio, es que alguien
     escribio una constante donde deberia ir una lectura. */
  iguales(r.indicadores.filter((x) => x.estado_hoy === 'se_ve').map((x) => x.n), [29],
    'con el corte vacio solo se ve el 29, que es estructural y no una cifra');
  cierto(r.indicadores.filter((x) => x.n !== 29).every((x) => x.falta && String(x.falta).length > 20),
    'y los otros 38 dicen POR QUE no la traen, con una frase de verdad');
  /* El reparto por grupo tambien tiene que estar entero. */
  iguales(r.por_grupo.reduce((a, g) => a + g.total, 0), 39, 'los grupos suman 39');
}

console.log('\n-- una averia de hoy no es lo mismo que un dato que no existe --');
{
  const conFallo = evaluar39({ cartera: { pagos_recibidos: { no_medible: 'Siigo /v1/vouchers: HTTP 500' } } }, lista);
  const r8 = conFallo.indicadores.find((x) => x.n === 8);
  iguales(r8.estado_hoy, 'sin_cifra', 'un fallo de la fuente NO cuenta como indicador visible');
  cierto(r8.averia_de_hoy === true, 'se marca como averia de hoy, no como dato inexistente');
  cierto(/HTTP 500/.test(r8.falta), 'y se dice cual fue el fallo, no un «no se puede medir» generico');
}

console.log('\n-- con datos reales, los lectores leen --');
{
  const corte = {
    meses: [{ id: '2026-11', cert: 1980, personas: 1913, ingreso: 33560551, activas: 55,
              canal: { emp: 1283, par: 697 } }],
    yoy: { acum: { lbl: 'Enero – diciembre', a2026: 19715, a2025: 17988 } },
    calidadResumen: { puntaje: 68, estado: 'critico' },
    cartera: { total: 80903169, terceros: 110, por_antiguedad: { 'hasta 30': 41956457, 'mas de 90': 5760419 },
               pagos_recibidos: { total: 9151100, recibos: 2, ventana: { dias: 7 },
                                  por_cuenta_1305: 952000, por_factura_aplicada: 8199100 } },
  };
  const r = evaluar39(corte, lista);
  const de = (nn) => r.indicadores.find((x) => x.n === nn);
  iguales(de(23).estado_hoy, 'se_ve', 'el comparativo contra el anio pasado se ve');
  cierto(/19\.715/.test(de(23).cifra), 'y trae la cifra del anio');
  iguales(de(39).estado_hoy, 'se_ve', 'la calidad del dato se ve');
  iguales(de(8).estado_hoy, 'se_ve', 'el recaudo de la semana se ve cuando Siigo responde');
  cierto(/por factura aplicada|aplicados a factura/.test(de(8).cifra),
    'y dice cuanto vino por cada via');
  cierto(/META DE RECAUDO/.test(de(8).cifra),
    'y avisa de que la meta de recaudo la fija BPM, para que no se lea como cumplimiento');
  iguales(de(7).estado_hoy, 'se_ve', 'la cartera por edades se ve');
  cierto(/DIAS PROMEDIO DE COBRO/.test(de(7).cifra),
    'y dice que los dias promedio de cobro NO se pueden dar, en vez de callarlo');
  cierto(r.se_ven >= 4, 'con esos datos se ven al menos cuatro');
}

console.log(fallos ? `\n${fallos} FALLAS\n` : '\nTodo en orden\n');
process.exit(fallos ? 1 : 0);
