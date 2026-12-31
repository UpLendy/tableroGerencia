/* ---------------------------------------------------------------------------
 * correr-vigilante.mjs — comprueba que los procesos del tablero corrieron y
 * avisa si no.
 *
 *   node scripts/correr-vigilante.mjs
 *
 * Termina con código 1 si algo está caído, para que el Action falle y quede
 * registrado. Con --solo-mirar informa y termina en 0, para poder probarlo
 * sin generar avisos.
 *
 * Y deja constancia en data/vigilante.json de SI PUDO AVISAR, que es lo que
 * faltaba. El aviso va por Trello, y Trello es una de las fuentes que este
 * mismo vigilante vigila: comparten la clave de aplicación. Del 4 al 7 de
 * diciembre de 2026 esa clave estaba mal guardada en los secretos, así que la
 * extracción de Trello se cayó y el aviso de que se había caído tampoco pudo
 * publicarse. El vigilante se quedó mudo exactamente cuando hacía falta, y
 * nadie se entero hasta que alguien miro a mano.
 *
 * Esta constancia no comparte credencial con ninguna fuente: es un archivo del
 * repositorio. Que el aviso falle puede pasar; que falle en silencio, no.
 * ------------------------------------------------------------------------- */
import { readFile, writeFile } from 'node:fs/promises';
import { FUENTES, revisar, caidos, redactar } from './vigilar.mjs';
import * as aviso from './trello-avisar.mjs';
import * as github from './avisar-github.mjs';

const soloMirar = process.argv.includes('--solo-mirar');

/* --probar-aviso · manda un aviso de mentira y lo cierra. Es para saber que el
   canal llega en un dia sano, y no el dia que haga falta. No mira las fuentes
   ni toca la constancia. */
if (process.argv.includes('--probar-aviso')) {
  const faltan = github.faltaConfiguracion();
  if (faltan.length) { console.error(`Falta ${faltan.join(', ')}: no hay por donde avisar.`); process.exit(1); }
  const t = await github.avisar({ titulo: 'PRUEBA · el aviso del vigilante llega',
    cuerpo: 'Es una prueba lanzada a mano desde Actions. No hay nada caido.' });
  if (t.nuevo) await github.cerrar('Prueba terminada.');
  console.log(`Aviso de prueba publicado: ${t.url}`);
  process.exit(0);
}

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

/* La constancia. Se escribe SIEMPRE, caiga algo o no y se avise o no: un
   archivo que solo aparece cuando hay problemas no distingue «todo bien» de
   «el vigilante no corrio», que es la diferencia que importa. */
async function dejarConstancia(avisoHecho) {
  const constancia = {
    regla: 'vigilante-v1',
    revisado_en: new Date().toISOString(),
    fuentes: r.map((x) => ({ clave: x.clave, nombre: x.nombre, estado: x.estado, horas: x.horas })),
    caidas: malos.map((x) => x.nombre),
    aviso: avisoHecho,
    /* EL CANAL, MIRADO TODOS LOS DIAS.
     *
     * Hasta el 21 de diciembre de 2026 la configuracion del aviso solo se
     * comprobaba cuando ya habia algo caido, porque el camino de «nada
     * caido» deja constancia y sale antes. Resultado: siete constancias
     * seguidas diciendo «no hacia falta» sin que nadie supiera si el canal
     * de escritura a Trello funcionaba. Se habria sabido el dia que hiciera
     * falta, que es exactamente lo que BPM reporto como que el canal se
     * queda mudo.
     *
     * Comprobar la configuracion no escribe nada en Trello ni cuesta una
     * llamada: es mirar si estan las tres variables. Asi un secreto que
     * falta se ve en un dia sano, y no se descubre en uno malo. */
    canal_de_aviso: (() => {
      const faltan = aviso.faltaConfiguracion();
      return faltan.length
        ? { configurado: false, faltan,
            motivo: `El aviso por Trello esta apagado: faltan ${faltan.join(', ')}. `
                  + 'Quien mantiene el tablero recibe el aviso por GitHub.' }
        : { configurado: true,
            motivo: 'Las tres variables del canal estan puestas. Que la tarjeta llegue solo se '
                  + 'comprueba el dia que haya algo que avisar.' };
    })(),
  };
  try {
    await writeFile(new URL('../data/vigilante.json', import.meta.url),
      JSON.stringify(constancia, null, 2) + '\n', 'utf8');
  } catch (e) {
    console.log(`No se pudo dejar constancia en data/vigilante.json: ${e.message}`);
  }
}

if (!malos.length) {
  console.log('Todos los procesos corrieron.\n');
  /* Y se dice en el log si el canal esta puesto, para que un secreto que
     falta se vea tambien aqui y no solo dentro del JSON. */
  const faltanHoy = aviso.faltaConfiguracion();
  console.log(faltanHoy.length
    ? `El aviso por Trello esta apagado (faltan ${faltanHoy.join(', ')}).\n`
    : 'El aviso por Trello esta configurado.\n');
  const faltanGh = github.faltaConfiguracion();
  if (faltanGh.length) {
    console.log(`OJO: el aviso por GitHub NO esta configurado (faltan ${faltanGh.join(', ')}).\n`);
  } else if (!soloMirar) {
    try {
      const c = await github.cerrar('Todos los procesos volvieron a correr. Se cierra solo.');
      if (c) console.log(`Cerrado el aviso que estaba abierto: ${c.url}\n`);
    } catch (e) { console.log(`No se pudo cerrar el aviso de GitHub: ${e.message}\n`); }
  }
  await dejarConstancia({ enviado: false, por_que: 'no-hacia-falta', motivo: 'no hacia falta: nada caido' });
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
let avisoHecho;

/* Primero GitHub, que no depende de ninguna de las fuentes vigiladas. */
let porGithub = null;
if (!soloMirar && !github.faltaConfiguracion().length) {
  try {
    const t = await github.avisar({ titulo: texto.titulo, cuerpo: texto.cuerpo });
    console.log(`Aviso publicado en GitHub: ${t.url}\n`);
    porGithub = { enviado: true, por_que: 'enviado', canal: 'github', url: t.url };
  } catch (e) {
    console.log(`No se pudo avisar por GitHub: ${e.message}\n`);
    porGithub = { enviado: false, por_que: 'fallo', canal: 'github', motivo: String(e.message).slice(0, 200) };
  }
}
/* POR QUE no salio el aviso, no solo QUE no salio.
 *
 * No es lo mismo un canal configurado que fallo —eso es una averia y hay que
 * gritarla— que no haber canal automatico en absoluto, que es una decision de
 * montaje. Mientras las dos cosas se escribian igual, la ausencia de Trello se
 * reportaba como fallo critico cada noche, y una alerta que siempre suena deja
 * de leerse. */
if (soloMirar) {
  console.log('(--solo-mirar: no se avisa a nadie)\n');
  avisoHecho = { enviado: false, por_que: 'solo-mirar', motivo: 'solo-mirar' };
} else if (faltan.length) {
  console.log(`SIN CANAL AUTOMATICO: no esta configurado ${faltan.join(', ')}.`);
  console.log('No es una averia: es que no hay por donde avisar. Queda en la pantalla.\n');
  avisoHecho = {
    enviado: false,
    por_que: 'sin-canal',
    motivo: `no hay canal automatico configurado (falta ${faltan.join(', ')})`,
    falta: faltan,
  };
} else {
  try {
    const t = await aviso.crearTarjeta({ titulo: texto.titulo, cuerpo: texto.cuerpo });
    console.log(`Aviso publicado en Trello: ${t.url}\n`);
    avisoHecho = { enviado: true, por_que: 'enviado', url: t.url };
  } catch (e) {
    console.log(`No se pudo avisar en Trello: ${e.message}\n`);
    avisoHecho = { enviado: false, por_que: 'fallo', motivo: String(e.message).slice(0, 200) };
  }
}

/* Basta con que uno haya salido. Y si ninguno salio pero GitHub FALLO, es una
   averia y no una ausencia: manda ese motivo. */
if (porGithub && !avisoHecho.enviado) avisoHecho = porGithub;
await dejarConstancia(avisoHecho);

process.exit(soloMirar ? 0 : 1);
