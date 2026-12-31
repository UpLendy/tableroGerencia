/* Pruebas de la ficha que recibe el chat.

   Nacen de un fallo real: preguntada por las empresas que no se movieron en
   octubre, la Dirección recibió un "no se especifica cuáles". Y era verdad
   que no se especificaba: la ficha mandaba las 15 empresas de más volumen y
   nada más, y encima del mes en curso. La cartera y el cruce no iban.

   Lo que se comprueba aquí es lo que esa corrección tiene de peligroso: la
   ficha ahora lleva la lista entera de empresas con su NIT, quién debe cuánto
   y a quién falta facturarle. Si eso llegara a la vista de Equipo, el chat
   sería la puerta de atrás del tablero. Las dos mitades se prueban juntas. */
import { ocultarDocumento } from '../scripts/vistas-derivadas.mjs';
import { fichaDelCorte } from '../api/chat.mjs';
import { adjuntarCartera } from '../scripts/alertas.mjs';
import { despojarParaEquipo } from '../scripts/vista.mjs';
import { readFileSync } from 'node:fs';

let fallos = 0;
const cierto = (v, q) => {
  console.log((v ? '  ok   ' : '  FALLA ') + q);
  if (!v) fallos++;
};

const leer = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };

/* Un corte mínimo pero con la forma real, para no depender de los datos
   publicados: el que no tenga data/ al lado también tiene que poder probar. */
const corte = leer('data/corte.json') || {
  corte: '2026-11-20', regla: 'r1', origen: 'publicado',
  meses: [{ id: '2026-10', lbl: 'octubre', cert: 1847, personas: 1700, canal: { emp: 1800, par: 47 }, ingreso: 100, ingresoBPM: null, activas: 57, registradas: 78 },
          { id: '2026-11', lbl: 'noviembre', cert: 710, personas: 700, canal: { emp: 700, par: 10 }, ingreso: 50, ingresoBPM: null, activas: 40, registradas: 78 }],
  empresas: [],
};
/* Veinte empresas de pega, para que la prueba de "más allá del top 15" tenga
   algo que buscar incluso sin datos publicados. */
if (!(corte.empresas || []).length) {
  corte.empresas = Array.from({ length: 20 }, (_, i) => ({
    codigo: 'c' + i, nombre: 'EMPRESA ' + String(i).padStart(2, '0'), nit: '90000000' + i,
    meses: { '2026-10': 100 - i, '2026-11': i === 19 ? 0 : 50 - i },
  }));
}
/* Y dos mas, siempre: una que empieza en el mes en curso y otra que certifica
   todos los meses. En los primeros dias de un mes es normal que los datos
   publicados no traigan ninguna asi, y esta prueba corre dentro del Action del
   corte: sin ellas, el 2 de enero de 2027 lo habria parado justo el dia en que
   se cierra diciembre. */
{
  const ids = [...new Set(corte.empresas.flatMap((e) => Object.keys(e.meses || {})))].sort();
  const ult = ids[ids.length - 1];
  corte.empresas.push(
    { codigo: 'p-nueva', nombre: 'EMPRESA QUE EMPIEZA ESTE MES', nit: '900999998',
      meses: Object.fromEntries(ids.map((m) => [m, m === ult ? 1 : 0])) },
    { codigo: 'p-fija', nombre: 'EMPRESA DE TODOS LOS MESES', nit: '900999997',
      meses: Object.fromEntries(ids.map((m) => [m, 1])) });
}
const cartera = leer('data/cartera.json');
const conciliacion = leer('data/conciliacion.json');

const completo = structuredClone(corte);
if (cartera || conciliacion) adjuntarCartera(completo, cartera, conciliacion);
const fichaGerencia = fichaDelCorte(completo);
const fichaEquipo = fichaDelCorte(despojarParaEquipo(completo));

console.log('\n-- la Dirección sí puede llegar al detalle --');
cierto(/## Lista COMPLETA de las/.test(fichaGerencia), 'la ficha anuncia la lista completa de empresas');
{
  /* El fallo exacto: la empresa número 16 por volumen quedaba fuera. */
  const ids = [...new Set(completo.empresas.flatMap((e) => Object.keys(e.meses || {})))];
  const suma = (e) => ids.reduce((s, m) => s + Number((e.meses || {})[m] || 0), 0);
  const ordenadas = [...completo.empresas].sort((a, b) => suma(b) - suma(a));
  cierto(ordenadas.length > 15, 'hay más de 15 empresas, así que el top 15 dejaba fuera a alguien');
  const fuera = ordenadas[15];
  cierto(!!fuera && fichaGerencia.includes(fuera.nombre),
    `la empresa 16 por volumen (${fuera ? fuera.nombre : '?'}) aparece en la ficha`);
  const ultima = ordenadas[ordenadas.length - 1];
  cierto(!!ultima && fichaGerencia.includes(ultima.nombre),
    'la empresa de menos volumen también aparece');
  cierto(completo.empresas.every((e) => fichaGerencia.includes(e.nombre)),
    'todas las empresas del corte están nombradas, sin excepción');
}
cierto(/sin una sola certificación en/.test(fichaGerencia),
  'la ficha trae la lista de empresas sin movimiento en el último mes');

console.log('\n-- un cliente nuevo no es una empresa perdida --');
{
  /* El fallo: de las 21 empresas con cero en octubre, diez habian empezado
     en noviembre. Preguntado por «las que no se movieron en octubre», el
     modelo las daba por perdidas. */
  const ids = [...new Set(completo.empresas.flatMap((e) => Object.keys(e.meses || {})))].sort();
  const n = (e, m) => Number((e.meses || {})[m] || 0);
  const mesUlt = ids[ids.length - 1];
  const nuevas = completo.empresas.filter((e) => ids.slice(0, -1).every((m) => n(e, m) === 0) && n(e, mesUlt) > 0);
  const paradas = completo.empresas.filter((e) => n(e, mesUlt) === 0 && ids.some((m) => n(e, m) > 0));

  /* Solo la lista de empresas: el mismo nombre sale antes en la de
     vencimientos, y alli el renglon no lleva marca. */
  const renglones = fichaGerencia.split('## Lista COMPLETA de las')[1].split('\n## ')[0].split('\n');
  cierto(nuevas.length > 0, `hay ${nuevas.length} empresas que empezaron en ${mesUlt}`);
  cierto(nuevas.every((e) => fichaGerencia.includes(`${e.nombre}`)), 'todas aparecen');
  cierto(nuevas.every((e) => {
    /* El renglon ya no siempre lleva « (NIT ...)» detras del nombre: a una
       persona natural no se le publica el documento (P70), asi que puede
       venir el nombre y de seguido los dos puntos. */
    const l = renglones.find((x) => x.startsWith('- ' + e.nombre + ' ')
      || x.startsWith('- ' + e.nombre + ':'));
    return l && /no aparece antes de/.test(l);
  }), 'y su renglón dice que antes no aparecían, sin llamarlas clientes nuevos');
  cierto(paradas.every((e) => {
    const l = renglones.find((x) => x.startsWith('- ' + e.nombre + ' ')
      || x.startsWith('- ' + e.nombre + ':'));
    return l && /sin certificar desde/.test(l);
  }), 'y el de las que sí dejaron de certificar dice desde cuándo');
  cierto(/## Empresas que aparecen por primera vez dentro de la ventana/.test(fichaGerencia),
    'además va la lista hecha, para no tener que deducirla de la tabla');
  cierto(/Nunca presentes como empresa perdida a una que todavía no había aparecido/.test(fichaGerencia),
    'y la instrucción explícita de no confundirlas');
  cierto(/no prueba que sea un cliente nuevo/.test(fichaGerencia),
    'y la advertencia de que la ventana de tres meses no basta para llamarla cliente nuevo');

  /* Una empresa que estuvo desde el principio y sigue activa no lleva marca:
     etiquetarlo todo es lo mismo que no etiquetar nada. */
  const siempre = completo.empresas.filter((e) => n(e, ids[0]) > 0 && n(e, mesUlt) > 0);
  cierto(siempre.length > 0 && siempre.every((e) => {
    const l = renglones.find((x) => x.startsWith('- ' + e.nombre + ' '));
    return l && !/no aparece antes de|sin certificar desde/.test(l);
  }), 'las que llevan activas toda la ventana no llevan ninguna marca');
}
cierto(/mes parcial/.test(fichaGerencia),
  'y advierte que el cero del mes en curso no es todavía un abandono');

if (cartera) {
  console.log('\n-- cartera --');
  cierto(/## Cuentas por cobrar/.test(fichaGerencia), 'la ficha trae la cartera');
  cierto(/cartera BRUTA/.test(fichaGerencia), 'y declara que es bruta, no la neta de contabilidad');
  const mayor = [...(cartera.detalle || [])].sort((a, b) => b.saldo - a.saldo)[0];
  cierto(!!mayor && fichaGerencia.includes(mayor.nombre), 'el mayor deudor va con nombre');
  cierto((cartera.detalle || []).every((d) => fichaGerencia.includes(d.nombre || d.nit)),
    'están todos los terceros con saldo, no una muestra');
  /* P70 · el documento sale, SALVO el de una persona natural. Las dos
     direcciones, porque una sola dejaria pasar el error que importa. */
  const sociedades = (cartera.detalle || []).filter((d) => !ocultarDocumento(d));
  const personas = (cartera.detalle || []).filter((d) => ocultarDocumento(d));
  cierto(sociedades.length > 0 && sociedades.every((d) => fichaGerencia.includes(d.nit)),
    `las ${sociedades.length} sociedades conservan su NIT, que es con lo que se busca en Siigo`);
  cierto(personas.every((d) => !fichaGerencia.includes(String(d.nit))),
    personas.length
      ? `y el documento de las ${personas.length} personas naturales NO aparece en ninguna parte de la ficha`
      : 'y hoy no hay personas naturales en la cartera');
  cierto(personas.every((d) => !d.nombre || fichaGerencia.includes(d.nombre)),
    'aunque su nombre sí, porque sin él la fila no se puede cobrar');
}

if (conciliacion) {
  console.log('\n-- certificado contra facturado --');
  cierto(/Certificado contra facturado del mes/.test(fichaGerencia), 'la ficha trae el cruce del mes');
  cierto(/Saldo acumulado de certificado contra facturado/.test(fichaGerencia), 'y el saldo acumulado');
  const con = (conciliacion.saldo?.empresas || []).filter((e) => Number(e.saldo) > 0);
  cierto(con.every((e) => fichaGerencia.includes(e.nombre)),
    `están las ${con.length} empresas con saldo sin facturar, todas`);
  cierto(/medida buena del atraso/.test(fichaGerencia),
    'y dice por qué el saldo acumulado manda sobre el mes suelto');
}

console.log('\n-- y el Equipo sigue sin ver nada de eso --');
cierto(!/## Cuentas por cobrar/.test(fichaEquipo), 'la ficha de Equipo no trae cartera');
cierto(!/Certificado contra facturado/.test(fichaEquipo), 'ni el cruce');
cierto(!/Saldo acumulado/.test(fichaEquipo), 'ni el saldo acumulado');
if (cartera && (cartera.detalle || []).length) {
  const mayor = [...cartera.detalle].sort((a, b) => b.saldo - a.saldo)[0];
  cierto(!fichaEquipo.includes(String(Math.round(mayor.saldo))),
    'ni el saldo del mayor deudor por ningún lado');
}
{
  /* La lista de empresas sí la ve el Equipo —es volumen, no dinero— pero sin
     el documento de nadie. Esto es lo que vista.mjs promete y lo que la ficha
     tiene que respetar al imprimirla. */
  const conNit = completo.empresas.filter((e) => e.nit);
  cierto(conNit.length > 0, 'hay empresas con NIT en el corte de Gerencia');
  /* P70 · en la plataforma hay personas naturales registradas como empresa,
     con su documento en el campo del NIT. Ese no se publica. */
  const soc = conNit.filter((e) => !ocultarDocumento(e));
  const per = conNit.filter((e) => ocultarDocumento(e));
  cierto(soc.length > 0 && soc.every((e) => fichaGerencia.includes(`NIT ${e.nit}`)),
    `Gerencia ve el NIT de las ${soc.length} empresas que son sociedades`);
  cierto(per.every((e) => !fichaGerencia.includes(String(e.nit))),
    per.length
      ? `y NO ve el documento de las ${per.length} registradas como empresa que son personas`
      : 'y hoy ninguna registrada como empresa es una persona natural');
  cierto(conNit.every((e) => !fichaEquipo.includes(e.nit)),
    'el Equipo no ve ni un NIT de empresa');
  cierto(completo.empresas.every((e) => fichaEquipo.includes(e.nombre)),
    'pero el Equipo sí ve los nombres y el volumen');
}

console.log('\n-- la cartera neta se dice siempre, tambien cuando no se puede (6.16) --');
{
  /* Un cero o un hueco callado se acaba rellenando: preguntado por los
     tramites sin asignar el chat contesto «9» porque la ficha no decia nada.
     Con la neta el riesgo es peor, porque la respuesta plausible es dar la
     bruta en su lugar. */
  const base = JSON.parse(JSON.stringify(corte));
  const cartera = {
    corte: '2026-12-06', regla: 'conciliacion-v1', total: 1000, terceros: 2,
    facturas_revisadas: 10, por_antiguedad: { 'hasta 30': 1000 },
    detalle: [{ nit: '900', nombre: 'UNA S.A.S', saldo: 600, facturas: 1, mas_vieja_dias: 10, por_antiguedad: { 'hasta 30': 600 } },
              { nit: '901', nombre: 'OTRA S.A.S', saldo: 400, facturas: 1, mas_vieja_dias: 5, por_antiguedad: { 'hasta 30': 400 } }],
    mayores: [],
  };

  const conNeta = adjuntarCartera(JSON.parse(JSON.stringify(base)),
    { ...cartera, cartera_neta: {
        bruta: 1000, a_favor: 250, neta: 750,
        terceros: [{ nit: '900', nombre: 'UNA S.A.S', bruta: 600, a_favor: 250, neta: 350 }],
        sin_cruzar: [{ nit: '902', nombre: 'TERCERA S.A.S', a_favor: 80 }] } }, null);
  const f1 = fichaDelCorte(conNeta);
  cierto(/CARTERA NETA: \$750/.test(f1), 'con los saldos a favor, la ficha da la neta');
  cierto(/\$250/.test(f1) && /UNA S\.A\.S \$250/.test(f1), 'y dice de quien es el saldo a favor');
  cierto(/no resta de ningún lado/.test(f1),
    'avisa del saldo a favor de un tercero que no tiene cartera');
  cierto(/cuenta 1305/.test(f1), 'y de donde sale: los recibos de caja de la 1305');

  const sinNeta = adjuntarCartera(JSON.parse(JSON.stringify(base)),
    { ...cartera, cartera_neta: { no_medible: 'Siigo no respondio los recibos.' } }, null);
  const f2 = fichaDelCorte(sinNeta);
  cierto(/CARTERA NETA: no se puede dar hoy/.test(f2),
    'sin saldos a favor NO se calla: se dice que no se puede');
  cierto(/Siigo no respondio los recibos/.test(f2), 'con el motivo que dio el extractor');
  cierto(/NO se da la bruta como si fuera la neta/.test(f2),
    'y se le prohibe al chat pasar la bruta por neta');

  const sinBloque = adjuntarCartera(JSON.parse(JSON.stringify(base)), cartera, null);
  cierto(/CARTERA NETA: no se puede dar hoy/.test(fichaDelCorte(sinBloque)),
    'y si el corte es viejo y no trae el bloque, tampoco se calla');
}

console.log('\n-- tamaño --');
console.log(`  ficha de Gerencia: ${fichaGerencia.length.toLocaleString('es-CO')} caracteres`);
console.log(`  ficha de Equipo:   ${fichaEquipo.length.toLocaleString('es-CO')} caracteres`);
cierto(fichaGerencia.length < 120000, 'la ficha cabe de sobra en el contexto del modelo');

console.log('\n-- 7.11 · el origen de los registros, y su cobertura --');
{
  /* La plataforma SÍ captura el UTM de cada registro y el tablero ya lo
     traía; lo que faltaba era decirlo. Pero el dato trae una trampa: en
     diciembre vienen 2 registros atribuidos de 270, y un reparto sobre esa
     minoria se leeria en una reunion como «de donde vienen nuestros
     clientes». La cobertura va antes que el reparto, y cuando es baja la
     ficha lo dice con todas las letras. */
  const base = (atribucion) => fichaDelCorte({
    corte: '2026-12-07', meses: [], atribucion,
  });

  const flaca = base({ desde: '2026-12-01', hasta: '2026-12-31', registros_periodo: 270,
    con_atribucion: 2, sin_atribucion: 268, cobertura: 0.0074,
    por_fuente: [{ fuente: 'chatgpt.com', registros: 2 }],
    por_campana: [{ campana: '(sin campaña)', registros: 2 }] });
  cierto(/2 de 270 registros traen origen/.test(flaca), 'la ficha dice cuántos traen origen y de cuántos');
  cierto(/cobertura del 0,7 %/.test(flaca), 'con su cobertura, y en castellano');
  cierto(/no es que vengan de otro lado/.test(flaca),
    'y explica que un registro sin origen no es un registro de otra fuente');
  cierto(/describe una minoría/.test(flaca),
    'avisa de que con esa cobertura el reparto no describe el mes');
  cierto(/chatgpt\.com/.test(flaca), 'aun así publica el reparto, que para eso está');

  const gorda = base({ desde: '2026-11-01', hasta: '2026-11-30', registros_periodo: 200,
    con_atribucion: 160, sin_atribucion: 40, cobertura: 0.8,
    por_fuente: [{ fuente: 'adwords', registros: 148 }, { fuente: 'chatgpt.com', registros: 12 }],
    por_campana: [{ campana: 'Google Ads — Manipulación', registros: 74 }] });
  cierto(!/describe una minoría/.test(gorda),
    'con cobertura alta no se mete el aviso: seria ruido');
  cierto(/adwords/.test(gorda) && /Google Ads/.test(gorda),
    'y el reparto por fuente y por campaña sí va');

  cierto(!/Origen de los registros/.test(fichaDelCorte({ corte: '2026-12-07', meses: [] })),
    'sin el bloque de atribucion la ficha no inventa una seccion vacia');
}

/* ------------------------------------------------------------------
   H2 / P63 · la mora y el bloqueo, con las DOS cifras y las DOS bases

   BPM encontró el 14 de diciembre de 2026 que la lista de bloqueo no cuadraba
   con los tramos de cartera, y el 22 insistió en que seguía contando desde la
   factura. Las dos cosas eran ciertas leyendo la ficha: cada cliente salía con
   una sola cifra («N días, $saldo») y una sola base.

   El dato llevaba semanas publicado en moraA45() y bloqueables(). Lo que
   faltaba era que la ficha lo gastara y que el conector lo devolviera: BPM
   revisa por la conexión, no por la pantalla, y ahí la mora y el bloqueo no
   salían en ninguna herramienta.
   ------------------------------------------------------------------ */
console.log('\n-- la mora dice lo que se debe y lo que esta vencido --');
{
  const base = {
    corte: '2026-12-22', meses: [],
    mora_45: {
      dias_aviso: 45, total: 1000000, responsable_del_cobro: 'Sebastián',
      aviso_antiguedad: 'El umbral se aplica sobre los dias desde la FECHA DE LA FACTURA.',
      clientes: [
        { nombre: 'CON VENCIMIENTO SAS', dias_de_mora: 95, saldo: 1000000, vencido: 600000,
          dias_desde_el_vencimiento: 65, facturas: 4, facturas_sin_vencimiento: 1 },
        { nombre: 'SIN VENCIMIENTO SAS', dias_de_mora: 80, saldo: 500000, vencido: 500000,
          dias_desde_el_vencimiento: null, facturas: 2, facturas_sin_vencimiento: 2 },
      ],
    },
  };
  const f = fichaDelCorte(base);

  cierto(/debe \$1\.000\.000, de los cuales \$600\.000 está vencido/.test(f),
    'por cada cliente salen las dos cifras: lo que debe y lo vencido');
  cierto(/95 d desde la factura · 65 d desde el vencimiento/.test(f),
    'y los dos conteos, cada uno con su nombre');
  cierto(/1 de sus 4 facturas no traen vencimiento/.test(f),
    'y cuantas facturas suyas no traen vencimiento en Siigo');
  cierto(/Siigo no da el vencimiento de ninguna de sus facturas/.test(f),
    'cuando no hay vencimiento se dice, en vez de dar un numero sin base');
  cierto(!/SIN VENCIMIENTO SAS[^\n]*d desde el vencimiento/.test(f),
    'y a ese cliente NO se le inventa un conteo desde el vencimiento');
  /* Lo que no puede volver: una sola cifra y una sola base. */
  cierto(!/- CON VENCIMIENTO SAS: 95 días, /.test(f),
    'ya no queda la version de una cifra por cliente');
}

console.log('\n-- el bloqueo sale en la ficha, y por el conector --');
{
  const base = {
    corte: '2026-12-22', meses: [],
    bloqueables_60: {
      dias_bloqueo: 60, saldo_candidatas: 2000000, saldo_en_mora_candidatas: 1200000,
      por_que_no_cuadra_con_los_tramos: 'Esta lista suma el saldo COMPLETO de cada empresa.',
      aviso_antiguedad: 'EL UMBRAL SE APLICA SOBRE LOS DIAS DESDE LA FECHA DE LA FACTURA.',
      candidatas: [
        { nombre: 'UNA SAS', saldo: 2000000, saldo_en_mora: 1200000, saldo_no_vencido: 800000,
          dias_de_mora_desde_la_factura: 95, dias_de_mora_desde_el_vencimiento: 65,
          base_del_conteo: 'vencimiento' },
      ],
      exentas_en_umbral: [{ nombre: 'EXENTA SAS' }],
      aviso_comun: { que_hace_el_bloqueo: 'El bloqueo impide iniciar sesion.' },
    },
  };
  const f = fichaDelCorte(base);
  cierto(/## Bloqueo por mora · a quién alcanza el botón/.test(f),
    'la ficha trae la seccion de bloqueo, que antes no existia');
  cierto(/\$1\.200\.000 pasa del umbral y \$800\.000 NO está vencido/.test(f),
    'con las dos cifras por empresa');
  cierto(/Base del conteo: vencimiento/.test(f), 'y sobre que base se cuenta');
  cierto(/Esta lista suma el saldo COMPLETO/.test(f),
    'y la explicacion de por que no cuadra con los tramos de cartera');
  cierto(/EXENTA SAS/.test(f), 'y las que la Gerencia dejo fuera');
  cierto(/El bloqueo impide iniciar sesion/.test(f), 'y que hace el bloqueo');

  /* Y que el conector devuelva esas secciones, que es por donde revisa BPM. */
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../api/mcp.mjs', import.meta.url), 'utf8');
  const bloque = src.slice(src.indexOf('cuentas_por_cobrar:'), src.indexOf('sin_facturar:'));
  cierto(/'Mora ·'/.test(bloque), 'cuentas_por_cobrar devuelve la seccion de mora');
  cierto(/'Bloqueo por mora'/.test(bloque), 'y la del bloqueo');
  cierto(/'Cuentas por cobrar'/.test(bloque), 'sin perder la de cartera');
}

/* ------------------------------------------------------------------
   P47 · las DOS cifras de empresas activas, cada una con su nombre

   BPM reporto el 14 de diciembre de 2026 que noviembre salia con 55 y con 57.
   Las dos son ciertas: 55 es lo que cuenta el tablero sobre la lista ya
   unificada —sin los registros que no son empresa y juntando los codigos
   duplicados— y 57 es lo que responde la plataforma en crudo. La diferencia
   es la depuracion, no un error. Publicar una sola y dejar la otra a la vista
   en la serie es lo que produjo el reclamo.
   ------------------------------------------------------------------ */
console.log('\n-- las dos cifras de empresas activas se explican solas --');
{
  const c = {
    corte: '2026-12-22',
    meses: [{
      id: '2026-11', lbl: 'Noviembre 2026', corto: 'noviembre', cert: 1980, personas: 1913,
      ingreso: 33560551, ingresoBPM: null, canal: { emp: 1283, par: 697 },
      activas: 55, registradas: 208,
      activas_plataforma: 57, diferencia_de_activas: 2,
      por_que_dos_cifras_de_activas:
        '55 es lo que cuenta el tablero sobre la lista ya unificada; 57 es lo que responde la '
        + 'plataforma sin unificar. La diferencia de 2 son registros que el tablero junta o '
        + 'descarta: codigos duplicados de una misma empresa y registros que no son una empresa. '
        + 'La cifra del tablero es la depurada.',
    }],
  };
  const f = fichaDelCorte(c);
  cierto(/55 empresas con actividad/.test(f), 'sigue saliendo la cifra del tablero');
  cierto(/DOS cifras de empresas activas y las dos son ciertas/.test(f),
    'y se avisa de que hay dos, antes de que alguien encuentre la otra por su cuenta');
  cierto(/57 es lo que responde la plataforma/.test(f), 'se nombra la otra cifra y de donde sale');
  cierto(/codigos duplicados|códigos duplicados/.test(f), 'y se explica la diferencia');

  /* Si coinciden, no se fabrica una advertencia que no hace falta. */
  const igual = {
    corte: '2026-12-22',
    meses: [{ id: '2026-12', lbl: 'Diciembre 2026', corto: 'diciembre', cert: 988, personas: 925,
              ingreso: 16475586, ingresoBPM: null, canal: { emp: 672, par: 316 },
              activas: 52, registradas: 208, activas_plataforma: 52, diferencia_de_activas: 0,
              por_que_dos_cifras_de_activas: '52 y 52. Este mes coinciden.' }],
  };
  cierto(/Este mes coinciden/.test(fichaDelCorte(igual)),
    'cuando coinciden, se dice que coinciden en vez de inventar una diferencia');

  /* Y un mes sin la segunda cifra no rompe nada. */
  const sin = { corte: '2026-12-22', meses: [{ id: '2026-11', lbl: 'Noviembre', corto: 'noviembre',
    cert: 10, personas: 10, ingreso: 0, ingresoBPM: null, canal: { emp: 1, par: 9 },
    activas: 5, registradas: 10 }] };
  cierto(!/DOS cifras/.test(fichaDelCorte(sin)),
    'sin la cifra de la plataforma no se menciona ninguna discrepancia');
}

/* ------------------------------------------------------------------
   V20 y V21 · dos preguntas de BPM que el dato ya podia contestar

   V20: «julio, 342 o 344 renovaciones». El dato cuadra por dos caminos y da
   342 las dos veces; lo que faltaba era publicar el desglose en vez de la
   cifra sola, para que quien pregunte lo compruebe sin pedir nada.

   V21: «revisar si la factura de Siigo trae el vendedor». Lo trae, en el
   campo `seller`, y lo traen 9 de 4.057 facturas. La medida estaba en
   cartera.json desde hacia semanas y no salia por ninguna parte.
   ------------------------------------------------------------------ */
console.log('\n-- las renovaciones se comprueban por dos caminos --');
{
  const c = {
    corte: '2026-12-22', meses: [],
    recompra_cerrada: { periodo: '2026-07', elegibles: 1878, renovaron_a_tiempo: 107,
      renovaron_tarde: 235, no_renovaron: 1536, tasa_recompra: 0.1821, dias_gracia_tarde: 90 },
  };
  const f = fichaDelCorte(c);
  cierto(/CUANTAS RENOVARON en 2026-07: 342/.test(f), 'dice cuantas renovaron: 342');
  cierto(/107 a tiempo \+ 235 tarde = 342/.test(f), 'y lo comprueba sumando');
  cierto(/1\.878 elegibles − 1\.536 que no renovaron = 342/.test(f), 'y restando');
  cierto(/Las dos dan lo mismo/.test(f), 'y dice que los dos caminos coinciden');

  /* Si algun dia NO cuadraran, el tablero tiene que gritarlo, no taparlo. */
  const roto = { ...c, recompra_cerrada: { ...c.recompra_cerrada, no_renovaron: 1500 } };
  cierto(/OJO: las dos NO dan lo mismo/.test(fichaDelCorte(roto)),
    'y si no cuadraran, lo dice en vez de publicar una sola cifra');
}

console.log('\n-- el vendedor de la factura: medido, no supuesto --');
{
  const c = {
    corte: '2026-12-22', meses: [],
    ventas_por_canal: { periodo: '2026-11', total: 100, canales: [],
      nota: 'x', por_vendedor: { por_que_no: 'porque no' } },
    cartera: { vendedor_en_la_factura: { hay: true, campo: 'seller', facturas_miradas: 4057,
      facturas_con_vendedor: 9, nota: 'Siigo entrega un identificador, no un nombre.' } },
  };
  const f = fichaDelCorte(c);
  cierto(/SI trae el vendedor, en el campo «seller»/.test(f), 'se dice que Siigo SI lo trae, y en que campo');
  cierto(/9 de 4\.057 facturas \(0\.2 %\)/.test(f), 'con la cobertura medida, no estimada');
  cierto(/el campo no se diligencia/.test(f),
    'y se nombra la causa real: no es un problema de lectura');

  const sinDato = { ...c, cartera: { vendedor_en_la_factura: { hay: false } } };
  cierto(/no trae el vendedor en lo que el tablero lee/.test(fichaDelCorte(sinDato)),
    'y si no lo trajera, tambien se diria');
}

/* ------------------------------------------------------------------
   P50 · el denominador de la permanencia no se encoge callado

   La serie de Cencosud imprimia «332/348» para un junio de 1.086
   certificaciones: a 738 no se les midio la permanencia porque su programa no
   tiene umbral en la plataforma de Cencosud. Numerador y denominador eran
   ciertos los dos; lo que faltaba era decir sobre cuantas se calculo. Un 95 %
   que en realidad cubre un tercio del mes es la clase de cifra por la que nos
   llaman la atencion, y con razon.
   ------------------------------------------------------------------ */
console.log('\n-- la permanencia dice sobre cuantas se midio --');
{
  const c = {
    corte: '2026-12-22', meses: [],
    cencosud: {
      corte: '2026-12-22', ventana: { desde: '2026-06', hasta: '2026-07' },
      total: { certificaciones: 1495, personas: 1440, meses: ['2026-06', '2026-07'] },
      por_mes: {
        '2026-06': { certificaciones: 1086, personas: 1039, cumplen_permanencia: 332,
          permanencia_medida: 348, permanencia_sin_umbral: 738,
          por_programa: [
            { nombre: 'OTC', certificaciones: 738, umbral_permanencia_seg: null, cumplen_permanencia: null },
            { nombre: 'ALIMENTOS', certificaciones: 348, umbral_permanencia_seg: 21600, cumplen_permanencia: 332 },
          ] },
        '2026-07': { certificaciones: 409, personas: 401, cumplen_permanencia: 353,
          permanencia_medida: 409, permanencia_sin_umbral: 0,
          por_programa: [
            { nombre: 'ALIMENTOS', certificaciones: 409, umbral_permanencia_seg: 21600, cumplen_permanencia: 353 },
          ] },
      },
    },
  };
  const f = fichaDelCorte(c);
  cierto(/a 738 de las 1\.086 NO se les midió la permanencia/.test(f),
    'el mes al que le faltan medidas lo dice en su propia linea');
  cierto(/ese cociente NO es el cumplimiento del mes/.test(f),
    'y avisa que el cociente no es el cumplimiento');
  cierto(/SIN MEDIR EN TODA LA SERIE: 738/.test(f), 'y se totaliza la serie entera');
  cierto(/OTC \(738\)/.test(f), 'nombrando el programa que no tiene umbral');
  cierto(/Cencosud tiene que fijarles el umbral/.test(f),
    'y de quien es la decision, que no es nuestra');

  /* Un mes medido entero NO debe llevar la advertencia: si se le cuelga a
     todos, deja de significar algo. */
  const julio = f.split('\n').find((l) => l.startsWith('- 2026-07:'));
  cierto(julio && !/NO se les midió/.test(julio),
    'y el mes medido entero no lleva la advertencia');
}

/* ------------------------------------------------------------------
   P42 · las cohortes que todavia no se pueden afirmar

   BPM pregunto por «certificados no vigentes de septiembre y octubre». La
   pregunta supone que un certificado vencido ya esta perdido, y no lo es:
   tiene 90 dias de gracia. El tablero no publicaba cifra de esos meses, y no
   decia por que, de modo que parecia que no se habia mirado. Ahora dice cuando
   se podra afirmar cada una.
   ------------------------------------------------------------------ */
console.log('\n-- se dice que cohortes no se pueden afirmar todavia, y hasta cuando --');
{
  const c = {
    corte: '2026-12-22', meses: [],
    recompra_cerrada: { periodo: '2026-08', elegibles: 1146, renovaron_a_tiempo: 1,
      renovaron_tarde: 83, no_renovaron: 1062, tasa_recompra: 0.0733, dias_gracia_tarde: 90 },
    recompra: { periodo: '2026-12', elegibles: 1114, renovaron_a_tiempo: 0, renovaron_tarde: 16,
      no_renovaron: 1098, ventana_abierta: true, ventana_cierra: '2027-03-31',
      ventana_dias_totales: 120, ventana_dias_corridos: 21, dias_gracia_tarde: 90 },
  };
  const f = fichaDelCorte(c);
  cierto(/2026-09 \(cierra el 2026-12-29\)/.test(f), 'septiembre cierra el 29 de diciembre');
  cierto(/2026-10 \(cierra el 2027-01-29\)/.test(f), 'octubre el 29 de enero');
  cierto(/2026-11 \(cierra el 2027-02-28\)/.test(f), 'noviembre el 28 de febrero');
  cierto(/no que sea cero/.test(f),
    'y se distingue «todavia no se puede afirmar» de «es cero», que es la confusion del punto');
  cierto(/se congela sola el día que su ventana cierra/.test(f),
    'y se dice que no hay que acordarse de hacerlo a mano');

  /* Si no hubiera meses en medio, la linea no debe salir inventada. */
  const seguidas = { ...c, recompra: { ...c.recompra, periodo: '2026-09' } };
  cierto(!/COHORTES QUE AÚN NO/.test(fichaDelCorte(seguidas)),
    'y si no hay cohortes en medio, no se dice nada');
}

/* ------------------------------------------------------------------
   P39 · las certificaciones que se mueven de un mes cerrado

   BPM pidio «la lista y la causa de los 10 certificados perdidos de octubre y
   noviembre». Dos cosas habia que arreglar, y ninguna era de calculo:

   1. La palabra. No se pierde ninguna: se le cambia la fecha a algunas al
      renovar, porque renovar reutiliza el registro anterior. Decir «perdidas»
      invita a buscar un borrado que no existe.
   2. La prueba. La causa se podia afirmar y no demostrar, hasta que se
      reconstruyo la serie desde los cortes publicados en git. Ahi se ve que
      el 19 de diciembre noviembre RECUPERO una: lo que se borra no vuelve.

   Se prueba tambien que el maximo historico salga nombrado, porque es lo que
   le da la razon a BPM en su cifra en vez de discutirsela.
   ------------------------------------------------------------------ */
console.log('\n-- la deriva de los meses cerrados se explica con su serie --');
{
  const c = {
    corte: '2026-12-22', meses: [],
    deriva_historia: {
      desde: '2026-11-01', cortes_revisados: 42, generado_en: '2026-12-22T20:00:00.000Z',
      meses: ['2026-10', '2026-11'],
      dias: [
        { fecha: '2026-11-02', por_mes: {}, total: 0 },
        { fecha: '2026-12-11', por_mes: { '2026-10': -5, '2026-11': -5 }, total: -10 },
        { fecha: '2026-12-19', por_mes: { '2026-10': -5, '2026-11': -4 }, total: -9 },
      ],
      peor: { fecha: '2026-12-11', total: -10 },
      recuperaciones: [{ periodo: '2026-11', fecha: '2026-12-19', de: -5, a: -4 }],
    },
  };
  const f = fichaDelCorte(c);
  cierto(/no se perdió ninguna, se movieron/.test(f),
    'se corrige la palabra: no son perdidas, son movidas');
  cierto(/Hoy el desfase es de 9 certificaciones/.test(f), 'se da la cifra de hoy');
  cierto(/El máximo fue 10 el 2026-12-11/.test(f),
    'y el maximo historico, que es la cifra que cito BPM');
  cierto(/probablemente contó ese día y tenía razón/.test(f),
    'dandoles la razon en vez de discutirsela');
  cierto(/RECUPERÓ una certificación/.test(f), 'se nombra la recuperacion');
  cierto(/Lo que se borra no vuelve/.test(f),
    'que es el argumento entero: prueba que no hay borrado');
  cierto(/NO TIENE SENTIDO UNA «LISTA DE LOS N»/.test(f),
    'y se explica por que una lista no es entregable: seria la foto de un dia');
  cierto(/42 cortes publicados/.test(f), 'con el tamano de la evidencia');

  /* Sin recuperaciones no se debe afirmar lo que no se vio. */
  const sinRec = { ...c, deriva_historia: { ...c.deriva_historia, recuperaciones: [] } };
  cierto(!/Lo que se borra no vuelve/.test(fichaDelCorte(sinRec)),
    'y si no hubiera habido ninguna recuperacion, no se afirma que la hubo');

  /* Y si hoy fuera el peor dia, no se dice «el maximo fue otro». */
  const hoyPeor = { ...c, deriva_historia: { ...c.deriva_historia,
    dias: c.deriva_historia.dias.slice(0, 2), peor: { fecha: '2026-12-11', total: -10 } } };
  cierto(!/El máximo fue/.test(fichaDelCorte(hoyPeor)),
    'ni se repite el maximo cuando el maximo es hoy mismo');
}

/* ------------------------------------------------------------------
   P40 · el cruce mes a mes

   BPM pidio «los cruces de septiembre y noviembre». Septiembre estaba
   calculado desde siempre dentro de saldo.empresas[].por_mes y no salia por
   ningun lado: se publicaba el detalle de UN mes y un agregado de todos los
   meses juntos, de modo que para ver un mes concreto no habia por donde.

   Se prueba tambien la explicacion del signo, porque sin ella un mes en
   negativo se lee como un cobro de mas, y casi siempre es el mes anterior
   llegando tarde.
   ------------------------------------------------------------------ */
console.log('\n-- el cruce se publica mes a mes --');
{
  const c = {
    corte: '2026-12-22', meses: [],
    conciliacion: {
      periodo: '2026-11',
      resumen: { total: 2, comparables: 2, cuadran: 1, difieren: 1, no_comparables: 0,
        sin_factura_en_el_periodo: 0, facturado_a_un_tercero: 0, sin_nit: 0,
        nit_no_resuelto: 0, via_consumidor_final: 0, solo_en_siigo: 0 },
      empresas: [],
      saldo: {
        meses: ['2026-09', '2026-10'],
        resumen: { empresas: 2, con_saldo: 1, certificado: 2086, facturado: 2167,
          saldo: 10, sin_facturar: 10, facturado_de_mas: 91, neto: -81,
          fuera_via_consumidor_final: 0, fuera_sin_nit: 0, agrupadas: 0 },
        empresas: [
          { codigo: 'a', nombre: 'UNA S.A.S.', saldo: 10, certificado: 1049, facturado: 1082,
            meses_sin_facturar: 1,
            por_mes: {
              '2026-09': { certificado: 1049, facturado_al_mes_siguiente: 1082 },
              '2026-10': { certificado: 1037, facturado_al_mes_siguiente: 1085 },
            } },
        ],
        fuera: { via_consumidor_final: [], sin_nit: [], en_grupo: [] },
      },
    },
  };
  const f = fichaDelCorte(c);
  cierto(/### El cruce mes a mes/.test(f), 'hay una seccion de cruce mes a mes');
  cierto(/2026-09: 1\.049 certificadas · 1\.082 facturadas/.test(f),
    'septiembre sale con sus dos cifras, que es lo que pidio BPM');
  cierto(/2026-10: 1\.037 certificadas · 1\.085 facturadas/.test(f), 'y octubre tambien');
  cierto(/-33/.test(f) && /-48/.test(f), 'con su diferencia cada uno');
  cierto(/NEGATIVO es que se facturó más de lo certificado/.test(f),
    'y se explica el signo: un mes negativo no es un cobro de mas');
  cierto(/el mes suelto engaña y el acumulado no/.test(f),
    'y por que el acumulado sigue mandando sobre el mes suelto');

  /* P66 · las dos puntas por separado. BPM pidio «las de mas» aparte, y con
     razon: la diferencia neta sola esconde dos errores grandes en sentidos
     opuestos. Septiembre sale en -33 y por debajo lleva 340 que faltan y 373
     de mas. */
  cierto(/falta facturar 1\.049 en 1 empresa\(s\) y se facturó DE MÁS 0/.test(f)
      || /se facturó DE MÁS/.test(f),
    'cada mes reparte lo que falta facturar y lo que se facturo de mas');
  cierto(/La diferencia neta NO es «lo que falta por facturar»/.test(f),
    'y se advierte que el neto no es lo que falta, que es el error que invita a cometer');
}

/* ------------------------------------------------------------------
   P44 · el servicio que espera la orden de compra del cliente

   BPM entrego esta lista el 28 de noviembre. El tablero la recibia, la cruzaba
   contra el mes del cruce y la dejaba en CERO: las entradas son de julio,
   septiembre y octubre, y el cruce mira noviembre, asi que nunca casaban.
   Entregaron un dato y se lo enseñabamos como si no existiera.

   Lo que se prueba, ademas de que salga: que se sostenga la distincion que
   hace util la cifra —esto no es facturacion que BPM no haya hecho— y que la
   lista avise de su propia edad, porque una OC pudo llegar ayer y aqui
   seguiria saliendo.
   ------------------------------------------------------------------ */
console.log('\n-- el servicio en espera de OC sale, con fecha y con su matiz --');
{
  const c = {
    corte: '2026-12-22', meses: [],
    espera_orden_compra: {
      filas: [
        { cliente: 'Arcos Dorados', mes_servicio: 'Octubre 2026', personas: 312,
          valor_sin_iva: 3276000, estado: 'Espera OC. El 27 nov el cliente dijo que la emitía ese día' },
        { cliente: 'Mall Plaza', mes_servicio: 'Dic 2025 a ago 2026', valor_sin_iva: 7282800,
          estado: 'Espera OC (pedida el 6 y el 17 nov)' },
      ],
      personas: 312, valor_sin_iva: 10558800, clientes: 2, fecha_del_anexo: '2026-11-28',
    },
  };
  const f = fichaDelCorte(c);
  cierto(/2 servicios de 2 clientes/.test(f), 'sale el total de servicios y clientes');
  cierto(/\$10\.558\.800 sin IVA/.test(f), 'con el valor sumado');
  cierto(/NO es facturación pendiente de BPM/.test(f),
    'y se sostiene la distincion: no es demora de BPM, es del cliente');
  cierto(/va APARTE/.test(f), 'y se dice que no se mezcla con lo sin facturar');
  cierto(/hace 24 días/.test(f), 'se avisa de la edad de la lista, calculada contra el corte');
  cierto(/si alguna OC ya llegó, aquí seguiría saliendo/.test(f),
    'y de que el tablero no la verifica, que es lo que impide usarla a ciegas');
  cierto(/El 27 nov el cliente dijo que la emitía ese día/.test(f),
    'cada fila lleva su estado con las fechas, que es lo que pidio BPM');
  cierto(/sin dato personas/.test(f),
    'y una fila sin personas lo dice en vez de poner un cero que pareceria medido');

  /* Sin lista no se inventa la seccion. */
  cierto(!/## Servicio prestado en espera/.test(fichaDelCorte({ corte: '2026-12-22', meses: [] })),
    'y si no hay lista, no hay seccion');
}

/* ------------------------------------------------------------------
   P49 · el detalle nominal NO va en el tablero, y eso es una decision

   Hay que sostener la diferencia entre «no se puede» y «no se hace». Si el
   motivo se presenta como una limitacion tecnica, al primer empujon alguien
   lo publica creyendo que resuelve un problema; si se presenta como lo que
   es, una decision sobre datos personales, se discute donde se tiene que
   discutir.

   El tablero lo consulta un conector de IA y su contenido se copia a chats,
   documentos y carpetas compartidas. Publicar 107 nombres ahi es ponerlos a
   circular sin control de quien los copia. Por eso no van.
   ------------------------------------------------------------------ */
console.log('\n-- un dato personal se niega como decision, no como limitacion --');
{
  const c = {
    corte: '2026-12-22', meses: [],
    campos_que_bpm_pide: { campos: [
      { id: 'detalle_nominal', punto_bpm: 'P49',
        lo_que_pidio_bpm: 'el detalle de las 107 de julio',
        existe_en_la_plataforma: true, donde_vive: 'persona por persona en la base',
        motivo: 'habeas_data',
        por_que_el_tablero_no_lo_informa: 'Es dato personal y el tablero publica agregados.',
        lo_que_si_se_puede_hacer: 'Extraerlo de la base y entregarlo por un canal controlado.',
        que_haria_falta: 'Que BPM nombre al responsable del tratamiento.',
        fuente: 'Decision de UpLendy.' },
      { id: 'otro', punto_bpm: 'P108', lo_que_pidio_bpm: 'x', existe_en_la_plataforma: true,
        donde_vive: 'y', motivo: 'no_expuesto',
        por_que_el_tablero_no_lo_informa: 'Ningun endpoint lo entrega.',
        que_haria_falta: 'z', fuente: 'w' },
    ] },
  };
  const f = fichaDelCorte(c);
  cierto(/NO ES UNA LIMITACIÓN DEL TABLERO, ES UNA DECISIÓN/.test(f),
    'se dice con todas las letras que es una decision');
  cierto(/no lo busques ni lo estimes/.test(f),
    'y se le prohibe al conector rellenarlo por su cuenta, que es el riesgo real');
  cierto(/LO QUE SÍ SE PUEDE HACER/.test(f),
    'se ofrece la via alterna, para que no quede como una negativa seca');
  cierto(/canal controlado/.test(f), 'nombrandola');

  /* Y el que NO es de datos personales no debe llevar esa advertencia: si se
     le cuelga a todos, deja de significar nada. */
  const trozo = f.slice(f.indexOf('### otro'));
  cierto(!/ES UNA DECISIÓN/.test(trozo),
    'y un campo que falta por otro motivo no lleva la advertencia de datos personales');
}

/* ------------------------------------------------------------------
   P108 · una cifra medida FUERA del tablero se publica como tal

   El tablero no recibe el desglose de aprobados y sin pagar, asi que para
   contestar el punto hubo que medirlo contra la base. Eso es legitimo y hay
   que escribirlo con tres cosas pegadas: el criterio, la fecha, y que NO es
   una cifra del tablero. Sin ellas, en dos semanas nadie sabe con que regla
   salio ni si se puede recalcular, y acaba citandose como si el tablero la
   sostuviera.

   Se prueba ademas que lo que falta por confirmar salga COMO tal. El 0 de
   renovaciones sobre 5.578 es sospechoso: puede que el campo que lo mide no
   se llene nunca en estos registros, y publicarlo como un hecho seria
   justamente el error que llevamos toda la semana corrigiendo.
   ------------------------------------------------------------------ */
console.log('\n-- lo medido fuera del tablero lleva criterio, fecha y aviso --');
{
  const c = {
    corte: '2026-12-22', meses: [],
    campos_que_bpm_pide: { campos: [{
      id: 'aprobados_sin_pagar', punto_bpm: 'P108',
      lo_que_pidio_bpm: '135 renovaciones aprobadas y sin pagar',
      existe_en_la_plataforma: true, donde_vive: 'cert_pay y percentage',
      motivo: 'medido_fuera_del_tablero',
      por_que_el_tablero_no_lo_informa: 'Ningun endpoint entrega el desglose.',
      medido: {
        fecha: '2026-12-22', criterio: 'percentage de 0,75 a 0,99 y cert_pay = false',
        total: 5578, por_canal: { empresa: 300, particular: 5278 },
        renovaciones: 267, primeras_certificaciones: 5311,
        como_se_distingue_una_renovacion: 'Por re-inscripcion. No por previous_attempts, que da 0.',
        por_empresa_mayores: [
          { empresa: 'Grupo Éxito', n: 258, ojo: 'RETIRADO por BPM el 28 de noviembre de 2026' },
          { empresa: 'Cinépolis', n: 4 },
        ],
      },
      la_cifra_que_pidio_bpm_no_cuadra: 'Ninguna de las dos cifras es 135.',
      lo_que_si_se_puede_hacer: 'Es agregado, no lleva dato personal.',
      lo_que_falta_confirmar: ['El criterio excluye el 100 %.', 'El 0 de renovaciones es sospechoso.'],
      que_haria_falta: 'Que BPM diga de donde sale su 135.', fuente: 'Consulta de solo lectura.',
    }] },
  };
  const f = fichaDelCorte(c);
  cierto(/MEDIDO FUERA DEL TABLERO el 2026-12-22/.test(f), 'se dice que se midio fuera, y cuando');
  cierto(/percentage de 0,75 a 0,99 y cert_pay = false/.test(f),
    'con el criterio exacto, que es lo que permite recalcularla');
  cierto(/5\.578 en total · empresa 300 · particular 5\.278/.test(f), 'el resultado repartido por canal');
  cierto(/Grupo Éxito: 258 — OJO: RETIRADO/.test(f),
    'y la mayor sale con la advertencia que la vacia de sentido');
  cierto(/Cinépolis: 4\b/.test(f) && !/Cinépolis: 4 —/.test(f),
    'mientras una sin advertencia no lleva una inventada');
  cierto((f.match(/TODAVÍA SIN CONFIRMAR/g) || []).length === 2,
    'las dos dudas salen marcadas como pendientes, no como hallazgos');
  cierto(/Ninguna de las dos cifras es 135/.test(f),
    'y se dice que la cifra que ellos citan no cuadra con lo medido');
  cierto(/267 son RENOVACIONES y 5\.311 son primeras certificaciones/.test(f),
    'el total se reparte entre renovaciones y primeras certificaciones');
  cierto(/las dos partes suman el total/.test(f),
    'y se dice que el reparto cuadra, que es lo que permite fiarse de el');
  cierto(/No por previous_attempts/.test(f),
    'y se deja escrito por que via se midio, porque la otra via daba 0 y habria enganado');

  /* Si el reparto NO sumara, no se debe decir que suma. */
  const malSumado = { ...c, campos_que_bpm_pide: { campos: [{ ...c.campos_que_bpm_pide.campos[0],
    medido: { ...c.campos_que_bpm_pide.campos[0].medido, primeras_certificaciones: 5000 } }] } };
  cierto(!/las dos partes suman el total/.test(fichaDelCorte(malSumado)),
    'y si el reparto no cuadrara, no se afirmaria que cuadra');

  /* Un campo sin medicion no debe fabricar la linea. */
  const sinMedir = { ...c, campos_que_bpm_pide: { campos: [
    { ...c.campos_que_bpm_pide.campos[0], medido: undefined, lo_que_falta_confirmar: undefined }] } };
  cierto(!/MEDIDO FUERA DEL TABLERO/.test(fichaDelCorte(sinMedir)),
    'y si no se midio nada, no se dice que se midio');

  /* P41 · un rastreo que da hallazgos en texto, no una cifra. El punto pedia
     corregir un doble conteo entre 1.915 y 1.805; rastreadas contra los 42
     cortes publicados, una es nuestra y la otra no ha existido nunca. Eso es
     una respuesta, y es mejor que «no lo podemos reproducir». */
  const conHallazgos = { ...c, campos_que_bpm_pide: { campos: [{
    ...c.campos_que_bpm_pide.campos[0], punto_bpm: 'P41',
    medido: { fecha: '2026-12-22', criterio: 'Busqueda en los 42 cortes publicados',
      total: 1, hallazgos: [
        '1.805 SI es una cifra nuestra, y significo dos cosas en dos momentos.',
        '1.915 NO ha existido nunca en ningun corte publicado.',
      ] } }] } };
  const fh = fichaDelCorte(conHallazgos);
  cierto(/1\.805 SI es una cifra nuestra/.test(fh), 'los hallazgos del rastreo salen uno por uno');
  cierto(/1\.915 NO ha existido nunca/.test(fh),
    'incluido el hallazgo negativo, que es la mitad de la respuesta');
  cierto(!/son RENOVACIONES/.test(fh),
    'y un rastreo sin reparto no inventa el reparto de otro punto');
}

/* ------------------------------------------------------------------
   P71 · el flujo del dia, y su ausencia explicada

   flujoDeCartera() llevaba meses escrito y probado, y NUNCA se ejecuto: los
   tres caminos le pasaban null como cartera de ayer porque no habia de donde
   sacarla, y el dato se destruia en cada corrida al pisar cartera.json.

   Y habia un segundo descarte encima del primero: la funcion devuelve un
   `no_medible` que explica por que no hay flujo, y tanto el llamador como la
   ficha lo tiraban. La seccion desaparecia sin decir nada, que es justo lo que
   hace pensar que algo no esta hecho.

   Mismo criterio que con la cartera neta: una cifra que no se puede dar se
   dice, con su motivo. Callarla cuesta mas que darla.
   ------------------------------------------------------------------ */
console.log('\n-- el flujo del dia explica su ausencia en vez de desaparecer --');
{
  const sinAyer = fichaDelCorte({ corte: '2026-12-23', meses: [],
    cartera_flujo: { regla: 'vistas-v1', desde: null, hasta: '2026-12-23',
      no_medible: 'No hay una cartera anterior publicada contra la cual comparar. '
        + 'El flujo diario aparece a partir del segundo corte.' } });
  cierto(/## Flujo de cartera del día/.test(sinAyer),
    'la seccion sale aunque no haya con que comparar');
  cierto(/aparece a partir del segundo corte/.test(sinAyer),
    'con el motivo, que antes se descartaba dos veces');
  cierto(/Qué será cuando se pueda/.test(sinAyer),
    'y con que dara cuando se pueda, para que se entienda que no falta nada por hacer');

  const conAyer = fichaDelCorte({ corte: '2026-12-23', meses: [],
    cartera_flujo: { regla: 'vistas-v1', desde: '2026-12-22', hasta: '2026-12-23',
      entro: { valor: 1200000, clientes: [] }, recuperada: { valor: 37468340, clientes: [] },
      nota: 'Se compara el saldo vencido de cada cliente.' } });
  cierto(/Del 2026-12-22 al 2026-12-23/.test(conAyer), 'y con cartera de ayer da las dos fechas');
  cierto(/entró \$1\.200\.000 de mora y se recuperaron \$37\.468\.340/.test(conAyer),
    'con lo que entro y lo que se recupero');
  cierto(!/No se puede dar todavía/.test(conAyer),
    'y entonces no se dice que no se puede dar');
}

/* ------------------------------------------------------------------
   P72 · por que se paro el corte, dicho donde BPM lo ve

   La causa estaba identificada desde noviembre y vivia en un comentario del
   codigo, donde ellos no la ven nunca. No es un fallo del tablero ni de la
   plataforma: es Imunify360, el escudo del hosting de BPM, que devuelve 403 a
   las direcciones de GitHub Actions.

   Sin esa explicacion, unas paradas de varios dias se leen como que el tablero
   es inestable, que es lo contrario de lo que paso: el corte se mudo a Vercel
   justamente para no depender de eso.
   ------------------------------------------------------------------ */
console.log('\n-- la causa de las paradas del corte se publica --');
{
  const f = fichaDelCorte({ corte: '2026-12-23', meses: [] });
  cierto(/## Por qué se paró el corte en noviembre y diciembre \(P72\)/.test(f),
    'la seccion sale siempre, no solo cuando algo falla');
  cierto(/Imunify360/.test(f) && /403/.test(f), 'con la causa y el codigo de error');
  cierto(/es el escudo, y está del lado de BPM/.test(f),
    'diciendo de que lado esta, que es lo que evita que nos lo cobren a nosotros');
  cierto(/2\.500 rangos/.test(f),
    'y por que una lista blanca no lo resuelve, que es la primera pregunta que sale');
  cierto(/algunas corridas pasaban y otras no/.test(f),
    'y por que unos dias salia y otros no, que es lo que BPM vio');
  cierto(/publicado desde Vercel|publicado desde GitHub Actions/.test(f),
    'con la forma de comprobar hoy cual de los dos publica');
  cierto(/LO QUE SIGUE PENDIENTE DE BPM/.test(f),
    'y lo que queda de su lado, que es levantar el escudo si quieren la reserva');
}

/* ------------------------------------------------------------------
   P73 y P75 · lo que no hace falta y lo que falta por configurar

   P73 pedia guardar el corte diario en el Drive. Esa peticion es ANTERIOR al
   conector: hoy el corte se sirve en vivo y con su fecha, asi que una copia
   diaria seria un segundo ejemplar del mismo dato envejeciendo solo. En
   cuanto una cifra se mueva —y se mueven, ver P39— las dos versiones diran
   cosas distintas. Decir «ya no hace falta» sin explicar por que suena a
   excusa; con el motivo, es una decision.

   P75 pedia el instructivo de Trello. El codigo existe y esta limitado a
   proposito; falta UNA variable. El vigilante ya lo medía en cada corrida y
   esa medicion no llegaba a quien pregunta.
   ------------------------------------------------------------------ */
console.log('\n-- el corte en el Drive y las alertas en Trello --');
{
  const sinCanal = fichaDelCorte({ corte: '2026-12-23', meses: [],
    canal_de_aviso: { configurado: false, faltan: ['TRELLO_LISTA_AVISOS'],
      motivo: 'No hay canal de aviso.' } });
  cierto(/EL CORTE EN EL DRIVE YA NO HACE FALTA/.test(sinCanal), 'se dice que P73 ya no hace falta');
  cierto(/envejeciendo por su cuenta/.test(sinCanal),
    'y POR QUE, que es lo que distingue una decision de una excusa');
  cierto(/el bueno es el conector/.test(sinCanal),
    'y que si aun asi lo quieren, hay que decir cual manda');

  cierto(/Hoy está apagado, y así se recomienda dejarlo/.test(sinCanal),
    'se dice que hoy esta apagado y que asi conviene dejarlo');
  cierto(/TRELLO_LISTA_AVISOS/.test(sinCanal), 'nombrando lo que haria falta si se encendiera');
  cierto(/RECOMENDACIÓN: que el tablero NO escriba en Trello/.test(sinCanal),
    'la recomendacion es NO encenderlo');
  cierto(/habrá DOS fuentes de lo que está pendiente/.test(sinCanal),
    'y el motivo: dos escritores son dos fuentes de lo que esta pendiente');
  cierto(/SI AUN ASÍ BPM QUIERE ENCENDERLO/.test(sinCanal),
    'pero se deja escrito como se enciende, porque la decision es suya y no nuestra');
  cierto(/NO la de la Gerencia/.test(sinCanal),
    'y se avisa de la cuenta: con la suya, nuestras pruebas saldrian firmadas por ellos');
  cierto(/No mueve, no cierra, no archiva y no borra/.test(sinCanal),
    'y que el tablero no puede tocar sus tarjetas, que es la pregunta que sigue');

  /* Cuando este configurado, la ficha tiene que decirlo, no callarse. */
  const conCanal = fichaDelCorte({ corte: '2026-12-23', meses: [],
    canal_de_aviso: { configurado: true } });
  cierto(/hoy está ENCENDIDO/.test(conCanal),
    'y si alguien lo enciende, el tablero lo dice en vez de callarse');
  cierto(/Conviene revisar si se quiere así/.test(conCanal),
    'invitando a revisarlo, porque la recomendacion sigue siendo la contraria');
}

/* ------------------------------------------------------------------
   P56 · la prueba de que las lineas van netas de notas credito

   El tablero lo AFIRMABA y no lo demostraba. Una afirmacion sobre dinero sin
   la resta delante no se puede verificar: hay que creersela, y BPM pidio
   justamente la prueba contra Siigo.

   Los tres numeros vivian en el dato desde siempre —bruto, lo que restan las
   notas credito, y el neto— y solo salia el ultimo.

   Se prueba tambien el caso en que la resta NO cuadre, porque publicar tres
   cifras que no cuadran entre si sin avisar seria peor que publicar una sola.
   ------------------------------------------------------------------ */
console.log('\n-- las lineas ensenan su resta de notas credito --');
{
  const arma = (lineas) => ({ corte: '2026-12-23', meses: [],
    conciliacion: { lineas: { periodo: '2026-11', lineas, total: 0, repartido: 0 } } });

  const f = fichaDelCorte(arma([
    { linea: 'Capacitación presencial', valor: 62671684, bruto: 69616524, notas_credito: 6944840 },
    { linea: 'Trámites INVIMA', valor: 6909360, bruto: 6909360, notas_credito: 0 },
  ]));
  cierto(/facturado \$69\.616\.524 menos \$6\.944\.840 en notas crédito/.test(f),
    'la linea con notas credito ensena la resta entera');
  cierto(/- Trámites INVIMA: \$6\.909\.360$/m.test(f),
    'y la que no tiene notas credito no lleva un «menos $0», que seria ruido');
  cierto(/LAS LÍNEAS VAN NETAS DE NOTAS CRÉDITO, y esta es la resta/.test(f),
    'se resume la resta de todas, que es lo que pidio BPM');
  cierto(/no hay que volver a restarla/.test(f),
    'y se avisa de no restarla dos veces, que es el error que invita a cometer');
  cierto(!/la resta NO cuadra/.test(f), 'y cuando cuadra no se dice que no cuadre');

  /* Si los tres numeros no cuadran entre si, hay que decirlo. */
  const roto = fichaDelCorte(arma([
    { linea: 'Rota', valor: 1000, bruto: 5000, notas_credito: 1000 },
  ]));
  cierto(/OJO: la resta NO cuadra contra el neto publicado/.test(roto),
    'y si bruto menos notas credito no da el neto, se dice en vez de publicarlo como si nada');
}

console.log(fallos ? `\n${fallos} FALLAS\n` : '\nTodo en orden\n');
process.exit(fallos ? 1 : 0);
