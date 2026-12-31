/* El aviso del vigilante por GitHub, contra un GitHub de mentira.
 *
 * Se corre el vigilante DE VERDAD, como proceso aparte y sobre una copia, porque
 * lo que fallo del 28 al 30 de diciembre de 2026 no fue una funcion: fue que el
 * vigilante detecto la caida, termino y no le llego a nadie. */
import { readFileSync, mkdtempSync, cpSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { avisar, faltaConfiguracion, MARCA } from '../scripts/avisar-github.mjs';
import { alertaDeVigilanteMudo } from '../scripts/alertas.mjs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const raiz = fileURLToPath(new URL('..', import.meta.url));

let issues = [], pedidos = [], roto = false;
const srv = createServer((req, res) => {
  let b = '';
  req.on('data', (x) => { b += x; }).on('end', () => {
    const c = b ? JSON.parse(b) : null;
    pedidos.push([req.method, req.url, c]);
    const dar = (e, o) => { res.writeHead(e, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (roto) return dar(403, { message: 'Resource not accessible by integration' });
    const n = Number((req.url.match(/issues\/(\d+)/) || [])[1]);
    if (req.method === 'GET') return dar(200, issues.filter((x) => x.state === 'open'));
    if (/comments$/.test(req.url)) return dar(201, {});
    if (req.method === 'PATCH') { Object.assign(issues.find((x) => x.number === n), c); return dar(200, {}); }
    const i = { number: issues.length + 1, state: 'open', ...c, html_url: `https://github.com/x/y/issues/${issues.length + 1}` };
    issues.push(i); return dar(201, i);
  });
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));

const copia = mkdtempSync(join(tmpdir(), 'vigilante-'));
cpSync(join(raiz, 'scripts'), join(copia, 'scripts'), { recursive: true });
cpSync(join(raiz, 'data'), join(copia, 'data'), { recursive: true });
writeFileSync(join(copia, 'package.json'), '{"type":"module"}');
writeFileSync(join(copia, 'desvio.mjs'), `const f = fetch; globalThis.fetch = (u, o) =>
  f(String(u).replace('https://api.github.com', 'http://127.0.0.1:${srv.address().port}'), o);`);
const fechar = (horasDelCorte) => {
  for (const f of ['corte', 'cartera', 'conciliacion', 'trello', 'cencosud']) {
    const t = new Date(Date.now() - (f === 'corte' ? horasDelCorte : 0) * 36e5).toISOString();
    writeFileSync(join(copia, 'data', f + '.json'), JSON.stringify({ generado_en: t, corte: t.slice(0, 10) }));
  }
};
const ENV = { GITHUB_TOKEN: 't', GITHUB_REPOSITORY: 'x/y', AVISAR_A: 'quien-mantiene' };
const correr = (args = [], env = ENV) => new Promise((si) => {
  pedidos = [];
  const p = spawn(process.execPath, ['--import', './desvio.mjs', 'scripts/correr-vigilante.mjs', ...args],
    { cwd: copia, env: { PATH: process.env.PATH, ...env } });
  let s = ''; p.stdout.on('data', (x) => { s += x; }); p.stderr.on('data', (x) => { s += x; });
  p.on('close', (codigo) => si({ codigo, s, escrito: pedidos.filter((x) => x[0] !== 'GET'),
    constancia: JSON.parse(readFileSync(join(copia, 'data/vigilante.json'), 'utf8')) }));
});

console.log('\n-- el corte lleva 77 horas parado, como el 30 de diciembre --');
fechar(77);
let r = await correr();
cierto(r.codigo === 1, 'el Action sigue fallando, que es lo que deja registro');
cierto(issues.length === 1 && /URGENTE/.test(issues[0].title), 'se abre un issue');
cierto(/^@quien-mantiene/.test(issues[0].body) && /Corte del tablero/.test(issues[0].body),
  'que menciona a quien mantiene el tablero y dice que se cayo');
cierto(r.constancia.aviso.enviado === true && r.constancia.aviso.canal === 'github', 'y la constancia dice que salio');
cierto(alertaDeVigilanteMudo(r.constancia) === null, 'asi que el tablero ya no dice que nadie se entero');

console.log('\n-- al dia siguiente sigue caido --');
r = await correr();
cierto(issues.length === 1 && r.escrito.length === 1 && /comments$/.test(r.escrito[0][1]), 'se comenta en el mismo, no se abre otro');
cierto(/@quien-mantiene/.test(r.escrito[0][2].body), 'y el comentario vuelve a notificar');

console.log('\n-- vuelve a correr --');
fechar(0);
r = await correr();
cierto(r.codigo === 0 && issues[0].state === 'closed', 'el issue se cierra solo');
r = await correr();
cierto(r.escrito.length === 0, 'y un dia sano no escribe nada');

console.log('\n-- cuando el aviso no sale --');
fechar(77); roto = true;
r = await correr();
cierto(r.codigo === 1 && r.constancia.aviso.por_que === 'fallo', 'si GitHub lo rechaza, queda como averia');
const a = alertaDeVigilanteMudo(r.constancia);
cierto(a && a.severidad === 'critica' && !/TRELLO/.test(a.accion), 'sale como critica, y no manda a revisar Trello');
roto = false;
r = await correr([], {});
cierto(r.escrito.length === 0 && r.constancia.aviso.por_que === 'sin-canal', 'en una copia local, sin token, no avisa a nadie');
r = await correr(['--solo-mirar']);
cierto(pedidos.length === 0, 'con --solo-mirar tampoco');

console.log('\n-- probar el canal en un dia sano --');
const antes = readFileSync(join(copia, 'data/vigilante.json'), 'utf8'); issues = [];
r = await correr(['--probar-aviso']);
cierto(r.codigo === 0 && /^PRUEBA/.test(issues[0].title) && issues[0].state === 'closed', 'manda uno de prueba y lo cierra');
cierto(readFileSync(join(copia, 'data/vigilante.json'), 'utf8') === antes, 'sin tocar la constancia');

console.log('\n-- solo toca lo suyo --');
let url = '';
await avisar({ titulo: 't', cuerpo: 'c' }, ENV, async (u, o) => { url ||= u;
  return new Response(JSON.stringify(o.method === 'GET' ? [{ number: 9, body: 'otro asunto' }] : { number: 10, html_url: 'u' })); });
cierto(/creator=github-actions/.test(url), 'busca solo entre los issues que abrio el Action');
cierto(faltaConfiguracion({}).length === 3 && MARCA.length > 10, 'y sin configuracion lo dice');
const yml = readFileSync(join(raiz, '.github/workflows/vigilante.yml'), 'utf8');
cierto(/issues: write/.test(yml) && /AVISAR_A: \S+/.test(yml) && /GITHUB_TOKEN: \$\{\{ github\.token/.test(yml),
  'el flujo le da el permiso, el token y a quien avisar');

srv.close();
console.log(fallos ? `\n${fallos} fallos\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
