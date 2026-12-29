/* ---------------------------------------------------------------------------
 * conciliacion.mjs — lo que el tablero contó contra lo que Siigo facturó.
 *
 * Dos cosas distintas viven aquí, y conviene no confundirlas porque una
 * depende de la otra fuente y la otra no:
 *
 *   cartera()   sale ENTERA de Siigo. Cuánto se facturó, cuánto está sin
 *               cobrar y desde cuándo. No necesita el tablero para nada, así
 *               que puede correr aunque la plataforma de formación esté
 *               caída, que es exactamente lo que pasó esta semana.
 *
 *   conciliar() compara las certificaciones del tablero contra las unidades
 *               facturadas, empresa por empresa. Necesita las dos fuentes.
 *
 * Tres hechos medidos contra la cuenta real que explican el diseño:
 *
 *   · Los dos sistemas identifican al cliente distinto. La plataforma guarda
 *     el NIT en el registro de la empresa, a veces con dígito de
 *     verificación y a veces con guion; Siigo siempre sin él. No se calcula
 *     el dígito: se prueban las dos formas contra el maestro de terceros y
 *     gana la que exista. Si ninguna existe, se dice, y no se empareja.
 *
 *   · El canal particular se factura al NIT 222222222, consumidor final, con
 *     una línea de cantidad 1 y el valor completo de la venta. Ahí las
 *     unidades NO son certificaciones, así que ese canal se concilia por
 *     valor y nunca por cantidad. Decirlo desde el principio evita una
 *     diferencia inventada todos los meses.
 *
 *   · El producto "paquete" agrupa varias certificaciones en una unidad y
 *     todavía no se sabe cuántas. Mientras no se sepa, una empresa que
 *     compró paquetes NO se declara cuadrada ni descuadrada: se declara no
 *     comparable. Suponer un tamaño haría cuadrar un mes mintiendo.
 * ------------------------------------------------------------------------- */

import { facturadoAOtro, mismaEmpresa, indexarOrdenesDeCompra, esperaOrdenDeCompra, tarifaDe as tarifaPactada } from './anexos.mjs';
import { estaRetirada } from './vistas-derivadas.mjs';

export const REGLA = 'conciliacion-v1';

/** Códigos de producto que corresponden a certificaciones de la plataforma.
 *  Deducidos de los datos y PENDIENTES de que BPM los confirme: 21002 son
 *  certificaciones sueltas y 21007 paquetes. Todo lo demás que factura BPM
 *  —asesorías presenciales, trámites INVIMA, apto médico, comisiones— no
 *  pasa por la plataforma y no entra en la comparación. */
export const CODIGOS = { individual: ['21002'], paquete: ['21007'] };

export const CONSUMIDOR_FINAL = '222222222';

/* Por debajo de esto, un saldo no es un problema de facturacion sino el
   resto de una division: una empresa que certifica dos al mes y lleva dos
   sin facturar sale con «seis meses de atraso» y son dos certificaciones. */
export const UMBRAL_MENUDO = 5;

/**
 * Cada estado que puede tener una empresa en el cruce, y en qué clave del
 * resumen se cuenta.
 *
 * Vive aquí y en un solo sitio porque la lista estaba escrita DOS veces: aquí
 * y en la comprobación que corre antes de publicar. El 8 de diciembre dos
 * empresas pasaron a `cuadra_contando_a_quien_paga` —un descuadre que
 * desaparece al contar a quien paga por otras—, la comprobación no conocía ese
 * estado, la suma dio 53 contra 55 y la cartera no se publicó en todo el día.
 * La comprobación hizo bien en parar; lo que estaba mal era tener dos listas.
 */
export const ESTADOS_DE_EMPRESA = {
  cuadra: 'cuadran',
  difiere: 'difieren',
  no_comparable_por_paquetes: 'no_comparables',
  certifica_sin_facturar: 'certifican_sin_facturar',
  sin_factura_en_el_periodo: 'sin_factura_en_el_periodo',
  facturado_a_un_tercero: 'facturado_a_un_tercero',
  cuadra_contando_a_quien_paga: 'cuadra_contando_a_quien_paga',
  via_consumidor_final: 'via_consumidor_final',
  sin_nit: 'sin_nit',
  nit_no_resuelto: 'nit_no_resuelto',
};

/** Los que SÍ entran en la comparación. Los otros tres quedan fuera y se
 *  dicen aparte: sin NIT, NIT que no resuelve, y vía consumidor final. */
export const ESTADOS_COMPARABLES = [
  'cuadra', 'difiere', 'no_comparable_por_paquetes', 'certifica_sin_facturar',
  'sin_factura_en_el_periodo', 'facturado_a_un_tercero', 'cuadra_contando_a_quien_paga',
];

/**
 * Lo que impide publicar un cruce. Devuelve una lista de frases; vacía es que
 * cuadra consigo mismo.
 *
 * Es pura y vive aquí, al lado de los estados que comprueba, para que añadir
 * un estado y olvidarse de contarlo sea imposible en vez de ser un fallo que
 * aparece meses después y deja un proceso sin publicar.
 */
export function incoherencias(conc) {
  const malos = [];
  const r = (conc && conc.resumen) || {};
  const filas = (conc && conc.empresas) || [];

  const porEstado = new Map();
  for (const f of filas) porEstado.set(f.estado, (porEstado.get(f.estado) || 0) + 1);

  const desconocidos = [...porEstado.keys()].filter((e) => !(e in ESTADOS_DE_EMPRESA));
  if (desconocidos.length) {
    malos.push(`el cruce no sabe contar estos estados: ${desconocidos.join(', ')}`);
  }

  /* Que lo que se PUBLICA de cada estado sea lo que de verdad hay. Un
     contador que se quedó atrás es tan malo como uno que falta. */
  for (const [estado, clave] of Object.entries(ESTADOS_DE_EMPRESA)) {
    const hay = porEstado.get(estado) || 0;
    const dice = Number(r[clave] || 0);
    if (hay !== dice) malos.push(`${hay} empresas en «${estado}» y el resumen dice ${dice}`);
  }

  const suma = Object.values(ESTADOS_DE_EMPRESA)
    .reduce((a, clave) => a + Number(r[clave] || 0), 0);
  if (suma !== Number(r.total)) malos.push(`los estados suman ${suma} y hay ${r.total} empresas`);

  /* Y la otra mitad del mismo problema: que lo que se presenta como
     comparable cuadre con lo que de verdad se comparó. El cruce podía sumar
     bien por dentro y aun así publicar «de 57 comparables» cuando 6 de esas
     57 estaban fuera de la comparación. */
  const fuera = Number(r.total) - Number(r.comparables || 0);
  const fueraDeVerdad = Object.entries(ESTADOS_DE_EMPRESA)
    .filter(([e]) => !ESTADOS_COMPARABLES.includes(e))
    .reduce((a, [, clave]) => a + Number(r[clave] || 0), 0);
  if (fuera !== fueraDeVerdad) {
    malos.push(`${r.comparables} comparables dejan ${fuera} fuera, y fuera hay ${fueraDeVerdad}`);
  }

  if (filas.some((e) => e.estado === 'cuadra' && e.diferencia !== 0))
    malos.push('hay una empresa marcada como que cuadra con diferencia distinta de cero');
  if (filas.some((e) => e.estado === 'no_comparable_por_paquetes' && e.diferencia !== null))
    malos.push('hay un no comparable con diferencia calculada, que no se puede saber');
  return malos;
}

/**
 * Empresas que NO se facturan aparte: su consumo va dentro de la factura a
 * consumidor final. Confirmado por BPM el 18 de noviembre de 2026, y dicho
 * alli que son exactamente estas tres y no hay mas.
 *
 * No son un error ni un descuadre: buscarles factura propia es buscar algo
 * que por definicion no existe. Se marcan aparte para que dejen de aparecer
 * como problema.
 *
 * Se empareja por codigo de la plataforma cuando se conoce, y por nombre
 * cuando no. Si BPM agrega una, va aqui.
 */
export const VIA_CONSUMIDOR_FINAL = {
  codigos: ['14f27a'],                       // GESA
  nombres: ['punto empleo', 'normandy', 'gesa'],
};

/**
 * Empresas que se facturan bajo el NIT de OTRA empresa. Confirmado por BPM
 * el 18 de noviembre: "a Sanilab le facturamos Mortino, Sanilab y Mercados
 * 1A". No son errores de dato: su consumo sale en la factura del grupo.
 *
 * Esto explica por que Mortino y Mercados Uno A aparecian con un NIT que no
 * existe en Siigo: no tienen factura propia que buscar.
 *
 * La clave es el nombre o el codigo de la empresa en la plataforma; el valor,
 * el NIT bajo el que se le factura.
 */
export const GRUPOS_FACTURACION = [
  /* 901216537 es el NIT de Sanilab IPS en Siigo. Conviene que BPM lo
     confirme: en el maestro de Siigo ese tercero figura sin nombre util
     ("No aplica"), asi que el emparejamiento se apoya solo en el NIT. */
  { nombres: ['mortiño', 'mortino'], nit: '901216537', grupo: 'Grupo Sanilab' },
  { nombres: ['mercados  uno a', 'mercados uno a'], nit: '901216537', grupo: 'Grupo Sanilab' },
];

/* La fila de un grupo tomaba el nombre de la primera empresa que apareciera,
   de modo que el renglon se llamaba «Compañia Lechera de El Mortiño» cuando
   quien factura es Sanilab, y quien lo leyera iria a buscar a Siigo una
   factura que no esta a ese nombre. Se nombra por quien factura. */
const NOMBRE_DE_GRUPO = new Map(
  GRUPOS_FACTURACION.filter((g) => g.grupo).map((g) => [g.nit, g.grupo]));

const grupoDe = (emp) => {
  const n = String(emp.nombre || '').toLowerCase();
  const g = GRUPOS_FACTURACION.find((x) =>
    x.codigos?.includes(String(emp.codigo)) || x.nombres.some((y) => n.includes(y)));
  return g ? g.nit : null;
};

export const esViaConsumidorFinal = (emp) => {
  if (VIA_CONSUMIDOR_FINAL.codigos.includes(String(emp.codigo))) return true;
  const n = String(emp.nombre || '').toLowerCase();
  return VIA_CONSUMIDOR_FINAL.nombres.some((x) => n.includes(x));
};

/**
 * CUALES DE LOS NOMBRES DE LA REGLA EXISTEN DE VERDAD EN LA PLATAFORMA.
 *
 * BPM pidio el 22 de diciembre de 2026 (punto 5.19 / P51) incluir a Normandy
 * en Consumidor Final junto a Punto Empleo y GESA, y reporto que «sigue sin
 * aparecer». Normandy SI esta en la regla desde antes. Lo que pasa es que en
 * la plataforma no hay ninguna empresa que se llame asi: estan GESA y Punto
 * Empleo, y Normandy no.
 *
 * Un nombre de la regla que no casa con nada no es lo mismo que una empresa
 * mal clasificada, y callarlo deja al que revisa pensando que el tablero la
 * ignora. Se publica el reparto: que nombres casaron y cuales no.
 */
export function coberturaViaConsumidorFinal(empresas) {
  const L = Array.isArray(empresas) ? empresas : [];
  const casan = VIA_CONSUMIDOR_FINAL.nombres.map((clave) => ({
    nombre_en_la_regla: clave,
    empresas: L.filter((e) => String(e.nombre || '').toLowerCase().includes(clave))
      .map((e) => ({ codigo: e.codigo, nombre: e.nombre })),
  }));
  const sin = casan.filter((x) => !x.empresas.length).map((x) => x.nombre_en_la_regla);
  return {
    nombres_de_la_regla: VIA_CONSUMIDOR_FINAL.nombres,
    con_empresa: casan.filter((x) => x.empresas.length),
    sin_empresa: sin,
    nota: sin.length
      ? `Estos nombres estan en la regla de Consumidor Final y NO existe ninguna empresa con `
        + `ese nombre en la plataforma: ${sin.join(', ')}. No es que el tablero los ignore: no `
        + 'hay a quien clasificar. Si BPM los conoce por otro nombre, hace falta el codigo o el NIT.'
      : 'Todos los nombres de la regla casan con al menos una empresa de la plataforma.',
  };
}

export const digitos = (s) => String(s ?? '').replace(/\D/g, '');
const num = (x) => Number(x) || 0;

/**
 * El NIT tal como lo conoce Siigo, a partir del documento de la plataforma.
 * Devuelve null si ninguna de las dos formas existe en el maestro.
 */
export function resolverNit(dniPlataforma, terceros) {
  const d = digitos(dniPlataforma);
  if (!d) return null;
  if (terceros.has(d)) return d;
  const sinDv = d.slice(0, -1);
  if (d.length > 1 && terceros.has(sinDv)) return sinDv;
  return null;
}

/** Qué compró cada tercero en el periodo, por código de producto. */
export function comprasPorTercero(facturas) {
  const mapa = new Map();
  for (const f of facturas) {
    const nit = digitos(f?.customer?.identification);
    if (!nit) continue;
    const e = mapa.get(nit) || {
      facturas: 0, total: 0, saldo: 0, porCodigo: new Map(), documentos: [],
    };
    e.facturas++;
    e.total += num(f.total);
    e.saldo += num(f.balance);
    e.documentos.push({ nombre: f.name || String(f.number || ''), fecha: f.date,
                        total: num(f.total), saldo: num(f.balance) });
    for (const it of (f.items || [])) {
      const cod = String(it.code ?? '?');
      const c = e.porCodigo.get(cod) || { cant: 0, valor: 0, precios: new Set() };
      c.cant += num(it.quantity);
      c.valor += num(it.total ?? num(it.price) * num(it.quantity));
      c.precios.add(Math.round(num(it.price)));
      e.porCodigo.set(cod, c);
    }
    mapa.set(nit, e);
  }
  return mapa;
}

/* En el maestro de Siigo hay terceros sin nombre utilizable: figuran como
   «No aplica», o en blanco. En la lista de quien debe eso es inservible —y
   BPM lo senalo el 26 de noviembre con cuatro NIT concretos—, pero el dato
   SI existe: esas mismas empresas estan en la plataforma de formacion con su
   razon social. Lo que faltaba no era el nombre, era cruzarlo.

   Se corrige en el DATO y no en la pantalla. Antes se tapaba al pintar, de
   modo que el tablero mostraba el NIT y el chat y el conector seguian
   diciendo «No aplica»: la misma cifra con dos nombres segun por donde se
   mirara. */
const NOMBRES_INSERVIBLES = [/^no aplica$/i, /^n[\/.\s]*a\.?$/i, /^[-_.]+$/, /^sin nombre$/i];

export function nombreInservible(n) {
  const t = String(n || '').trim();
  return !t || NOMBRES_INSERVIBLES.some((r) => r.test(t));
}

/**
 * El nombre que se publica para un tercero.
 * Primero el de Siigo, que es el del documento contable; si no sirve, el de
 * la plataforma; y si ninguno sirve, null, para que quien pinte decida —hoy
 * muestra el NIT, que al menos permite buscarlo en Siigo—. Nunca se inventa
 * ni se deja «No aplica» viajando como si fuera un nombre.
 */
export function mejorNombre(deSiigo, dePlataforma) {
  if (!nombreInservible(deSiigo)) return String(deSiigo).trim();
  if (!nombreInservible(dePlataforma)) return String(dePlataforma).trim();
  return null;
}

/**
 * Cartera por tercero. Sale solo de Siigo.
 * `hoy` entra como parámetro y no se toma del reloj: así el mismo corte
 * produce el mismo resultado si se vuelve a armar.
 */
/* ---------------------------------------------------------------------------
 * LA MONEDA DE LA FACTURA.
 *
 * Hasta el 24 de diciembre de 2026 el tablero no miraba la moneda en NINGUN
 * sitio: cogia el valor de Siigo y lo trataba como pesos, siempre. Con
 * clientes nacionales eso no se noto nunca. Con BARILLA G. E R. FRATELLI
 * —una sociedad italiana— si: el tablero publicaba su factura como «$490»,
 * y lo que hay son 490 DOLARES. Lo encontro BPM, no nosotros.
 *
 * NO SE CONVIERTE A PESOS, y es una decision, no una limitacion: no sabemos
 * a que tasa se pacto la factura, y aplicar la TRM de hoy a una factura de
 * hace 110 dias es inventarse una cifra con aspecto de medida. Se publica en
 * su moneda, aparte, y FUERA del total en pesos, que es lo unico que se puede
 * afirmar.
 *
 * El nombre del campo se lee de varias formas a proposito: la sonda contra
 * Siigo no se pudo correr (la red no llega desde donde se escribio esto), asi
 * que en vez de apostar por uno se miran los que puede usar y se publica
 * cuales aparecieron de verdad. Si manana el diagnostico sale vacio, el campo
 * es otro y se vera en el acto en vez de seguir sumando dolares como pesos.
 * ------------------------------------------------------------------------- */
export const MONEDA_DE_CASA = 'COP';

/** El codigo de moneda de una factura, o null si no viene. */
export function monedaDe(f) {
  const c = f && f.currency;
  const bruto = (c && typeof c === 'object' ? c.code : c)
    ?? (f && (f.currency_code ?? f.moneda ?? f.currencyCode));
  const cod = String(bruto ?? '').trim().toUpperCase();
  return cod || null;
}

/** La tasa que Siigo diga que uso, SOLO para informar. No se multiplica por ella. */
export function tasaDe(f) {
  const c = f && f.currency;
  const t = (c && typeof c === 'object' ? (c.exchange_rate ?? c.rate) : null)
    ?? (f && (f.exchange_rate ?? f.trm));
  const n0 = Number(t);
  return Number.isFinite(n0) && n0 > 0 ? n0 : null;
}

/** true si la factura esta en pesos (o si no dice nada, que es el caso normal). */
export const enPesos = (f) => {
  const m = monedaDe(f);
  return !m || m === MONEDA_DE_CASA;
};

export function cartera(facturas, terceros, hoy, nombresPlataforma = new Map()) {
  const ref = Date.parse(hoy);
  const porNit = new Map();

  /* UN PESO, no cero.
   *
   * El 18 de diciembre de 2026 BPM recaudo los $37.468.340 de MALL PLAZA
   * SERVICIOS y Siigo dejo en la factura un residuo de VEINTE CENTAVOS. Con
   * el filtro anterior (`saldo <= 0`) veinte centavos son un saldo positivo,
   * asi que el cliente que acababan de recuperar siguio saliendo en la lista
   * de quien debe, pintado como «$0 en 1 factura». La Gerencia lo leyo como
   * que el tablero no se habia enterado del pago.
   *
   * En Colombia no se cobran centavos: por debajo de un peso no hay deuda,
   * hay redondeo. La propia validacion de extraer-cartera.mjs ya decia que un
   * tercero con saldo cero no puede estar en la lista; lo que estaba mal era
   * escribir «cero» como `<= 0`. Lo que se descarta se cuenta y se publica,
   * para que nadie tenga que adivinar si falto una factura. */
  let residuosDeRedondeo = 0;
  let valorDeLosResiduos = 0;
  /* Lo que NO esta en pesos sale del total y se publica aparte, en su moneda.
     Y el diagnostico: que claves de moneda trajo Siigo de verdad, para poder
     comprobar manana que se esta leyendo la que es. */
  const otrasMonedas = new Map();
  const clavesVistas = new Map();

  for (const f of facturas) {
    const saldo = num(f.balance);
    if (saldo <= 0) continue;
    if (saldo < 1) { residuosDeRedondeo++; valorDeLosResiduos += saldo; continue; }
    const nit = digitos(f?.customer?.identification);

    /* El diagnostico se cuenta sobre TODAS las facturas con saldo, tengan o
       no moneda: saber que 4.063 no traen ninguna clave y una trae `currency`
       es lo que distingue «Siigo no lo manda» de «lo leemos mal». */
    for (const k of ['currency', 'currency_code', 'currencyCode', 'moneda', 'exchange_rate']) {
      if (f && f[k] !== undefined && f[k] !== null && f[k] !== '') {
        clavesVistas.set(k, (clavesVistas.get(k) || 0) + 1);
      }
    }

    if (!enPesos(f)) {
      const cod = monedaDe(f);
      const g = otrasMonedas.get(cod) || { moneda: cod, total: 0, facturas: [], tasas_que_declara_siigo: [] };
      g.total += saldo;
      g.facturas.push({
        nit,
        nombre: mejorNombre(terceros.get(nit), nombresPlataforma.get(nit)),
        documento: f.name || String(f.number || ''),
        fecha: f.date,
        saldo,
      });
      const t = tasaDe(f);
      if (t && !g.tasas_que_declara_siigo.includes(t)) g.tasas_que_declara_siigo.push(t);
      otrasMonedas.set(cod, g);
      continue;
    }
    const e = porNit.get(nit)
      || { nit, nombre: mejorNombre(terceros.get(nit), nombresPlataforma.get(nit)), saldo: 0, facturas: [] };
    const dias = Number.isFinite(ref) && f.date
      ? Math.round((ref - Date.parse(f.date)) / 86400000) : null;

    /* LA FECHA DE VENCIMIENTO, cuando Siigo la trae.
     *
     * Hasta el 14 de diciembre de 2026 este modulo afirmaba en cinco sitios que
     * «Siigo no entrega la fecha de vencimiento en lo que el tablero lee». Era
     * falso y nunca se comprobo: viene en payments[].due_date. Comprobado ese
     * dia sobre noviembre: 77 de 129 facturas la traen, el 60 %.
     *
     * De varios renglones de pago se toma el MAS TARDIO: la factura no esta
     * vencida del todo hasta su ultima cuota. Es el sesgo conservador y aqui
     * importa, porque de esta cifra cuelga bloquearle el curso a una empresa:
     * equivocarse por exceso deja a gente sin su certificado.
     *
     * Y donde no hay vencimiento NO se inventa ni se promedia: queda en null y
     * se cuenta aparte, para que quien use el dato sepa sobre que parte de la
     * cartera esta hablando. */
    const vencimientos = (f.payments || [])
      .map((pg) => String((pg && pg.due_date) || '').slice(0, 10))
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
    const vence = vencimientos.length ? vencimientos.sort().pop() : null;
    const diasVencido = (vence && Number.isFinite(ref))
      ? Math.round((ref - Date.parse(vence)) / 86400000) : null;

    e.saldo += saldo;
    e.facturas.push({
      documento: f.name || String(f.number || ''), fecha: f.date, saldo, dias,
      vence, dias_vencido: diasVencido,
    });
    porNit.set(nit, e);
  }

  const filas = [...porNit.values()].sort((a, b) => b.saldo - a.saldo);
  for (const x of filas) x.facturas.sort((a, b) => (b.dias ?? 0) - (a.dias ?? 0));

  /* Tramos de antigüedad: lo que lleva más de 90 días es otra conversación
     que lo que lleva 15, y un total sin repartir no dice cuál es cuál. */
  const tramos = { 'hasta 30': 0, '31 a 60': 0, '61 a 90': 0, 'mas de 90': 0, 'sin fecha': 0 };
  for (const x of filas) {
    for (const f of x.facturas) {
      const k = f.dias === null ? 'sin fecha'
        : f.dias <= 30 ? 'hasta 30' : f.dias <= 60 ? '31 a 60'
        : f.dias <= 90 ? '61 a 90' : 'mas de 90';
      tramos[k] += f.saldo;
    }
  }

  /* El reparto por tramos DE CADA TERCERO, no solo del total. Sin esto no se
     puede contestar quien esta por pasar de 60 dias, que es justo lo que hay
     que saber para cobrar antes de que se venza. Publicar solo los quince
     mayores dejaba fuera a noventa y cinco. */
  const tramoDe = (d) => d === null ? 'sin fecha'
    : d <= 30 ? 'hasta 30' : d <= 60 ? '31 a 60' : d <= 90 ? '61 a 90' : 'mas de 90';
  const detalle = filas.map((x) => {
    const t = { 'hasta 30': 0, '31 a 60': 0, '61 a 90': 0, 'mas de 90': 0, 'sin fecha': 0 };
    for (const f of x.facturas) t[tramoDe(f.dias)] += f.saldo;
    return {
      nit: x.nit, nombre: x.nombre, saldo: x.saldo,
      /* P70 · Si Siigo dice que este tercero es una persona natural, se marca
         aqui para que la ficha publique su nombre SIN su documento. El dato lo
         da Siigo en person_type; el tablero no lo adivina. */
      es_persona_natural: !!(terceros && terceros.personas && terceros.personas.has(String(x.nit))),
      facturas: x.facturas.length,
      mas_vieja_dias: x.facturas[0]?.dias ?? null,
      /* La misma antiguedad, contada desde el vencimiento, para las facturas
         que lo traen. Y cuantas no lo traen, que es lo que dice si esta cifra
         se puede usar o hay que decir que falta. */
      mas_vieja_vencida_dias: x.facturas
        .map((f) => f.dias_vencido).filter((d) => d !== null)
        .reduce((a, d) => (a === null || d > a ? d : a), null),
      facturas_con_vencimiento: x.facturas.filter((f) => f.vence).length,
      facturas_sin_vencimiento: x.facturas.filter((f) => !f.vence).length,
      saldo_sin_vencimiento: x.facturas.filter((f) => !f.vence).reduce((a, f) => a + f.saldo, 0),
      por_antiguedad: t,
    };
  });

  /* Cobertura del vencimiento sobre TODA la cartera. Sin esto, cualquier cifra
     que se cuente desde el vencimiento es una media de dos bases distintas sin
     que nadie pueda saber la mezcla. */
  const todas = filas.flatMap((x) => x.facturas);
  const conVenc = todas.filter((f) => f.vence);
  const coberturaVencimiento = {
    facturas: todas.length,
    con_vencimiento: conVenc.length,
    sin_vencimiento: todas.length - conVenc.length,
    saldo_con_vencimiento: conVenc.reduce((a, f) => a + f.saldo, 0),
    saldo_sin_vencimiento: todas.filter((f) => !f.vence).reduce((a, f) => a + f.saldo, 0),
    cobertura: todas.length ? conVenc.length / todas.length : null,
    nota: 'Siigo SI entrega la fecha de vencimiento, en payments[].due_date, pero no en '
        + 'todas las facturas. Donde falta, la antiguedad solo se puede contar desde la '
        + 'fecha de la factura, que no es lo mismo. Las dos cifras se publican por separado '
        + 'y no se mezclan.',
  };

  return {
    regla: REGLA,
    corte: hoy,
    total: filas.reduce((a, x) => a + x.saldo, 0),
    terceros: filas.length,
    /* Lo que se dejo fuera por ser redondeo y no deuda. Se publica aunque sea
       cero: si un dia aparecen cien residuos, que se vea, porque entonces el
       problema ya no es el redondeo sino como se esta aplicando el recaudo. */
    residuos_de_redondeo: residuosDeRedondeo,
    valor_de_los_residuos: valorDeLosResiduos,
    /* LO QUE NO ESTA EN PESOS.
       Se publica siempre, aunque este vacio: una lista que solo aparece
       cuando hay algo no distingue «ninguna factura en otra moneda» de
       «nadie miro la moneda», que es justo lo que pasaba hasta hoy. */
    en_otra_moneda: {
      monedas: [...otrasMonedas.values()],
      total_de_facturas: [...otrasMonedas.values()].reduce((a2, g) => a2 + g.facturas.length, 0),
      nota: otrasMonedas.size
        ? 'Estas facturas NO estan sumadas en el total en pesos y no se convierten: no se sabe '
          + 'a que tasa se pactaron, y aplicarles la TRM de hoy seria inventarse una cifra. Se '
          + 'publican en su moneda para que se cobren por su valor real.'
        : 'Ninguna factura con saldo viene en una moneda distinta del peso en este corte.',
      /* El diagnostico, para poder comprobar que se esta leyendo el campo que
         es. Si esto sale vacio y aun asi hay una factura en dolares, el campo
         de Siigo se llama de otra forma y hay que mirarlo. */
      claves_de_moneda_que_mando_siigo: Object.fromEntries(clavesVistas),
      facturas_con_saldo_revisadas: facturas.filter((f) => num(f.balance) >= 1).length,
    },
    por_antiguedad: tramos,
    /* Los tramos de arriba siguen contandose desde la FECHA DE LA FACTURA, a
       proposito: son los que BPM lleva semanas reconciliando y cambiarles la
       base en silencio haria que dejaran de cuadrar con todo lo entregado. El
       vencimiento se publica al lado, no encima. */
    base_de_los_tramos: 'fecha de la factura',
    cobertura_vencimiento: coberturaVencimiento,
    /* Todos, no los quince primeros. Son cien terceros: cabe de sobra y
       permite contestar preguntas que antes obligaban a volver a Siigo. */
    detalle,
    /* Los quince mayores conservan su desglose por tramo. Se quitaba para no
       repetir lo que ya esta en `detalle`, y eso dejo a la alerta de mora de
       mas de 90 dias sin la cifra que necesitaba: leia de aqui, no encontraba
       el tramo y publicaba el saldo total como si fuera la mora. Ahorrar
       quince campos salio caro. */
    mayores: detalle.slice(0, 15),
  };
}

/**
 * Lo facturado mes a mes, de todo lo que BPM vende.
 *
 * OJO con leer esto como ingreso de la plataforma: incluye tramites INVIMA,
 * asesorias presenciales, apto medico y lo que sea que BPM facture. No es
 * comparable con el valor a precio de lista del tablero, que solo cuenta
 * certificaciones. Ponerlos uno al lado del otro sin decirlo haria pensar
 * que falta plata donde solo hay dos cosas distintas.
 *
 * "cobrado" es lo facturado menos lo que sigue pendiente HOY, no lo que
 * entro ese mes: una factura de septiembre pagada en octubre cuenta como
 * cobrada en septiembre. Es la unica lectura posible con lo que la API
 * entrega, y por eso va dicho en el propio dato.
 */
/**
 * Unidades de curso facturadas por mes y por tercero.
 *
 * Las marcas de "mes vencido" contestan si una hipotesis cuadra, pero no
 * dejan ver el patron, y el patron es lo que de verdad explica. A Arcos
 * Dorados noviembre le cuadra con octubre y octubre no le cuadra con
 * septiembre: con dos marcas eso es una contradiccion; con la serie delante
 * es una pregunta concreta que BPM puede contestar mirando sus facturas.
 *
 * No interpreta nada: cuenta unidades por mes y las deja a la vista.
 */
export function unidadesPorTerceroYMes(facturas) {
  const m = new Map();
  for (const f of facturas) {
    if (f.annulled === true) continue;
    const nit = digitos(f?.customer?.identification);
    const mes = String(f.date || '').slice(0, 7);
    if (!nit || !/^[0-9]{4}-[0-9]{2}$/.test(mes)) continue;
    for (const it of (f.items || [])) {
      if (!CODIGOS.individual.includes(String(it.code))) continue;
      if (!m.has(nit)) m.set(nit, {});
      const e = m.get(nit);
      e[mes] = (e[mes] || 0) + num(it.quantity);
    }
  }
  return m;
}

/**
 * El canal particular MES A MES.
 *
 * Existe por un defecto que BPM encontro el 14 de diciembre de 2026: la
 * pantalla de ventas por canal mostraba $16.075.000 de Particular en
 * septiembre, octubre y noviembre, los tres iguales. No era que el canal
 * estuviera congelado: es que solo habia UN particular, el del periodo de la
 * conciliacion, y se restaba del total de cualquier mes que se mirara.
 *
 * Y el dano era mayor de lo que se veia: como el canal Empresa se calcula
 * restando el particular al total, Empresa tambien salia mal en todo mes que
 * no fuera el de la conciliacion, sin que nada lo delatara.
 *
 * Particular es lo facturado al NIT de consumidor final. Se agrupa por la
 * fecha de la factura, igual que facturadoPorMes.
 */
export function particularPorMes(facturas) {
  const meses = {};
  for (const f of facturas || []) {
    const mes = String(f.date || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(mes)) continue;
    if (digitos(f?.customer?.identification) !== CONSUMIDOR_FINAL) continue;
    const e = meses[mes] || { valor: 0, facturas: 0 };
    e.valor += num(f.total);
    e.facturas++;
    meses[mes] = e;
  }
  return meses;
}

/* ---------------------------------------------------------------------------
 * P94 · LAS VENTAS DEL DIA.
 *
 * BPM pidio «ranking y comparativos de ventas diarias» (7.18) y el tablero
 * solo guardaba el mes. La fecha estaba: cada factura de Siigo la trae, y
 * facturadoPorMes la usa para quedarse con los siete primeros caracteres y
 * tirar el dia. Aqui se guarda entero.
 *
 * Se guarda NIT y nombre tal como vienen, igual que hace el detalle de la
 * cartera. Quien decide si un nombre se publica o se tapa es la vista, con
 * ocultarDocumento(), que es donde vive esa regla desde P70. Ponerla tambien
 * aqui seria tener la misma decision en dos sitios, y en dos sitios se
 * desincroniza.
 * ------------------------------------------------------------------------- */
export function facturadoPorDia(facturas) {
  const dias = {};
  for (const f of facturas || []) {
    const dia = String(f.date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) continue;
    const e = dias[dia] || { facturado: 0, facturas: 0, por_cliente: {} };
    const valor = num(f.total);
    e.facturado += valor;
    e.facturas++;
    const nit = digitos(f?.customer?.identification) || '?';
    const c = e.por_cliente[nit] || {
      nit, nombre: String(f?.customer?.name || f?.customer?.commercial_name || '').trim(), valor: 0, facturas: 0,
    };
    c.valor += valor;
    c.facturas++;
    if (!c.nombre) c.nombre = String(f?.customer?.name || '').trim();
    e.por_cliente[nit] = c;
    dias[dia] = e;
  }
  return dias;
}

export function facturadoPorMes(facturas) {
  const meses = {};
  for (const f of facturas) {
    const mes = String(f.date || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(mes)) continue;
    const e = meses[mes] || { facturado: 0, saldo: 0, facturas: 0, por_codigo: {} };
    e.facturado += num(f.total);
    e.saldo += num(f.balance);
    e.facturas++;
    for (const it of (f.items || [])) {
      const cod = String(it.code ?? '?');
      const c = e.por_codigo[cod] || { cantidad: 0, valor: 0, nombres: {} };
      c.cantidad += num(it.quantity);
      c.valor += num(it.total ?? num(it.price) * num(it.quantity));
      /* El nombre del servicio, que es lo unico que permite repartir la
         facturacion por linea de negocio: el anexo de BPM mapea NOMBRES
         («APTO MEDICO», «TRAMITE INVIMA»), no codigos. Se guardan todos los
         que aparecen bajo un mismo codigo, con cuantas veces, porque un
         codigo reutilizado para dos servicios distintos repartiria mal la
         linea y hay que poder verlo en vez de descubrirlo en una reunion. */
      const nom = String(it.description ?? '').trim();
      if (nom) c.nombres[nom] = (c.nombres[nom] || 0) + 1;
      e.por_codigo[cod] = c;
    }
    meses[mes] = e;
  }
  for (const e of Object.values(meses)) e.cobrado = e.facturado - e.saldo;
  return meses;
}

/**
 * La conciliación por empresa.
 *
 * @param empresas  las del corte: { codigo, nombre, nit, certificados }
 * @param compras   lo que devuelve comprasPorTercero()
 * @param terceros  NIT → nombre, del maestro de Siigo
 */
/**
 * El cruce de un mes.
 *
 * `compras` son las facturas FECHADAS en el mes. `comprasSiguiente`, las del
 * mes siguiente, y es opcional pero importa: hay clientes a los que BPM
 * factura a mes vencido, asi que el servicio de octubre aparece en una
 * factura de noviembre. Cruzar solo por fecha de factura los declara
 * descuadrados cuando no lo estan.
 *
 * `certAnterior` es un Map de codigo de empresa a lo que certifico el mes
 * ANTERIOR. Sirve para el caso simetrico, que BPM pidio mirar: una empresa a
 * la que en octubre se le factura mas de lo que certifico en octubre puede
 * estar facturada a mes vencido tambien —lo de octubre seria el servicio de
 * septiembre— o puede estar certificando por fuera de la plataforma. Son dos
 * explicaciones muy distintas y hay que poder distinguirlas.
 *
 * Aqui NO se adivina cual cliente va a mes vencido: se publican las cifras y
 * se marca el caso en el que cuadran. Quien decide si eso es un desfase o un
 * descuadre de verdad es BPM, que es quien sabe como le factura a cada quien.
 */
/**
 * El saldo acumulado por empresa: certificado menos facturado, en una
 * ventana de varios meses.
 *
 * Es la forma de cruzar que pidio BPM, y la razon es la cadencia: a casi
 * todas las empresas se les factura a mes vencido y condicionado a que llegue
 * la orden de compra, asi que un mes sin factura no significa nada. Mirar mes
 * contra mes fabrica descuadres que se deshacen solos al mes siguiente.
 *
 * El saldo no se deshace solo. Si vuelve a cero, era cadencia; si se queda
 * arriba mes tras mes, es facturacion que no se hizo.
 *
 * LA VENTANA DE FACTURAS VA CORRIDA UN MES. El servicio de octubre se cobra
 * en la factura de noviembre, asi que comparar los mismos meses desalinearia
 * todo por uno. Esto importa poco en el medio de la ventana y mucho en los
 * bordes, que es donde estan las cifras recientes.
 *
 * @param historia  { "2026-10": { por_empresa: { codigo: cert } }, ... }
 * @param unidades  Map nit -> { "2026-11": unidades }   (de unidadesPorTerceroYMes)
 * @param empresas  las del corte, con codigo, nombre y nit
 * @param terceros  el maestro de Siigo, para resolver el NIT. HACE FALTA: la
 *                  plataforma guarda el documento a veces con digito de
 *                  verificacion y Siigo nunca, asi que buscar la serie de
 *                  facturas por el NIT crudo no encuentra nada y toda empresa
 *                  sale con cero facturado.
 * @param hasta     ultimo mes de SERVICIO que entra (normalmente el cerrado)
 * @param meses     cuantos meses de servicio mirar hacia atras
 */
export function saldoAcumulado({ historia, unidades, empresas, terceros, hasta, meses = 6 }) {
  const [aa, mm] = String(hasta).split('-').map(Number);
  const mesesServicio = [];
  for (let i = meses - 1; i >= 0; i--) {
    mesesServicio.push(new Date(Date.UTC(aa, mm - 1 - i, 1)).toISOString().slice(0, 7));
  }
  /* El mes de factura que corresponde a cada mes de servicio: el siguiente. */
  const mesFactura = (m) => {
    const [a, b] = m.split('-').map(Number);
    return new Date(Date.UTC(a, b, 1)).toISOString().slice(0, 7);
  };
  /* Solo se cuentan los meses de servicio de los que HAY historia. Sumar un
     mes sin datos como si fuera cero inventaria un saldo a favor. */
  const conDatos = mesesServicio.filter((m) => historia?.meses?.[m]);

  const filas = [];
  const aparte = { via_consumidor_final: [], sin_nit: [], en_grupo: [] };
  for (const e of (empresas || [])) {
    const cod = String(e.codigo);

    /* Las que van en la factura a consumidor final no tienen factura propia:
       contarlas aqui las haria aparecer debiendo todo lo que certifican. */
    if (esViaConsumidorFinal(e)) {
      aparte.via_consumidor_final.push({ codigo: cod, nombre: e.nombre });
      continue;
    }

    /* Las que se facturan bajo el NIT de otra empresa suman al saldo de esa
       otra, no al suyo. Se dejan fuera del listado individual y su certificado
       se acumula contra el grupo. */
    const grupo = grupoDe(e);

    /* Mismo camino que el cruce: se prueba el documento tal cual y sin el
       digito de verificacion contra el maestro de Siigo. */
    const nit = grupo || (terceros ? resolverNit(e.nit, terceros) : digitos(e.nit));
    if (!nit) {
      /* Sin NIT no hay con que comparar. Dejarla dentro con cero facturado la
         pintaria como la peor deudora de la lista, que es lo que pasaba. */
      aparte.sin_nit.push({ codigo: cod, nombre: e.nombre, nit_en_plataforma: e.nit || null });
      continue;
    }
    if (grupo) aparte.en_grupo.push({ codigo: cod, nombre: e.nombre, facturada_bajo: grupo });
    const serie = unidades.get(nit) || {};
    let cert = 0, fact = 0;
    const detalle = {};
    for (const m of conDatos) {
      const c = num(historia.meses[m].por_empresa?.[cod] ?? 0);
      const f = num(serie[mesFactura(m)] ?? 0);
      cert += c; fact += f;
      detalle[m] = { certificado: c, facturado_al_mes_siguiente: f };
    }
    if (cert === 0 && fact === 0) continue;
    /* Se deduplica por el tercero de Siigo, venga de la tabla de grupos o no.
       Dos empresas de la plataforma que resuelven al mismo NIT son el mismo
       cliente, y su serie de facturas es una sola. Deduplicar solo las del
       grupo dejaba fuera a la empresa titular —Sanilab misma— que creaba una
       segunda fila y hacia contar su factura dos veces. */
    const ya = filas.find((f) => f.nit_siigo === nit);
    if (ya) {
      /* Se suma el certificado, y el facturado NO se vuelve a sumar porque es
         la misma serie de facturas. */
      ya.certificado += cert;
      ya.saldo = ya.certificado - ya.facturado;
      ya.agrupa = [...(ya.agrupa || []), e.nombre];
      /* En cuanto hay mas de una, el renglon deja de ser de una empresa y
         pasa a ser del grupo: se nombra por quien emite la factura. */
      const g = NOMBRE_DE_GRUPO.get(nit);
      if (g) ya.nombre = g;
      for (const m of conDatos) ya.por_mes[m].certificado += detalle[m].certificado;
      continue;
    }
    filas.push({
      codigo: cod, nombre: e.nombre, nit: e.nit || null, nit_siigo: nit,
      certificado: cert, facturado: fact, saldo: cert - fact, por_mes: detalle,
    });
  }

  /* El saldo en unidades no distingue dos casos muy distintos: 425 sin
     facturar en un cliente que certifica 290 al mes es una orden de compra
     pendiente; 425 en uno que certifica 20 al mes son dos anios de
     facturacion perdida. Expresarlo en meses de su propio volumen es lo que
     hace comparable a un cliente grande con uno pequeno. */
  for (const f of filas) {
    const promedio = f.certificado / (conDatos.length || 1);
    f.meses_sin_facturar = promedio > 0
      ? Number((f.saldo / promedio).toFixed(1)) : null;
  }

  /* Se ordena por meses, no por unidades: lo urgente no es lo mas grande,
     es lo que lleva mas tiempo sin facturarse.

     Pero los meses empatan mucho, porque el tope de la ventana son seis y
     ahi caen todos los que no se han facturado nunca. Con cinco empresas a
     seis meses, el desempate decidia cual encabeza la tabla y cual sale en
     la tarjeta de «el que mas atrasado va», y salia la que viniera primero:
     Grupo Exito, con 48 certificaciones sin facturar, quedaba entre cuatro
     de una sola. A igual atraso manda el tamano. */
  filas.sort((a, b) =>
    ((b.meses_sin_facturar ?? -99) - (a.meses_sin_facturar ?? -99)) ||
    (b.saldo - a.saldo) ||
    String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es'));
  const deben = filas.filter((f) => f.saldo > 0);
  return {
    meses: conDatos,
    meses_sin_historia: mesesServicio.filter((m) => !historia?.meses?.[m]),
    nota: 'Certificado de cada mes contra lo facturado al mes siguiente, ' +
          'porque a las empresas se les factura a mes vencido. Un saldo que ' +
          'vuelve a cero era cadencia; uno que se queda arriba es facturacion ' +
          'que no se hizo.',
    empresas: filas,
    /* Las que quedan fuera del saldo, y por que. No es lo mismo una empresa
       que no tiene factura propia que una a la que no le encontramos el NIT:
       la primera esta bien, la segunda hay que corregirla. */
    fuera: aparte,
    /* «35 empresas con saldo» suena a treinta y cinco problemas y no lo es:
       cinco concentran el 77 % y diecisiete tienen cinco certificaciones o
       menos, cuarenta y cinco entre todas. Sin esto, la cifra de la tarjeta
       empuja a repartir la atencion a partes iguales entre cosas que no se
       parecen. El umbral es bajo a proposito: no dice «esto no importa»,
       dice «esto no es donde esta el problema». */
    concentracion: (() => {
      const orden = [...deben].sort((a, b) => b.saldo - a.saldo);
      const total = orden.reduce((a, f) => a + f.saldo, 0);
      const cabeza = orden.slice(0, 5);
      const menudas = orden.filter((f) => f.saldo <= UMBRAL_MENUDO);
      return {
        umbral_menudo: UMBRAL_MENUDO,
        mayores: cabeza.length,
        saldo_mayores: cabeza.reduce((a, f) => a + f.saldo, 0),
        pct_mayores: total ? Number((cabeza.reduce((a, f) => a + f.saldo, 0) / total * 100).toFixed(1)) : null,
        menudas: menudas.length,
        saldo_menudas: menudas.reduce((a, f) => a + f.saldo, 0),
      };
    })(),
    resumen: {
      empresas: filas.length,
      con_saldo: deben.length,
      fuera_via_consumidor_final: aparte.via_consumidor_final.length,
      fuera_sin_nit: aparte.sin_nit.length,
      agrupadas: aparte.en_grupo.length,
      certificado: filas.reduce((a, f) => a + f.certificado, 0),
      facturado: filas.reduce((a, f) => a + f.facturado, 0),

      /* TRES cifras, y no una, porque juntar las tres primeras invitaba a
         restarlas y a concluir que el tablero se equivocaba.

         `saldo` suma SOLO lo que falta por facturar, empresa por empresa. No
         es la resta de certificado menos facturado, y no debe serlo: que a
         una empresa se le haya facturado de mas no paga lo que no se le
         facturo a otra. El criterio es correcto; lo que estaba mal era
         publicar «certificado 5.125, facturado 4.661, saldo 1.081» sin decir
         que esas tres cifras no se restan entre si.

         BPM pidio el 26 de noviembre las dos columnas y el neto. Van las dos
         columnas y el neto. */
      saldo: deben.reduce((a, f) => a + f.saldo, 0),
      sin_facturar: deben.reduce((a, f) => a + f.saldo, 0),
      facturado_de_mas: filas.reduce((a, f) => a + (f.saldo < 0 ? -f.saldo : 0), 0),
      neto: filas.reduce((a, f) => a + f.saldo, 0),
    },
  };
}

/* ---------------------------------------------------------------------------
 * P53 · LOS CLIENTES RETIRADOS, APARTE.
 *
 * BPM dio por retirados a Grupo Exito, Mallplaza cc y OXXO el 28 de noviembre
 * de 2026, y seguian encabezando la lista de «sin facturar», que es con la que
 * alguien sale a cobrar. Se sacan ANTES de cruzar, no al pintar: asi ningun
 * total los lleva dentro y la pantalla, el conector y las alertas dicen lo
 * mismo.
 *
 * Y no desaparecen: van en su propia lista con sus cifras. Que un cliente este
 * retirado no dice si lo que certifico se le facturo.
 * ------------------------------------------------------------------------- */

/** Parte la lista de empresas en vigentes y retiradas. Sin lista, todas vigentes. */
export function apartarRetirados(empresas, lista, anexos = null) {
  const vigentes = [], retiradas = [];
  for (const e of (empresas || [])) {
    const r = estaRetirada(lista, e.nombre, anexos, e.nit);
    if (r) retiradas.push({ ...e, retiro: r }); else vigentes.push(e);
  }
  return { vigentes, retiradas };
}

/**
 * La lista propia de retirados, con lo que certificaron y se les facturo en la
 * misma ventana y con la misma regla que el saldo de los demas.
 *
 * `meses` de cada empresa es la ventana del corte: con ella se ve si el codigo
 * se sigue usando DESPUES del retiro, que es lo que BPM pregunta en N23.
 */
export function cruceDeRetirados({ retiradas, desde = null, ...cruce }) {
  const lista = retiradas || [];
  const mesRetiro = String(desde || '').slice(0, 7);
  const filas = lista.map((e) => {
    /* Una por una: saldoAcumulado junta las que comparten NIT, y aqui cada
       retirada tiene que salir con su nombre. */
    const s = saldoAcumulado({ ...cruce, empresas: [e] });
    const f = s.empresas[0] || null;
    const despues = mesRetiro ? Object.entries(e.meses || {})
      .filter(([m, v]) => m > mesRetiro && num(v) > 0)
      .map(([mes, v]) => ({ mes, certificaciones: num(v) }))
      .sort((a, b) => (a.mes < b.mes ? -1 : 1)) : [];
    return {
      codigo: String(e.codigo), nombre: e.nombre,
      nit: (f && f.nit_siigo) || digitos(e.nit) || null,
      certificado: f ? f.certificado : 0,
      facturado: f ? f.facturado : 0,
      saldo: f ? f.saldo : 0,
      por_mes: f ? f.por_mes : {},
      /* Sin NIT que resuelva, «facturado 0» no seria un dato. */
      cruzable: !s.fuera.sin_nit.length,
      certifico_despues_del_retiro: despues,
      motivo: e.retiro.motivo || 'Retirada por BPM',
    };
  }).sort((a, b) => b.saldo - a.saldo || String(a.nombre).localeCompare(String(b.nombre), 'es'));
  return {
    desde,
    empresas: filas,
    certificado: filas.reduce((a, f) => a + f.certificado, 0),
    facturado: filas.reduce((a, f) => a + f.facturado, 0),
    sin_facturar: filas.reduce((a, f) => a + Math.max(0, f.saldo), 0),
    nota: 'Clientes que BPM dio por retirados. No entran en el cruce del mes, ni en el saldo '
      + 'acumulado, ni en las alertas de facturación. La lista la edita la Gerencia en '
      + 'data/no-se-bloquean.json.',
  };
}

/** @param retiradas  las que aparto apartarRetirados(): solo para no presentar
 *                    sus facturas como «esta en Siigo y no en la plataforma» */
export function conciliar(empresas, compras, terceros, comprasSiguiente, certAnterior, anexos = null, periodo = null, retiradas = []) {
  /* Las ordenes de compra en espera, ya indexadas, y la busqueda por empresa
     y mes. Si no hay anexos o no hay periodo, no se descuenta nada: el cruce
     sale como salia antes, que es el comportamiento correcto cuando falta el
     dato en vez de suponerlo. */
  const ordenes = anexos ? indexarOrdenesDeCompra(anexos) : [];
  const ordenesDelMes = (nombre) =>
    (ordenes.length && periodo) ? esperaOrdenDeCompra(ordenes, nombre, periodo) : [];

  /* Las empresas a las que les factura OTRO. Sin el anexo no se marca ninguna
     y el cruce sale como salia antes: cuando falta el dato, el comportamiento
     correcto es el de siempre, no uno nuevo a medias. */
  const aOtro = anexos ? (n) => facturadoAOtro(anexos, n) : () => null;

  const filas = [];
  const sinNit = [], noResuelto = [], soloEnSiigo = [];
  const usados = new Set();
  /* Solo las que la lista identifica por NIT: el de Mallplaza cc es tambien el
     de MALL PLAZA SERVICIOS, que es cliente y no se puede ocultar. */
  for (const e of retiradas) {
    const n = e.retiro && e.retiro.nit && resolverNit(e.retiro.nit, terceros);
    if (n) usados.add(n);
  }

  for (const emp of (empresas || [])) {
    const cert = num(emp.certificados ?? emp.cert);
    const base = { codigo: emp.codigo, nombre: emp.nombre, certificados: cert };

    /* Las que van dentro de la factura a consumidor final salen antes de
       cualquier otra comprobacion: no tienen NIT que resolver ni factura
       propia que buscar, y tratarlas como falta de dato manda a corregir
       algo que esta bien. */
    if (esViaConsumidorFinal(emp)) {
      filas.push({ ...base, estado: 'via_consumidor_final' });
      continue;
    }

    /* Antes de declarar un problema de datos, la pregunta es si a esta
       empresa le factura otra. Si es asi, que su NIT no este en Siigo no es
       un error que haya que corregir: es la consecuencia de que nunca se le
       emite una factura a ella. Esto explico dos de los NIT que llevabamos
       preguntandole a BPM: El Mortino y Mercados Uno A no estan en Siigo
       porque paga Sanilab. Mandarlos a «corregir el NIT» era mandar a
       arreglar algo que no esta roto. */
    const otroPaga = aOtro(emp.nombre);

    if (!digitos(emp.nit)) {
      if (otroPaga) {
        filas.push({ ...base, facturado_a: otroPaga.a, nota_facturacion: otroPaga.nota,
                     estado: 'facturado_a_un_tercero' });
        continue;
      }
      sinNit.push(base); filas.push({ ...base, estado: 'sin_nit' }); continue;
    }

    const nit = resolverNit(emp.nit, terceros);
    if (!nit) {
      if (otroPaga) {
        filas.push({ ...base, dni: emp.nit, facturado_a: otroPaga.a,
                     nota_facturacion: otroPaga.nota, estado: 'facturado_a_un_tercero' });
        continue;
      }
      noResuelto.push({ ...base, dni: emp.nit });
      filas.push({ ...base, dni: emp.nit, estado: 'nit_no_resuelto' });
      continue;
    }
    usados.add(nit);

    const compra = compras.get(nit);
    const nombreSiigo = terceros.get(nit) || null;
    if (!compra) {
      /* Antes de darla por no facturada: puede que la factura exista a nombre
         de otra empresa. Buscarla bajo el NIT de quien certifico no la iba a
         encontrar nunca, y la fila salia como un cobro pendiente que ya esta
         cobrado. */
      filas.push({ ...base, nit, nombre_siigo: nombreSiigo, unidades: 0,
                   ...(otroPaga ? { facturado_a: otroPaga.a, nota_facturacion: otroPaga.nota } : {}),
                   estado: otroPaga ? 'facturado_a_un_tercero' : 'sin_factura_en_el_periodo' });
      continue;
    }

    let sueltas = 0, paquetes = 0, valor = 0;
    const precios = new Set();
    for (const [cod, c] of compra.porCodigo) {
      if (CODIGOS.individual.includes(cod)) { sueltas += c.cant; valor += c.valor; c.precios.forEach((x) => precios.add(x)); }
      else if (CODIGOS.paquete.includes(cod)) { paquetes += c.cant; valor += c.valor; }
    }

    /* Con paquetes de por medio no se puede afirmar que cuadre: no se sabe
       cuántas certificaciones trae uno. Se declara no comparable y se dice
       por qué, en vez de inventar un tamaño que haga cuadrar la cuenta. */
    const facturadaAOtro = sueltas === 0 ? otroPaga : null;
    const estado = paquetes > 0 ? 'no_comparable_por_paquetes'
      : sueltas === cert ? 'cuadra'
      : facturadaAOtro ? 'facturado_a_un_tercero'
      : sueltas === 0 ? 'certifica_sin_facturar'
      : 'difiere';

    /* Lo mismo, pero con las facturas del mes siguiente. Si esa cifra se
       parece mucho mas a lo certificado que la del propio mes, lo que hay
       delante es un cliente facturado a mes vencido. */
    let sigSueltas = null;
    if (comprasSiguiente) {
      const cs = comprasSiguiente.get(nit);
      sigSueltas = 0;
      if (cs) for (const [cod, c] of cs.porCodigo) {
        if (CODIGOS.individual.includes(cod)) sigSueltas += c.cant;
      }
    }
    /* Que el mes siguiente se PAREZCA a lo certificado, no solo que quede
       mas cerca. Comparar distancias a secas marcaba como "a mes vencido" a
       quien no facturo nada el mes siguiente, porque cero queda cerca de
       cualquier numero pequeno: a Royal Films, con 91 certificadas y 186
       facturadas en octubre, le habria presentado un -91 inventado en vez
       del +95 real. Se exige que haya facturacion y que la diferencia sea
       menor al 15 %, que es lo que distingue un desfase de un descuadre. */
    const desfase = paquetes === 0 && sigSueltas !== null && sigSueltas > 0 && cert > 0 &&
      Math.abs(cert - sigSueltas) / cert <= 0.15 &&
      Math.abs(cert - sigSueltas) < Math.abs(cert - sueltas);

    /* El caso simetrico: lo facturado ESTE mes contra lo certificado el mes
       ANTERIOR. Si cuadran, a esta empresa se le factura a mes vencido y lo
       de este mes es el servicio del anterior. Si no cuadran y ademas se
       facturo de mas, la pregunta es otra: de donde salieron esas
       certificaciones que la plataforma no vio. */
    let certPrev = null;
    if (certAnterior) certPrev = num(certAnterior.get(String(emp.codigo)) ?? 0);
    const cuadraConAnterior = paquetes === 0 && certPrev !== null && certPrev > 0 &&
      sueltas > 0 && Math.abs(certPrev - sueltas) / certPrev <= 0.15;

    filas.push({
      ...base, nit, nombre_siigo: nombreSiigo,
      unidades: sueltas, paquetes,
      ...(sigSueltas !== null ? { unidades_mes_siguiente: sigSueltas } : {}),
      ...(certPrev !== null ? { certificado_mes_anterior: certPrev } : {}),
      ...(cuadraConAnterior ? { facturado_corresponde_al_mes_anterior: true } : {}),
      ...(desfase ? {
        posible_desfase: true,
        diferencia_si_mes_vencido: sigSueltas - cert,
      } : {}),
      ...(facturadaAOtro
        ? { facturado_a: facturadaAOtro.a, nota_facturacion: facturadaAOtro.nota }
        : {}),
      diferencia: paquetes > 0 ? null : sueltas - cert,
      valor_facturado: valor,
      tarifa: [...precios].sort((a, b) => a - b),
      saldo: compra.saldo,
      estado,
    });
  }

  /* Terceros que compraron curso y no son ninguna empresa del tablero. */
  for (const [nit, compra] of compras) {
    if (usados.has(nit) || nit === CONSUMIDOR_FINAL) continue;
    let u = 0, v = 0;
    for (const [cod, c] of compra.porCodigo) {
      if (CODIGOS.individual.includes(cod) || CODIGOS.paquete.includes(cod)) { u += c.cant; v += c.valor; }
    }
    if (u > 0) soloEnSiigo.push({ nit, nombre: terceros.get(nit) || null, unidades: u, valor: v });
  }

  /* El canal particular, por valor. Las unidades de consumidor final no son
     certificaciones: es una línea por venta con el monto completo. */
  const cf = compras.get(CONSUMIDOR_FINAL);
  let particular = null;
  if (cf) {
    let v = 0;
    for (const [cod, c] of cf.porCodigo) {
      if (CODIGOS.individual.includes(cod) || CODIGOS.paquete.includes(cod)) v += c.valor;
    }
    particular = {
      facturas: cf.facturas, valor_facturado: v, valor_total: cf.total,
      nota: 'Consumidor final factura una línea por venta con el valor completo, ' +
            'así que este canal se concilia por valor y no por cantidad.',
    };
  }

  /* LA OTRA MITAD DE «QUIEN PAGA». Marcar a Mercados Uno A como facturada a
     Sanilab explica por que ELLA no tiene factura. No explica por que SANILAB
     aparece facturando de mas: su factura cubre las certificaciones de las
     tres empresas que paga, y nadie se las estaba sumando. Por eso Sanilab
     salia con +8 unidades facturadas de mas en noviembre.

     Es justo lo que la Gerencia escribio el 28 de noviembre sobre las 169
     certificaciones facturadas de mas: «el error es del cruce, que compara
     por fecha de factura y no por mes del servicio ni por quien paga; por eso
     esas mismas empresas salen a la vez con saldo SIN facturar».

     Aqui se cierra el circulo: lo que una empresa certifica y otra paga se le
     suma a lo esperado de quien paga. No se mueve ni un peso de sitio —las
     dos filas siguen publicando lo suyo— y queda escrito de donde sale cada
     certificacion anadida, para que BPM pueda comprobarlo una por una. */
  const porPagador = new Map();
  for (const f of filas) {
    if (!f.facturado_a || !num(f.certificados)) continue;
    const l = porPagador.get(f.facturado_a) || [];
    l.push({ empresa: f.nombre, certificaciones: num(f.certificados) });
    porPagador.set(f.facturado_a, l);
  }
  if (porPagador.size) {
    for (const f of filas) {
      /* Solo filas comparables: una sin factura o sin NIT resuelto no tiene
         diferencia que corregir. */
      if (f.diferencia == null || !Number.isFinite(num(f.diferencia))) continue;
      let aporte = null;
      for (const [pagador, lista] of porPagador) {
        if (mismaEmpresa(pagador, f.nombre) || mismaEmpresa(f.nombre, pagador)) { aporte = lista; break; }
      }
      if (!aporte || !aporte.length) continue;
      const extra = aporte.reduce((a, x) => a + x.certificaciones, 0);
      f.paga_por_otras = aporte;
      f.certificaciones_de_terceros = extra;
      f.diferencia_antes_de_terceros = num(f.diferencia);
      f.diferencia = num(f.unidades) - (num(f.certificados) + extra);
      f.nota_pagador =
        `Esta empresa paga la certificación de ${aporte.length === 1 ? 'otra empresa' : aporte.length + ' empresas'}: `
        + aporte.map((x) => `${x.empresa} (${x.certificaciones})`).join(', ')
        + `. Esas ${extra} certificaciones se suman a lo que se espera facturarle, porque su factura las cubre.`;
      /* Si con el ajuste ya cuadra, se dice: era un descuadre aparente. */
      if (f.diferencia === 0 && f.estado === 'difiere') f.estado = 'cuadra_contando_a_quien_paga';
    }
  }

  /* Lo que de verdad falta por facturar, empresa por empresa, DESPUES de
     aplicar el mes vencido. Esto estuvo mal: se excluia a la empresa entera
     cuando se marcaba como mes vencido, y asi los 24 que a Arcos Dorados le
     seguian faltando desaparecian del total. Lo explicado por el desfase se
     descuenta; el resto sigue siendo plata sin facturar.
     Vive aqui, y no en quien lo pinta, para que la alerta y la pantalla no
     puedan contar cosas distintas. */
  for (const f of filas) {
    /* Las filas sin NIT ni resueltas no traen diferencia, y las de paquete la
       traen en null a proposito. En los dos casos no hay nada que contar, y
       hay que comprobarlo con isFinite: `=== null` dejaba pasar undefined y
       el total salia NaN. */
    const efectiva = f.posible_desfase ? num(f.diferencia_si_mes_vencido) : num(f.diferencia);
    const bruto = Number.isFinite(efectiva) && f.diferencia != null
      ? Math.max(0, -efectiva) : 0;

    /* Lo que espera orden de compra NO es facturación no hecha. BPM lo marcó
       el 26 de noviembre y entregó la lista el 28: hay empresas que salían
       como moroso del tablero cuando lo que pasa es que el cliente todavía
       no ha emitido su OC. Son dos situaciones distintas y mezclarlas hace
       que alguien llame a reclamar algo que no corresponde.

       Se descuenta por empresa Y por mes: una OC de julio no explica lo que
       falta en octubre. Lo descontado se publica aparte, no desaparece. */
    const enEspera = ordenesDelMes(f.nombre);
    const esperaPersonas = enEspera.reduce((a, o) => a + (Number(o.personas) || 0), 0);
    const falta = Math.max(0, bruto - esperaPersonas);

    /* Y si a esta empresa le factura otra, lo que falta no es un cobro
       pendiente: está dentro de la factura de la otra. No se suma a «sin
       facturar», que es la lista con la que se sale a cobrar, pero tampoco
       se borra: queda escrito cuánto era y a nombre de quién se factura,
       porque BPM todavía tiene que separar qué parte de esa factura es de
       cada empresa. */
    if (f.facturado_a) {
      f.sin_facturar_antes_del_tercero = falta;
      f.sin_facturar = 0;
    } else {
      f.sin_facturar = falta;
    }
    if (esperaPersonas) {
      f.espera_orden_compra = esperaPersonas;
      f.espera_orden_compra_estado = enEspera.map((o) => o.estado).filter(Boolean).join(' · ') || null;
      f.sin_facturar_antes_de_oc = bruto;
    }

    /* La TARIFA PACTADA manda sobre el precio observado. El precio observado
       es el que aparece en las facturas del periodo, y varía: un paquete, un
       descuento puntual o una nota crédito lo mueven, de modo que el mismo
       servicio se valoraba distinto según el mes. BPM entregó las tarifas el
       28 de noviembre y son las que valen. El observado queda publicado al
       lado para poder comparar, pero ya no se usa para valorar. */
    const pactada = anexos ? tarifaPactada(anexos, f.nombre) : null;
    const observada = (f.tarifa || [])[0];
    const usada = pactada ?? observada;
    f.tarifa_pactada = pactada;
    f.tarifa_observada = Number.isFinite(observada) ? observada : null;
    f.tarifa_usada = Number.isFinite(usada) ? usada : null;
    f.origen_tarifa = pactada != null ? 'pactada con BPM' : (Number.isFinite(observada) ? 'observada en las facturas' : null);
    f.valor_sin_facturar = falta && Number.isFinite(usada) ? falta * usada : 0;
  }

  const cuenta = (e) => filas.filter((f) => f.estado === e).length;
  const conDesfase = filas.filter((f) => f.posible_desfase).length;
  const sinFacturar = filas.reduce((a, f) => a + (f.sin_facturar || 0), 0);
  const valorSinFacturar = filas.reduce((a, f) => a + (f.valor_sin_facturar || 0), 0);
  /* Lo descontado por orden de compra se publica: no puede desaparecer de la
     vista, porque sigue siendo servicio prestado y sin cobrar. Lo que cambia
     es de quien es la pelota. */
  const enEsperaOC = filas.filter((f) => f.espera_orden_compra);
  const personasEsperaOC = enEsperaOC.reduce((a, f) => a + f.espera_orden_compra, 0);
  const conTarifaPactada = filas.filter((f) => f.tarifa_pactada != null).length;
  return {
    regla: REGLA,
    empresas: filas.sort((a, b) => b.certificados - a.certificados),
    particular,
    solo_en_siigo: soloEnSiigo.sort((a, b) => b.valor - a.valor),
    resumen: {
      total: filas.length,
      /* COMPARABLES no es lo mismo que TOTAL, y confundirlos fue el fallo que
         BPM vio el 26 de noviembre: las partes del cruce no sumaban su total.
         `filas` trae tambien las empresas que quedaron FUERA de la comparacion
         —NIT que no resuelve contra Siigo, y las que facturan via consumidor
         final—, asi que presentar `total` como «empresas comparables» produce
         una cuenta que no cuadra y no hay forma de que cuadre.

         Con los datos del 4 de diciembre: 55 en total, de las cuales 4 por NIT
         sin resolver y 2 via consumidor final; comparables, 49. */
      comparables: ESTADOS_COMPARABLES.reduce((a, e) => a + cuenta(e), 0),
      cuadran: cuenta('cuadra'),
      difieren: cuenta('difiere'),
      no_comparables: cuenta('no_comparable_por_paquetes'),
      certifican_sin_facturar: cuenta('certifica_sin_facturar'),
      sin_factura_en_el_periodo: cuenta('sin_factura_en_el_periodo'),
      facturado_a_un_tercero: cuenta('facturado_a_un_tercero'),
      cuadra_contando_a_quien_paga: cuenta('cuadra_contando_a_quien_paga'),
      sin_nit: sinNit.length,
      nit_no_resuelto: noResuelto.length,
      via_consumidor_final: cuenta('via_consumidor_final'),
      solo_en_siigo: soloEnSiigo.length,
      /* Cuantas de las que difieren se explicarian por facturacion a mes
         vencido. No se descuentan del conteo: se señalan. */
      posible_desfase: conDesfase,
      /* Lo que queda por facturar una vez aplicado el mes vencido. Es la
         cifra que va al informe y a la alerta: ni el bruto, que cuenta el
         desfase como si fuera plata perdida, ni cero, que lo perdona entero. */
      sin_facturar: sinFacturar,
      valor_sin_facturar: valorSinFacturar,
      espera_orden_compra: {
        empresas: enEsperaOC.length,
        personas: personasEsperaOC,
        detalle: enEsperaOC.map((f) => ({
          nombre: f.nombre, personas: f.espera_orden_compra, estado: f.espera_orden_compra_estado,
        })),
        nota: 'Servicio prestado que NO se ha facturado porque el cliente no ha emitido '
          + 'su orden de compra. No cuenta como facturación pendiente de BPM. '
          + 'Lista entregada por BPM el 28 de noviembre de 2026.',
      },
      tarifa: {
        con_pactada: conTarifaPactada,
        sin_pactada: filas.length - conTarifaPactada,
        nota: 'El valor se calcula con la tarifa pactada que entregó BPM. Donde no hay '
          + 'tarifa pactada se usa el precio observado en las facturas y se dice cuál se usó.',
      },
    },
    /* Lo que BPM tiene que corregir en sus sistemas, separado de lo que es
       una diferencia de negocio. Son cosas distintas y se arreglan en sitios
       distintos. */
    datos_por_corregir: { sin_nit: sinNit, nit_no_resuelto: noResuelto },
  };
}

/* ---------------------------------------------------------------------------
 * 6.16 · Saldos a favor y cartera neta.
 *
 * La cartera que publica el tablero es BRUTA: lo que los terceros deben. Un
 * cliente que pagó de más tiene un saldo a favor que resta de eso, y la
 * Gerencia pidió la cifra neta.
 *
 * Tres instrucciones de la Gerencia del 18 de noviembre, respetadas:
 *   · Se lee la cuenta 1305 (clientes), no la 2805.
 *   · Se filtra por fecha del documento, y no se publica un total sin acotar
 *     el periodo. La lectura ni siquiera corre sin periodo.
 *   · Los renglones de recibos en cero se cuentan aparte: un recibo de cero
 *     pesos no es un pago, y mezclarlos inflaría el número de movimientos.
 * ------------------------------------------------------------------------- */

export const CUENTA_CLIENTES = '1305';

/**
 * A qué factura se aplicó un renglón de recibo, si se aplicó a alguna.
 *
 * Es la distinción de la que depende todo lo de abajo: un pago aplicado a una
 * factura NO es un saldo a favor —es la factura pagándose—, y solo el dinero
 * que entró sin factura que lo consuma queda a favor del cliente. Siigo lo
 * dice en el renglón, con la factura a la que se imputa.
 */
export function facturaDelRenglon(it) {
  const d = (it && (it.due || it.invoice)) || null;
  if (!d) return null;
  const id = d.consecutive ?? d.number ?? d.name ?? d.id ?? d.quote ?? null;
  return id === null || id === '' ? null : String(id);
}

export function saldosAFavor(recibos, ventana = null) {
  if (!Array.isArray(recibos)) {
    return { no_medible: (recibos && recibos.error) || 'No se pudieron leer los recibos de caja.' };
  }
  const porTercero = new Map();
  let enCero = 0, sinCuenta = 0, renglones = 0, aplicados = 0, sinAplicar = 0;

  for (const r of recibos) {
    const nit = digitos((r.customer && r.customer.identification) || '');
    for (const it of (r.items || [])) {
      renglones++;
      const valor = num(it.value ?? it.amount ?? 0);
      if (valor === 0) { enCero++; continue; }
      /* Solo la cuenta de clientes. Un recibo puede traer renglones de otras
         cuentas y sumarlos daría un saldo a favor que no existe. */
      const cuenta = String((it.account && (it.account.code ?? it.account)) ?? '');
      if (!cuenta.startsWith(CUENTA_CLIENTES)) { sinCuenta++; continue; }
      /* Y solo lo que NO se aplicó a una factura. Sumar también lo aplicado
         daba «saldos a favor» de $1.418.992.876 el 8 de diciembre, con una
         cartera bruta de $103.607.813: no era un saldo a favor, era todo lo
         cobrado en dos años, y la neta salía en menos 795 millones. */
      if (facturaDelRenglon(it)) { aplicados++; continue; }
      sinAplicar++;
      if (!nit) continue;
      porTercero.set(nit, (porTercero.get(nit) || 0) + valor);
    }
  }

  /* Si NINGÚN renglón dice a qué factura se aplicó, no es que no haya pagos
     aplicados: es que esta lectura no trae ese dato. Y entonces no hay forma
     de distinguir un anticipo de un pago corriente. Antes que publicar una
     cifra catorce veces mayor que la cartera, se dice qué falta. */
  if (aplicados === 0 && sinAplicar > 0) {
    return {
      no_medible: 'Los recibos de caja no dicen a qué factura se aplicó cada renglón, '
        + 'así que no se puede distinguir un anticipo de un pago corriente. Sin esa '
        + 'distinción, sumar los renglones da lo COBRADO en el periodo, que no es un '
        + 'saldo a favor. Hace falta leerlo del balance por tercero de Siigo o de los '
        + 'recibos con su factura imputada.',
      cuenta: CUENTA_CLIENTES,
      ventana,
      recibos: recibos.length,
      renglones,
      renglones_sin_factura_imputada: sinAplicar,
    };
  }

  /* Y si TODOS los renglones estan aplicados a su factura, el total sale cero.
   *
   * Ese cero no es una medicion: es el limite de esta via. Un saldo a favor que
   * viene de antes de la ventana, o que no nace de un recibo de caja —una nota
   * credito, un anticipo registrado de otro modo—, no se ve por aqui. Publicar
   * «menos $0 a favor de 0 clientes» lo presenta como un hecho medido, y la
   * cartera bruta queda igual a la neta sin que nadie sepa que no se comprobo.
   *
   * Lo encontro BPM el 14 de diciembre de 2026: su balance por tercero da
   * $22,92 millones en la cuenta 1305 donde el tablero publicaba cero. Tenian
   * razon, y el fallo no fue el numero: fue afirmarlo. */
  if (sinAplicar === 0) {
    return {
      no_medible: 'Por los recibos de caja no se puede medir: los ' + aplicados + ' renglones '
        + 'de la cuenta ' + CUENTA_CLIENTES + ' estan todos aplicados a una factura, asi que '
        + 'no queda ninguno suelto que sea un saldo a favor. Eso NO significa que no haya '
        + 'saldos a favor: un saldo anterior a la ventana, o que no venga de un recibo, no se '
        + 've por esta via. La cifra firme esta en el balance por tercero de Siigo, que el '
        + 'tablero todavia no lee. Mientras tanto la cartera que se publica es BRUTA.',
      cuenta: CUENTA_CLIENTES,
      ventana,
      recibos: recibos.length,
      renglones,
      renglones_en_cero: enCero,
      renglones_de_otras_cuentas: sinCuenta,
      renglones_aplicados_a_factura: aplicados,
      renglones_sin_aplicar: 0,
      donde_esta_la_cifra: 'Balance por tercero de Siigo, cuenta ' + CUENTA_CLIENTES + '.',
    };
  }

  const filas = [...porTercero.entries()]
    .map(([nit, valor]) => ({ nit, a_favor: Number(valor.toFixed(2)) }))
    .filter((f) => f.a_favor > 0)
    .sort((a, b) => b.a_favor - a.a_favor);

  return {
    cuenta: CUENTA_CLIENTES,
    ventana,
    terceros: filas,
    total: Number(filas.reduce((a, f) => a + f.a_favor, 0).toFixed(2)),
    recibos: recibos.length,
    renglones,
    renglones_en_cero: enCero,
    renglones_de_otras_cuentas: sinCuenta,
    renglones_aplicados_a_factura: aplicados,
    renglones_sin_aplicar: sinAplicar,
    nota: `Leído de los recibos de caja de Siigo, solo los renglones de la cuenta `
      + `${CUENTA_CLIENTES} (clientes) que NO están aplicados a una factura, acotado al `
      + 'periodo. Un pago aplicado a su factura no es un saldo a favor. Los renglones en '
      + 'cero se cuentan aparte porque un recibo de cero pesos no es un pago.',
  };
}

/* ---------------------------------------------------------------------------
 * 7.1 · El aviso de pago entrante.
 *
 * El mismo recibo de caja sirve para dos cosas distintas y conviene no
 * confundirlas: un pago ENTRANTE es dinero que acaba de llegar, y un SALDO A
 * FAVOR es lo que queda cuando ese dinero supera lo que el cliente debía.
 * Aquí se mira lo primero, que es lo que hay que avisar el mismo día: quien
 * pagó deja de ser alguien a quien perseguir.
 *
 * Se mide sobre una ventana corta y se dice cuál. Un total «de los últimos
 * dos años» no es un aviso, es un informe.
 * ------------------------------------------------------------------------- */

export const DIAS_PAGO_RECIENTE = 7;

export function pagosRecibidos(recibos, { hasta = null, dias = DIAS_PAGO_RECIENTE, cartera = null } = {}) {
  if (!Array.isArray(recibos)) {
    return { no_medible: (recibos && recibos.error) || 'No se pudieron leer los recibos de caja.' };
  }
  const fin = hasta ? Date.parse(hasta + 'T23:59:59Z') : Date.now();
  if (!Number.isFinite(fin)) return { no_medible: 'La fecha de corte no es una fecha.' };
  const desde = fin - dias * 864e5;

  const porTercero = new Map();
  let enCero = 0, sinFecha = 0, fuera = 0;
  /* Los que ENTRAN a la ventana y aun asi no suman. Antes se descartaban en
     silencio y el resultado salia en cero, indistinguible de «no entro ni un
     peso». Es el mismo cero afirmado del punto 5.25, en la funcion de al lado:
     con 29 recibos dentro de la ventana el tablero publicaba «no entro ningun
     pago en ese plazo», que es una afirmacion y no un dato que falte. */
  let enLaVentana = 0, sinRenglonDeClientes = 0, sinNit = 0;
  /* POR QUE SE CUENTA CADA PESO: por la cuenta contable o por la factura. */
  let porCuenta1305 = 0, porFacturaAplicada = 0;

  for (const r of recibos) {
    const nit = digitos((r.customer && r.customer.identification) || '');
    const t = Date.parse(String(r.date || '') + 'T12:00:00Z');
    if (!Number.isFinite(t)) { sinFecha++; continue; }
    if (t < desde || t > fin) { fuera++; continue; }
    enLaVentana++;
    let valor = 0;
    const facturas = [];
    for (const it of (r.items || [])) {
      const v = num(it.value ?? it.amount ?? 0);
      if (v === 0) { enCero++; continue; }

      /* DOS FORMAS DE SABER QUE UN RENGLON ES EL PAGO DE UN CLIENTE.
       *
       * La primera es la cuenta contable 1305, que es como se registraban los
       * recibos hasta mediados de 2026. La segunda es `due`, que nombra la
       * factura que ese renglon paga —prefijo, consecutivo y vencimiento—.
       *
       * Hasta el 22 de diciembre de 2026 esto solo miraba la cuenta, y por eso
       * publicaba cero. Entre agosto y septiembre de 2026 los recibos de BPM
       * pasaron a registrarse aplicados DIRECTAMENTE contra cada factura, que
       * es la forma correcta de registrar el pago de un cliente en Siigo, y
       * esos documentos no traen renglon de cuenta: traen `due`. Medido sobre
       * dos anios de recibos, los renglones con cuenta caen de 121 de 164 en
       * julio a 0 de 130 en noviembre. El filtro no estaba afinando nada:
       * estaba descartando todos los recibos recientes.
       *
       * `due` es ademas mejor prueba que un codigo de cuenta, porque dice QUE
       * factura se pago. Se guarda, y viaja con el dato. */
      const cuenta = String((it.account && (it.account.code ?? it.account)) ?? '');
      const esDeClientes = cuenta.startsWith(CUENTA_CLIENTES);
      const due = it.due && (it.due.prefix || it.due.consecutive) ? it.due : null;
      if (!esDeClientes && !due) continue;

      valor += v;
      if (esDeClientes) porCuenta1305 += v; else porFacturaAplicada += v;
      if (due) {
        facturas.push([due.prefix, due.consecutive].filter((x) => x !== undefined && x !== null).join('-'));
      }
    }
    if (valor <= 0) { sinRenglonDeClientes++; continue; }
    if (!nit) { sinNit++; continue; }
    const e = porTercero.get(nit) || { nit, nombre: null, valor: 0, recibos: 0, ultimo: null, facturas: [] };
    e.valor += valor; e.recibos++;
    for (const f of facturas) if (f && !e.facturas.includes(f)) e.facturas.push(f);
    if (!e.ultimo || String(r.date) > e.ultimo) e.ultimo = String(r.date);
    const nom = (r.customer && r.customer.name);
    const texto = Array.isArray(nom) ? nom.filter(Boolean).join(' ') : (nom || '');
    if (texto && !e.nombre) e.nombre = String(texto).trim();
    porTercero.set(nit, e);
  }

  /* Lo que hace útil el aviso: si el que pagó tenía mora, decirlo. Un pago de
     un cliente al día es una entrada de caja; el de uno en mora cambia a quién
     hay que llamar hoy. */
  const detalle = (cartera && Array.isArray(cartera.detalle)) ? cartera.detalle : null;
  const filas = [...porTercero.values()].map((e) => {
    const d = detalle ? detalle.find((x) => String(x.nit) === String(e.nit)) : null;
    return {
      ...e,
      nombre: e.nombre || (d && d.nombre) || null,
      debia_dias: d ? num(d.mas_vieja_dias) : null,
      /* El saldo es el del último corte de cartera; si el pago es posterior,
         ese saldo todavía no lo descuenta. Se dice en vez de restarlo a ojo. */
      saldo_en_el_corte: d ? num(d.saldo) : null,
    };
  }).sort((a, b) => b.valor - a.valor);

  const base = {
    cuenta: CUENTA_CLIENTES,
    ventana: { dias, hasta: hasta || new Date(fin).toISOString().slice(0, 10) },
    terceros: filas,
    total: Number(filas.reduce((a, f) => a + f.valor, 0).toFixed(2)),
    recibos: filas.reduce((a, f) => a + f.recibos, 0),
    fuera_de_la_ventana: fuera,
    recibos_en_la_ventana: enLaVentana,
    sin_renglon_de_clientes: sinRenglonDeClientes,
    sin_nit: sinNit,
    renglones_en_cero: enCero,
    recibos_sin_fecha: sinFecha,
    /* De donde sale cada peso, para que nadie tenga que suponerlo. */
    por_cuenta_1305: Number(porCuenta1305.toFixed(2)),
    por_factura_aplicada: Number(porFacturaAplicada.toFixed(2)),
    nota: `Pagos recibidos en los últimos ${dias} días, leídos de los recibos de caja de Siigo. `
      + 'Un renglón cuenta como pago de cliente por una de dos vías: porque está en la cuenta '
      + `${CUENTA_CLIENTES}, o porque va aplicado a una factura concreta, que es como BPM los `
      + 'registra desde agosto-septiembre de 2026. El saldo que se muestra al lado es el del '
      + 'último corte de cartera y puede ser anterior al pago.',
  };

  /* Cero medido y cero por no saber mirar no son el mismo cero. Si NINGUN
     recibo entro a la ventana, el cero es un dato: no hubo pagos. Si entraron
     recibos y ninguno dejo valor en la cuenta de clientes, el tablero NO puede
     decir que no entro plata: lo que puede decir es que por esta via no la ve.
     Esto es lo que BPM reporto como «errores de cartera de pagos». */
  if (!filas.length && enLaVentana > 0) {
    return {
      ...base,
      no_medible:
        `Entraron ${enLaVentana} recibo(s) de caja en los últimos ${dias} días y ninguno quedó `
        + `atribuible a un cliente: ni por la cuenta ${CUENTA_CLIENTES} ni por una factura aplicada`
        + (sinRenglonDeClientes ? ` (${sinRenglonDeClientes} sin ningún renglón de esa cuenta)` : '')
        + (sinNit ? ` y ${sinNit} sin NIT del tercero` : '')
        + '. Por esta vía no se puede afirmar que no entró ningún pago: puede haber entrado por una '
        + 'cuenta distinta, por un comprobante que no es recibo de caja, o sin el tercero identificado. '
        + 'La cifra firme está en el balance por tercero de Siigo, que el tablero todavía no lee.',
      donde_esta_la_cifra: `Balance por tercero de Siigo, cuenta ${CUENTA_CLIENTES}.`,
    };
  }

  return base;
}

/** La cartera neta: lo que debe cada tercero menos su saldo a favor. */
export function carteraNeta(cartera, aFavor) {
  const detalle = (cartera && Array.isArray(cartera.detalle)) ? cartera.detalle : null;
  if (!detalle) return { no_medible: 'La cartera no trae el detalle por cliente.' };
  if (!aFavor || aFavor.no_medible) {
    return { no_medible: 'Sin los saldos a favor no se puede calcular la neta. '
      + ((aFavor && aFavor.no_medible) || '') };
  }
  const mapa = new Map((aFavor.terceros || []).map((f) => [String(f.nit), f.a_favor]));
  const filas = detalle.map((f) => {
    const favor = mapa.get(String(f.nit)) || 0;
    return { nit: f.nit, nombre: f.nombre, bruta: num(f.saldo), a_favor: favor,
             neta: Number((num(f.saldo) - favor).toFixed(2)) };
  });
  const bruta = Number(filas.reduce((a, f) => a + f.bruta, 0).toFixed(2));
  const favor = Number(filas.reduce((a, f) => a + f.a_favor, 0).toFixed(2));
  /* Un saldo a favor mayor que toda la cartera no es un dato raro: es un dato
     mal medido. Pasó el 8 de diciembre —$1.419 M contra $104 M de cartera— y
     la neta salía en menos 795 millones. Antes que publicar eso con cara de
     cifra, se dice que no se puede medir. */
  if (favor > bruta) {
    return { no_medible: `Los saldos a favor (${Math.round(favor).toLocaleString('es-CO')}) `
      + `superan la cartera entera (${Math.round(bruta).toLocaleString('es-CO')}), así que `
      + 'no son saldos a favor. Revisar de dónde salen antes de publicar una neta.' };
  }
  return {
    bruta, a_favor: favor, neta: Number((bruta - favor).toFixed(2)),
    terceros: filas.filter((f) => f.a_favor > 0).sort((a, b) => b.a_favor - a.a_favor),
    sin_cruzar: (aFavor.terceros || []).filter((f) => !detalle.some((d) => String(d.nit) === String(f.nit))),
    nota: 'Cartera neta = lo que debe el tercero menos su saldo a favor. La cartera que '
      + 'se publica en el resto del tablero es la BRUTA, y va rotulada como tal.',
  };
}
