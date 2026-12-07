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
export function listasDeCartera(cartera, excluir = null) {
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
  const nombrar = (f) => {
    const n0 = String(f.nombre || '').trim();
    if (n0 && !/^(no aplica|n\/?a\.?)$/i.test(n0)) return { nombre: n0, sin_razon_social: false };
    return {
      nombre: f.nit ? `Sin razón social en Siigo · NIT ${f.nit}` : 'Sin razón social ni NIT en Siigo',
      sin_razon_social: true,
    };
  };

  const lista = (filas, tramos) => filas
    .map((f) => ({ nit: f.nit, ...nombrar(f), saldo: enTramos(f, tramos), facturas: f.facturas }))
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
      nota: mayor
        ? `Sin ${mayor.nombre}, que solo es el ${pct(mayor.saldo, total)} % de la cartera y `
          + 'tapa al resto en cualquier lista ordenada por saldo. Su cifra va arriba, apartada, no borrada.'
        : null,
    },
    mas_60: {
      clientes: de60,
      total: de60.reduce((a, f) => a + f.saldo, 0),
      sin_razon_social: de60.filter((f) => f.sin_razon_social).length,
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
 * BPM pidio tres cosas y aqui van las tres que se pueden hacer: avisar a los
 * 45 dias, la lista de vencidas por empresa con sus dias de mora, y el
 * responsable del cobro. La cuarta —bloquear a los 60 con un clic— no esta
 * cotizada y no se hace; lo que si queda es la lista de quien nunca se
 * bloquea, preparada y editable por la Gerencia sin tocar codigo, que es como
 * BPM lo pidio.
 *
 * Los dias salen de `mas_vieja_dias`, la antiguedad de la factura mas vieja de
 * cada cliente. OJO: es desde la FECHA DE LA FACTURA, no desde su vencimiento,
 * porque Siigo no entrega la fecha de vencimiento en lo que el tablero lee. Un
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
export function moraA45(cartera, lista = null, anexos = null) {
  const detalle = (cartera && Array.isArray(cartera.detalle)) ? cartera.detalle : null;
  if (!detalle) return { regla: REGLA, no_medible: 'La cartera no trae el detalle por cliente.' };

  const filas = detalle
    .filter((f) => n(f.mas_vieja_dias) >= DIAS_AVISO && n(f.saldo) > 0)
    .map((f) => {
      const exenta = nuncaSeBloquea(lista, f.nombre, anexos);
      return {
        nit: f.nit,
        nombre: String(f.nombre || '').trim() || (f.nit ? `Sin razón social en Siigo · NIT ${f.nit}` : 'Sin razón social ni NIT'),
        dias_de_mora: n(f.mas_vieja_dias),
        saldo: n(f.saldo),
        vencido: ['31 a 60', '61 a 90', 'mas de 90'].reduce((a, t) => a + n((f.por_antiguedad || {})[t]), 0),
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
    aviso_antiguedad: 'Los días se cuentan desde la FECHA DE LA FACTURA, no desde su '
      + 'vencimiento: Siigo no entrega la fecha de vencimiento en lo que el tablero lee. '
      + 'Un cliente con 30 días de plazo aparece aquí 30 días antes de estar en mora de verdad.',
    lista_editable: 'La lista de empresas que nunca se bloquean está en '
      + 'data/no-se-bloquean.json y la edita la Gerencia, sin tocar código.',
    /* Si una de la lista no aparece en la cartera, puede que el nombre esté
       escrito distinto. Se reporta en vez de darlo por emparejado. */
    exentas_sin_emparejar: exentasSinEmparejar(lista, cartera, anexos),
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
  for (const e of lista) {
    const personas = n(e.vencen);
    const tarifa = anexos ? tarifaDe(anexos, e.nombre) : null;
    if (tarifa === null) { sinTarifa++; personasSinTarifa += personas; continue; }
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
  /* El canal particular es lo facturado a consumidor final, que la conciliación
     ya separa por valor porque esa factura trae una línea por venta. */
  const particular = n((((c.conciliacion || {}).particular) || {}).valor_total);
  const empresa = total - particular;

  return {
    regla: REGLA,
    periodo: cerrado.id,
    total,
    canales: [
      { canal: 'Empresa',    valor: empresa,    porcentaje: pct(empresa, total) },
      { canal: 'Particular', valor: particular, porcentaje: pct(particular, total) },
    ],
    certificaciones: cerrado.canal
      ? { empresa: n(cerrado.canal.emp), particular: n(cerrado.canal.par) }
      : null,
    nota: 'Las ventas son las facturas de Siigo del mes, como definió la Gerencia el 28 de '
      + 'noviembre. Incluyen todo lo que BPM factura, no solo certificaciones. El canal '
      + 'particular es lo facturado a consumidor final.',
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
