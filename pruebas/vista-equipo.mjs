/* ---------------------------------------------------------------------------
 * vista-equipo.mjs — a Equipo no le llega dinero, mirado sobre el corte que de
 * verdad se le sirve.
 *
 * El 27 de diciembre de 2026 la vista de Equipo llevaba semanas recibiendo la
 * mora, las ventas por cliente y las tarifas, con todas las pruebas en verde.
 * El candado que habia —el de construir.mjs— revisa el corte que sale del
 * Action, y ese todavia no lleva ninguno de esos bloques: los pegan despues,
 * al servir, las funciones adjuntar*.
 *
 * Por eso aqui se arma el corte como lo arma /api/corte, con los datos
 * publicados, y se exigen cuatro cosas:
 *   1. que esta prueba pegue lo mismo que api/corte.mjs, o no prueba nada;
 *   2. que todo bloque este clasificado, para Equipo o solo para Gerencia;
 *   3. cero fugas en lo que recibe Equipo, y ni un peso en la ficha del chat;
 *   4. que el detector SI vea el dinero de los bloques que se quitan. Sin
 *      esto, «cero fugas» puede significar que el detector esta ciego.
 *
 * Si cae por un bloque nuevo: decidir si es de Equipo y ponerlo en
 * BLOQUES_DE_EQUIPO o en SOLO_GERENCIA, en scripts/vista.mjs.
 * ------------------------------------------------------------------------- */
import { readFileSync } from 'node:fs';
import * as alertas from '../scripts/alertas.mjs';
import { leerDato, leerCartera, leerConciliacion, leerTrello, leerCencosud, leerAnexos,
         leerCamposQueBpmPide, leerDerivaHistoria, leerHistoriaEmpresas, leerMetas,
         leerNoSeBloquean, leerVigilante, leerIndicadores39 } from '../scripts/datos.mjs';
import { despojarParaEquipo, fugasDeEquipo, BLOQUES_DE_EQUIPO, SOLO_GERENCIA } from '../scripts/vista.mjs';
import { fichaDelCorte } from '../api/chat.mjs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const leer = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

/* El mismo orden que api/corte.mjs. */
const cartera = await leerCartera();
/* La de ayer se inventa a partir de la de hoy, con un cliente que debia el
   doble: asi el flujo de cartera sale con cifras y tambien se revisa. */
const carteraAyer = cartera && structuredClone(cartera);
if (carteraAyer) {
  carteraAyer.corte = '2026-01-01';
  for (const d of (carteraAyer.detalle || []).slice(0, 3)) {
    d.saldo = Number(d.saldo) * 2 + 1000;
    for (const t of Object.keys(d.por_antiguedad || {})) d.por_antiguedad[t] = Number(d.por_antiguedad[t]) * 2 + 1000;
  }
}
const anexos = await leerAnexos();
const PEGAR = [
  ['adjuntarCartera', cartera, await leerConciliacion()],
  ['adjuntarTrello', await leerTrello()],
  ['adjuntarCencosud', await leerCencosud()],
  ['adjuntarReferencias', anexos, await leerCamposQueBpmPide(), await leerDerivaHistoria(), await leerMetas()],
  ['adjuntarVistas', carteraAyer, anexos, await leerNoSeBloquean(), await leerVigilante(), await leerHistoriaEmpresas()],
  ['adjuntarMetas', await leerIndicadores39()],
];
const corte = await leerDato('corte.json');
for (const [f, ...args] of PEGAR) alertas[f](corte, ...args);
corte.origen = 'vivo';

console.log('\n-- esta prueba arma el corte como /api/corte --');
const enPantalla = (leer('api/corte.mjs').match(/\badjuntar[A-Z]\w*(?=\s*\(corte)/g) || []);
cierto(JSON.stringify(enPantalla) === JSON.stringify(PEGAR.map(([f]) => f)),
  `pega lo mismo y en el mismo orden: ${enPantalla.join(', ')}`);
cierto(!!cartera && !!corte.mora_45 && !!corte.ventas_diarias && !!corte.recompra_en_juego,
  'y el corte lleva de verdad los bloques con dinero');

console.log('\n-- todo bloque esta clasificado --');
/* Los que hay hoy, y los que el codigo puede llegar a poner aunque hoy falte
   el dato que los crea. */
const enCodigo = [...leer('scripts/alertas.mjs').matchAll(/\bcorte\.([A-Za-z_0-9]+)\s*=[^=]/g)].map((m) => m[1]);
const sinClasificar = (claves) => [...new Set(claves)]
  .filter((k) => !BLOQUES_DE_EQUIPO.has(k) && !(k in SOLO_GERENCIA));
const faltan = sinClasificar([...Object.keys(corte), ...enCodigo]);
cierto(!faltan.length, faltan.length
  ? `SIN CLASIFICAR: ${faltan.join(', ')} — decidir en scripts/vista.mjs si es de Equipo o solo de Gerencia`
  : `los ${Object.keys(corte).length} bloques del corte estan en una de las dos listas`);
const enLasDos = Object.keys(SOLO_GERENCIA).filter((k) => BLOQUES_DE_EQUIPO.has(k));
cierto(!enLasDos.length, 'y ninguno en las dos' + (enLasDos.length ? ': ' + enLasDos.join(', ') : ''));

console.log('\n-- lo que recibe Equipo --');
const antes = JSON.stringify(corte);
const equipo = despojarParaEquipo(corte);
const fugas = fugasDeEquipo(equipo);
cierto(fugas.length === 0, `cero fugas${fugas.length ? `, y hay ${fugas.length}` : ''}`);
for (const f of fugas.slice(0, 20)) console.log(`         ${f.ruta} · ${f.motivo}`);
cierto(JSON.stringify(corte) === antes, 'y el corte de Gerencia queda intacto');
const conPesos = fichaDelCorte(equipo).split('\n').filter((l) => /\$\s?\d/.test(l));
cierto(!conPesos.length, 'la ficha del chat de Equipo no lleva ni una cifra en pesos');
for (const l of conPesos.slice(0, 10)) console.log('         ' + l.slice(0, 120));
/* Lo que llego, le llega. Tramites y Alimentia pueden no responder y el corte sale
   igual, a proposito: el 30 de diciembre de 2026 Alimentia no respondio y esta
   prueba, que las exigia siempre, paro el corte. */
const PARA_TODOS = ['meses', 'empresas', 'venc', 'metas', 'tramites', 'alimentia', 'inactivas', 'cencosud'];
const recibe = (c) => { const e = despojarParaEquipo(c); return PARA_TODOS.every((k) => !c[k] || e[k]); };
cierto(['meses', 'empresas', 'venc'].every((k) => equipo[k]) && recibe(corte),
  'pero sigue recibiendo el volumen, los semaforos y las otras plataformas');
cierto(recibe({ ...corte, tramites: null, alimentia: null }), 'y si una plataforma no responde, el resto le llega igual');

console.log('\n-- el detector ve el dinero de lo que se quita --');
/* Sin pesos dentro: se quitan por otra razon o no se pueden detectar solos. */
const SIN_PESOS = new Set(['trello', 'prioridades', 'narrativa']);
for (const k of Object.keys(SOLO_GERENCIA)) {
  /* «no_medible» no lleva cifras: no hay nada que el detector pueda ver. */
  if (SIN_PESOS.has(k) || corte[k] === undefined || (corte[k] && corte[k].no_medible)) continue;
  cierto(fugasDeEquipo({ [k]: corte[k] }).length > 0, `si «${k}» se colara, saltaria`);
}

console.log('\n-- y un bloque nuevo no pasa --');
const conNuevo = { ...corte, bloque_de_manana: { clientes: [{ nombre: 'X', importe: 5000000 }] } };
cierto(!('bloque_de_manana' in despojarParaEquipo(conNuevo)), 'uno que nadie clasifico no viaja a Equipo');
cierto(sinClasificar(Object.keys(conNuevo)).includes('bloque_de_manana'), 'y esta prueba lo nombra');
const dentro = structuredClone(corte);
dentro.venc.por_empresa[0].valor_en_juego = 4063500;
cierto(fugasDeEquipo(despojarParaEquipo(dentro)).length === 1, 'un campo con pesos dentro de un bloque permitido salta');
cierto(!fugasDeEquipo({ cencosud: { copias_por_documento: 2, ventana_dias: 30 } }).length,
  '«copias» y «ventana» no se confunden con dinero');
cierto(fugasDeEquipo({ metas: { filas: [{ clave: 'ventas_nueva', valor: 96000000, unidad: '', semaforo: 'rojo' }] } }).length === 1,
  'una meta en pesos sin unidad declarada tampoco se cuela');

console.log(fallos ? `\n${fallos} FALLAN\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
