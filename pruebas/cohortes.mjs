/* Pruebas del congelado de las cohortes de renovación.

   Esto existe por un hallazgo concreto, y conviene dejarlo escrito porque es
   la razón de cada una de las reglas de abajo. Mirando qué publicó el tablero
   día a día, la cohorte de julio de 2026 aparece cerrada el 11 de noviembre
   con 1.878 elegibles y el 23 de noviembre con 1.876. Los numeradores no se
   movieron —107 anticipadas y 235 tarde las dos veces—, así que la tasa pasó
   del 18,21 % al 18,23 % sin que nadie renovara nada. Es poco, pero es
   exactamente lo que la Dirección nos reclamó: un periodo cerrado que se
   recalcula.

   Lo que se prueba:
     · que una cohorte ABIERTA no se congele, porque a quien le quedan días
       para renovar le quedan días, y congelarla sería fijar una foto a mitad
       de camino;
     · que una cohorte ya guardada no se vuelva a guardar, que es lo que
       convertiría el registro en un espejo de la plataforma;
     · que la deriva se reporte en vez de desaparecer;
     · y que la banda «en revisión» se recalcule sobre el denominador cerrado,
       porque enseñar una tasa cerrada junto a una banda calculada con otro
       número no cuadra ni a ojo. */
import {
  CAMPOS, registroVacio, congelarCohorte, derivaDeCohorte,
  aplicarCohorte, resumirDerivaDeCohorte,
} from '../scripts/cohortes.mjs';
import { readFileSync } from 'node:fs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  console.log((bien ? '  ok   ' : '  FALLA ') + q);
  if (!bien) { console.log('    esperado: ' + JSON.stringify(b)); console.log('    obtenido: ' + JSON.stringify(a)); fallos++; }
};

/* Julio, tal como se publicó el 11 de noviembre. */
const julio = (elegibles = 1878) => ({
  periodo: '2026-07', elegibles, renovaron_a_tiempo: 107, renovaron_tarde: 235,
  no_renovaron: elegibles - 107 - 235,
  tasa_recompra: Math.round((235 / elegibles) * 10000) / 10000,
  ventana_abierta: false, ventana_cierra: '2026-10-29',
  en_revision: { desde: 0.1251, hasta: 0.1821, anticipadas: 107, motivo: 'da igual aquí' },
});

console.log('\nUna cohorte abierta NO se congela');

const abierta = { ...julio(), ventana_abierta: true };
const r0 = congelarCohorte(registroVacio(), abierta);
iguales(r0.nueva, null, 'con la ventana abierta no se guarda nada');
iguales(Object.keys(r0.registro.cohortes), [], 'y el registro se queda vacío');
iguales(congelarCohorte(registroVacio(), null).nueva, null, 'ni con null');
iguales(congelarCohorte(registroVacio(), { ventana_abierta: false }).nueva, null,
  'ni sin periodo');

console.log('\nUna cohorte cerrada se guarda una sola vez');

const { registro: reg1, nueva } = congelarCohorte(registroVacio(), julio(1878));
iguales(nueva.elegibles, 1878, 'se guarda con sus elegibles');
iguales(nueva.renovaron_a_tiempo, 107, 'y sus anticipadas');
cierto(/^\d{4}-\d{2}-\d{2}$/.test(nueva.cerrada_en), 'y la fecha en que se cerró');

/* Llega el corte del 23 de noviembre, con dos elegibles menos. */
const { registro: reg2, nueva: otra } = congelarCohorte(reg1, julio(1876));
iguales(otra, null, 'la segunda vez no se vuelve a guardar');
iguales(reg2.cohortes['2026-07'].elegibles, 1878, 'y lo guardado sigue siendo lo original');

console.log('\nEl registro que entra no se muta');

const original = registroVacio();
congelarCohorte(original, julio(1878));
iguales(Object.keys(original.cohortes), [], 'congelar devuelve otro objeto, no toca el que recibe');

console.log('\nLa deriva se reporta, no desaparece');

const cambios = derivaDeCohorte(reg1, julio(1876));
iguales(cambios.length, 2, 'cambian elegibles y, con ellos, no_renovaron');
const elg = cambios.find((x) => x.campo === 'elegibles');
iguales([elg.cerrado, elg.ahora, elg.diferencia], [1878, 1876, -2],
  'se dice qué se cerró, qué dice hoy la plataforma y cuánto cambió');
iguales(derivaDeCohorte(reg1, julio(1878)).length, 0, 'sin cambios, no se reporta nada');
iguales(derivaDeCohorte(registroVacio(), julio(1876)).length, 0,
  'y sin registro no hay nada contra lo que comparar');
cierto(resumirDerivaDeCohorte(cambios)[0].includes('1878'), 'el resumen en texto la nombra');

console.log('\nEl tablero muestra la cifra cerrada, no la de hoy');

const puesta = aplicarCohorte(julio(1876), reg1);
iguales(puesta.elegibles, 1878, 'los elegibles son los que se cerraron');
iguales(puesta.tasa_recompra, 0.1251, 'y la tasa también, no la recalculada');
cierto(/no se vuelve a calcular/.test(puesta.nota_cerrada), 'y se dice por qué');
iguales(puesta.deriva.cambios.length, 2, 'con la diferencia adjunta, para poder auditarla');
cierto(/sobre-escribe la fecha/.test(puesta.deriva.nota), 'y la causa conocida escrita');

console.log('\nLa banda «en revisión» se recalcula sobre el denominador cerrado');

iguales(puesta.en_revision.desde, Math.round((235 / 1878) * 10000) / 10000,
  'el límite inferior, con 1.878');
iguales(puesta.en_revision.hasta, Math.round(((235 + 107) / 1878) * 10000) / 10000,
  'y el superior, que cuenta las 107 anticipadas');
iguales(puesta.en_revision.anticipadas, 107, 'las anticipadas son las cerradas');

console.log('\nSin registro, o sin cohorte, no se toca nada');

iguales(aplicarCohorte(julio(1876), registroVacio()).elegibles, 1876,
  'sin registro se devuelve lo que llegó');
iguales(aplicarCohorte(null, reg1), null, 'y null sigue siendo null');
const sinTocar = julio(1876);
aplicarCohorte(sinTocar, reg1);
iguales(sinTocar.elegibles, 1876, 'aplicar tampoco muta lo que recibe');

console.log('\nEl registro que va al repositorio es el que se recuperó del historial');

const guardado = JSON.parse(readFileSync(new URL('../data/cohortes-cerradas.json', import.meta.url)));
const j = guardado.cohortes['2026-07'];
iguales([j.elegibles, j.renovaron_a_tiempo, j.renovaron_tarde, j.no_renovaron, j.tasa_recompra],
  [1878, 107, 235, 1536, 0.1821],
  'julio, tal como se publicó el 2026-11-11');
const a = guardado.cohortes['2026-08'];
iguales([a.elegibles, a.renovaron_a_tiempo, a.renovaron_tarde, a.no_renovaron, a.tasa_recompra],
  [1146, 1, 83, 1062, 0.0733],
  'y agosto, tal como se publicó el 2026-12-02');
const enOrden = (cohortes) => {
  for (const [k, c] of Object.entries(cohortes)) {
    iguales(c.elegibles, c.renovaron_a_tiempo + c.renovaron_tarde + c.no_renovaron,
      `las partes de ${k} suman sus elegibles`);
    cierto(!!c.origen, `y ${k} dice de dónde salió la cifra`);
  }
};
enOrden(guardado.cohortes);

/* El 29 de diciembre de 2026 cerró la cohorte de septiembre. Se congeló sin
   `origen`, la comprobación de arriba cayó y el corte estuvo parado sin que el
   código hubiera cambiado: lo que cambió fue la fecha. Por eso la SIGUIENTE se
   cierra aquí, y no el día que le toque. */
console.log('\nLa próxima cohorte que cierre pasa las mismas comprobaciones');
{
  const ultima = Object.keys(guardado.cohortes).sort().pop();
  const [y, m] = ultima.split('-').map(Number);
  const sig = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
  const { registro, nueva: cerrada } = congelarCohorte(guardado, { ...julio(), periodo: sig });
  iguales(cerrada && cerrada.periodo, sig, `se cierra ${sig}`);
  enOrden({ [sig]: registro.cohortes[sig] });
  iguales(Object.keys(registro.cohortes).length, Object.keys(guardado.cohortes).length + 1, 'y las anteriores siguen');
}

console.log('\nY lo que se congela se sube');
{
  /* corte.yml no subía las cohortes y /api/publicar sí. Tienen que publicar lo
     mismo, o el registro empieza vacío en cada corrida. */
  const leer = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  const enVercel = [...new Set(leer('api/publicar.mjs').match(/data\/[\w-]+\.json(?=': JSON)/g))].sort();
  const linea = leer('.github/workflows/corte.yml').match(/git add (data\/.*)/)[1].trim().split(/\s+/).sort();
  iguales(linea, enVercel, 'el Action del corte sube los mismos archivos que /api/publicar');
  iguales(enVercel.includes('data/cohortes-cerradas.json'), true, 'cohortes-cerradas.json entre ellos');
}

iguales(CAMPOS.includes('elegibles'), true, 'los elegibles se vigilan: son el denominador');

console.log(fallos ? `\n${fallos} fallos\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
