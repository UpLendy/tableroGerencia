/* Pruebas de alcance de public/index.html.

   Son 2.500 líneas de guion en un solo ámbito global, y esa forma ya ha
   fallado tres veces de la misma manera: `corto` definido dentro de una
   función y llamado desde otra; `verTabla` apuntando siempre a la misma
   tabla; y un enlace nuevo bautizado `irA`, nombre que ya era del selector
   de mes y que al declararse después ganaba, de modo que pulsar una alerta
   le pedía a la plataforma el periodo «cobrar».

   Ninguna de las tres se ve leyendo el archivo. Las tres se ven contando
   nombres, que es lo que hace esto. */
import { readFileSync } from 'node:fs';

let fallos = 0;
const cierto = (v, q) => {
  console.log((v ? '  ok   ' : '  FALLA ') + q);
  if (!v) fallos++;
};

const html = readFileSync('public/index.html', 'utf8');
const guion = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
const lineas = guion.split('\n');

/* Declaraciones del ámbito global: las de este archivo van sin sangría. */
const declarado = new Map();
const RE = /^(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(|^(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=/;
lineas.forEach((l, i) => {
  const m = RE.exec(l);
  if (!m) return;
  const n = m[1] || m[2];
  if (!declarado.has(n)) declarado.set(n, []);
  declarado.get(n).push(i + 1);
});
const funciones = new Set(
  lineas.flatMap((l) => {
    const m = /^(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/.exec(l);
    return m ? [m[1]] : [];
  }),
);

console.log(`\n-- ${declarado.size} nombres en el ámbito global --`);
const repetidos = [...declarado.entries()].filter(([, ls]) => ls.length > 1);
repetidos.forEach(([n, ls]) => console.log(`     ${n}: líneas ${ls.join(', ')}`));
cierto(repetidos.length === 0, 'ningún nombre global se declara dos veces');

/* Un onclick del HTML solo ve el ámbito global. Si nombra algo que no está
   declarado ahí, el botón no hace nada —o peor, hace otra cosa. */
console.log('\n-- lo que el HTML llama desde un onclick --');
const llamadas = new Set();
for (const m of html.matchAll(/onclick="([A-Za-z0-9_$]+)\s*\(/g)) llamadas.add(m[1]);
/* Y los que se escriben desde el propio guion, dentro de una plantilla. */
for (const m of guion.matchAll(/onclick=\\?["']?\$?\{?\s*([A-Za-z0-9_$]+)\s*\(/g)) llamadas.add(m[1]);
[...llamadas].sort().forEach((n) =>
  cierto(funciones.has(n), `onclick="${n}(…)" existe como función global`),
);

console.log('\n-- 5.33 · cada pantalla dice qué regla la gobierna --');
{
  /* Lo que se amarra aquí no es el texto, que vive en el corte, sino que las
     pantallas lo pidan y que NINGUNA escriba su propia versión de la regla.
     Dos frases distintas para la misma regla es exactamente el problema que
     el punto 5.33 venía a cerrar. */
  cierto(/function pintarReglaDe\(/.test(guion),
    'hay una sola función que pinta la regla que manda');
  cierto(/reglas_de_conteo/.test(guion),
    'y la saca del corte, de procedencia.reglas_de_conteo');
  cierto(/pintarReglaDe\('serieRegla','serie'\)/.test(guion),
    'la serie declara que la gobierna la regla «tal como está hoy»');
  cierto(/pintarReglaDe\('cruceRegla','resumen'\)/.test(guion),
    'y el cruce, la que devuelve cada certificado a su mes');
  cierto(html.includes('id="serieRegla"') && html.includes('id="cruceRegla"'),
    'las dos pantallas tienen dónde escribirlo');
  cierto(html.includes('id="defReglas"'),
    'y las dos reglas enteras van en las definiciones del pie');
  /* Si alguien copia la frase a mano en el HTML, esta prueba lo ve. */
  cierto(!/Devuelta a su mes original/.test(html.replace(guion, '')),
    'ninguna regla está escrita a mano en el HTML');
}

/* ------------------------------------------------------------------
   H2 · la ventana de bloqueo tiene que mostrar las DOS cifras
   (hallazgo de BPM del 14 de diciembre de 2026)

   vistas-derivadas.mjs lleva semanas publicando por cada candidata lo que de
   verdad pasa del umbral y los dias contados desde el vencimiento. La pantalla
   pintaba solo el saldo total y los dias desde la factura, que es exactamente
   la lectura por la que BPM dijo que la lista no cuadraba. Esto comprueba que
   la pantalla GASTA esos campos, no solo que existan en el dato.
   ------------------------------------------------------------------ */
console.log('\n-- el bloqueo muestra lo vencido, no solo el saldo --');
{
  const tabla = guion.slice(guion.indexOf("$('tablaBlo')"), guion.indexOf("$('tablaBlo')") + 1600);
  cierto(/saldo_en_mora/.test(tabla), 'la tabla de bloqueo pinta lo que esta en mora');
  cierto(/saldo_no_vencido/.test(tabla), 'y lo que todavia no esta vencido');
  cierto(/dias_de_mora_desde_el_vencimiento/.test(tabla), 'y los dias contados desde el vencimiento');
  cierto(/dias_de_mora_desde_la_factura/.test(tabla), 'sin quitar los dias desde la factura, que son el umbral');

  const dlg = guion.slice(guion.indexOf('async function abrirBloqueo'), guion.indexOf('async function abrirBloqueo') + 2000);
  cierto(/saldo_en_mora/.test(dlg), 'la ventana de confirmacion dice cuanto esta vencido de verdad');
  cierto(/dias_de_mora_desde_el_vencimiento/.test(dlg), 'y los dias desde el vencimiento');
  cierto(/base_del_conteo/.test(dlg), 'y sobre que base esta contando');
  cierto(/facturas_sin_vencimiento/.test(dlg), 'y cuantas facturas no traen vencimiento en Siigo');
  /* Lo que no puede volver: una ventana que solo diga «debe X, N dias». */
  cierto(!/\$\('dlgCifras'\)\.textContent\s*=\s*'Debe '/.test(guion),
    'ya no queda la version que solo decia «Debe X en N facturas · N dias»');
  cierto(/dlgCifras'\)\.innerHTML/.test(dlg), 'las cifras van en varias lineas, no en una sola');
  /* Y que no se pinte HTML sin escapar en esa ventana. */
  cierto(/filasDlg\.map\(function\(t\)\{return esc\(t\);\}\)/.test(dlg),
    'y cada linea pasa por esc() antes de entrar como HTML');
}

/* ------------------------------------------------------------------
   H5 · la pantalla dice de quien es cada numero
   (octubre: el tablero publica 1.848, la plataforma reporta 1.843)

   El dato existia hace semanas en deriva_meses_cerrados y la pantalla no lo
   pintaba, asi que la cifra salia a secas y la auditoria de BPM del 14 de
   diciembre leyo la de la plataforma como si fuera la del tablero.
   ------------------------------------------------------------------ */
console.log('\n-- la cifra del mes dice de quien es --');
{
  cierto(/deriva_meses_cerrados/.test(guion), 'la pantalla lee la deriva de meses cerrados');
  cierto(/meses_cerrados_que_cambiaron/.test(guion), 'y tambien el nombre anterior del bloque');
  const h5 = guion.slice(guion.indexOf('const derivaDe='), guion.indexOf('const derivaDe=') + 1800);
  cierto(/congelada al cerrar el mes/.test(h5), 'dice que la cifra de arriba es la congelada');
  cierto(/La plataforma reporta hoy/.test(h5), 'y nombra la otra como la de la plataforma');
  cierto(/el de arriba es el del mes/.test(h5), 'y deja claro cual manda');
  /* Las tres cifras que derivan tienen que estar rotuladas. */
  cierto(/pieCon\('cert',nf\)/.test(guion), 'las certificaciones del mes van rotuladas');
  cierto(/pieCon\('personas',nf\)/.test(guion), 'las personas distintas tambien');
  cierto(/pieCon\('ingreso',cop/.test(guion), 'y el valor a precio de lista de la plataforma');
  /* Y ninguna de las tres puede volver al pie pelado. */
  cierto(!/d:cmp\('cert'\), s:ant\(x=>nf\(x\.cert\)\), pie:pie\(\)/.test(guion),
    'ya no queda la version sin rotulo de las certificaciones');
  cierto(!/d:cmp\('personas'\), s:ant\(x=>nf\(x\.personas\)\), pie:pie\(\)/.test(guion),
    'ni la de personas');
  /* El rotulo de dinero no se filtra aqui: lo quita vista.mjs antes de salir.
     Si alguien lo filtrara DOS veces, Gerencia dejaria de verlo. */
  cierto(!/soloGerencia[\s\S]{0,120}rotuloDeriva/.test(h5),
    'el rotulo no vuelve a filtrar por vista: eso ya lo hizo el servidor');
  /* Si el mes no derivo, no se inventa un rotulo. */
  cierto(/if\(!x\) return '';/.test(h5), 'un mes sin deriva no lleva rotulo');
  cierto(/antes===ahora\) return '';/.test(h5), 'y si las dos cifras son iguales, tampoco');
}

console.log(fallos ? `\n${fallos} FALLAS\n` : '\nTodo en orden\n');
process.exit(fallos ? 1 : 0);
