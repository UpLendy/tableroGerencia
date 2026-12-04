/* ---------------------------------------------------------------------------
 * correr-vigilante.mjs — comprueba que los procesos del tablero corrieron y
 * avisa si no.
 *
 *   node scripts/correr-vigilante.mjs
 *
 * Termina con código 1 si algo está caído, para que el Action falle y quede
 * registrado. Con --solo-mirar informa y termina en 0, para poder probarlo
 * sin generar avisos.
 * ------------------------------------------------------------------------- */
import { readFile } from 'node:fs/promises';
import { FUENTES, revisar, caidos, redactar } from './vigilar.mjs';
import * as aviso from './trello-avisar.mjs';

const soloMirar = process.argv.includes('--solo-mirar');

const datos = {};
for (const f of FUENTES) {
  try { datos[f.clave] = JSON.parse(await readFile(new URL(`../data/${f.archivo}`, import.meta.url), 'utf8')); }
  catch { datos[f.clave] = null; }
}

const r = revisar(datos);
const malos = caidos(r);
const texto = redactar(r);

/* De donde se leyo. Sin esto, correrlo en una copia local atrasada da cinco
   procesos caidos que en produccion estan al dia, y es justo la confusion
   que este vigilante existe para evitar. */
console.log('\nLeido de data/ de ESTA copia del repositorio.');
console.log('En el Action se lee lo publicado en main, que es lo que ve el cliente.');

console.log('');
for (const x of r) {
  const marca = { bien: '  ok  ', viejo: ' VIEJO', grave: ' GRAVE', nunca: ' NUNCA', 'sin-fecha': ' S/FCH', 'no-vigilada': '  --  ' }[x.estado];
  console.log(`${marca}  ${x.nombre.padEnd(30)} ${x.horas === null ? '' : x.horas + ' h'}`);
}
console.log('');

if (!malos.length) {
  console.log('Todos los procesos corrieron.\n');
  process.exit(0);
}

console.log(texto.titulo);
console.log('');
console.log(texto.cuerpo);
console.log('');

/* El aviso a BPM es un extra, no la condición de que esto funcione. Si no
   hay canal configurado se dice y se sigue: lo que no puede fallar es que
   quede constancia de que algo no corrió. */
const faltan = aviso.faltaConfiguracion();
if (soloMirar) {
  console.log('(--solo-mirar: no se avisa a nadie)\n');
} else if (faltan.length) {
  console.log(`AVISO NO ENVIADO a BPM: falta configurar ${faltan.join(', ')}.`);
  console.log('El fallo de este proceso sí queda registrado en el Action.\n');
} else {
  try {
    const t = await aviso.crearTarjeta({ titulo: texto.titulo, cuerpo: texto.cuerpo });
    console.log(`Aviso publicado en Trello: ${t.url}\n`);
  } catch (e) {
    console.log(`No se pudo avisar en Trello: ${e.message}\n`);
  }
}

process.exit(soloMirar ? 0 : 1);
