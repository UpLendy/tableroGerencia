/* ---------------------------------------------------------------------------
 * procedencia.mjs — de dónde sale cada cifra, dicho en un solo sitio.
 *
 * Tres puntos distintos del documento de BPM son en realidad la misma
 * pregunta hecha tres veces, y por eso se responden juntos:
 *
 *   5.33 · «unificar la regla que daba 403 en la serie y 436 en el resumen»
 *   5.38 · «explicar el ingreso estimado y mostrar las ventas reales»
 *   6.10 · «decir por escrito de qué plataforma y campo lees la tarifa, el
 *          valor del servicio y el pago»
 *
 * Las tres veces la Gerencia pedía lo mismo: que el tablero diga de dónde sale
 * un número antes de que alguien tenga que deducirlo. Donde hay dos reglas
 * posibles, se publican las dos y se dice cuál manda; donde no hay fuente, se
 * dice que no la hay en vez de dejar la casilla vacía.
 *
 * Esto no calcula nada. Es la ficha que acompaña a las cifras.
 * ------------------------------------------------------------------------- */

import { mesCerrado } from './mes-cerrado.mjs';

export const REGLA = 'procedencia-v1';

const n = (x) => (Number.isFinite(Number(x)) ? Number(x) : null);

/**
 * 5.33 · Las dos reglas de conteo, y cuál manda en cada pantalla.
 *
 * No son un error: son dos preguntas distintas. «Cuántas certificaciones
 * emitió la plataforma en noviembre» y «cuántas corresponden al servicio de
 * noviembre» no son lo mismo, porque renovar un curso reutiliza el registro
 * anterior y le sobre-escribe la fecha. El tablero publica las dos; lo que
 * faltaba era decir cuál gobierna dónde.
 */
export function reglasDeConteo(corte) {
  const serie = (corte || {}).serie_realineada || [];
  const ejemplo = serie.find((x) => n(x.serie) !== null && n(x.resumen) !== null
    && n(x.serie) !== n(x.resumen)) || serie[0] || null;

  return {
    reglas: [
      {
        clave: 'serie',
        nombre: 'Tal como está hoy en la plataforma',
        que_cuenta: 'Las certificaciones que la plataforma reporta hoy con fecha de ese mes.',
        manda_en: ['La serie mensual', 'El comparativo contra el año anterior'],
        ojo: 'Cambia hacia atrás. Renovar un curso reutiliza el registro anterior y le '
          + 'sobre-escribe la fecha, de modo que un certificado puede salir de su mes '
          + 'original y entrar al mes en curso.',
      },
      {
        clave: 'resumen',
        nombre: 'Devuelta a su mes original',
        que_cuenta: 'Las mismas certificaciones, contadas en el mes en que se emitieron '
          + 'por primera vez, deshaciendo el cambio de fecha.',
        manda_en: ['Los meses cerrados', 'El cruce contra lo facturado', 'Las metas del mes'],
        ojo: 'Es la que se usa para cobrar, porque el servicio se prestó en ese mes.',
      },
    ],
    ejemplo: ejemplo
      ? { periodo: ejemplo.periodo, segun_la_plataforma: n(ejemplo.serie),
          devuelta_a_su_mes: n(ejemplo.resumen),
          diferencia: n(ejemplo.resumen) - n(ejemplo.serie) }
      : null,
    por_que_no_se_unifican:
      'Porque responden a preguntas distintas y las dos hacen falta. Quedarse solo con la '
      + 'primera haría que un mes cerrado cambiara cada día; quedarse solo con la segunda '
      + 'escondería que la plataforma mueve los datos. Lo que sí se unificó es cuál manda '
      + 'en cada pantalla, que es lo que estaba sin decidir.',
  };
}

/**
 * 5.38 y 6.10 · De dónde sale cada cifra de dinero, campo por campo.
 */
export function deDondeSaleElDinero(corte) {
  const c = corte || {};
  const cerrado = mesCerrado(c);
  const ventas = c.ventas_por_canal && !c.ventas_por_canal.no_medible ? c.ventas_por_canal : null;

  return {
    cifras: [
      {
        cifra: 'Valor del servicio del mes',
        donde_sale: 'Certificaciones × precio de lista del curso, en la plataforma de formación',
        valor: cerrado ? n(cerrado.ingreso) : null,
        es: 'Una estimación a precio de lista. NO son ventas.',
        ojo: 'El precio de lista es el mismo para todas las empresas, así que esta cifra '
          + 'no refleja descuentos ni tarifas pactadas. Sirve para medir volumen, no ingreso.',
      },
      {
        cifra: 'Ventas del mes',
        donde_sale: 'Facturas de venta de Siigo del mes cerrado',
        valor: ventas ? n(ventas.total) : null,
        es: 'Las ventas de verdad, como las definió la Gerencia el 28 de noviembre.',
        ojo: 'Incluye todo lo que BPM factura —certificaciones, trámites, asesorías y aptos '
          + 'médicos—, así que no es comparable con el valor del servicio, que solo cuenta '
          + 'certificaciones.',
      },
      {
        cifra: 'Tarifa de cada empresa',
        donde_sale: 'data/anexos-bpm.json · las 68 tarifas que entregó BPM el 28 de noviembre',
        valor: null,
        es: 'La tarifa pactada. Manda sobre el precio observado en las facturas.',
        ojo: 'El precio observado sigue publicado al lado para poder comparar, pero ya no '
          + 'se usa para valorar. Un cambio de tarifa rige desde su fecha y no recalcula '
          + 'los meses cerrados.',
      },
      {
        cifra: 'Valor de cada servicio al entrar',
        donde_sale: null,
        valor: null,
        es: 'NO EXISTE en ninguna plataforma.',
        ojo: 'Hay que crear el campo en la solicitud de trámites, con la tarifa vigente al '
          + 'momento de la venta. Está en la COT, sección 05, y es el punto F29. Sin él, el '
          + 'cruce contable no cubre trámites.',
      },
      {
        cifra: 'Pago recibido de cada servicio',
        donde_sale: null,
        valor: null,
        es: 'NO EXISTE en ninguna plataforma.',
        ojo: 'BPM tiene que decidir en qué sistema y en qué campo queda registrado el pago. '
          + 'Es el punto B8, y sin él no hay alerta de ventas pagadas.',
      },
    ],
    por_que_el_precio_de_lista_salia_igual_para_todos:
      'Porque el tablero calculaba un precio medio observado sobre todas las facturas, y un '
      + 'promedio aplasta las diferencias. Con las tarifas del anexo eso ya no pasa: cada '
      + 'empresa se valora con la suya, y cada fila del cruce dice cuál usó.',
  };
}

/** Las dos fichas juntas, para colgarlas del corte. */
export function procedencia(corte) {
  return {
    regla: REGLA,
    reglas_de_conteo: reglasDeConteo(corte),
    de_donde_sale_el_dinero: deDondeSaleElDinero(corte),
  };
}
