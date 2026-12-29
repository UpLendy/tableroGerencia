/**
 * extraer-cartera.mjs — la cartera por cobrar, leída de Siigo.
 *
 *     node scripts/extraer-cartera.mjs            últimos 24 meses
 *     node scripts/extraer-cartera.mjs --meses 36
 *
 * Escribe data/cartera.json. SOLO LECTURA contra Siigo.
 *
 * Va aparte del corte a propósito, por dos razones.
 *
 * La primera es que no necesita la plataforma de formación: la cartera sale
 * entera de Siigo. Así puede correr aunque formación esté bloqueada, que es
 * justo lo que lleva pasando desde ayer. Un proceso que depende de dos
 * fuentes se cae con cualquiera de las dos.
 *
 * La segunda es que si dos procesos escribieran data/corte.json se pisarían
 * al empujar al repositorio. Archivos distintos, procesos distintos.
 *
 * La ventana es de dos años porque una factura sin cobrar puede ser vieja, y
 * una cartera que solo mire el mes en curso no es una cartera.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { crearCliente, faltaConfiguracion } from './siigo.mjs';
import { incoherencias } from './conciliacion.mjs';
import { cartera, facturadoPorMes, particularPorMes, facturadoPorDia, comprasPorTercero, conciliar,
         saldosAFavor, carteraNeta, pagosRecibidos, unidadesPorTerceroYMes, saldoAcumulado,
         apartarRetirados, cruceDeRetirados, digitos } from './conciliacion.mjs';
import { readFile } from 'node:fs/promises';
import { ingresoPorLinea, imputarNotasCredito, loQueFalta } from './lineas.mjs';

const args = process.argv.slice(2);
const valor = (f, d) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : d; };
const MESES = Math.max(1, Math.min(60, Number(valor('--meses', 24)) || 24));

const faltan = faltaConfiguracion();
if (faltan.length) {
  console.error('\nFaltan variables de entorno de Siigo: ' + faltan.join(', ') + '\n' +
    'No van en el código ni en el repositorio: se pasan al correr el script o\n' +
    'se guardan como secretos del repositorio en GitHub.\n');
  process.exit(2);
}

const hoy = new Date();
const hasta = hoy.toISOString().slice(0, 10);
const desde = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - MESES, 1))
  .toISOString().slice(0, 10);

console.log(`\nCartera desde Siigo · ${desde} a ${hasta}\n`);

const t0 = Date.now();
const cli = await crearCliente();
console.log('  autenticado · el token dura ' + (cli.duracionToken / 3600).toFixed(0) + ' h');

console.log('  trayendo facturas…');
const { todas, vigentes } = await cli.facturas(desde, hasta);
console.log(`  ${todas.length} facturas · ${todas.length - vigentes.length} anuladas, que no cuentan`);

/* Las notas crédito son documentos distintos de las facturas en Siigo, y por
   eso el reparto por línea salía en bruto: la línea «Notas crédito» del anexo
   de BPM nunca casaba con ningún renglón porque no hay ninguno. Se leen aquí
   para poder restarlas de la línea de la factura que anulan. */
console.log('  trayendo las notas crédito…');
const notasCredito = await cli.notasCredito(desde, hasta);
console.log(Array.isArray(notasCredito)
  ? `  ${notasCredito.length} notas crédito`
  : `  no se pudieron leer las notas crédito: ${(notasCredito && notasCredito.error) || 'sin detalle'}`);

console.log('  trayendo el maestro de terceros…');
const terceros = await cli.terceros();
console.log(`  ${terceros.size} terceros`);

/* Los nombres que Siigo no tiene. El maestro de terceros trae algunos como
   «No aplica», y esas mismas empresas estan en la plataforma con su razon
   social. Se lee del corte ya publicado, de forma tolerante: si el corte no
   esta, la cartera sale igual que siempre y esos terceros quedan con su NIT.
   La cartera NO puede depender de que el corte exista; depender de eso fue
   justo lo que dejo el cruce contra una lista de empresas de seis dias antes. */
const nombresPlataforma = new Map();
try {
  const corteBase = JSON.parse(await readFile(new URL('../data/corte.json', import.meta.url), 'utf8'));
  for (const e of (corteBase.empresas || [])) {
    const nit = digitos(e.nit);
    if (nit && e.nombre) nombresPlataforma.set(nit, e.nombre);
  }
  console.log(`  ${nombresPlataforma.size} nombres de la plataforma, por si Siigo no los trae`);
} catch {
  console.log('  (sin data/corte.json: los terceros sin nombre en Siigo saldran con su NIT)');
}

const c = cartera(vigentes, terceros, hasta, nombresPlataforma);
c.generado_en = new Date().toISOString();
c.ventana = { desde, hasta, meses: MESES };
c.facturas_revisadas = vigentes.length;

/* V19 · CUANTOS DOCUMENTOS DEVOLVIO SIIGO FUERA DE LA VENTANA QUE SE LE PIDIO.
 *
 * BPM preguntó si el error de fechas de Siigo —que ignora date_start y
 * date_end— también afectó a las notas crédito y a los recibos de caja. La
 * respuesta es que sí, porque no es un fallo de un endpoint: es la API
 * entera. Las cuatro lecturas (facturas, compras, notas crédito y recibos)
 * pasan por acotarPorFecha() y se filtran aquí.
 *
 * El problema era que ESO NO SE PODIA DEMOSTRAR. acotarPorFecha cuelga los
 * contadores del array que devuelve, y JSON.stringify tira las propiedades
 * que no son índices de un array, así que la medición se calculaba, se
 * escribía en el log del Action y se perdía al publicar. Quedaba una
 * afirmación sin cifra detrás.
 *
 * Aquí se copian a un objeto, que sí sobrevive, y así la pregunta de BPM se
 * contesta con el número de cada lectura en vez de con una promesa. */
const acotada = (lista, nombre) => ({
  lectura: nombre,
  devueltos_por_la_api: Number(lista && lista.devueltos_por_la_api) || 0,
  fuera_de_la_ventana: Number(lista && lista.fuera_de_la_ventana) || 0,
  sin_fecha: Number(lista && lista.sin_fecha) || 0,
  se_quedaron: Array.isArray(lista) ? lista.length : 0,
});
c.acotado_por_fecha = {
  nota: 'Siigo acepta date_start y date_end y NO los aplica: devuelve documentos fuera de la '
    + 'ventana pedida. No es un fallo de un endpoint, es la API entera, así que alcanza por igual '
    + 'a facturas, compras, notas crédito y recibos de caja. El tablero acota en cliente las '
    + 'cuatro. Estas son las cifras de esta corrida.',
  ventana: { desde, hasta },
  lecturas: [
    acotada(todas, 'facturas'),
    acotada(notasCredito, 'notas de crédito'),
  ],
};
c.fuente = 'api.siigo.com · facturas de venta';
/* Lo facturado mes a mes sale gratis: ya estan todas las facturas en
   memoria. Es lo que llena la tarjeta de ingreso del tablero, que llevaba
   desde el primer dia diciendo "pendiente del cruce con Siigo". */
c.facturado_por_mes = facturadoPorMes(vigentes);
/* El canal particular MES A MES, al lado de lo facturado por mes y sacado de
   las mismas facturas. Hasta el 14 de diciembre de 2026 la pantalla de ventas
   por canal restaba un particular unico —el del periodo de la conciliacion— al
   total de cualquier mes, y por eso mostraba $16.075.000 en septiembre,
   octubre y noviembre. Empresa, que se calcula restando, salia mal con el. */
c.particular_por_mes = particularPorMes(vigentes);
/* P94 · el mismo barrido, sin tirar el dia. */
c.facturado_por_dia = facturadoPorDia(vigentes);
c.nota_facturado =
  'Incluye todo lo que BPM factura: certificaciones, tramites INVIMA, ' +
  'asesorias presenciales y apto medico. No es comparable con el valor a ' +
  'precio de lista del tablero, que solo cuenta certificaciones.';
c.tiempos_ms = { total: Date.now() - t0 };

/* Comprobaciones antes de publicar, no después. Una cartera que no cuadra
   consigo misma es peor que no tenerla: alguien va a llamar a cobrar con
   ella. */
const fallos = [];
const sumaTramos = Object.values(c.por_antiguedad).reduce((a, x) => a + x, 0);
if (Math.round(sumaTramos) !== Math.round(c.total)) {
  fallos.push(`el total dice ${c.total} y los tramos de antigüedad suman ${sumaTramos}`);
}
if (c.total < 0) fallos.push('la cartera da negativa');
/* P94 · un mismo cliente no puede estar partido en dos por el digito de
   verificacion. El 2026-12-23 se midio: de 106 terceros, CERO pares que
   difieran solo en el ultimo digito, asi que Siigo manda el documento sin
   DV y agrupar por digitos() es correcto. Si eso cambia, las ventas del dia
   repartirian un cliente en dos y el ranking saldria mal; se avisa aqui en
   vez de descubrirlo en una reunion. */
{
  const nits = new Set();
  for (const d of Object.values(c.facturado_por_dia || {})) {
    for (const k of Object.keys(d.por_cliente || {})) nits.add(k);
  }
  const partidos = [...nits].filter((n) => n.length > 1 && nits.has(n.slice(0, -1)));
  if (partidos.length) {
    fallos.push(`hay ${partidos.length} cliente(s) partido(s) por el digito de verificacion `
      + `en las ventas por dia: ${partidos.slice(0, 3).join(', ')}`);
  }
}
if (c.mayores.some((m) => m.saldo < 1)) fallos.push('hay un tercero con saldo cero, negativo o de centavos en la lista');
if (c.detalle && c.detalle.some((d) => d.saldo < 1)) {
  const quienes = c.detalle.filter((d) => d.saldo < 1).map((d) => `${d.nombre} (${d.saldo})`).join(', ');
  fallos.push(`hay terceros sin deuda real en el detalle: ${quienes}`);
}
if (c.terceros > 0 && !c.total) fallos.push('hay terceros con saldo pero el total es cero');

/* El detalle por tercero dejó de ser informativo el día que la pantalla
   empezó a pintar las listas por tramo: ahora es lo que la Gerencia lee para
   decidir a quién llama. Si no suma lo mismo que las barras de arriba, las
   dos cifras se contradicen en la misma tarjeta y gana la que esté más
   cerca del ojo. Que no se publique. */
const cent = (x) => Math.round(Number(x) || 0);
if (c.detalle) {
  if (c.detalle.length !== c.terceros) {
    fallos.push(`hay ${c.terceros} terceros con saldo pero el detalle trae ${c.detalle.length}`);
  }
  const sumaDetalle = c.detalle.reduce((a, d) => a + (Number(d.saldo) || 0), 0);
  if (cent(sumaDetalle) !== cent(c.total)) {
    fallos.push(`el total dice ${c.total} y el detalle por tercero suma ${sumaDetalle}`);
  }
  for (const [k, v] of Object.entries(c.por_antiguedad)) {
    const suma = c.detalle.reduce((a, d) => a + (Number((d.por_antiguedad || {})[k]) || 0), 0);
    if (cent(suma) !== cent(v)) {
      fallos.push(`el tramo «${k}» dice ${v} y los terceros de ese tramo suman ${suma}`);
    }
  }
  if (c.detalle.some((d) => !d.nit)) fallos.push('hay un tercero sin NIT en el detalle');
}

if (fallos.length) {
  console.error('\n✗ La cartera no cuadra consigo misma. No se publica:\n');
  for (const f of fallos) console.error('   ' + f);
  console.error('');
  process.exit(1);
}

/* 5.9 / 7.15 · El VENDEDOR. El tablero venia afirmando que «Siigo no entrega
   el vendedor en lo que el tablero lee», y esa afirmacion nunca se comprobo
   contra una factura de verdad. En vez de seguir afirmandolo o de suponer lo
   contrario, se MIDE sobre las facturas ya leidas: si el campo viene, se
   reparte por el; si no viene, se publican los campos que si trae la factura,
   que es lo que permite cerrar la pregunta en la siguiente corrida sin volver
   a sondear nada. */
{
  const tiene = (f) => f && f.seller !== undefined && f.seller !== null && String(f.seller) !== '';
  const con = vigentes.filter(tiene);
  if (!con.length) {
    c.vendedor_en_la_factura = {
      hay: false,
      facturas_miradas: vigentes.length,
      campos_vistos: Object.keys(vigentes[0] || {}).sort(),
      nota: 'Ninguna de las facturas leidas trae el campo «seller». Los campos que si '
        + 'trae van en campos_vistos: con eso se decide donde registrar el vendedor.',
    };
  } else {
    const por = new Map();
    for (const f of con) {
      const k = String(f.seller);
      const e = por.get(k) || { vendedor: k, facturas: 0, valor: 0 };
      e.facturas++; e.valor += Number(f.total) || 0;
      por.set(k, e);
    }
    c.vendedor_en_la_factura = {
      hay: true,
      campo: 'seller',
      facturas_miradas: vigentes.length,
      facturas_con_vendedor: con.length,
      vendedores: [...por.values()].sort((a, b) => b.valor - a.valor),
      nota: 'Siigo entrega un identificador de usuario, no un nombre. Para que el reparto '
        + 'se lea hace falta que BPM diga que persona es cada identificador.',
    };
    console.log(`  vendedor en la factura: ${con.length} de ${vigentes.length} facturas, ` +
      `${por.size} vendedor(es) distintos`);
  }
}

await mkdir(new URL('../data', import.meta.url), { recursive: true });
/* La fecha de la ultima factura emitida, para el aviso de dias habiles sin
   facturar (punto 7.15). Se saca de las facturas ya leidas: no cuesta una
   consulta mas. */
{
  const fechas = vigentes.map((f) => String(f.date || '')).filter((x) => /^\d{4}-\d{2}-\d{2}/.test(x)).sort();
  if (fechas.length) {
    const ultima = fechas[fechas.length - 1];
    const deEseDia = vigentes.filter((f) => String(f.date || '').startsWith(ultima));
    c.ultima_factura = {
      fecha: ultima.slice(0, 10),
      facturas_ese_dia: deEseDia.length,
      valor_ese_dia: deEseDia.reduce((a, f) => a + (Number(f.total) || 0), 0),
    };
  }
}

/* 6.16 · Los saldos a favor, leidos de los recibos de caja de la cuenta 1305.
   Acotados al mismo periodo que las facturas, como pidio la Gerencia. Si Siigo
   no responde, la cartera sale igual y la neta se declara no medible: nunca se
   publica una neta a medias, que seria peor que publicar solo la bruta. */
try {
  const recibos = await cli.recibos(desde, hasta);
  /* V19 · el recibo es la lectura por la que preguntó BPM, así que su cifra
     se añade aquí, donde ya se leyó, en vez de volver a pedirla. */
  if (c.acotado_por_fecha) c.acotado_por_fecha.lecturas.push(acotada(recibos, 'recibos de caja'));
  const aFavor = saldosAFavor(recibos, { desde, hasta });
  c.saldos_a_favor = aFavor;
  c.cartera_neta = carteraNeta(c, aFavor);
  /* 7.1 · los pagos de los ultimos dias, del mismo lote de recibos: no
     cuesta una llamada mas a Siigo. */
  c.pagos_recibidos = pagosRecibidos(recibos, { hasta, cartera: c });
  const pg = c.pagos_recibidos;
  if (!pg.no_medible && pg.terceros.length) {
    console.log(`  pagos recibidos en ${pg.ventana.dias} dias: ${pg.terceros.length} cliente(s) · ` +
      `$${Math.round(pg.total).toLocaleString('es-CO')}`);
  }
  if (aFavor.no_medible) console.log('  (sin saldos a favor: ' + aFavor.no_medible + ')');
  else console.log(`  saldos a favor: ${aFavor.terceros.length} tercero(s) · ` +
    `$${Math.round(aFavor.total).toLocaleString('es-CO')} · cartera neta ` +
    `$${Math.round((c.cartera_neta || {}).neta || 0).toLocaleString('es-CO')}`);
} catch (e) {
  console.log('  (no se pudieron leer los recibos de caja: ' + e.message + ')');
}

/* P71 · GUARDAR LA CARTERA ANTERIOR ANTES DE PISARLA.
 *
 * flujoDeCartera() lleva meses escrito y probado, y nunca se ejecutó: los tres
 * caminos le pasaban `null` como cartera de ayer porque no había de dónde
 * sacarla. El dato existía y se destruía en cada corrida.
 *
 * Se copia la publicada ANTES de sobrescribirla, y solo si es de OTRO DÍA: la
 * cartera corre varias veces al día, y comparar contra la corrida de hace dos
 * horas no es un flujo diario, es ruido. Así «ayer» significa ayer. */
try {
  const previa = JSON.parse(await readFile(new URL('../data/cartera.json', import.meta.url), 'utf8'));
  const dia = (x) => String((x && x.corte) || '').slice(0, 10);
  if (dia(previa) && dia(previa) !== dia(c)) {
    await writeFile(new URL('../data/cartera-ayer.json', import.meta.url), JSON.stringify(previa, null, 2));
    console.log(`  cartera anterior guardada (${dia(previa)}) para el flujo del día`);
  } else {
    console.log('  la cartera publicada es del mismo día: no se toca data/cartera-ayer.json');
  }
} catch {
  console.log('  no había cartera publicada todavía: el flujo del día aparece desde el segundo corte');
}

await writeFile(new URL('../data/cartera.json', import.meta.url), JSON.stringify(c, null, 2));

/* ------------------------------------------------------- la conciliación
   El cruce vive aquí y no en el corte porque las facturas ya están en
   memoria: sale sin una sola llamada más a Siigo. Lo único que necesita del
   otro lado son las empresas con su NIT, que lee del corte publicado.

   Se calcula sobre el ÚLTIMO MES CERRADO, no sobre el mes en curso. La
   facturación va detrás de la certificación, así que cruzar un mes a medias
   daría un descuadre que no existe: el mismo error de comparar un periodo
   incompleto contra uno completo que la Dirección ya nos señaló una vez.

   Si el corte no está o no tiene meses cerrados, no se escribe nada y se
   dice. Un cruce a medias es peor que ninguno: alguien lo leería. */
try {
  let corte = null;
  try { corte = JSON.parse(await readFile(new URL('../data/corte.json', import.meta.url), 'utf8')); }
  catch { throw new Error('no hay data/corte.json todavía'); }

  const cerrados = (corte.meses || []).filter((m) => m.cerrado).map((m) => m.id).sort();
  const periodo = cerrados[cerrados.length - 1];
  if (!periodo) throw new Error('el corte no tiene ningún mes cerrado');

  /* Las certificaciones del mes cerrado salen del corte, que para un mes
     cerrado ya trae la cifra congelada y no la que la plataforma reporte
     hoy. Cruzar contra la de hoy sería cruzar contra un número que ya se
     movió. */
  const empresas = (corte.empresas || [])
    .map((e) => ({ codigo: e.codigo, nombre: e.nombre, nit: e.nit,
                   certificados: Number((e.meses || {})[periodo] || 0) }))
    .filter((e) => e.certificados > 0);
  if (!empresas.length) throw new Error('ninguna empresa certificó en ' + periodo);

  /* Si NINGUNA empresa trae documento, el problema no son los datos de BPM:
     es que este corte se generó antes de que el corte transportara el NIT, o
     antes de que la plataforma lo expusiera. Publicar el cruce así levantaría
     una alerta diciendo que decenas de empresas quedan fuera por su
     documento, que es falso y manda a alguien a corregir lo que no está mal.
     Se para y se dice qué hacer. */
  const conNit = empresas.filter((e) => String(e.nit || '').trim()).length;
  if (conNit === 0) {
    throw new Error(
      'el corte publicado no trae el NIT de ninguna empresa.\n' +
      '     Vuelve a generar el corte y repite:\n' +
      '       Actions → "Corte automático" → Run workflow,  o  npm run corte\n' +
      '     Si después de eso sigue en cero, revisa que el MetricsService.php\n' +
      '     desplegado exponga el campo nit en /api/v1/metrics/certificaciones.');
  }
  if (conNit < empresas.length / 2) {
    console.warn('');
    console.warn('  ⚠  solo ' + conNit + ' de ' + empresas.length + ' empresas traen NIT.');
    console.warn('     El cruce sale igual, pero con esa mitad fuera.');
  }

  /* Solo las facturas de ese mes: la ventana de la cartera son dos años. */
  const delMes = vigentes.filter((f) => String(f.date || '').slice(0, 7) === periodo);
  /* Y las del mes siguiente, para ver los clientes facturados a mes vencido:
     a ellos el servicio de octubre les llega en una factura de noviembre, y
     cruzar solo por fecha de factura los declara descuadrados sin estarlo. */
  const [a, m] = periodo.split('-').map(Number);
  const siguiente = new Date(Date.UTC(a, m, 1)).toISOString().slice(0, 7);
  const delSiguiente = vigentes.filter((f) => String(f.date || '').slice(0, 7) === siguiente);
  /* Lo certificado el mes ANTERIOR, por empresa. Sale del mismo corte: desde
     hoy transporta tres meses justamente para esto. Si no esta —un corte
     viejo, o la fuente no respondio— el cruce sale igual, sin esa columna. */
  const [aa, mm] = periodo.split('-').map(Number);
  const anterior = new Date(Date.UTC(aa, mm - 2, 1)).toISOString().slice(0, 7);
  const certAnterior = new Map();
  for (const e of (corte.empresas || [])) {
    const n = Number((e.meses || {})[anterior] || 0);
    if (n > 0) certAnterior.set(String(e.codigo), n);
  }

  /* Los anexos que entrego BPM el 28 de noviembre: tarifas pactadas y que
     esta esperando orden de compra. Si el archivo no esta, el cruce sale
     como antes y lo dice; no se inventa una tarifa ni se descuenta nada. */
  let anexos = null;
  try { anexos = JSON.parse(await readFile(new URL('../data/anexos-bpm.json', import.meta.url), 'utf8')); }
  catch { console.log('  (sin data/anexos-bpm.json: se usa el precio observado y no se descuentan ordenes de compra)'); }

  /* P53 · los clientes que BPM dio por retirados, fuera antes de cruzar. Sin
     el archivo el cruce sale como antes, y se dice. */
  let bajas = null;
  try { bajas = JSON.parse(await readFile(new URL('../data/no-se-bloquean.json', import.meta.url), 'utf8')); }
  catch { console.log('  (sin data/no-se-bloquean.json: los clientes retirados NO se apartan del cruce)'); }
  const delCruce = apartarRetirados(empresas, bajas, anexos);

  const conc = conciliar(delCruce.vigentes, comprasPorTercero(delMes), terceros,
                         comprasPorTercero(delSiguiente),
                         certAnterior.size ? certAnterior : null, anexos, periodo, delCruce.retiradas);
  conc.periodo_anterior = certAnterior.size ? anterior : null;

  /* La serie de unidades facturadas por mes, para las empresas del cruce. Es
     lo que deja ver si a un cliente se le factura al dia, a mes vencido, o
     dos meses juntos, sin que nadie tenga que deducirlo de dos marcas. Seis
     meses bastan para que el patron se vea y no infla el archivo. */
  const serieUnidades = unidadesPorTerceroYMes(vigentes);
  const meses6 = [];
  for (let i = 5; i >= -1; i--) {
    meses6.push(new Date(Date.UTC(aa, mm - 1 - i, 1)).toISOString().slice(0, 7));
  }
  conc.meses_serie = meses6;
  for (const e of conc.empresas) {
    const s = e.nit && serieUnidades.get(String(e.nit));
    if (s) e.facturado_por_mes = Object.fromEntries(meses6.map((k) => [k, s[k] || 0]));
  }
  /* El reparto por linea de negocio del mes cruzado. Se calcula aqui porque
     el mapa de servicio a linea vive en el anexo, y el anexo solo se lee en
     la extraccion; la API sirve lo que haya publicado.

     Si todavia no hay nombre de servicio guardado —lo que pasara con todos
     los meses facturados antes de que el extractor empezara a guardarlo— el
     reparto sale vacio y lo dice en «sin_nombre_del_servicio». Eso es lo
     correcto: mejor una seccion que explica que le falta un dato que una que
     reparte a ojo. */
  try {
    const mesCruzado = (c.facturado_por_mes || {})[periodo];
    if (mesCruzado && mesCruzado.por_codigo) {
      /* Las notas crédito del periodo, para restarlas de la línea de la
         factura que anulan, que es como lo pidió BPM. Se leen aparte porque
         en Siigo son documentos distintos de las facturas: por eso el reparto
         venía en BRUTO y la línea «Notas crédito» salía siempre en cero. */
      const notasDelMes = (Array.isArray(notasCredito) ? notasCredito : []).filter(
        (n) => String(n.date || '').slice(0, 7) === periodo);
      const imputacion = notasDelMes.length
        ? imputarNotasCredito(notasDelMes, vigentes, anexos) : null;
      conc.lineas = ingresoPorLinea(mesCruzado.por_codigo, anexos, imputacion);
      if (imputacion) {
        const pesos = (n) => '$' + Math.round(n).toLocaleString('es-CO');
        console.log(`  notas credito de ${periodo}: ${notasDelMes.length} · `
          + `${pesos(imputacion.imputado)} imputados de ${pesos(imputacion.total)}`
          + (imputacion.no_imputadas.length ? ` · ${imputacion.no_imputadas.length} sin imputar` : ''));
      }
      conc.lineas.periodo = periodo;
      const falta = loQueFalta(conc.lineas);
      console.log(`  lineas de negocio: ${conc.lineas.lineas.length} con ingreso`
        + (falta.length ? ` · pendiente: ${falta.join(' · ')}` : ''));
    }
  } catch (e) {
    console.log('  (no se pudo repartir por linea de negocio: ' + e.message + ')');
  }

  conc.periodo_siguiente = siguiente;
  conc.facturas_del_siguiente = delSiguiente.length;
  conc.periodo = periodo;
  conc.generado_en = new Date().toISOString();
  conc.facturas_del_periodo = delMes.length;
  conc.fuente = 'api.siigo.com · facturas de venta, cruzadas contra el corte';
  /* Contra QUE corte. Sin esto, un cruce hecho con una lista de empresas de
     hace cuatro dias es indistinguible de uno hecho con la de hoy: las dos
     cifras se ven igual de frescas porque las dos llevan la fecha en que
     corrio el extractor. Es lo que dejo a Waytic y a la cuenta de super
     administrador en la lista de datos por corregir despues de haberlas
     excluido: el codigo ya las sacaba, el corte del que se leyeron no. */
  conc.corte_usado = { corte: corte.corte || null, generado_en: corte.generado_en || null };
  conc.nota_periodo =
    'Se cruza el último mes cerrado, no el mes en curso: la facturación va ' +
    'detrás de la certificación y un mes a medias daría un descuadre falso.';

  /* Comprobaciones antes de publicar. Un cruce que no cuadra consigo mismo
     haria que alguien llamara a un cliente a reclamarle algo que no debe.
     Viven en conciliacion.mjs, al lado de los estados que comprueban: tenerlas
     aqui significaba mantener la lista de estados por duplicado, y el 8 de
     diciembre eso dejo la cartera sin publicar un dia entero. */
  const malos = incoherencias(conc);
  if (malos.length) {
    console.error('\n✗ La conciliación no cuadra consigo misma. No se publica:\n');
    for (const f of malos) console.error('   ' + f);
    console.error('');
    process.exit(1);
  }

  /* ------------------------------------------------- el saldo acumulado
     Es la vista que pidio BPM: ni mes contra mes, que fabrica descuadres con
     la cadencia de las ordenes de compra, ni nada. Necesita la historia de
     certificaciones por empresa, que se siembra con sembrar-historia.mjs y
     vive en su propio archivo. Si no esta, el cruce sale igual sin ella. */
  try {
    const historia = JSON.parse(await readFile(
      new URL('../data/historia-empresas.json', import.meta.url), 'utf8'));
    const todasLasEmpresas = (corte.empresas || [])
      .map((e) => ({ codigo: e.codigo, nombre: e.nombre, nit: e.nit, meses: e.meses }));
    const { vigentes: activas, retiradas } = apartarRetirados(todasLasEmpresas, bajas, anexos);
    const ventana = { historia, unidades: serieUnidades, terceros, hasta: periodo, meses: 6 };
    conc.saldo = saldoAcumulado({ ...ventana, empresas: activas });
    if (bajas && bajas.retirados) {
      conc.retirados = cruceDeRetirados({ ...ventana, retiradas, desde: bajas.retirados.desde || null });
      console.log('  clientes retirados, aparte: '
        + (conc.retirados.empresas.map((x) => `${x.nombre} (${x.saldo})`).join(', ') || 'ninguno'));
    }
    const rs = conc.saldo.resumen;
    console.log('');
    console.log('  saldo acumulado · ' + conc.saldo.meses.length + ' mes(es) de servicio' +
      (conc.saldo.meses_sin_historia.length
        ? ' (faltan ' + conc.saldo.meses_sin_historia.join(', ') + ')' : ''));
    console.log('      certificado  ' + rs.certificado);
    console.log('      facturado    ' + rs.facturado);
    console.log('      sin facturar ' + rs.saldo + ' en ' + rs.con_saldo + ' empresas');
    console.log('        meses  saldo    cert    fact   empresa');
    for (const e of conc.saldo.empresas.filter((x) => x.saldo > 0).slice(0, 10)) {
      console.log('        ' + String(e.meses_sin_facturar ?? '—').padStart(5) +
        String(e.saldo).padStart(7) + String(e.certificado).padStart(8) +
        String(e.facturado).padStart(8) + '   ' + String(e.nombre || e.codigo).slice(0, 32));
    }
  } catch (e) {
    console.log('');
    console.log('  sin saldo acumulado: ' + e.message);
    console.log('  (se siembra con: node scripts/sembrar-historia.mjs --meses 8)');
  }

  await writeFile(new URL('../data/conciliacion.json', import.meta.url), JSON.stringify(conc, null, 2));
  /* Faltaba esta linea: el cruce se publicaba bien y el log decia despues
     «sin conciliación: r is not defined». */
  const r = conc.resumen;
  console.log('');
  console.log('  conciliación ' + periodo + ' · ' + r.total + ' empresas');
  console.log('      cuadran                  ' + r.cuadran);
  console.log('      difieren                 ' + r.difieren);
  console.log('      no comparables (paquete) ' + r.no_comparables);
  console.log('      certifican sin facturar  ' + r.certifican_sin_facturar);
  console.log('      sin factura en el mes    ' + r.sin_factura_en_el_periodo);
  console.log('      sin NIT / no resuelto    ' + r.sin_nit + ' / ' + r.nit_no_resuelto);
  if (r.via_consumidor_final) {
    console.log('      en consumidor final      ' + r.via_consumidor_final +
      '   (no se les busca factura propia)');
  }
  console.log('      solo en Siigo            ' + r.solo_en_siigo);
  if (r.posible_desfase) {
    console.log('      de las que difieren, ' + r.posible_desfase +
      ' parecen facturadas a mes vencido');
  }
} catch (e) {
  console.log('');
  console.log('  sin conciliación: ' + e.message);
  console.log('  (la cartera sí quedó publicada)');
}

const cop = (n) => '$' + Math.round(n).toLocaleString('es-CO');
console.log('');
const mesActual = hasta.slice(0, 7);
const fm = c.facturado_por_mes[mesActual];
if (fm) {
  console.log('  facturado ' + mesActual + ' : ' + cop(fm.facturado) +
    ' · cobrado ' + cop(fm.cobrado) + ' · pendiente ' + cop(fm.saldo));
}
console.log('  por cobrar      : ' + cop(c.total) + ' · ' + c.terceros + ' terceros');
for (const [k, v] of Object.entries(c.por_antiguedad)) {
  if (v) console.log('      ' + k.padEnd(12) + cop(v));
}
console.log('');
console.log('  los cinco mayores:');
for (const m of c.mayores.slice(0, 5)) {
  console.log('      ' + String(m.nombre || m.nit).slice(0, 40).padEnd(42) +
    String(cop(m.saldo)).padStart(14) +
    (m.mas_vieja_dias !== null ? '   la más vieja de ' + m.mas_vieja_dias + ' días' : ''));
}
console.log('');
console.log(`✓ data/cartera.json · ${((Date.now() - t0) / 1000).toFixed(1)} s\n`);
