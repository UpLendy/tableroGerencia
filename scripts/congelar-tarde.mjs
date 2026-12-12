/* ---------------------------------------------------------------------------
 * congelar-tarde.mjs — deja quieto un mes que cerró hace tiempo.
 *
 *     node scripts/congelar-tarde.mjs 2026-09
 *     node scripts/congelar-tarde.mjs 2026-09 --de-verdad
 *
 * Sin --de-verdad solo dice qué haría. No toca la red: lee el corte que ya
 * está en data/corte.json, así que no hace falta ningún token.
 *
 * Esto NO es el camino normal. El normal es congelar(), que corre en cada
 * corte y guarda la cifra DE CIERRE del mes que acaba de cerrar. Un mes viejo
 * ya no tiene esa cifra disponible, y por eso lo que se guarda aquí va marcado
 * `al_cierre: false` con su motivo: es la cifra que la plataforma reportaba el
 * día que se congeló, guardada para que deje de moverse en pantalla.
 * ------------------------------------------------------------------------- */
import { readFile, writeFile } from 'node:fs/promises';
import { congelarTarde, registroVacio } from './congelado.mjs';

const args = process.argv.slice(2);
const PERIODO = args.find((a) => /^\d{4}-\d{2}$/.test(a));
const DE_VERDAD = args.includes('--de-verdad');

if (!PERIODO) {
  console.error('\nUso:  node scripts/congelar-tarde.mjs 2026-09 [--de-verdad]\n');
  process.exit(1);
}

const CORTE = new URL('../data/corte.json', import.meta.url);
const REGISTRO = new URL('../data/meses-cerrados.json', import.meta.url);

const leer = async (u, pordefecto) => {
  try { return JSON.parse(await readFile(u, 'utf8')); }
  catch (e) {
    if (pordefecto !== undefined && e.code === 'ENOENT') return pordefecto;
    throw new Error(`no se pudo leer ${u.pathname}: ${e.message}`);
  }
};

const cop = (n) => Number(n).toLocaleString('es-CO');

const main = async () => {
  const corte = await leer(CORTE);
  const reg = await leer(REGISTRO, registroVacio());

  console.log(`corte en disco: ${corte.corte} · regla ${corte.regla}`);
  console.log(`meses ya congelados: ${Object.keys(reg.meses || {}).sort().join(', ') || '(ninguno)'}\n`);

  const { registro, retrato, motivo } = congelarTarde(reg, corte, PERIODO);
  if (!retrato) {
    console.error(`no se congela ${PERIODO}: ${motivo}`);
    process.exit(1);
  }

  console.log(`${PERIODO} quedaría así:`);
  console.log(`  certificados     ${cop(retrato.cert)}`);
  console.log(`  personas         ${cop(retrato.personas)}`);
  if (retrato.ingreso !== undefined) console.log(`  ingreso          $${cop(retrato.ingreso)}`);
  if (retrato.empresas_activas !== undefined) console.log(`  empresas activas ${retrato.empresas_activas}`);
  console.log(`  origen           ${retrato.origen}`);
  console.log(`  al_cierre        ${retrato.al_cierre}  ← no es la cifra de cierre, y queda dicho`);
  console.log(`  por_empresa      ${retrato.por_empresa ? retrato.por_empresa.length + ' empresas' : 'no viene en la serie'}`);
  console.log(`  por_curso        ${retrato.por_curso ? retrato.por_curso.length + ' cursos' : 'no viene en la serie'}`);
  console.log(`\n  motivo: ${retrato.motivo}\n`);

  if (!DE_VERDAD) {
    console.log('ensayo: no se escribió nada. Añade --de-verdad para escribirlo.');
    return;
  }

  await writeFile(REGISTRO, JSON.stringify(registro, null, 2) + '\n', 'utf8');
  console.log(`escrito en data/meses-cerrados.json`);
  console.log('\nFalta subirlo:');
  console.log('  git add data/meses-cerrados.json');
  console.log(`  git commit -m "congelar ${PERIODO} tarde, marcado como no-cierre"`);
  console.log('  git push');
};

main().catch((e) => { console.error(String(e.message || e)); process.exit(1); });
