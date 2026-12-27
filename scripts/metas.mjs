/* ---------------------------------------------------------------------------
 * metas.mjs — cada indicador contra la meta que aprobó BPM el 28 de noviembre.
 *
 * Las metas están en data/anexos-bpm.json tal como las entregó BPM. Aquí vive
 * cómo se LEE cada indicador del corte y dónde están sus cortes de verde,
 * amarillo y rojo.
 *
 * Por qué los umbrales se escriben aquí y no se leen del anexo: en el anexo son
 * texto («≥ 63 por día / 55–62 / < 55»), y sacar números de una frase es frágil
 * de una forma peligrosa —un guion distinto y el semáforo cambia de color sin
 * que nadie se entere—. Van en código, y la prueba comprueba que cada meta de
 * este archivo sigue existiendo en el anexo con el mismo texto de semáforo. Si
 * BPM cambia una, la prueba falla y alguien la mira.
 *
 * TRES DEFINICIONES SON DE BPM Y NO LAS OBVIAS. Se dejan escritas porque ya se
 * leyeron mal una vez:
 *   · La carga de trámites por ingeniero se mide por el MÁXIMO, no por la
 *     mediana. Con la mediana (3) el indicador salía verde mientras un
 *     ingeniero tenía 16 trámites abiertos, que es exactamente lo que la meta
 *     vigila. BPM lo escribió así: «Máximo 16 (un ingeniero)».
 *   · «Cartera vencida» es todo lo de más de 30 días, no solo lo de más de 90.
 *   · La reposición se mide con el mes CERRADO, no con el mes en curso
 *     proyectado. El índice de salud proyecta; esta meta no.
 *
 * LO QUE NO SE PUEDE MEDIR SE DICE. Varias metas aprobadas necesitan datos que
 * hoy no existen. Salen con su motivo en vez de desaparecer: una meta que no
 * aparece se da por cumplida, y no lo está.
 * ------------------------------------------------------------------------- */

import { mesCerrado } from './mes-cerrado.mjs';

export const REGLA = 'metas-v1';

const n = (x) => (Number.isFinite(Number(x)) ? Number(x) : null);
/* Las notas las lee una persona en Colombia: coma para los decimales y punto
   para los miles. Si se dejan como las escribe JavaScript, el mismo renglón
   acaba diciendo «7,33 %» en una columna y «7.33 %» en la de al lado. */
const num = (x, dec = 0) => (n(x) === null ? '—'
  : Number(x).toLocaleString('es-CO', { minimumFractionDigits: dec, maximumFractionDigits: dec }));
const plural = (c, uno, varios) => `${num(c)} ${c === 1 ? uno : varios}`;
const div = (a, b) => (n(a) !== null && n(b) ? n(a) / n(b) : null);
const pct = (a, b) => { const r = div(a, b); return r === null ? null : r * 100; };

/** Los días que tiene un mes 'AAAA-MM'. */
export function diasDelMes(id) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(id || ''));
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate();
}

/** El último mes cerrado del corte, que es el que miden casi todas las metas. */
const cerrado = (c) => mesCerrado(c);

/** Un componente del índice de salud, por nombre. Las claves son n/v/d. */
const comp = (c, re) => {
  const f = ((c.salud || {}).comp || []).find((x) => re.test(String(x.n || '')));
  return f ? n(f.v) : null;
};

/** La mediana de una lista de números. */
export function mediana(xs) {
  const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const i = Math.floor(v.length / 2);
  return v.length % 2 ? v[i] : (v[i - 1] + v[i]) / 2;
};

/** El mes típico de facturación, para los indicadores que se miden contra él. */
export function mesTipico(cartera, meses = 6) {
  const porMes = (cartera || {}).facturado_por_mes || {};
  const ids = Object.keys(porMes).sort().reverse().slice(1, 1 + meses); // el actual va a medias
  return mediana(ids.map((k) => n(porMes[k].facturado)));
}

export const METAS = [
  { clave: 'ventas_mes',
    indicador: 'Ventas del mes = facturas en Siigo',
    meta: '$75.000.000 al mes',
    /* La etiqueta se recalcula con la meta del mes: dejarla fija haria que la
       pantalla dijera 75 millones mientras el semaforo mide contra 80. */
    metaTexto: (c) => '$' + Number((c.meta_ventas && c.meta_ventas.ventas) || 75000000)
      .toLocaleString('es-CO') + ' al mes'
      + (c.meta_ventas && c.meta_ventas.origen === 'fijada'
          ? ' · la fijo ' + (c.meta_ventas.por || 'la Direccion') : ''),
    semaforo_bpm: '≥ 100 % del ritmo esperado / 90–99 % / < 90 %',
    mejor: 'alto', verde: 100, amarillo: 90, unidad: '% de la meta',
    nota: 'Incluye todo lo que BPM factura, no solo certificaciones. Se mide sobre el último mes cerrado.',
    leer: (c) => {
      const mes = cerrado(c);
      const f = ((c.cartera || {}).facturado_por_mes || {})[mes && mes.id];
      /* P62.3 · la meta sale de data/metas.json, que la fija la Direccion por
         mes. Los 75 millones solo se usan si no hay archivo todavia, y en ese
         caso metaDelMes() ya lo declara en el corte. */
      const objetivo = (c.meta_ventas && Number(c.meta_ventas.ventas)) || 75000000;
      return f ? pct(f.facturado, objetivo) : null;
    } },

  { clave: 'certificaciones_dia',
    indicador: 'Certificaciones de la plataforma de formación',
    meta: '1.900 al mes', semaforo_bpm: '≥ 63 por día / 55–62 / < 55',
    mejor: 'alto', verde: 63, amarillo: 55, unidad: 'por día',
    leer: (c) => {
      const mes = cerrado(c);
      return mes ? div(mes.cert, diasDelMes(mes.id)) : null;
    } },

  { clave: 'reposicion',
    indicador: 'Reposición (certificaciones del mes / vencimientos de 30 días)',
    meta: '≥ 1,0', semaforo_bpm: '≥ 1,0 / 0,8–0,99 / < 0,8',
    mejor: 'alto', verde: 1.0, amarillo: 0.8, unidad: '',
    nota: 'Con el mes cerrado. El índice de salud usa el mes en curso proyectado, por eso da otro número.',
    leer: (c) => {
      const mes = cerrado(c);
      return mes ? div(mes.cert, (c.venc || {}).total) : null;
    } },

  { clave: 'renovacion',
    indicador: 'Tasa de renovación (cohorte cerrada)',
    meta: '25 %', semaforo_bpm: '≥ 25 % / 15–24 % / < 15 %',
    mejor: 'alto', verde: 25, amarillo: 15, unidad: '%',
    leer: (c) => {
      const r = c.recompra_cerrada;
      return r ? n(r.tasa_recompra) * 100 : null;
    },
    anotar: (c) => {
      const r = (c.recompra_cerrada || {}).en_revision;
      if (!r) return null;
      return `Cohorte de ${(c.recompra_cerrada || {}).periodo}. La cifra está entre `
        + `${num(r.desde * 100, 2)} % y ${num(r.hasta * 100, 2)} %: ${r.motivo}`;
    } },

  { clave: 'cartera_vencida',
    indicador: 'Cartera vencida / facturación del mes',
    meta: '≤ 20 %', semaforo_bpm: '≤ 20 % / 21–30 % / > 30 %',
    mejor: 'bajo', verde: 20, amarillo: 30, unidad: '%',
    nota: 'Aproximado: el tablero mide la antigüedad desde la fecha de la factura, no desde su vencimiento. '
        + 'Vencida es todo lo de más de 30 días. El denominador es el mes típico de los últimos seis cerrados.',
    leer: (c) => {
      const a = (c.cartera || {}).por_antiguedad;
      if (!a) return null;
      const vencida = n(a['31 a 60']) + n(a['61 a 90']) + n(a['mas de 90']);
      return pct(vencida, mesTipico(c.cartera));
    } },

  { clave: 'mas_90',
    indicador: 'Cartera de más de 90 días / cartera total',
    meta: '≤ 10 %', semaforo_bpm: '≤ 10 % / 11–20 % / > 20 %',
    mejor: 'bajo', verde: 10, amarillo: 20, unidad: '%',
    leer: (c) => pct(((c.cartera || {}).por_antiguedad || {})['mas de 90'], (c.cartera || {}).total) },

  { clave: 'concentracion_cartera',
    indicador: 'Concentración de la cartera en un cliente',
    meta: '≤ 30 %', semaforo_bpm: '≤ 30 % / 31–40 % / > 40 %',
    mejor: 'bajo', verde: 30, amarillo: 40, unidad: '%',
    leer: (c) => {
      const may = ((c.cartera || {}).detalle || [])[0];
      return may ? pct(may.saldo, (c.cartera || {}).total) : null;
    },
    anotar: (c) => {
      const may = ((c.cartera || {}).detalle || [])[0];
      return may ? `El cliente es ${may.nombre}.` : null;
    } },

  { clave: 'concentracion_ventas',
    indicador: 'Concentración de ventas del canal empresa en un cliente',
    meta: '≤ 25 %', semaforo_bpm: '≤ 25 % / 26–35 % / > 35 %',
    mejor: 'bajo', verde: 25, amarillo: 35, unidad: '%',
    nota: 'En certificaciones del canal empresa, no en pesos: el tablero no tiene el valor pagado por empresa.',
    leer: (c) => {
      const mes = cerrado(c);
      if (!mes || !((mes.canal || {}).emp)) return null;
      const tope = Math.max(0, ...(c.empresas || []).map((e) => n((e.meses || {})[mes.id]) || 0));
      return tope ? pct(tope, mes.canal.emp) : null;
    } },

  { clave: 'sin_facturar',
    indicador: 'Certificaciones sin facturar del mes cerrado',
    meta: '0 al día 10 del mes siguiente', semaforo_bpm: '0 / 1–20 / > 20',
    mejor: 'bajo', verde: 0, amarillo: 20, unidad: 'certificaciones',
    leer: (c) => n(((c.conciliacion || {}).resumen || {}).sin_facturar) },

  { clave: 'calidad_dato',
    indicador: 'Calidad del dato',
    meta: '≥ 90', semaforo_bpm: '≥ 90 / 75–89 / < 75',
    mejor: 'alto', verde: 90, amarillo: 75, unidad: 'de 100',
    nota: 'Es el puntaje que produce la plataforma. El tablero no lo recalcula.',
    leer: (c) => comp(c, /calidad/i) },

  { clave: 'salud',
    indicador: 'Índice de salud del tablero',
    meta: '≥ 80', semaforo_bpm: '≥ 80 / 65–79 / < 65',
    mejor: 'alto', verde: 80, amarillo: 65, unidad: 'de 100',
    leer: (c) => n((c.salud || {}).total) },

  { clave: 'alimentia',
    indicador: 'Alimentia: diligenciamiento diario (todos los días cuentan)',
    meta: '≥ 80 %', semaforo_bpm: '≥ 80 % / 50–79 % / < 50 %; alerta si una empresa lleva 3 días sin registro',
    mejor: 'alto', verde: 80, amarillo: 50, unidad: '%',
    leer: (c) => (c.alimentia ? n(c.alimentia.cumplimiento) * 100 : null),
    anotar: (c) => {
      const a = c.alimentia;
      if (!a) return null;
      return `${plural(a.entregados, 'registro', 'registros')} de ${num(a.esperados)} esperados `
        + `en ${plural(a.dias_del_periodo, 'día', 'días')}`
        + (a.sin_un_solo_registro
          ? `. ${plural(a.sin_un_solo_registro, 'empresa no tiene', 'empresas no tienen')} un solo registro.`
          : '.');
    } },

  { clave: 'carga_ingeniero',
    indicador: 'Carga de trámites INVIMA por ingeniero',
    meta: '≤ 10 abiertos', semaforo_bpm: '≤ 7 / 8–9 / ≥ 10',
    mejor: 'bajo', verde: 7, amarillo: 9, unidad: 'abiertos (el máximo)',
    nota: 'Se mide por el ingeniero más cargado, no por la mediana: la meta vigila al que se queda atascado.',
    leer: (c) => {
      const d = ((c.tramites || {}).ingenieros || {}).detalle || [];
      if (!d.length) return null;
      return Math.max(...d.map((x) => n(x.solicitudes_abiertas) || 0));
    },
    anotar: (c) => {
      const d = (((c.tramites || {}).ingenieros || {}).detalle || [])
        .slice().sort((a, b) => (n(b.solicitudes_abiertas) || 0) - (n(a.solicitudes_abiertas) || 0))[0];
      const i = (c.tramites || {}).ingenieros || {};
      return d
        ? `El más cargado es ${d.nombre}, con ${plural(d.solicitudes_abiertas, 'trámite abierto', 'trámites abiertos')}. `
          + `La mediana de quienes tienen carga es ${num(i.carga_mediana)}.`
        : null;
    } },

  { clave: 'cencosud_permanencia',
    indicador: 'Cencosud: permanencia de 360 minutos',
    meta: '100 % medidas · ≥ 95 % cumplen', semaforo_bpm: '≥ 95 % / 85–94 % / < 85 %',
    mejor: 'alto', verde: 95, amarillo: 85, unidad: '% de las medidas',
    leer: (c) => {
      const t = totalCencosud(c);
      return t ? pct(t.cumplen, t.medidas) : null;
    },
    /* La meta pide dos cosas. Si no está medido el 100 %, no puede estar en
       verde por mucho que cumplan las medidas: lo no medido no se sabe. */
    ajustar: (c, color) => {
      const t = totalCencosud(c);
      if (!t || !t.sin_umbral) return color;
      return color === 'verde' ? 'amarillo' : color;
    },
    anotar: (c) => {
      const t = totalCencosud(c);
      if (!t) return null;
      if (!t.sin_umbral) return 'Las 100 % de las certificaciones están medidas.';
      return `${num(t.sin_umbral)} de ${num(t.cert)} certificaciones no se pueden medir todavía: `
        + 'BPM no ha fijado los minutos de permanencia del programa de OTC. '
        + 'La meta pide el 100 % medidas, así que el indicador no puede estar en verde hasta que llegue ese dato.';
    } },

  { clave: 'empresas_activas',
    indicador: 'Empresas activas con certificaciones en el mes',
    meta: '≥ 60', semaforo_bpm: '≥ 60 / 50–59 / < 50',
    mejor: 'alto', verde: 60, amarillo: 50, unidad: 'empresas',
    leer: (c) => n((cerrado(c) || {}).activas) },

  { clave: 'empresas_nuevas',
    indicador: 'Empresas nuevas en el mes',
    meta: '≥ 4', semaforo_bpm: '≥ 4 / 2–3 / < 2',
    mejor: 'alto', verde: 4, amarillo: 2, unidad: 'empresas',
    nota: 'Nueva es la que certifica por primera vez en toda la serie. BPM pidió revisar la definición.',
    leer: (c) => n((cerrado(c) || {}).nuevas) },

  { clave: 'trello_vencidas',
    indicador: 'Tareas de Trello vencidas hace más de 7 días',
    meta: '0', semaforo_bpm: '0 / 1–10 / > 10',
    mejor: 'bajo', verde: 0, amarillo: 10, unidad: 'tarjetas',
    /* > 7 y no >= 7: «mas de 7 dias» es como BPM aprobo el indicador el 28 de
       noviembre, y el anexo manda. La ALERTA de alertas.mjs dispara a los 7 o
       mas, que es otro criterio a proposito, y por eso puede dar una tarjeta
       mas. Cada una dice en su frase cual usa; no son la misma cifra. */
    leer: (c) => (c.trello ? ((c.trello.vencidas || []).filter((x) => n(x.dias) > 7)).length : null) },
];

function totalCencosud(c) {
  const cc = c.cencosud;
  if (!cc || !cc.por_mes) return null;
  let medidas = 0, cumplen = 0, sin_umbral = 0, cert = 0;
  for (const m of (cc.total || {}).meses || []) {
    const x = cc.por_mes[m]; if (!x) continue;
    medidas += n(x.permanencia_medida) || 0;
    cumplen += n(x.cumplen_permanencia) || 0;
    sin_umbral += n(x.permanencia_sin_umbral) || 0;
    cert += n(x.certificaciones) || 0;
  }
  return medidas || sin_umbral ? { medidas, cumplen, sin_umbral, cert } : null;
}

/* Metas aprobadas que solo generan alerta, sin semáforo: BPM no les puso número. */
export const SOLO_ALERTA = [
  { indicador: 'Trámites INVIMA', regla: 'Sin meta en días. Solo alerta de trámites detenidos o por vencer.' },
  { indicador: 'Empresas inactivas', regla: 'Sin meta. Alerta a los 30, 60 y 90 días sin comprar.' },
  { indicador: 'Mora por cliente',
    regla: 'Sin meta en pesos. Alerta a los 45 días de mora. El bloqueo a los 60 días con un clic '
         + '—y la lista de las seis grandes que quedan exentas— es una función aparte, todavía sin cotizar.' },
];

/* ---------------------------------------------------------------------------
 * Medidos, pero sin meta aprobada.
 *
 * El punto 5.37: el tablero seguia diciendo «falta un dato de la Gerencia» de
 * las ventas por linea. BPM entrego el mapa de servicio a linea el 28 de
 * noviembre, lineas.mjs lo aplica desde entonces y el reparto SALE: en
 * 2026-11 reparte $103,5 M de los $112,9 M facturados, sin un peso sin
 * clasificar. Decirle a la Gerencia que falta un dato que ya entrego es la
 * manera mas rapida de que deje de creerle al tablero.
 *
 * Lo que de verdad falta es otra cosa, y el anexo lo dice: la META. «Por
 * definir con el primer trimestre de datos» y «cuanto aporta cada linea a los
 * $75 M». Sin meta no hay semaforo, pero la CIFRA existe y se publica.
 *
 * Por eso esto es una tercera categoria y no un caso de NO_MEDIBLES: alli el
 * tablero no sabe el numero; aqui lo sabe y lo que no hay es contra que
 * compararlo. Mezclarlas escondia una cifra que ya estaba lista.
 * ------------------------------------------------------------------------- */
export const MEDIDOS_SIN_META = [
  {
    clave: 'ventas_por_linea',
    indicador: 'Ventas por línea de negocio (facturas de Siigo)',
    meta: 'Por definir con el primer trimestre de datos',
    falta: 'La meta por línea: cuánto de los $75 M debe aportar cada una. El dato del reparto '
         + 'ya está; lo que no hay es contra qué compararlo, así que no lleva semáforo.',
    leer: (c) => {
      const L = (c && c.conciliacion && c.conciliacion.lineas) || null;
      if (!L || !Array.isArray(L.lineas) || !L.lineas.length) return null;
      return {
        periodo: L.periodo || null,
        regla: L.regla || null,
        lineas: L.lineas.map((x) => ({
          linea: x.linea,
          valor: Number(x.valor) || 0,
          bruto: x.bruto === undefined ? null : Number(x.bruto) || 0,
          notas_credito: x.notas_credito === undefined ? null : Number(x.notas_credito) || 0,
        })),
        total_facturado: Number(L.total) || 0,
        repartido: Number(L.repartido) || 0,
        sin_clasificar: Number((L.sin_clasificar || {}).valor) || 0,
        sin_nombre_del_servicio: Number((L.sin_nombre_del_servicio || {}).valor) || 0,
      };
    },
  },
];

/* Metas aprobadas que hoy no se pueden medir, con el motivo. */
export const NO_MEDIBLES = [
  { indicador: 'Margen bruto por línea',
    por_que: 'Hace falta el costo directo por línea.' },
  { indicador: 'Utilidad neta del mes / ventas del mes',
    por_que: 'Requiere el estado de resultados, que no está conectado.' },
  { indicador: 'Rentabilidad por cliente',
    por_que: 'Requiere una regla de asignación de costos que solo la Dirección puede fijar.' },
  { indicador: 'Leads sin gestión y conversión por canal',
    /* Esto decía que el formulario no entrega los leads a ningún sistema de
       BPM, y hay que matizarlo: la plataforma de formación SÍ captura el
       origen —cada registro puede traer su UTM y hay pantalla que lo lista—,
       y el tablero ya lo publica. Lo que no existe es el estado del lead:
       quién lo llamó y qué pasó. Sin eso se puede decir de dónde llegan,
       pero no cuántos se quedaron sin gestionar ni cuántos convirtieron. */
    por_que: 'El origen SÍ se captura: la plataforma de formación guarda el UTM de cada '
           + 'registro y el tablero publica el reparto por fuente y por campaña. Lo que falta '
           + 'para medir ESTE indicador es el estado de cada lead —si alguien lo gestionó y '
           + 'en qué acabó—, que hoy no vive en ninguna plataforma sino en tarjetas de Trello '
           + 'escritas a mano. Y la cobertura del origen es baja, así que el reparto describe '
           + 'una minoría de los registros.' },
  { indicador: 'Producción de ingenieros (servicios agendados)',
    /* Esto decía que la plataforma no distingue agendado de cumplido, y era
       falso: el estado de una cita es un enum de cinco valores y el endpoint
       ya lo leía, pero publicaba solo el total. El tablero ya sabe leerlo; lo
       que falta es desplegar la plataforma de trámites. Se deja declarado con
       el motivo exacto en vez de borrarlo, que es la regla de esta sección. */
    por_que: 'La plataforma SÍ distingue agendado de cumplido —el estado de una cita es '
           + 'un enum de cinco valores—, pero el endpoint publica solo el total. El cálculo '
           + 'ya está escrito en el tablero y en la plataforma: falta desplegarla.' },
  { indicador: 'Recompra de empresas (compraron hace 12 meses y volvieron a comprar)',
    por_que: 'El corte publica el detalle por empresa de los últimos tres meses, no de los últimos doce. '
           + 'La serie larga por empresa existe en la plataforma: hay que publicarla en el corte, y es un cambio del tablero, no un dato que falte de BPM.' },
  { indicador: 'Valor de la recompra en juego',
    por_que: 'Lo que está en juego SÍ se publica, valorado con la tarifa pactada de cada empresa: está en '
           + 'los vencimientos. Es un piso, porque los particulares y las empresas sin tarifa no se valoran. '
           + 'Lo que falta es lo recuperado: el porcentaje recuperado no se puede medir hasta que cierre la ventana de 120 días.' },
];

/** El color de un valor contra su meta. */
export function semaforo(meta, valor) {
  /* Ojo con la cadena vacía: Number('') es 0 y Number.isFinite(0) es true, de
     modo que un valor en blanco se colaba como un cero de verdad y pintaba el
     semáforo. Es la misma trampa que dejaba una tarifa en blanco valorada en
     cero pesos. Un cero solo cuenta si viene escrito. */
  if (valor === null || valor === undefined) return 'sin dato';
  if (typeof valor === 'string' && valor.trim() === '') return 'sin dato';
  if (!Number.isFinite(Number(valor))) return 'sin dato';
  const v = Number(valor);
  if (meta.mejor === 'alto') return v >= meta.verde ? 'verde' : (v >= meta.amarillo ? 'amarillo' : 'rojo');
  return v <= meta.verde ? 'verde' : (v <= meta.amarillo ? 'amarillo' : 'rojo');
}

/** Todas las metas evaluadas contra un corte. */
export function evaluar(corte) {
  const c = corte || {};
  const filas = METAS.map((m) => {
    let valor = null;
    try { valor = m.leer(c); } catch { valor = null; }
    let color = semaforo(m, valor);
    if (m.ajustar) { try { color = m.ajustar(c, color); } catch { /* el color se queda */ } }
    let nota = m.nota || null;
    if (m.anotar) {
      let extra = null;
      try { extra = m.anotar(c); } catch { extra = null; }
      if (extra) nota = nota ? `${nota} ${extra}` : extra;
    }
    return {
      clave: m.clave, indicador: m.indicador,
      valor: valor === null ? null : Number(Number(valor).toFixed(2)),
      unidad: m.unidad, meta: (m.metaTexto ? m.metaTexto(c) : m.meta), semaforo_bpm: m.semaforo_bpm,
      mejor: m.mejor, semaforo: color, nota,
    };
  });
  const cuenta = (x) => filas.filter((f) => f.semaforo === x).length;
  return {
    regla: REGLA,
    fuente: 'Metas y semáforos aprobados por BPM el 28 de noviembre de 2026',
    filas,
    bajo_la_meta: filas.filter((f) => f.semaforo === 'rojo' || f.semaforo === 'amarillo'),
    resumen: {
      con_semaforo: METAS.length,
      medidas: filas.filter((f) => f.semaforo !== 'sin dato').length,
      verde: cuenta('verde'), amarillo: cuenta('amarillo'), rojo: cuenta('rojo'),
      sin_dato: cuenta('sin dato'),
      solo_alerta: SOLO_ALERTA.length,
      no_medibles: NO_MEDIBLES.length,
      medidos_sin_meta: MEDIDOS_SIN_META.length,
    },
    solo_alerta: SOLO_ALERTA,
    no_medibles: NO_MEDIBLES,
    /* Se evaluan igual que las metas, solo que sin semaforo: la cifra existe,
       la meta no. Si el reparto todavia no sale, `valor` queda en null y se
       dice; lo que no se hace es volver a culpar a la Gerencia por el dato. */
    medidos_sin_meta: MEDIDOS_SIN_META.map((m) => {
      let valor = null;
      try { valor = m.leer(c); } catch { valor = null; }
      return { clave: m.clave, indicador: m.indicador,
        meta: (m.metaTexto ? m.metaTexto(c) : m.meta), falta: m.falta, valor };
    }),
  };
}

/* ---------------------------------------------------------------------------
 * 7.22 · Los 39 indicadores, cada uno con su estado.
 *
 * Los siete grupos y sus recuentos son los de la revision interna de BPM del
 * 25 de octubre, tal como los recoge la cotizacion. No se recalculan ni se
 * reinterpretan: se copian. Lo unico que anade el tablero es cuantos de cada
 * grupo esta midiendo hoy de verdad, cruzando contra la seccion de metas.
 *
 * Por que importa que los recuentos vengan de la cotizacion y no de aqui: si
 * el tablero se inventara su propia clasificacion, cualquier conversacion
 * sobre cobertura acabaria discutiendo la clasificacion en vez del avance.
 * ------------------------------------------------------------------------- */

export function cobertura39(lista39, evaluacion) {
  const d = lista39;
  if (!d || !Array.isArray(d.grupos)) {
    return { no_medible: 'Falta data/indicadores-39.json.' };
  }

  const filas = (evaluacion && evaluacion.filas) || [];
  const conColor = filas.filter((f) => f.semaforo !== 'sin dato');
  const sumar = (c) => d.grupos.reduce((a, g) => a + (Number(g[c]) || 0), 0);

  return {
    origen: d.origen,
    grupos: d.grupos.map((g) => ({
      grupo: g.grupo, total: g.total,
      cubierto: g.cubierto, ya_existe_en_bpm: g.ya_existe,
      depende_de_bpm: g.depende_de_bpm, sin_fuente: g.sin_fuente,
    })),
    segun_la_cotizacion: {
      indicadores: sumar('total'),
      cubierto: sumar('cubierto'),
      ya_existe_en_bpm: sumar('ya_existe'),
      depende_de_bpm: sumar('depende_de_bpm'),
      sin_fuente_hoy: sumar('sin_fuente'),
    },
    el_tablero_publica_hoy: {
      con_numero_y_semaforo: conColor.length,
      solo_alerta: ((evaluacion || {}).solo_alerta || []).length,
      declarados_no_medibles: ((evaluacion || {}).no_medibles || []).length,
    },
    /* Lo que NO se puede afirmar, y conviene que esté escrito donde se lee la
       cifra: la cotización resume los 39 por grupo pero no los nombra uno por
       uno, de modo que no se puede decir cuál de los 39 es cada indicador del
       tablero. Repartirlos a ojo producía recuentos imposibles —siete
       indicadores medidos en un grupo de cinco— y eso es señal de que la
       correspondencia era inventada, no de que faltara afinarla. */
    correspondencia_uno_a_uno: {
      disponible: false,
      por_que_no: 'La cotización resume los 39 indicadores por grupo pero no los enumera. '
        + 'Para decir cuál de los 39 es cada indicador del tablero hace falta la lista '
        + 'nombrada de la revisión interna del 25 de octubre, que BPM no ha compartido.',
    },
    sin_fuente_nombrados: d.sin_fuente_nombrados || [],
    el_39: d.el_39 || null,
    nota: d.nota || null,
  };
}
