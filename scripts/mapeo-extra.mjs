/* ---------------------------------------------------------------------------
 * mapeo-extra.mjs — trámites y Alimentia dentro del corte.
 *
 * Cada bloque devuelve null si su plataforma no respondió. El tablero lo
 * pinta como ausente, con el motivo, en vez de mostrar ceros que se leen
 * como "no pasó nada".
 * ------------------------------------------------------------------------- */
import { EMPRESAS_DEMO_ALIMENTIA } from './fuentes.mjs';

import { resumir as resumirCuentas } from './cuentas-de-ingeniero.mjs';

/**
 * Las citas del periodo, separadas por estado (punto 7.13).
 *
 * El tablero declaraba este indicador como no medible porque «la plataforma
 * registra citas, pero no distingue agendado de cumplido». Era falso: el campo
 * `status` de una cita es un enum de cinco valores —PROGRAMADA, CONFIRMADA,
 * EN_PROGRESO, COMPLETADA, CANCELADA— y el endpoint ya lo leía; lo que hacía
 * era publicar solo el total. Con el total no se puede decir cuántas se
 * cumplieron, y una tasa sobre el total habría sido inventada.
 *
 * Se leen las dos formas a propósito: el agregado que publica el endpoint
 * nuevo, y la suma del detalle por ingeniero. Mientras la plataforma no esté
 * desplegada no llega ninguna de las dos, y entonces esto NO devuelve ceros:
 * devuelve el total que sí llega y dice qué falta. Un cero aquí se leería como
 * «ninguna cita se cumplió», que es lo contrario de «no lo sabemos».
 */
export function citasDelPeriodo(carga) {
  if (!carga) return null;
  const suma = (filas, clave) => filas.reduce((a, f) => a + Number((f.citas || {})[clave] || 0), 0);
  const detalle = (carga.detalle || []).filter((f) => f && f.citas);

  /* La versión que se desplegó el 8 de diciembre publicaba el cumplimiento
     como porcentaje entero y la siguiente lo publica como fracción, que es la
     unidad del resto de ese API. Entre un despliegue y otro pueden llegar las
     dos, y multiplicar un 100 por cien pinta «10.000 %» en la pantalla de la
     Gerencia. Se normaliza aquí, a fracción, y se quita cuando no queden
     versiones viejas sirviendo. */
  const aFraccion = (v) => (v === null || v === undefined ? null : (v > 1 ? v / 100 : v));

  let r = null;
  if (carga.citas && carga.citas.completadas !== undefined) {
    r = { ...carga.citas, cumplimiento: aFraccion(carga.citas.cumplimiento) };
  } else if (detalle.length) {
    const filas = detalle;
    r = {
      total: suma(filas, 'total'),
      completadas: suma(filas, 'completadas'),
      canceladas: suma(filas, 'canceladas'),
      programadas: suma(filas, 'programadas'),
      confirmadas: suma(filas, 'confirmadas'),
      en_progreso: suma(filas, 'en_progreso'),
    };
    r.resueltas = r.completadas + r.canceladas;
    r.pendientes = r.total - r.resueltas;
    /* Fracción de 0 a 1, la misma unidad que publica la plataforma y que usa
       el resto de su API. La primera versión devolvía porcentaje entero y en
       la misma respuesta convivían 0,85 queriendo decir 85 % y 100 queriendo
       decir lo mismo: quien lo pinte acaba enseñando «8500 %». */
    r.cumplimiento = r.resueltas > 0 ? Math.round((r.completadas / r.resueltas) * 1e4) / 1e4 : null;
  }

  if (!r) {
    return {
      no_medible: 'El endpoint de trámites publica el total de citas pero todavía no su '
        + 'estado. La plataforma SÍ lo distingue —el campo es un enum de cinco valores—, '
        + 'así que lo que falta es desplegar la lectura, no un dato que no exista.',
      total: (carga.detalle || []).reduce((a, f) => a + Number(f.citas_periodo || 0), 0),
    };
  }

  if (r.pendientes === undefined) r.pendientes = Math.max(0, Number(r.total || 0) - Number(r.resueltas || 0));
  r.como_se_mide =
    'El cumplimiento se mide sobre las citas RESUELTAS (completadas + canceladas). '
    + 'Las programadas, confirmadas y en progreso no han fallado todavía y van aparte: '
    + 'contarlas abajo haría que un mes en curso saliera peor solo por tener citas por '
    + 'delante. Sin citas resueltas sale sin dato, no en cero. Y cuidado con la lectura '
    + 'fácil: un cumplimiento del 100 % con citas por delante no dice que se atendieran '
    + 'todas, dice que de las resueltas no se canceló ninguna.';
  return r;
}

/**
 * P99 · las etapas de los últimos meses, juntas.
 *
 * Una mediana de varios meses no se puede sacar de las medianas de cada mes, y
 * no se inventa: se publica la de cada mes. Lo que sí se combina bien es el
 * promedio, ponderado por las completadas, y el máximo.
 *
 * Devuelve null si solo llegó el mes del corte: entonces no hay ventana.
 */
export function etapasDeLaVentana(m) {
  const meses = Object.keys(m || {}).filter((k) => /^tr_tiempos(_\d+)?$/.test(k))
    .map((k) => m[k] && m[k].datos).filter((d) => d && d.periodo)
    .sort((a, b) => (a.periodo < b.periodo ? -1 : 1));
  if (meses.length < 2) return null;

  const porEtapa = new Map();
  for (const d of meses) {
    for (const e of d.detalle || []) {
      const n = Number(e.completadas || 0);
      if (!n) continue;
      const x = porEtapa.get(e.etapa_id) || { etapa_id: e.etapa_id, nombre: e.nombre,
        completadas: 0, suma_dias: 0, dias_max: 0, por_mes: [] };
      x.nombre = e.nombre;                       // el nombre más reciente
      x.completadas += n;
      x.suma_dias += n * Number(e.dias_promedio || 0);
      x.dias_max = Math.max(x.dias_max, Number(e.dias_max || 0));
      x.por_mes.push({ periodo: d.periodo, completadas: n, dias_mediana: e.dias_mediana ?? null });
      porEtapa.set(e.etapa_id, x);
    }
  }
  const etapas = [...porEtapa.values()].map(({ suma_dias, ...x }) => ({
    ...x, dias_promedio: Math.round((suma_dias / x.completadas) * 10) / 10,
  })).sort((a, b) => b.dias_promedio - a.dias_promedio);
  return {
    desde: meses[0].periodo, hasta: meses[meses.length - 1].periodo,
    meses_leidos: meses.length,
    etapas,
    sin_tiempo_transcurrido: etapas.filter((e) => e.dias_max === 0).length,
  };
}

/** Trámites: lo que pide el bloque C sobre ingenieros. */
export function armarTramites(m) {
  const carga = m.tr_carga && m.tr_carga.datos;
  const tiempos = m.tr_tiempos && m.tr_tiempos.datos;
  const retrabajo = m.tr_retrabajo && m.tr_retrabajo.datos;
  const duracion = m.tr_duracion && m.tr_duracion.datos;
  const indicadores = m.tr_indicadores && m.tr_indicadores.datos;
  if (!carga && !tiempos && !retrabajo && !duracion) return null;

  return {
    regla: (m.tr_carga || m.tr_tiempos || m.tr_retrabajo || m.tr_duracion).regla || null,
    generado_en: (m.tr_carga || m.tr_tiempos || m.tr_retrabajo || m.tr_duracion).generado_en || null,
    periodo: (carga || tiempos || retrabajo || duracion).periodo,
    ingenieros: carga ? {
      /* «Activos» afirmaba algo que el dato no sostiene: la plataforma dice
         que una cuenta EXISTE, no que esté habilitada. BPM lo marco el 26 de
         noviembre, y tenia razon. Se conserva el campo para no romper lo que
         ya lo lee, y al lado va «cuentas», que es lo que de verdad son, con
         la nota que explica la diferencia. */
      activos: carga.ingenieros_activos,
      cuentas: (carga.detalle || []).length || carga.ingenieros_activos,
      con_carga: carga.ingenieros_con_carga ?? null,
      sin_carga: carga.ingenieros_sin_carga ?? null,
      carga_mediana: carga.carga_mediana,
      criterio_sobrecarga: carga.criterio_sobrecarga,
      /* La versión anterior del endpoint devolvía una lista de nombres; la
         actual, objetos con el número de trámites. El tablero no puede
         asumir cuál está desplegada, así que normaliza las dos. */
      sobrecargados: (carga.sobrecargados || []).map((x) =>
        typeof x === 'string' ? { nombre: x, solicitudes_abiertas: null } : x),
      /* Nueve de catorce en cero mientras otros se saturan es un problema de
         reparto, no de volumen, y no se ve en ningún promedio. */
      reparto_desigual: carga.reparto_desigual ?? null,
      detalle: (carga.detalle || []).slice().sort(
        (a, b) => b.solicitudes_abiertas - a.solicitudes_abiertas),

      /* La carga cuenta solicitudes INVIMA y nada más, pero los ingenieros
         hacen dos trabajos: trámites y visitas en sitio. Mariana Lopez
         aparece en cero trámites con nueve citas en el periodo, y Luisa
         Garcia con 18 trámites y ninguna cita. Leer «0» como ocioso es
         falso, así que el tablero declara qué mide y cuántos de los que
         figuran sin carga sí tienen visitas. Quién cuenta como sobrecargado
         lo decide la Dirección, no nosotros. */
      que_mide_la_carga:
        'Solicitudes INVIMA abiertas. No incluye visitas en sitio ' +
        '—asesorías, auditorías, seguimientos, capacitaciones—, que la ' +
        'plataforma registra como citas y no como carga.',
      sin_carga_con_citas: (carga.detalle || [])
        .filter((f) => Number(f.solicitudes_abiertas || 0) === 0 &&
                       Number(f.citas_periodo || 0) > 0).length,
      citas_periodo_total: (carga.detalle || [])
        .reduce((a, f) => a + Number(f.citas_periodo || 0), 0),
      /* 7.13 · cuántas de esas citas se cumplieron. */
      citas: citasDelPeriodo(carga),

      /* Cuales de esas cuentas no parecen una persona. NO se excluyen: se
         marcan para que BPM decida, que es lo que pidio. Excluir a alguien
         del reparto de carga por su nombre seria decidir por la Direccion
         quien trabaja y quien no. */
      ...resumirCuentas(carga.detalle || []),

      /* N09 · tasa de exito, duracion por prioridad, documentos rechazados y
         reparto por seccion, tal como los calcula la plataforma. Van DENTRO de
         `ingenieros` a proposito: traen cifras por persona, y de este bloque
         Equipo solo recibe una lista cerrada de campos. */
      ...(indicadores ? { indicadores } : {}),
    } : null,
    etapas: tiempos ? {
      medidas: tiempos.etapas_medidas,
      cuello_de_botella: tiempos.cuello_de_botella,
      atascadas: tiempos.atascadas || tiempos.abiertas_por_encima_de_su_mediana || [],
      /* Un trámite sin ingeniero asignado y uno asignado que va lento no son
         el mismo problema: reparto contra ejecución. El endpoint ya los
         separa; el tablero los estaba volviendo a juntar al descartarlos. */
      sin_asignar: tiempos.sin_asignar || [],
      sin_asignar_total: tiempos.sin_asignar_total ?? null,
      dias_del_mas_viejo_sin_asignar: tiempos.dias_del_mas_viejo_sin_asignar ?? null,
      /* Hay etapas que se abren y se cierran el mismo día: su duración medida
         es cero, y un cero en un ranking de lentitud se lee como «rápida»
         cuando lo que dice es que no transcurrió tiempo entre las dos marcas.

         ESTOS CAMPOS SE LLAMABAN «no_registra» Y «registro_mixto», y ese
         nombre nos costó caro: lo leímos —y lo escribimos en un documento que
         fue a la Gerencia— como «la plataforma no guarda las fechas». Es
         falso. Las fechas están: al 8 de diciembre, 598 etapas completadas en
         producción y las 598 con fecha de inicio y de cierre. Lo que vale
         cero es el tiempo transcurrido, no el registro. Los nombres dicen
         ahora lo que miden y nada más.

         Dos casos. `duracion_cero`: mediana, promedio y máximo en cero, o sea
         que todas las de esa etapa se cerraron el mismo día que se abrieron.
         `mayoria_instantanea`: mediana en cero pero con máximos de meses, o
         sea que más de la mitad se cerraron al instante y unas pocas sí
         duraron; su mediana no significa «rápido». */
      detalle: (tiempos.detalle || []).map((e) => {
        const med = Number(e.dias_mediana || 0);
        const prom = Number(e.dias_promedio || 0);
        const max = Number(e.dias_max || 0);
        return {
          ...e,
          duracion_cero: med === 0 && prom === 0 && max === 0,
          mayoria_instantanea: med === 0 && max > 0,
        };
      }),
      /* Cuántas de las medidas sirven de verdad para hablar de tiempos. */
      etapas_con_duracion_cero: (tiempos.detalle || []).filter((e) =>
        Number(e.dias_mediana || 0) === 0 && Number(e.dias_promedio || 0) === 0 &&
        Number(e.dias_max || 0) === 0).length,
      etapas_con_duracion_real: (tiempos.detalle || []).filter((e) =>
        Number(e.dias_mediana || 0) > 0).length,
      /* P99 · las diez, y no solo las que se cerraron este mes. */
      ventana: etapasDeLaVentana(m),
    } : null,
    retrabajo: retrabajo ? {
      eliminadas: retrabajo.etapas_eliminadas,
      iniciadas: retrabajo.etapas_iniciadas,
      tasa: retrabajo.tasa,
      por_etapa: retrabajo.por_etapa || [],
      por_ingeniero: retrabajo.por_ingeniero || [],
      nota: retrabajo.nota,
    } : null,
    duracion: duracion ? {
      cerrados: duracion.cerrados_en_el_periodo,
      abiertos: duracion.abiertos_hoy,
      dias_mediana: duracion.dias_mediana,
      dias_p75: duracion.dias_p75,
      dias_p90: duracion.dias_p90,
      /* La Dirección decidió el 11 de noviembre que NO habrá meta en días
         para los trámites: son ocasionales y no se miden contra un plazo
         fijo. El indicador no se calcula y no entra en el corte. Se deja
         dicho aquí para que nadie lo vuelva a agregar por iniciativa propia.
         La meta de BPM es la meta mensual de ventas, que es otro indicador. */
    } : null,
  };
}

/**
 * Empresas detenidas, con el criterio de la plataforma pero solo sobre las
 * empresas reales. Las que nunca empezaron van primero: no arrancar es un
 * problema de puesta en marcha y dejar de hacerlo es de abandono.
 */
function derivarDetenidas(empresas, dil) {
  const hasta = (dil && dil.hasta) || null;
  const dias = (f) => {
    if (!f || !hasta) return null;
    const ms = Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${f}T00:00:00Z`);
    return ms < 0 ? 0 : Math.round(ms / 86400000);
  };
  return empresas
    .filter((e) => Number(e.esperados || 0) > 0)
    .map((e) => ({
      company_id: e.company_id,
      nombre: e.nombre,
      nit: e.nit,
      cumplimiento: e.cumplimiento,
      entregados: e.entregados,
      ultimo_diligenciamiento: e.ultimo_diligenciamiento ?? null,
      dias_sin_diligenciar: dias(e.ultimo_diligenciamiento),
      nunca_empezo: e.ultimo_diligenciamiento == null,
    }))
    .filter((e) => e.nunca_empezo || (e.dias_sin_diligenciar ?? 0) >= 7)
    .sort((a, b) => {
      if (a.nunca_empezo !== b.nunca_empezo) return a.nunca_empezo ? -1 : 1;
      return (b.dias_sin_diligenciar ?? 0) - (a.dias_sin_diligenciar ?? 0);
    });
}

/** Alimentia: uso diario por empresa, sin las de demostración. */
export function armarAlimentia(m) {
  const dil = m.al_diligenciamiento && m.al_diligenciamiento.datos;
  const caida = m.al_caida && m.al_caida.datos;
  if (!dil && !caida) return null;

  const real = (e) => !EMPRESAS_DEMO_ALIMENTIA.has(e.company_id);

  let empresas = [], esperados = 0, entregados = 0;
  if (dil) {
    empresas = (dil.detalle || []).filter(real);
    /* Los totales se recalculan sobre las empresas reales: los que trae el
       endpoint incluyen las de demostración e inflan el denominador. */
    esperados = empresas.reduce((a, e) => a + Number(e.esperados || 0), 0);
    entregados = empresas.reduce((a, e) => a + Number(e.entregados || 0), 0);
  }

  return {
    regla: (m.al_diligenciamiento || m.al_caida).regla || null,
    generado_en: (m.al_diligenciamiento || m.al_caida).generado_en || null,
    periodo: (dil || caida).periodo,
    dias_del_periodo: dil ? dil.dias_del_periodo : null,
    empresas: empresas.length,
    con_obligacion: empresas.filter((e) => e.esperados > 0).length,
    esperados,
    entregados,
    cumplimiento: esperados > 0 ? Math.round((entregados / esperados) * 10000) / 10000 : null,
    sin_un_solo_registro: empresas.filter((e) => e.esperados > 0 && e.entregados === 0).length,
    detalle: empresas.slice().sort((a, b) => (a.cumplimiento ?? 1) - (b.cumplimiento ?? 1)),
    cayendo: caida ? (caida.cayendo || []).filter(real) : [],

    /* Detenidas se deriva aquí, no se toma del endpoint, por la misma razón
       por la que se recalculan los totales: la plataforma no sabe cuáles de
       sus empresas son de demostración, así que su lista mezcla las tres de
       prueba con las reales. El criterio es el de la plataforma —nunca
       diligenció, o siete días o más sin hacerlo— aplicado solo a las reales.

       Además hoy la lista del endpoint llega vacía teniendo CÁRNICOS EL HATO
       en «nunca», que es justo el caso que la Dirección reportó. Derivarla
       aquí hace que el tablero muestre el dato correcto, y la discrepancia
       queda contada en detenidas_endpoint para que no se pierda de vista. */
    detenidas: derivarDetenidas(empresas, dil),
    detenidas_endpoint: caida ? (caida.detenidas || []).filter(real).length : null,
    nunca_han_diligenciado: empresas.filter((e) => e.ultimo_diligenciamiento == null).length,
    comparado_contra: caida ? caida.comparado_contra : null,
    /* La Dirección lo definió el 11 de noviembre de 2026: cuentan todos los
       días, domingos y festivos incluidos. Era una definición abierta
       heredada del endpoint y el tablero avisaba de que faltaba decidirla;
       ya está decidida, así que la advertencia se retira. Queda dicha la
       regla, que no es lo mismo: quien lea un cumplimiento bajo tiene que
       saber contra qué se mide, y una empresa que no opera a diario seguirá
       saliendo baja. Lo que cambia es que eso ya no es un dato pendiente,
       es el criterio acordado. */
    regla_dias: 'Cuentan todos los días, domingos y festivos incluidos. Definido por la '
      + 'Dirección de BPM el 11 de noviembre de 2026.',
    advertencia_definicion: null,
    demo_excluidas: EMPRESAS_DEMO_ALIMENTIA.size,
  };
}
