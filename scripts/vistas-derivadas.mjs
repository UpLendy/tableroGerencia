/* ---------------------------------------------------------------------------
 * vistas-derivadas.mjs — dos cosas que BPM pidió ver y que no son un cálculo
 * nuevo, sino otra forma de mirar lo que ya está publicado.
 *
 * 6.3 · Las dos listas de cartera. Mall Plaza es tan grande que tapa todo lo
 *       demás: con el 35 % de la cartera, cualquier lista ordenada por saldo
 *       empieza y acaba hablando de Mall Plaza. BPM pidió verla sin él.
 *
 * 7.19 · Clientes nuevos contra recompra, en la cabecera. Las dos cifras ya
 *        existían, pero había que ir a dos sitios distintos a buscarlas.
 *
 * Nada de esto recalcula nada. Si una cifra de aquí no cuadra con su sección,
 * el error está en la sección, no aquí.
 * ------------------------------------------------------------------------- */

import { razonSocialDe, mismaEmpresa, tarifaDe } from './anexos.mjs';
import { mesCerrado } from './mes-cerrado.mjs';
import { esFestivo, nombreDelFestivo } from './festivos.mjs';

export const REGLA = 'vistas-derivadas-v1';

const n = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
/* Local a proposito: alertas.mjs importa de aqui, asi que traer su cop() de
   vuelta cerraria el circulo. Son dos lineas. */
const pesos = (x) => '$' + Number(Math.round(n(x))).toLocaleString('es-CO');
const pct = (a, b) => (n(b) ? Number(((n(a) / n(b)) * 100).toFixed(2)) : null);

/** El saldo de un cliente en un tramo, o la suma de varios tramos. */
const enTramos = (fila, tramos) =>
  tramos.reduce((a, t) => a + n((fila.por_antiguedad || {})[t]), 0);

/**
 * Las dos listas que pidió BPM en el punto 6.3.
 *
 * @param cartera  data/cartera.json
 * @param excluir  nombre del cliente que tapa el resto. Si no se da, se toma
 *                 el mayor, que es lo que BPM quería ver apartado.
 */
/**
 * El nombre de un tercero de la cartera, cuando Siigo no se lo tiene.
 *
 * Siigo deja terceros con la razón social vacía o en «No aplica», y entonces
 * las listas de cobro salían con el NIT pelado. La lista de empresas ya
 * conciliada contra Siigo sí los conoce, así que se cruza por NIT con
 * mismoNit(), que resuelve el dígito de verificación: la cartera trae nueve
 * dígitos y la plataforma diez.
 *
 * Dos límites deliberados:
 *
 *  1. Solo se busca en la lista CONCILIADA. Se probó a caer de vuelta en la
 *     lista de empresas del corte y hubo que quitarlo: el NIT 901120943 figura
 *     allí como «Mallplaza cc», y el anexo que entregó BPM el 28 de noviembre
 *     dice que ese NIT es MALL PLAZA SERVICIOS S A S —que SÍ es cliente— y
 *     avisa de no confundirla con Mallplaza cc, que está RETIRADA. Publicar el
 *     nombre de una empresa retirada como deudora de treinta y siete millones
 *     es peor que publicar el NIT: el NIT no afirma nada, el nombre
 *     equivocado sí.
 *
 *  2. El nombre rescatado es para MOSTRAR, nunca para emparejar. Las exentas y
 *     las retiradas se siguen emparejando con el nombre que da Siigo, para no
 *     cambiar en silencio a quién alcanza una exención.
 */
/** Sufijos que solo lleva una sociedad, nunca una persona. */
const SUFIJO_DE_SOCIEDAD =
  /\b(s\.?a\.?s?|ltda|limitada|e\.?u|s\.?c\.?a|s\.?e\.?n\.?c|b\.?i\.?c|cia|compania|compañia|corp|inc|llc|s\.?l|gmbh|societa|p\.?h|propiedad horizontal|ips|eps|fundacion|corporacion|cooperativa|coop|u\.?t|union temporal|consorcio|hotel|banco)\b/i;

/**
 * ¿Hay que ocultar el documento de este tercero?
 *
 * P70 · BPM pidió el 12 de diciembre que la conciliación se reemitiera sin
 * números de documento, y tenía razón: la cartera trae personas naturales, y
 * su documento es la cédula. El tablero las publicaba igual que a una empresa,
 * de modo que el nombre y la cédula de diez personas salían por el conector y
 * de ahí a chats y documentos compartidos.
 *
 * El dato bueno lo da Siigo en person_type y llega en `es_persona_natural`.
 * Mientras un corte no lo traiga, se decide por dos señales a la vez: que el
 * documento NO empiece por 8 ni por 9 —así son los NIT de sociedad en
 * Colombia— y que el nombre no lleve ningún sufijo de sociedad.
 *
 * El respaldo se equivoca hacia ocultar de más: a una empresa extranjera se le
 * puede tapar el identificador, y eso es un detalle cosmético. Publicar una
 * cédula no lo es.
 */
export function ocultarDocumento(t) {
  if (!t) return false;
  if (t.es_persona_natural === true) return true;
  if (t.es_persona_natural === false) return false;
  const doc = String(t.nit || '').replace(/\D/g, '');
  if (!doc || /^[89]/.test(doc)) return false;
  /* Una cedula colombiana tiene entre 6 y 10 digitos, y la plataforma la
     guarda a veces con su digito de verificacion pegado, que son 11. Un
     identificador mas corto no es una cedula, y tratarlo como tal solo
     consigue tapar datos que no hace falta tapar.
     Esto se descubrio porque «Dr. Leonardo Palacios» y «CAMARON PAISA» estan
     registrados como empresa en la plataforma con su cedula de 11 digitos en
     el campo del NIT, y con el tope en 10 se colaban. */
  if (doc.length < 6 || doc.length > 11) return false;
  return !SUFIJO_DE_SOCIEDAD.test(String(t.nombre || ''));
}

export function nombreDeTercero(empresas, nit, nombre, ocultar = false) {
  /* P70 · con el documento oculto nunca se escribe el numero. Si encima no hay
     nombre, no queda nada que publicar y se dice asi: tapar el documento no
     puede convertirse en publicar una fila anonima que nadie sabe cobrar. */
  const doc = ocultar ? '' : ` · NIT ${nit}`;
  const n0 = String(nombre || '').trim();
  if (n0 && !/^(no aplica|n\/?a\.?)$/i.test(n0)) {
    return { nombre: n0, sin_razon_social: false, documento_oculto: !!ocultar };
  }
  if (nit && Array.isArray(empresas)) {
    for (const e of empresas) {
      if (!(mismoNit(e.nit, nit) || mismoNit(e.nit_siigo, nit))) continue;
      const rec = String(e.nombre || '').trim();
      if (!rec || /^(no aplica|n\/?a\.?)$/i.test(rec)) continue;
      return {
        nombre: `${rec}${doc}`,
        sin_razon_social: true,
        nombre_de_la_plataforma: true,
        documento_oculto: !!ocultar,
        nota: 'El nombre sale de la plataforma, NO de Siigo: en Siigo este NIT sigue sin razón '
          + 'social y hay que corregirlo allí.',
      };
    }
  }
  if (ocultar) {
    return {
      nombre: 'Persona natural sin razón social en Siigo (documento no se publica)',
      sin_razon_social: true,
      documento_oculto: true,
    };
  }
  return {
    nombre: nit ? `Sin razón social en Siigo · NIT ${nit}` : 'Sin razón social ni NIT en Siigo',
    sin_razon_social: true,
    documento_oculto: false,
  };
}

/** Vacia, «No aplica» o «n/a»: Siigo no dio un nombre que sirva. */
const sinNombreUtil = (x) => {
  const t = String(x || '').trim();
  return !t || /^(no aplica|n\/?a\.?)$/i.test(t);
};

/**
 * N08 · el cliente tal como lo nombra la CARTERA, o null.
 *
 * Las ventas por dia salen de las facturas, y la factura de Siigo trae el NIT
 * del cliente pero no siempre su nombre. La cartera si lo tiene, porque lo
 * resuelve contra el maestro de terceros. El 24 de diciembre de 2026 BPM vio a
 * Cencosud como «Sin razon social» en el ranking del dia y con su nombre en la
 * cartera del mismo corte: el ranking solo miraba el cruce, y Cencosud no esta
 * en el cruce.
 *
 * Es un nombre de Siigo, no uno rescatado de la plataforma, asi que quien lo
 * use NO debe decir que falta corregirlo alli. Se devuelve la fila entera
 * porque trae `es_persona_natural`, que decide si se puede publicar (P70).
 */
export function terceroEnCartera(cartera, nit) {
  const detalle = (cartera && cartera.detalle) || [];
  return detalle.find((d) => !sinNombreUtil(d.nombre) && mismoNit(d.nit, nit)) || null;
}

export function listasDeCartera(cartera, excluir = null, empresas = null) {
  const c = cartera || {};
  const detalle = Array.isArray(c.detalle) ? c.detalle : [];
  if (!detalle.length) {
    return {
      regla: REGLA, mas_90_sin_el_mayor: null, mas_60: null,
      no_medible: 'La cartera no trae el detalle por cliente.',
    };
  }

  /* Quién es «el mayor». Si no se nombra, el de mayor saldo, que es el criterio
     con el que BPM lo planteó. Se publica el nombre para que no haya duda de a
     quién se apartó. */
  const mayor = excluir
    ? detalle.find((f) => String(f.nombre || '').toLowerCase().includes(String(excluir).toLowerCase()))
    : detalle.slice().sort((a, b) => n(b.saldo) - n(a.saldo))[0];

  const sinElMayor = detalle.filter((f) => f !== mayor);

  /* Una fila sin nombre no se deja en blanco. En Siigo hay terceros cuya razón
     social es «No aplica» o viene vacía, y una línea en blanco dentro de una
     lista de cobro parece un error del informe cuando en realidad es un dato
     que hay que corregir en Siigo. Se dice lo que pasa y se da el NIT, que es
     con lo que se puede buscar. */
  const nombrar = (f) => nombreDeTercero(empresas, f.nit, f.nombre, ocultarDocumento(f));

  const lista = (filas, tramos) => filas
    .map((f) => ({ nit: ocultarDocumento(f) ? null : f.nit, ...nombrar(f), saldo: enTramos(f, tramos), facturas: f.facturas }))
    .filter((f) => f.saldo > 0)
    .sort((a, b) => b.saldo - a.saldo);

  const de90 = lista(sinElMayor, ['mas de 90']);
  const de60 = lista(detalle, ['61 a 90', 'mas de 90']);
  const total = n(c.total);

  return {
    regla: REGLA,
    mas_90_sin_el_mayor: {
      apartado: mayor ? { nombre: mayor.nombre, saldo: n(mayor.saldo),
                          mas_90: enTramos(mayor, ['mas de 90']),
                          porcentaje_de_la_cartera: pct(mayor.saldo, total) } : null,
      clientes: de90,
      total: de90.reduce((a, f) => a + f.saldo, 0),
      sin_razon_social: de90.filter((f) => f.sin_razon_social).length,
      nombre_rescatado_de_la_plataforma: de90.filter((f) => f.nombre_de_la_plataforma).length,
      nota: mayor
        ? `Sin ${mayor.nombre}, que solo es el ${pct(mayor.saldo, total)} % de la cartera y `
          + 'tapa al resto en cualquier lista ordenada por saldo. Su cifra va arriba, apartada, no borrada.'
        : null,
    },
    mas_60: {
      clientes: de60,
      total: de60.reduce((a, f) => a + f.saldo, 0),
      sin_razon_social: de60.filter((f) => f.sin_razon_social).length,
      nombre_rescatado_de_la_plataforma: de60.filter((f) => f.nombre_de_la_plataforma).length,
      nota: 'Incluye los tramos de 61 a 90 días y de más de 90. Es la antigüedad desde '
        + 'la fecha de la factura, no desde su vencimiento.',
    },
  };
}

/**
 * Las dos cifras de cabecera del punto 7.19.
 * @param corte  el corte, con recompra_cerrada y la lista de empresas
 */
export function cabecera(corte) {
  const c = corte || {};
  const cerrado = mesCerrado(c);
  if (!cerrado) {
    return { regla: REGLA, no_medible: 'Hace falta un mes cerrado.' };
  }

  const activas = n(cerrado.activas);
  const nuevas = n(cerrado.nuevas);
  const r = c.recompra_cerrada || null;

  return {
    regla: REGLA,
    periodo: cerrado.id,
    clientes_nuevos: {
      cuantos: nuevas,
      de_cuantas_activas: activas,
      porcentaje: pct(nuevas, activas),
      definicion: 'Nueva es la empresa que certifica por primera vez en toda la serie. '
        + 'BPM pidió revisar esta definición.',
    },
    /* La recompra de PERSONAS, que es la que el tablero sabe medir. La de
       empresas a doce meses no se puede todavía: el corte publica el detalle
       por empresa de tres meses, no de doce. Decirlo aquí evita que las dos
       se confundan, que es fácil porque se llaman parecido. */
    recompra: r ? {
      periodo: r.periodo,
      porcentaje: r.tasa_recompra === null || r.tasa_recompra === undefined
        ? null : Number((n(r.tasa_recompra) * 100).toFixed(2)),
      elegibles: n(r.elegibles),
      en_revision: r.en_revision || null,
      cerrada_en: r.cerrada_en || null,
      es_de: 'personas que renuevan su certificación, no empresas que vuelven a comprar',
    } : null,
    recompra_de_empresas: {
      porcentaje: null,
      por_que_no: 'El corte publica el detalle por empresa de los últimos tres meses, '
        + 'no de los últimos doce. La serie larga existe en la plataforma: hay que '
        + 'publicarla en el corte, y es un cambio del tablero, no un dato que falte de BPM.',
    },
  };
}

/* ---------------------------------------------------------------------------
 * 7.17 · El flujo diario de cartera: «mora que entró hoy» contra «mora
 * recuperada hoy».
 *
 * Se calcula comparando la cartera de hoy contra la última publicada, cliente
 * por cliente. No hace falta guardar nada aparte: el repositorio ya tiene la
 * versión anterior, que es la ventaja de publicar los datos como archivos.
 *
 * DOS DECISIONES QUE CONVIENE CONOCER.
 *
 * La primera: se compara el saldo VENCIDO de cada cliente —todo lo de más de
 * 30 días—, no su saldo total. Una factura nueva aumenta el saldo pero no es
 * mora; tratarla como mora que entró sería alarmar por una venta.
 *
 * La segunda: entrada y recuperación se cuentan por separado y no se netean.
 * Un día en que un cliente empeora en un millón y otro mejora en un millón no
 * es un día tranquilo, y un neto de cero lo haría parecer.
 * ------------------------------------------------------------------------- */

const VENCIDO = ['31 a 60', '61 a 90', 'mas de 90'];
const vencidoDe = (f) => VENCIDO.reduce((a, t) => a + n((f.por_antiguedad || {})[t]), 0);

/**
 * @param hoy   data/cartera.json recién calculada
 * @param ayer  la última publicada, o null si no hay
 */
export function flujoDeCartera(hoy, ayer) {
  const h = (hoy && Array.isArray(hoy.detalle)) ? hoy.detalle : null;
  if (!h) return { regla: REGLA, no_medible: 'La cartera de hoy no trae el detalle por cliente.' };
  if (!ayer || !Array.isArray(ayer.detalle)) {
    return {
      regla: REGLA, desde: null, hasta: hoy.corte || null,
      no_medible: 'No hay una cartera anterior publicada contra la cual comparar. '
        + 'El flujo diario aparece a partir del segundo corte.',
    };
  }

  const antes = new Map(ayer.detalle.map((f) => [String(f.nit), vencidoDe(f)]));
  const ahora = new Map(h.map((f) => [String(f.nit), vencidoDe(f)]));
  const nombres = new Map([...ayer.detalle, ...h].map((f) => [String(f.nit), f.nombre]));

  const entro = [], recuperada = [];
  for (const nit of new Set([...antes.keys(), ...ahora.keys()])) {
    const a = antes.get(nit) || 0;
    const b = ahora.get(nit) || 0;
    if (b === a) continue;
    const fila = { nit, nombre: nombres.get(nit) || null, antes: a, ahora: b, cambio: b - a };
    (b > a ? entro : recuperada).push(fila);
  }
  entro.sort((x, y) => y.cambio - x.cambio);
  recuperada.sort((x, y) => x.cambio - y.cambio);

  const suma = (l) => l.reduce((acc, f) => acc + Math.abs(f.cambio), 0);
  return {
    regla: REGLA,
    desde: ayer.corte || ayer.generado_en || null,
    hasta: hoy.corte || hoy.generado_en || null,
    entro:      { valor: suma(entro),      clientes: entro },
    recuperada: { valor: suma(recuperada), clientes: recuperada },
    neto: suma(entro) - suma(recuperada),
    nota: 'Se compara el saldo vencido de cada cliente —todo lo de más de 30 días— '
      + 'contra la cartera publicada anteriormente. Una factura nueva no cuenta como '
      + 'mora que entró. La entrada y la recuperación van separadas a propósito: '
      + 'netearlas haría parecer tranquilo un día en que un cliente empeoró y otro mejoró.',
  };
}

/* ---------------------------------------------------------------------------
 * 7.1 · La mora a 45 dias, por empresa.
 *
 * BPM pidio cuatro cosas: avisar a los 45 dias, la lista de vencidas por
 * empresa con sus dias de mora, el responsable del cobro, y bloquear a los 60
 * con un clic. Las tres primeras se entregaron el 7 de diciembre. La cuarta la
 * confirmo BPM el 12 de diciembre y va aparte, en `bloqueables()`: aqui se
 * calcula A QUIEN le tocaria, que es lo unico que el tablero puede decidir por
 * su cuenta. Apretar el boton escribe en la plataforma de formacion, que la
 * COT excluye, y por eso va cotizado.
 *
 * Los dias salen de `mas_vieja_dias`, la antiguedad de la factura mas vieja de
 * cada cliente. OJO: es desde la FECHA DE LA FACTURA, no desde su vencimiento,
 * y Siigo solo entrega el vencimiento en parte de las facturas. Un
 * cliente a 30 dias de plazo aparece aqui 30 dias antes de estar realmente en
 * mora. Se dice en el propio dato en vez de dejar que alguien llame a cobrar
 * algo que todavia no vence.
 * ------------------------------------------------------------------------- */

export const DIAS_AVISO = 45;

const norm = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * ¿Esta empresa está en la lista de las que nunca se bloquean?
 *
 * El emparejado exige que el nombre EMPIECE por la clave, no que la contenga.
 * Con «contiene», «SUPER POLLO AL CARBÓN MALL PLAZA S.A» —un restaurante del
 * centro comercial— quedaba exenta por llevar «Mall Plaza» dentro del nombre.
 * Exentar de bloqueo a quien no toca es el error caro de esta función, así que
 * se empareja por el lado estrecho y lo que no case se reporta en vez de
 * adivinarse.
 */
export function nuncaSeBloquea(lista, nombre, anexos = null) {
  const filas = (lista && lista.nunca_se_bloquean) || [];
  const n0 = norm(nombre);
  if (!n0) return null;
  /* Se usa el comparador de anexos.mjs, que ya quita los sufijos de sociedad:
     la cartera dice «OPERADORA COLOMBIANA DE CINES SAS» y el anexo
     «Operadora Colombiana de Cines S.A.S.», y sin quitarlos no casan. Es
     conservador —exige que el nombre empiece por la clave—, de modo que
     «Super Pollo al Carbón Mall Plaza» sigue sin salir exenta. */
  const casa = (clave) => !!clave && mismaEmpresa(clave, nombre);
  return filas.find((f) => {
    if (casa(f.nombre)) return true;
    /* Y por su razón social en Siigo, si BPM la entregó. La cartera trae los
       nombres como están en Siigo, y la lista de exentas los trae como los
       llama la gente: Cinépolis en Siigo es «Operadora Colombiana de Cines».
       Sin este puente, Cinépolis no se emparejaba con nada. */
    if (!anexos) return false;
    const eq = razonSocialDe(anexos, f.nombre);
    return !!(eq && eq.es_un_nombre && casa(eq.en_siigo));
  }) || null;
}

/**
 * ¿ESTA EMPRESA ESTA RETIRADA?
 *
 * Retirado no es lo mismo que «no se bloquea». Una empresa que no se bloquea
 * sigue siendo cliente y sigue saliendo en la alerta de mora, que es lo que
 * pidio la Gerencia. Una RETIRADA ya no es cliente: sacarla de las alertas y
 * de los cruces no es esconderla, es dejar de hacer perder el tiempo a quien
 * revisa una lista para llamar.
 *
 * BPM las nombro el 28 de noviembre de 2026 (puntos 5.4 y 6.5) y el 22 de
 * diciembre reporto que Grupo Exito seguia apareciendo. Hoy no sale en
 * ninguna alerta, pero no habia NADA que lo impidiera: si el mes que viene
 * tuviera movimiento, volveria. Esto es lo que lo impide.
 *
 * Se empareja igual que las exentas, por el lado estrecho, de modo que
 * «Mallplaza cc» no arrastre a «MALL PLAZA SERVICIOS S A S», que si es
 * cliente.
 *
 * P53 · Y POR NIT, cuando la lista lo trae. Por nombre solo, OXXO no casaba:
 * en la plataforma se llama «CADENA COMERCIAL OXXO COLOMBIA SAS», que no
 * empieza por la clave, y seguia saliendo como cliente. El NIT de Mallplaza cc
 * NO va en la lista a proposito: es el mismo 901120943 de MALL PLAZA
 * SERVICIOS, y ponerlo retiraria a un cliente que sigue vivo.
 */
export function estaRetirada(lista, nombre, anexos = null, nit = null) {
  const filas = (lista && lista.retirados && lista.retirados.empresas) || [];
  if (!filas.length || (!norm(nombre) && !nit)) return null;
  const casa = (clave) => !!clave && mismaEmpresa(clave, nombre);
  return filas.find((f) => {
    if (f.nit && nit && mismoNit(f.nit, nit)) return true;
    if (casa(f.nombre)) return true;
    if (!anexos) return false;
    const eq = razonSocialDe(anexos, f.nombre);
    return !!(eq && eq.es_un_nombre && casa(eq.en_siigo));
  }) || null;
}

/** Las de la lista que no casaron con ninguna empresa de la cartera. */
export function exentasSinEmparejar(lista, cartera, anexos = null) {
  const filas = (lista && lista.nunca_se_bloquean) || [];
  const detalle = (cartera && cartera.detalle) || [];
  return filas
    .filter((f) => !detalle.some((d) => nuncaSeBloquea({ nunca_se_bloquean: [f] }, d.nombre, anexos)))
    .map((f) => f.nombre);
}

/**
 * La lista de mora a 45 días.
 * @param cartera  data/cartera.json
 * @param lista    data/no-se-bloquean.json, o null
 */
export function moraA45(cartera, lista = null, anexos = null, empresas = null) {
  const detalle = (cartera && Array.isArray(cartera.detalle)) ? cartera.detalle : null;
  if (!detalle) return { regla: REGLA, no_medible: 'La cartera no trae el detalle por cliente.' };

  const filas = detalle
    .filter((f) => n(f.mas_vieja_dias) >= DIAS_AVISO && n(f.saldo) > 0)
    .map((f) => {
      const exenta = nuncaSeBloquea(lista, f.nombre, anexos);
      return {
        /* P70 · el documento de una persona natural no sale ni en su campo. */
        nit: ocultarDocumento(f) ? null : f.nit,
        /* Para MOSTRAR. El emparejamiento de exentas de arriba sigue usando
           f.nombre, el que da Siigo, a propósito. */
        ...nombreDeTercero(empresas, f.nit, f.nombre, ocultarDocumento(f)),
        dias_de_mora: n(f.mas_vieja_dias),
        saldo: n(f.saldo),
        vencido: ['31 a 60', '61 a 90', 'mas de 90'].reduce((a, t) => a + n((f.por_antiguedad || {})[t]), 0),
        /* Los tramos viajan tal cual para que quien aplique un umbral pueda
           separar lo que de verdad lo pasa de lo que el cliente debe ademas.
           Sin esto, la lista de bloqueo solo sabe decir «este cliente debe X»
           y no «de X, esto es lo vencido». */
        por_antiguedad: { ...(f.por_antiguedad || {}) },
        /* Los dos conteos, cada uno con su nombre. El de vencimiento es el
           bueno y es el que manda donde existe; el de factura es el que hay
           cuando Siigo no trae el vencimiento de esa factura. Nunca se
           promedian, porque una media de dos bases no es ninguna de las dos. */
        dias_desde_el_vencimiento: f.mas_vieja_vencida_dias ?? null,
        facturas_sin_vencimiento: n(f.facturas_sin_vencimiento),
        saldo_sin_vencimiento: n(f.saldo_sin_vencimiento),
        facturas: n(f.facturas),
        nunca_se_bloquea: !!exenta,
        ...(exenta ? { motivo_exencion: exenta.motivo } : {}),
      };
    })
    .sort((a, b) => b.dias_de_mora - a.dias_de_mora);

  return {
    regla: REGLA,
    dias_aviso: DIAS_AVISO,
    corte: (cartera || {}).corte || null,
    clientes: filas,
    total: filas.reduce((a, f) => a + f.saldo, 0),
    exentas: filas.filter((f) => f.nunca_se_bloquea).length,
    responsable_del_cobro: (lista && lista.responsable_del_cobro) || null,
    bloqueo: (lista && lista.bloqueo) || null,
    aviso_antiguedad: 'El umbral se aplica sobre los días desde la FECHA DE LA FACTURA. '
      + 'Cada fila trae además sus días desde el VENCIMIENTO cuando Siigo lo entrega, que es '
      + 'en parte de las facturas y no en todas. Un cliente con 30 días de plazo aparece aquí '
      + '30 días antes de estar en mora de verdad, así que conviene mirar las dos cifras.',
    lista_editable: 'La lista de empresas que nunca se bloquean está en '
      + 'data/no-se-bloquean.json y la edita la Gerencia, sin tocar código.',
    /* Si una de la lista no aparece en la cartera, puede que el nombre esté
       escrito distinto. Se reporta en vez de darlo por emparejado. */
    exentas_sin_emparejar: exentasSinEmparejar(lista, cartera, anexos),
  };
}

/* ---------------------------------------------------------------------------
 * 7.1 (segunda parte) · A quien le tocaria el bloqueo a los 60 dias.
 *
 * Esto NO bloquea. Calcula la lista de candidatas y nada mas: quien aprieta es
 * una persona, y el bloqueo ocurre en la plataforma de formacion.
 *
 * Y hay una advertencia que en una alerta era un matiz y aqui es el centro del
 * asunto. Los dias salen de la fecha de la FACTURA, no de su vencimiento,
 * y Siigo solo entrega el vencimiento en parte de las facturas. A
 * los 45 dias eso solo adelantaba una llamada. A los 60, con el bloqueo de por
 * medio, significa que una empresa con 30 dias de plazo pactado aparece como
 * candidata llevando 30 dias de mora real, no 60. Cortarle el curso a sus
 * empleados por eso seria un error caro y dificil de deshacer.
 *
 * Por eso cada fila publica `dias_de_mora_desde_la_factura` con ese nombre
 * largo a proposito, y la lista entera va con el aviso. Mientras el plazo
 * pactado por empresa no este en el tablero, esta lista es para MIRARLA, no
 * para ejecutarla en bloque.
 * ------------------------------------------------------------------------- */

export const DIAS_BLOQUEO = 60;

/**
 * Las empresas que cumplen el criterio de bloqueo a los 60 dias.
 * @param mora  lo que devuelve moraA45()
 */
export function bloqueables(mora, { dias = DIAS_BLOQUEO } = {}) {
  if (!mora || mora.no_medible) {
    return { regla: REGLA, no_medible: (mora && mora.no_medible) || 'No hay lista de mora.' };
  }
  if (dias < DIAS_AVISO) {
    /* moraA45 ya filtro por DIAS_AVISO, asi que pedir menos devolveria una
       lista incompleta sin decirlo. Mejor negarse que mentir. */
    return { regla: REGLA, no_medible: `El umbral de bloqueo (${dias}) no puede ser menor que el de aviso (${DIAS_AVISO}).` };
  }

  const enUmbral = (mora.clientes || []).filter((c) => n(c.dias_de_mora) >= dias);
  const candidatas = enUmbral.filter((c) => !c.nunca_se_bloquea);
  const exentas = enUmbral.filter((c) => c.nunca_se_bloquea);

  /* LO QUE DE VERDAD PASA DEL UMBRAL, separado de lo que el cliente debe ademas.
   *
   * BPM encontro el 14 de diciembre que esta lista ($13,6 M) no cuadraba con
   * los tramos de cartera ($9,0 M) y lo atribuyo a contar desde la factura. No
   * era eso: los tramos meten cada FACTURA en el cajon de su edad, y esta lista
   * mete el saldo COMPLETO del cliente en cuanto su factura mas vieja cruza el
   * umbral. La diferencia, $4.630.832, son facturas recientes de esos mismos 46
   * clientes, que no estan en mora.
   *
   * Las dos formas de sumar son defendibles —se bloquea a la empresa, no a una
   * factura— pero publicar solo una invita justo a la lectura que hizo BPM. Y
   * sobre todo: bloquear por un saldo del que un tercio no esta vencido es otra
   * decision que bloquear por lo vencido, y eso lo decide quien aprieta. */
  const TRAMOS_SOBRE = { 30: ['31 a 60', '61 a 90', 'mas de 90'], 60: ['61 a 90', 'mas de 90'], 90: ['mas de 90'] };
  const cortes = Object.keys(TRAMOS_SOBRE).map(Number).sort((a, b) => a - b);
  /* El tramo mas fino que no se pasa del umbral. Si el umbral no cae en un
     borde de tramo (30/60/90), la cifra sale del borde inferior y se dice, en
     vez de fingir una precision que los tramos no dan. */
  const borde = cortes.filter((x) => x <= dias).pop() ?? null;
  const exacto = borde === dias;
  const enMora = (c) => borde === null ? null
    : TRAMOS_SOBRE[borde].reduce((a, k) => a + n((c.por_antiguedad || {})[k]), 0);

  const fila = (c) => {
    const mora = enMora(c);
    return {
      nit: c.nit,
      nombre: c.nombre,
      dias_de_mora_desde_la_factura: n(c.dias_de_mora),
      /* La cifra que de verdad corresponde, donde Siigo da el vencimiento. */
      dias_de_mora_desde_el_vencimiento: c.dias_desde_el_vencimiento ?? null,
      base_del_conteo: c.dias_desde_el_vencimiento != null
        ? (n(c.facturas_sin_vencimiento) ? 'vencimiento, con facturas sin vencimiento mezcladas'
                                         : 'vencimiento')
        : 'fecha de la factura (Siigo no da el vencimiento de ninguna de sus facturas)',
      facturas_sin_vencimiento: n(c.facturas_sin_vencimiento),
      saldo: n(c.saldo),
      /* Las dos cifras, siempre juntas. La de arriba es lo que se le bloquea;
         esta es lo que de verdad lleva vencido mas del umbral. */
      saldo_en_mora: mora,
      saldo_no_vencido: mora === null ? null : n(c.saldo) - mora,
      vencido: n(c.vencido),
      facturas: n(c.facturas),
      ...(c.motivo_exencion ? { motivo_exencion: c.motivo_exencion } : {}),
    };
  };

  return {
    regla: REGLA,
    dias_bloqueo: dias,
    corte: mora.corte || null,
    /* Cada candidata lleva lo VARIABLE de su ventana de confirmacion —su
       titulo, su saldo escrito y sus reparos—, y lo que es igual para todas va
       una sola vez en `aviso_comun`. Las dos cosas salen del mismo compositor,
       avisoDeBloqueo(), para que la redaccion viva en un solo sitio; repetir
       las cuatro consecuencias 46 veces costaba 30 KB en cada corte. */
    candidatas: candidatas.map((c) => {
      const f = fila(c);
      const a = avisoDeBloqueo(f);
      return { ...f, aviso: { titulo: a.titulo, saldo_texto: a.saldo_texto, reparos: a.reparos } };
    }),
    saldo_candidatas: candidatas.reduce((a, c) => a + n(c.saldo), 0),
    /* El mismo total, contado como lo cuentan los tramos de cartera. Publicar
       los dos es lo que permite reconciliar las dos pantallas sin salir del
       tablero. */
    saldo_en_mora_candidatas: candidatas.reduce((a, c) => a + (n(enMora(c)) || 0), 0),
    por_que_no_cuadra_con_los_tramos:
      'Esta lista suma el saldo COMPLETO de cada empresa cuya factura mas vieja pasa el '
      + 'umbral, porque el bloqueo alcanza a la empresa entera y no a una factura. Los '
      + 'tramos de cartera meten cada factura en el cajon de su propia antiguedad. La '
      + 'diferencia entre «saldo_candidatas» y «saldo_en_mora_candidatas» es lo que esas '
      + 'mismas empresas deben en facturas que todavia no pasan el umbral.'
      + (exacto ? '' : ` El umbral de ${dias} dias no cae en un borde de tramo (30/60/90), `
        + `asi que «saldo_en_mora» se mide desde ${borde} dias y es una cota inferior.`),
    /* Las que cumplen el criterio pero la Gerencia dejo fuera. Se publican
       para que se vea que no se olvidaron, con el motivo al lado. */
    exentas_en_umbral: exentas.map(fila),
    aviso_antiguedad: 'EL UMBRAL SE APLICA SOBRE LOS DIAS DESDE LA FECHA DE LA FACTURA, y cada fila '
      + 'publica ademas sus dias desde el VENCIMIENTO cuando Siigo lo entrega. Hasta el 14 '
      + 'de diciembre de 2026 este tablero afirmaba que Siigo no daba el vencimiento: era '
      + 'falso, viene en payments[].due_date, pero no en todas las facturas. Donde no esta, '
      + 'la unica base posible es la fecha de la factura, y una empresa con 30 dias de plazo '
      + 'pactado aparece con 60 dias desde la factura llevando 30 de mora real. Mirar '
      + '`base_del_conteo` de cada fila antes de bloquear.',
    /* Lo que no cambia de una empresa a otra, escrito una vez. */
    aviso_comun: (() => {
      const a = avisoDeBloqueo({ nombre: 'x', saldo: 0, dias_de_mora_desde_la_factura: 0 });
      return { consecuencias: a.consecuencias, reversible: a.reversible,
               confirmar: a.confirmar, cancelar: a.cancelar };
    })(),
    que_hace_el_bloqueo: 'En la plataforma de formacion: nadie nuevo se inscribe con el '
      + 'codigo de la empresa, y sus estudiantes no pueden seguir el curso ni descargar el '
      + 'certificado a partir de su siguiente inicio de sesion. Alcanza tambien a quien ya '
      + 'termino. Se deshace con el mismo boton.',
    lista_editable: mora.lista_editable || null,
  };
}

/* ---------------------------------------------------------------------------
 * 7.1 · De NIT a codigo de empresa. La parte peligrosa.
 *
 * La cartera viene de Siigo y nombra a cada cliente por NIT. La plataforma de
 * formacion bloquea por `user_enter_code`, su codigo de empresa. Alguien tiene
 * que traducir, y esa traduccion la hace el tablero con lo que ya lee de
 * /v1/metrics/empresas, que trae codigo y NIT de cada una.
 *
 * Es el unico punto de todo el 7.1 donde un error no se nota y hace dano: si
 * la traduccion falla por lo bajo no pasa nada —no se bloquea a nadie—, pero
 * si devuelve el codigo equivocado se le corta el curso a una empresa que no
 * debe un peso, y eso se descubre por un reclamo, no por una alerta.
 *
 * Por eso aqui no se adivina. Se exige UNA coincidencia: ni cero ni dos. Y el
 * NIT se compara con cuidado, porque Siigo lo guarda como lo escribio quien lo
 * creo —con guion, con digito de verificacion, con puntos o sin nada— y la
 * plataforma tambien. Se comparan solo los digitos, y se acepta que a uno de
 * los dos le sobre el digito de verificacion; nada mas. Cortar digitos a lo
 * bruto haria que 900123456 y 900123457 casaran, que es exactamente el error
 * que no nos podemos permitir.
 * ------------------------------------------------------------------------- */

/** Solo los digitos. «900.725.437-1» -> «9007254371». */
const soloDigitos = (x) => String(x == null ? '' : x).replace(/\D/g, '');

/**
 * El digito de verificacion de un NIT, por el algoritmo de la DIAN.
 *
 * Hace falta porque «aceptar una cifra de mas al final» no basta: con esa
 * regla, 90012345 y 900123456 pasarian por el mismo NIT, y son dos empresas
 * distintas. Con el digito calculado, solo casan si esa cifra es de verdad el
 * digito de verificacion del otro numero, que es una comprobacion y no una
 * suposicion.
 */
export function digitoDeVerificacion(nit) {
  const d = soloDigitos(nit);
  if (!d) return null;
  const PESOS = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];
  let suma = 0;
  for (let i = 0; i < d.length; i++) {
    const cifra = Number(d[d.length - 1 - i]);
    const peso = PESOS[i];
    if (peso === undefined) return null;          // NIT absurdamente largo
    suma += cifra * peso;
  }
  const resto = suma % 11;
  return resto < 2 ? resto : 11 - resto;
}

/**
 * ¿Son el mismo NIT? Iguales, o iguales salvo el digito de verificacion, pero
 * solo si esa cifra de mas ES el digito de verificacion calculado del otro.
 */
export function mismoNit(a, b) {
  const x = soloDigitos(a);
  const y = soloDigitos(b);
  if (!x || !y) return false;
  if (x === y) return true;

  const conDv = (largo, corto) => {
    if (largo.length !== corto.length + 1) return false;
    if (largo.slice(0, -1) !== corto) return false;
    const dv = digitoDeVerificacion(corto);
    return dv !== null && String(dv) === largo.slice(-1);
  };
  return conDv(x, y) || conDv(y, x);
}

/**
 * N08 · las empresas que la plataforma tiene registradas mas de una vez.
 *
 * Almacafe esta dos veces: 860010973 y 8600109734, que es el mismo NIT con su
 * digito de verificacion pegado. Cada ficha lleva sus certificaciones, asi que
 * una parecia parada mientras la otra seguia certificando.
 *
 * SE AVISA, NO SE UNEN. Sumarlas aqui taparia un dato que hay que corregir en
 * la plataforma, y BPM trata a Almacafe por cuenta. Para juntar dos codigos a
 * proposito esta UNIFICAR, en mapeo.mjs, que es una lista escrita a mano.
 *
 * @returns {Array<Array>} grupos de dos o mas empresas con el mismo NIT
 */
export function empresasConMismoNit(empresas) {
  const grupos = [];
  for (const e of (Array.isArray(empresas) ? empresas : [])) {
    if (!e || !e.nit) continue;
    const g = grupos.find((x) => x.some((y) => mismoNit(y.nit, e.nit)));
    if (g) g.push(e); else grupos.push([e]);
  }
  return grupos.filter((g) => g.length > 1);
}

/**
 * ¿El directorio sirve para traducir?
 *
 * Existir no es lo mismo que servir: el directorio se escribio una vez VACIO,
 * por pedirle a la plataforma la ruta equivocada, y el error solo se noto al
 * no poder bloquear a nadie. Un directorio sin empresas cuenta como ausente,
 * para que el mensaje diga que hay que sembrarlo.
 */
export const directorioSirve = (d) => !!(d && Object.keys(d.empresas || {}).length);

/**
 * Una sola lista de empresas para traducir, juntando las dos fuentes.
 *
 * El corte trae las que certificaron en SU mes, con su NIT. El directorio trae
 * las de los ultimos doce meses, sembrado aparte. Se juntan porque ninguna de
 * las dos basta: el corte se queda corto justo con los morosos —que dejaron de
 * certificar— y el directorio puede estar sin sembrar o desactualizado.
 *
 * Gana el corte cuando una empresa esta en las dos: es el dato mas fresco.
 */
export function directorioDeEmpresas(directorio, empresasDelCorte) {
  const porCodigo = new Map();
  const guardar = (e) => {
    if (!e || !e.codigo) return;
    porCodigo.set(String(e.codigo), {
      codigo: String(e.codigo), nombre: e.nombre ?? null, nit: e.nit ?? null,
    });
  };
  for (const e of Object.values((directorio && directorio.empresas) || {})) guardar(e);
  for (const e of (Array.isArray(empresasDelCorte) ? empresasDelCorte : [])) guardar(e);
  return [...porCodigo.values()];
}

/**
 * El codigo de empresa de la plataforma para un NIT de Siigo.
 *
 * @param empresas  corte.empresas, que trae {codigo, nombre, nit}
 * @param nit       el NIT como lo da la cartera
 * @returns {codigo, nombre} si hay UNA, o {no_medible, candidatas}
 */
export function codigoDeEmpresa(empresas, nit) {
  if (!soloDigitos(nit)) return { no_medible: 'La empresa no trae NIT en la cartera.' };
  const filas = Array.isArray(empresas) ? empresas : [];
  if (!filas.length) return { no_medible: 'El corte no trae la lista de empresas de la plataforma.' };

  const casan = filas.filter((e) => e && e.codigo && mismoNit(e.nit, nit));

  if (!casan.length) {
    return { no_medible: `Ninguna empresa de la plataforma tiene el NIT ${nit}. `
      + 'Puede que el cliente no use la plataforma, o que el NIT este escrito distinto '
      + 'en Siigo y en la plataforma. No se bloquea nada.' };
  }
  if (casan.length > 1) {
    return {
      no_medible: `El NIT ${nit} corresponde a ${casan.length} empresas de la plataforma. `
        + 'No se bloquea ninguna: hay que resolver el duplicado primero.',
      candidatas: casan.map((e) => ({ codigo: e.codigo, nombre: e.nombre })),
    };
  }
  return { codigo: casan[0].codigo, nombre: casan[0].nombre };
}

/* ---------------------------------------------------------------------------
 * 7.1 (tercera parte) · Lo que dice la ventana de confirmacion.
 *
 * El boton no bloquea al primer clic: abre una ventana con lo que la empresa
 * debe y con lo que el bloqueo le hace a sus empleados, y hay que confirmar.
 *
 * La razon es un numero concreto. Al 12 de diciembre, de las 46 empresas que
 * cumplen el criterio de 60 dias, 13 deben menos de $50.000 y entre todas
 * suman $322.396: el 2 % de la plata y el 28 % de las empresas. Una debe
 * $15.000. Un umbral fijo decidiria eso en silencio y mal; la ventana pone la
 * cifra delante de quien aprieta y deja que lo decida caso por caso.
 *
 * Esta funcion NO decide: arma el texto. Nada de lo que devuelve impide
 * bloquear a nadie.
 * ------------------------------------------------------------------------- */

/**
 * Saldo por debajo del cual la ventana lo subraya.
 *
 * Solo cambia lo que se resalta, NUNCA quien se puede bloquear. Se eligio en
 * $50.000 porque es el corte donde la cola larga empieza: por debajo hay 13
 * empresas que juntas no llegan al 2,4 % de la cartera bloqueable. Si la
 * Gerencia prefiere otro numero, se cambia aqui y no afecta a nada mas.
 */
export const SALDO_QUE_DA_QUE_PENSAR = 50000;

/**
 * Lo que debe mostrar la ventana antes de bloquear a una empresa.
 * @param empresa  una fila de bloqueables().candidatas
 */
export function avisoDeBloqueo(empresa) {
  if (!empresa || !empresa.nombre) {
    return { regla: REGLA, no_medible: 'No hay empresa que confirmar.' };
  }
  const saldo = n(empresa.saldo);
  const dias = n(empresa.dias_de_mora_desde_la_factura);
  const reparos = [];

  if (saldo > 0 && saldo < SALDO_QUE_DA_QUE_PENSAR) {
    reparos.push(`Esta empresa debe ${pesos(saldo)}. Bloquearla le corta el curso y la `
      + 'descarga del certificado a todos sus empleados, incluidos los que ya terminaron. '
      + 'Vale la pena preguntarse si la deuda lo justifica.');
  }
  /* El que de verdad puede hacer dano: los dias no son de mora real. */
  reparos.push(`Los ${dias} dias se cuentan desde la fecha de la factura, no desde su `
    + 'vencimiento, que Siigo solo da en parte de las facturas. Si esta empresa tiene '
    + 'plazo pactado, su mora real es menor. Comprobarlo antes de confirmar.');

  return {
    regla: REGLA,
    titulo: `Bloquear a ${empresa.nombre}`,
    nit: empresa.nit || null,
    saldo,
    saldo_texto: pesos(saldo),
    vencido: n(empresa.vencido),
    facturas: n(empresa.facturas),
    dias_desde_la_factura: dias,
    /* Lo que pasa, en el orden en que le va a doler a alguien. */
    consecuencias: [
      'Sus empleados no podran seguir el curso ni descargar el certificado, a partir '
      + 'de su siguiente inicio de sesion.',
      'Alcanza tambien a quien ya termino el curso y solo queria bajar su certificado.',
      'Nadie nuevo podra inscribirse con el codigo de esta empresa.',
      'La cuenta de la empresa si puede seguir entrando.',
    ],
    reparos,
    reversible: 'Se deshace con el mismo boton, en cualquier momento.',
    confirmar: 'Bloquear',
    cancelar: 'Cancelar',
  };
}

/* ---------------------------------------------------------------------------
 * 5.25 · El valor de la recompra en juego.
 *
 * Lo que vence en los proximos 30 dias, valorado con la tarifa pactada de cada
 * empresa. Es la cifra que dice cuanto dinero hay en riesgo si nadie llama.
 *
 * ES UN PISO, Y SE DECLARA COMO TAL. El corte publica las diez empresas con
 * mas vencimientos, no las 71, asi que esto vale lo de esas diez y nada mas.
 * Presentarlo como el total seria dar por perdido —o por ganado— un dinero que
 * no se ha contado. El resto de los vencimientos sale aparte, sin valorar.
 * ------------------------------------------------------------------------- */

export function recompraEnJuego(corte, anexos) {
  const venc = (corte || {}).venc;
  if (!venc || !Array.isArray(venc.por_empresa) || !venc.por_empresa.length) {
    return { regla: REGLA, no_medible: 'El corte no trae los vencimientos por empresa.' };
  }

  /* La lista COMPLETA cuando el corte la trae. Hasta el 7 de diciembre el
     corte solo publicaba las diez empresas con más vencimientos y por eso
     esta cifra se declaraba como un piso: lo que quedaba fuera no se podía
     valorar. Los cortes anteriores siguen leyéndose, con su lista de diez y
     su advertencia de piso. */
  const lista = Array.isArray(venc.por_empresa_todas) && venc.por_empresa_todas.length
    ? venc.por_empresa_todas : venc.por_empresa;
  const completa = lista === venc.por_empresa_todas;

  const filas = [];
  let sinTarifa = 0, personasSinTarifa = 0;
  const listaSinTarifa = [];
  for (const e of lista) {
    const personas = n(e.vencen);
    const tarifa = anexos ? tarifaDe(anexos, e.nombre) : null;
    if (tarifa === null) {
      sinTarifa++; personasSinTarifa += personas;
      listaSinTarifa.push({ codigo: e.codigo, nombre: e.nombre, personas });
      continue;
    }
    filas.push({ codigo: e.codigo, nombre: e.nombre, personas, tarifa, valor: personas * tarifa });
  }
  filas.sort((a, b) => b.valor - a.valor);

  const valorado = filas.reduce((a, f) => a + f.valor, 0);
  const personasValoradas = filas.reduce((a, f) => a + f.personas, 0);
  const publicadas = lista.reduce((a, e) => a + n(e.vencen), 0);
  /* Lo que vence sin empresa detrás: particulares. Nunca se va a poder
     valorar con una tarifa pactada, y por eso la cifra sigue sin ser el
     total aunque la lista de empresas ya esté completa. */
  const sinEmpresa = Math.max(0, n(venc.total) - publicadas);

  return {
    regla: REGLA,
    ventana_dias: n(venc.ventana_dias) || 30,
    corte: venc.corte || null,
    empresas: filas,
    valor: valorado,
    personas_valoradas: personasValoradas,
    empresas_valoradas: filas.length,
    vencen_en_total: n(venc.total),
    sin_empresa: sinEmpresa,
    empresas_en_la_lista: lista.length,
    lista_completa: completa,
    es_un_piso: true,
    por_que_es_un_piso: completa
      ? `El corte publica las ${lista.length} empresas con vencimientos, que suman `
        + `${publicadas} de las ${n(venc.total)} certificaciones que vencen en los próximos `
        + `${n(venc.ventana_dias) || 30} días. Las otras ${sinEmpresa} son de particulares: `
        + 'no tienen empresa detrás y por eso no tienen tarifa pactada con la que valorarlas. '
        + 'Sigue siendo un piso por eso, y no porque falten empresas.'
      : `Este corte es anterior al 7 de diciembre y solo publica las ${venc.por_empresa.length} `
        + `empresas con más vencimientos, que suman ${publicadas} de las ${n(venc.total)} `
        + `certificaciones que vencen en los próximos ${n(venc.ventana_dias) || 30} días. `
        + 'Las demás no se valoran. Esta cifra es un piso, nunca el total.',
    sin_tarifa: sinTarifa
      ? { empresas: sinTarifa, personas: personasSinTarifa,
          lista: listaSinTarifa.sort((a, b) => b.personas - a.personas),
          nota: (sinTarifa === 1
            ? `Una empresa tiene ${personasSinTarifa} vencimientos y no tiene tarifa pactada`
            : `${sinTarifa} empresas tienen ${personasSinTarifa} vencimientos y no tienen tarifa pactada`)
            + ' en el anexo de BPM, así que no se valoran. Valorarlas con el precio observado '
            + 'daría una cifra que se mueve cada mes.' }
      : null,
    tarifa_usada: 'La tarifa pactada que entregó BPM el 28 de noviembre. No el precio observado.',
  };
}

/* ---------------------------------------------------------------------------
 * 5.9 · Las ventas del mes, separadas por canal.
 *
 * BPM definio el 28 de noviembre que las ventas son las facturas de Siigo. El
 * canal particular se puede separar porque se factura a consumidor final, que
 * es un tercero propio; lo que queda es el canal empresa.
 *
 * LO QUE NO SE PUEDE: separar por vendedor. Siigo no entrega el vendedor en lo
 * que el tablero lee, y la plataforma no lo guarda. Sale declarado.
 * ------------------------------------------------------------------------- */

export function ventasPorCanal(corte) {
  const c = corte || {};
  const cerrado = mesCerrado(c);
  const porMes = ((c.cartera || {}).facturado_por_mes) || {};
  const mes = cerrado ? porMes[cerrado.id] : null;
  if (!cerrado || !mes) {
    return { regla: REGLA, no_medible: 'Hacen falta un mes cerrado y la facturación de Siigo de ese mes.' };
  }

  const total = n(mes.facturado);

  /* El canal particular es lo facturado a consumidor final, DEL MES QUE SE
     ESTA MOSTRANDO.
     
     Antes se leia de `conciliacion.particular.valor_total`, que es un unico
     valor: el del periodo de la conciliacion. Como se restaba del total de
     cualquier mes, Particular salia identico en todos —BPM lo vio el 14 de
     diciembre: $16.075.000 en septiembre, octubre y noviembre— y Empresa, que
     se calcula restando, salia mal con el sin que nada lo delatara.

     Si no hay particular de ESE mes, no se inventa ni se cae al valor de otro
     periodo: se dice que no se puede repartir. Un canal mal repartido es peor
     que un canal sin repartir. */
  const porMesParticular = ((c.cartera || {}).particular_por_mes) || {};
  const delMes = porMesParticular[cerrado.id];
  if (!delMes) {
    return {
      regla: REGLA,
      periodo: cerrado.id,
      total,
      no_medible: `No hay lectura del canal particular de ${cerrado.id}, asi que no se `
        + 'reparte entre Empresa y Particular. El total del mes si es firme.',
      certificaciones: cerrado.canal
        ? { empresa: n(cerrado.canal.emp), particular: n(cerrado.canal.par) }
        : null,
      por_vendedor: porVendedor((c.cartera || {}).vendedor_en_la_factura),
    };
  }
  const particular = n(delMes.valor);
  const empresa = total - particular;

  return {
    regla: REGLA,
    periodo: cerrado.id,
    total,
    facturas_particulares: n(delMes.facturas),
    canales: [
      { canal: 'Empresa',    valor: empresa,    porcentaje: pct(empresa, total) },
      { canal: 'Particular', valor: particular, porcentaje: pct(particular, total) },
    ],
    certificaciones: cerrado.canal
      ? { empresa: n(cerrado.canal.emp), particular: n(cerrado.canal.par) }
      : null,
    nota: 'Las ventas son las facturas de Siigo del mes, como definió la Gerencia el 28 de '
      + 'noviembre. Incluyen todo lo que BPM factura, no solo certificaciones. El canal '
      + 'particular es lo facturado a consumidor final EN ESE MES, no en el periodo de la '
      + 'conciliación.',
    /* El reparto por vendedor sale de lo que el extractor MIDE en las facturas,
       no de lo que creíamos. Mientras no haya corrido una lectura con la
       medición, se dice eso y no se afirma que el campo no exista. */
    por_vendedor: porVendedor((c.cartera || {}).vendedor_en_la_factura),
  };
}

/** El reparto por vendedor, o el motivo exacto por el que todavía no lo hay. */
export function porVendedor(medicion) {
  if (!medicion) {
    return { valor: null,
      por_que_no: 'Todavía no se ha mirado si la factura de Siigo trae el vendedor. '
        + 'La lectura de cartera lo comprueba y lo publica desde el 7 de diciembre de 2026; '
        + 'aparece a partir de la primera corrida con esa versión.' };
  }
  if (!medicion.hay) {
    return { valor: null,
      por_que_no: `Se miraron ${n(medicion.facturas_miradas)} facturas de Siigo y ninguna trae `
        + 'el campo del vendedor, así que no hay por dónde repartir. Para separar por vendedor '
        + 'hay que decidir primero en qué campo y en qué sistema queda registrado.',
      campos_que_si_trae: medicion.campos_vistos || [] };
  }
  return {
    valor: medicion.vendedores || [],
    de_cuantas_facturas: medicion.facturas_con_vendedor,
    de_un_total_de: medicion.facturas_miradas,
    /* El identificador no es un nombre, y presentarlo como si lo fuera haría
       que alguien leyera «el vendedor 312» como si fuera una persona. */
    advertencia: 'Siigo entrega un identificador de usuario, no un nombre. Hasta que BPM '
      + 'diga qué persona es cada identificador, el reparto se publica por identificador.',
  };
}

/* ---------------------------------------------------------------------------
 * 7.15 · «avisar cuando pasen mas de 3 dias habiles sin facturas nuevas».
 *
 * Dias HABILES, no dias corridos: un viernes sin facturar seguido de un fin de
 * semana son tres dias corridos y cero motivo de alarma. Contar corridos
 * dispararia la alerta todos los lunes, y una alerta que suena cada lunes deja
 * de leerse.
 *
 * Los festivos de Colombia SI se descuentan, desde el 7 de diciembre. Antes no,
 * y el aviso llevaba escrito de si mismo que «despues de un puente puede sonar
 * de mas»: con dieciocho festivos al ano eso es una alerta que se equivoca
 * dieciocho veces, y una alerta que se equivoca se deja de mirar. Se calculan
 * con las reglas en festivos.mjs, no con una lista escrita a mano que caduca.
 * ------------------------------------------------------------------------- */

export const DIAS_HABILES_SIN_FACTURAR = 3;

/**
 * Días hábiles entre dos fechas, sin contar el día de partida. Se saltan los
 * fines de semana y los festivos de Colombia.
 *
 * @param contarFestivos  false vuelve al conteo viejo. Está para poder
 *                        comparar los dos en una prueba, no para usarlo.
 */
export function diasHabiles(desde, hasta, contarFestivos = true) {
  const a = new Date(desde), b = new Date(hasta);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null;
  let d = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate()));
  const fin = Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate());
  let n0 = 0;
  while (d.getTime() < fin) {
    d = new Date(d.getTime() + 864e5);
    const dia = d.getUTCDay();
    if (dia === 0 || dia === 6) continue;
    if (contarFestivos && esFestivo(d)) continue;
    n0++;
  }
  return n0;
}

/** Los festivos que cayeron en medio, para poder decir por qué no se contaron. */
export function festivosEnMedio(desde, hasta) {
  const a = new Date(desde), b = new Date(hasta);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return [];
  let d = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate()));
  const fin = Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate());
  const out = [];
  while (d.getTime() < fin) {
    d = new Date(d.getTime() + 864e5);
    const dia = d.getUTCDay();
    if (dia === 0 || dia === 6) continue;
    const n = nombreDelFestivo(d);
    if (n) out.push({ fecha: d.toISOString().slice(0, 10), nombre: n });
  }
  return out;
}

/**
 * @param cartera  data/cartera.json, que publica `ultima_factura`
 * @param ahora    para poder probarlo; por defecto, hoy
 */
export function sinFacturarDesdeHace(cartera, ahora = new Date()) {
  const ultima = (cartera || {}).ultima_factura;
  if (!ultima || !ultima.fecha) {
    return { regla: REGLA,
      no_medible: 'La cartera no publica todavía la fecha de la última factura. '
        + 'Aparece a partir del primer corte que corra con el extractor nuevo.' };
  }
  const habiles = diasHabiles(ultima.fecha, ahora);
  const festivos = festivosEnMedio(ultima.fecha, ahora);
  return {
    regla: REGLA,
    ultima_factura: ultima,
    dias_habiles: habiles,
    dias_corridos: Math.max(0, Math.floor((new Date(ahora).getTime() - Date.parse(ultima.fecha)) / 864e5)),
    festivos_en_medio: festivos,
    umbral: DIAS_HABILES_SIN_FACTURAR,
    hay_que_avisar: habiles !== null && habiles > DIAS_HABILES_SIN_FACTURAR,
    nota: 'Días hábiles, no corridos: un viernes sin facturar seguido de un fin de semana '
      + 'no es motivo de alarma. Se descuentan los fines de semana y los festivos de '
      + 'Colombia, que se calculan con las reglas de la Ley 51 de 1983 y de la Pascua.',
  };
}

/* ---------------------------------------------------------------------------
 * 7.6 · Los certificados en su mes 11 de vigencia.
 *
 * Con una vigencia de doce meses, el mes 11 es lo que vence entre el dia 31 y
 * el 60: todavia hay tiempo de llamar, que es justo el punto de la campana de
 * renovacion. El tablero ya leia los vencimientos a 30 dias; esto resta la
 * lectura de 60 menos la de 30 y deja el tramo del medio.
 *
 * Se restan los TOTALES y los recuentos por empresa, no listas de personas: la
 * capa de metricas publica recuentos, no nombres, y asi debe seguir.
 * ------------------------------------------------------------------------- */

export function mesOnce(venc30, venc60) {
  if (!venc30 || !venc60 || !n(venc60.total)) {
    return { regla: REGLA,
      no_medible: 'Hace falta la lectura de vencimientos a 60 días. Aparece a partir del '
        + 'primer corte que corra con la llamada nueva.' };
  }
  /* Las listas COMPLETAS. Con las recortadas a diez, una empresa que estaba
     en el top a 60 días y no a 30 se restaba contra cero y sus vencimientos
     de ESTE mes aparecían como si fueran del mes 11. El total nunca estuvo
     mal —sale de los totales, no de la lista—, pero la lista para llamar sí.
     Un corte anterior al 7 de diciembre no trae la lista completa, y
     entonces se dice. */
  const l30 = (venc30.por_empresa_todas && venc30.por_empresa_todas.length)
    ? venc30.por_empresa_todas : (venc30.por_empresa || []);
  const l60 = (venc60.por_empresa_todas && venc60.por_empresa_todas.length)
    ? venc60.por_empresa_todas : (venc60.por_empresa || []);
  const completas = !!(venc30.por_empresa_todas && venc60.por_empresa_todas);
  const por30 = new Map(l30.map((e) => [String(e.codigo || e.nombre), n(e.vencen) || 0]));
  const empresas = l60.map((e) => {
    const k = String(e.codigo || e.nombre);
    const enMes11 = (n(e.vencen) || 0) - (por30.get(k) || 0);
    return { codigo: e.codigo, nombre: e.nombre, vencen_en_el_mes_11: enMes11 };
  }).filter((e) => e.vencen_en_el_mes_11 > 0)
    .sort((a, b) => b.vencen_en_el_mes_11 - a.vencen_en_el_mes_11);

  const total = (n(venc60.total) || 0) - (n(venc30.total) || 0);
  return {
    regla: REGLA,
    corte: venc60.corte || null,
    total,
    empresas,
    lista_completa: completas,
    ...(completas ? {} : { aviso_lista: 'Este corte solo publica las diez empresas con más '
      + 'vencimientos de cada lectura, no todas, así que la lista por empresa puede atribuir '
      + 'al mes 11 vencimientos que son de este mes. El total no: ese sale de los totales. '
      + 'Se arregla solo en el primer corte posterior al 7 de diciembre de 2026.' }),
    ventana: 'Entre el día 31 y el día 60 desde hoy',
    que_es: 'Los certificados en su mes 11 de vigencia: los que vencen el mes que viene, '
      + 'no este. Es la lista para la campaña de renovación, porque todavía hay tiempo.',
    /* Si saliera negativo, la resta no es valida: querria decir que las dos
       lecturas no son del mismo momento. Mejor decirlo que publicar un
       numero imposible. */
    ...(total < 0 ? { aviso: 'La resta dio negativo: las dos lecturas de vencimientos no '
      + 'parecen del mismo momento. No se puede afirmar esta cifra.' } : {}),
    campana: {
      enviada: null,
      por_que_no: 'La campaña de renovación la envía la plataforma, no el tablero. El '
        + 'tablero produce la lista; enviarla y registrar el envío es trabajo de la '
        + 'plataforma de formación.',
    },
  };
}

/* ---------------------------------------------------------------------------
 * P94 · RANKING Y COMPARATIVO DE VENTAS DIARIAS.
 *
 * BPM lo pidio el 11 de diciembre (7.18) y lo que faltaba no era el dato: era
 * el dia. Cada factura de Siigo trae su fecha y el tablero se quedaba con el
 * mes. facturadoPorDia() lo guarda entero y esto lo lee.
 *
 * Tres advertencias van PEGADAS a la cifra, no en una nota al pie:
 *
 *   · El ultimo dia casi siempre va a medias. El corte se saca a media manana
 *     y lo que se facture despues no esta. Un ultimo dia bajo no es una caida.
 *
 *   · Un dia sin ventas no es un dia malo si es domingo. El promedio se saca
 *     sobre los dias CON factura, y aparte se dice cuantos dias del mes no
 *     tuvieron ninguna.
 *
 *   · Los nombres pasan por la misma regla de P70 que la cartera: a una
 *     persona natural no se le publica el nombre ni el documento.
 * ------------------------------------------------------------------------- */

/** @param porDia  cartera.facturado_por_dia
 *  @param empresas  la lista conciliada, para resolver nombres (nunca el corte)
 *  @param cartera   data/cartera.json, que nombra a quien la factura no nombra */
export function ventasDiarias(porDia, { hasta = null, empresas = null, cartera = null, dias = 30, top = 10 } = {}) {
  const todos = Object.keys(porDia || {}).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  if (!todos.length) {
    return { no_medible: 'La cartera todavia no trae la facturacion por dia. Aparece en el '
      + 'primer corte que se publique despues del 23 de diciembre de 2026, que es cuando se '
      + 'empezo a guardar el dia de cada factura.' };
  }
  const corte = hasta && /^\d{4}-\d{2}-\d{2}$/.test(hasta) ? hasta : todos[todos.length - 1];
  const dentro = todos.filter((d) => d <= corte);
  if (!dentro.length) return { no_medible: 'No hay ningun dia facturado hasta ' + corte + '.' };

  const ultimo = dentro[dentro.length - 1];
  const mes = ultimo.slice(0, 7);
  const mesAnterior = (() => {
    const [a, m] = mes.split('-').map(Number);
    const d = new Date(Date.UTC(a, m - 2, 1));
    return d.toISOString().slice(0, 7);
  })();

  /* P70, y aqui mas estricto que en la cartera A PROPOSITO.
     nombreDeTercero() tapa el documento pero publica el nombre cuando Siigo
     lo tiene, y en la cartera eso se sostiene: a quien le debe a uno hay que
     poder nombrarlo para cobrarle. En un RANKING DE VENTAS no hay nada que
     cobrar, asi que el nombre de una persona natural no cumple ninguna
     funcion y no se publica. Se dice cuanto compro, sin decir quien es. */
  const nombrar = (c) => {
    /* Si la factura vino sin nombre, manda el de la cartera, y con el su marca
       de persona natural: rescatar un nombre no puede publicar a una persona. */
    const enCartera = sinNombreUtil(c.nombre) ? terceroEnCartera(cartera, c.nit) : null;
    const nombre = enCartera ? enCartera.nombre : c.nombre;
    const tapar = ocultarDocumento(enCartera
      ? { nit: c.nit, nombre, es_persona_natural: enCartera.es_persona_natural }
      : { nit: c.nit, nombre });
    if (tapar) {
      return {
        nit: null,
        nombre: 'Persona natural (no se publica ni el nombre ni el documento)',
        es_persona_natural: true,
        documento_oculto: true,
      };
    }
    return { nit: c.nit, ...nombreDeTercero(empresas, c.nit, nombre, false) };
  };
  const ranking = (claves) => {
    const suma = new Map();
    for (const d of claves) {
      for (const c of Object.values((porDia[d] || {}).por_cliente || {})) {
        const v = suma.get(c.nit) || { nit: c.nit, nombre: c.nombre, valor: 0, facturas: 0 };
        v.valor += Number(c.valor) || 0;
        v.facturas += Number(c.facturas) || 0;
        suma.set(c.nit, v);
      }
    }
    return [...suma.values()]
      .map((c) => ({ ...nombrar(c), valor: Math.round(c.valor), facturas: c.facturas }))
      .filter((c) => c.valor > 0)
      .sort((a, b) => b.valor - a.valor)
      .slice(0, top);
  };

  const delMes = dentro.filter((d) => d.startsWith(mes));
  const delAnterior = todos.filter((d) => d.startsWith(mesAnterior));
  const total = (ds) => ds.reduce((a, d) => a + (Number((porDia[d] || {}).facturado) || 0), 0);
  const prom = (ds) => (ds.length ? Math.round(total(ds) / ds.length) : 0);

  /* El mismo numero de dias CON factura del mes anterior, para que la
     comparacion no sea «23 dias contra 30». */
  const anteriorRecortado = delAnterior.slice(0, delMes.length);

  const serie = dentro.slice(-dias).map((d) => ({
    dia: d,
    facturado: Math.round(Number((porDia[d] || {}).facturado) || 0),
    facturas: (porDia[d] || {}).facturas || 0,
    ...(d === ultimo ? { parcial: true } : {}),
  }));
  const mejor = delMes.reduce((a, d) =>
    (Number((porDia[d] || {}).facturado) || 0) > (Number((porDia[a] || {}).facturado) || 0) ? d : a, delMes[0]);

  return {
    hasta: corte,
    ultimo_dia: {
      dia: ultimo,
      facturado: Math.round(Number((porDia[ultimo] || {}).facturado) || 0),
      facturas: (porDia[ultimo] || {}).facturas || 0,
      parcial: true,
      nota: 'El ultimo dia va a medias: el corte se saca a media manana y lo que se facture '
        + 'despues entra en el corte de manana. Un ultimo dia bajo no es una caida.',
      ranking: ranking([ultimo]),
    },
    mes: {
      id: mes,
      dias_con_factura: delMes.length,
      facturado: Math.round(total(delMes)),
      promedio_por_dia_con_factura: prom(delMes),
      mejor_dia: mejor ? { dia: mejor, facturado: Math.round(Number((porDia[mejor] || {}).facturado) || 0) } : null,
      ranking: ranking(delMes),
    },
    comparativo: delAnterior.length ? {
      contra: mesAnterior,
      /* Dos comparaciones, porque una sola enganaria: el mes anterior ENTERO
         y el mes anterior recortado a los mismos dias que lleva este. */
      promedio_mes_anterior_completo: prom(delAnterior),
      promedio_mes_anterior_mismos_dias: prom(anteriorRecortado),
      dias_del_mes_anterior: delAnterior.length,
      diferencia_contra_mismos_dias: prom(delMes) - prom(anteriorRecortado),
      nota: `Se comparan ${delMes.length} dia(s) con factura de ${mes} contra los primeros `
        + `${anteriorRecortado.length} de ${mesAnterior}. El mes anterior completo tuvo `
        + `${delAnterior.length} dias con factura.`,
    } : {
      contra: mesAnterior,
      no_medible: `No hay facturacion guardada de ${mesAnterior}: la serie por dia empieza en `
        + `${todos[0]}. La comparacion mes contra mes se podra dar cuando haya dos meses.`,
    },
    serie,
    regla: 'Por fecha de factura de Siigo. El promedio se saca sobre los dias CON factura, no '
      + 'sobre los dias del calendario: un sabado sin ventas no es un dia malo.',
  };
}
