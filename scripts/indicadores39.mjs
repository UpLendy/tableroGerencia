/* ---------------------------------------------------------------------------
 * indicadores39.mjs — los 39 indicadores del punto 7.22, uno por uno.
 *
 * Por que existe. BPM pidio el 25 de octubre de 2026 los 39 indicadores de
 * Direccion «cada uno con su estado». El tablero guardaba en
 * data/indicadores-39.json solo CONTEOS por grupo —2 cubiertos, 3 dependen de
 * BPM— asi que ningun indicador podia mostrarse por su nombre. En su revision
 * del 22 de diciembre BPM conto 4 completos, 10 en parte y 25 que no aparecen,
 * y tenian razon: no aparecian porque el dato no los nombraba.
 *
 * Que hace. Para cada uno de los 39 devuelve una de dos cosas, nunca un
 * silencio:
 *   · la CIFRA, leida del corte en el momento, o
 *   · el MOTIVO por el que no se puede medir y QUIEN debe el dato.
 *
 * Lo segundo es la mitad del encargo y la que se suele olvidar: un indicador
 * sin cifra no es un hueco si dice por que no la tiene. Lo que no puede pasar
 * es que un indicador no este.
 *
 * Aqui NO se guarda ninguna cifra: se leen del corte en cada llamada. El
 * archivo de datos guarda solo los nombres, los grupos y los estados, que es
 * lo que cambia por decision de BPM y no por el paso del tiempo.
 * ------------------------------------------------------------------------- */

const n = (x) => (x === null || x === undefined || x === '' ? null : Number(x));
const ok = (v) => v !== null && v !== undefined && Number.isFinite(Number(v));

/* Los lectores, por clave. Cada uno recibe el corte y devuelve un texto con la
   cifra, o null si en ESTE corte no esta disponible (que no es lo mismo que no
   ser medible: eso lo dice el estado del indicador). */
export const LECTORES = {
  ventas_por_linea: (c) => {
    const L = c?.conciliacion?.lineas;
    if (!L || !Array.isArray(L.lineas) || !L.lineas.length) return null;
    return `${L.periodo}: ` + L.lineas.map((x) => `${x.linea} ${cop(x.valor)}`).join(' · ');
  },

  valor_promedio: (c) => {
    const m = ultimoMes(c);
    if (!m || !ok(m.ingreso) || !ok(m.cert) || !m.cert) return null;
    const medio = Math.round(m.ingreso / m.cert);
    const canal = m.canal && ok(m.canal.emp) && ok(m.canal.par)
      ? ` · canal empresa ${nf(m.canal.emp)} certificados, particular ${nf(m.canal.par)}`
      : '';
    return `${cop(medio)} por certificado en ${m.id}${canal}. `
      + 'DEFINICION del precio medio observado: el valor a precio de lista del mes dividido '
      + 'entre los certificados del mes. No es la tarifa pactada ni lo facturado en Siigo: es '
      + 'lo que resulta de los precios configurados en la plataforma, y se mueve con la mezcla '
      + 'de cursos. '
      + 'El precio medio por canal por separado necesita el valor de cada certificado, '
      + 'que la plataforma no guarda por registro.';
  },

  venc_60: (c) => {
    const v30 = c?.venc, v60 = c?.venc60;
    const partes = [];
    if (v30 && ok(v30.total)) partes.push(`a ${nf(v30.ventana_dias)} dias: ${nf(v30.total)} certificados`);
    if (v60 && ok(v60.total)) partes.push(`a ${nf(v60.ventana_dias ?? 60)} dias: ${nf(v60.total)} certificados`);
    const r = c?.recompra_cerrada || c?.recompra;
    if (r && ok(r.tasa)) partes.push(`renueva el ${pc(r.tasa)} (cohorte ${r.cohorte || 'cerrada'})`);
    return partes.length ? partes.join(' · ') : null;
  },

  cartera_edades: (c) => {
    const k = c?.cartera;
    if (!k || !k.por_antiguedad) return null;
    const t = k.por_antiguedad;
    return `${cop(k.total)} en ${nf(k.terceros)} clientes · `
      + Object.entries(t).filter(([, v]) => n(v)).map(([k2, v]) => `${k2} dias ${cop(v)}`).join(' · ')
      + '. Los DIAS PROMEDIO DE COBRO no: haria falta la fecha de pago de cada factura, '
      + 'y los recibos de Siigo solo dicen a que factura se aplico, no cuanto tardo.';
  },

  recaudo_semana: (c) => {
    const p = c?.cartera?.pagos_recibidos;
    if (!p) return null;
    /* Un fallo de la fuente NO es una cifra, pero tampoco es «no se puede
       medir»: es una averia de hoy, con su motivo. Se devuelve como falta
       para que no cuente como indicador visible. */
    if (p.no_medible) return { falta: `No se pudo leer en ESTE corte: ${String(p.no_medible).slice(0, 170)}` };
    const via = (ok(p.por_cuenta_1305) || ok(p.por_factura_aplicada))
      ? ` (${cop(p.por_cuenta_1305 || 0)} por cuenta contable, ${cop(p.por_factura_aplicada || 0)} aplicados a factura)`
      : '';
    return `${cop(p.total)} en ${nf(p.recibos)} recibos, ultimos ${nf(p.ventana?.dias)} dias${via}. `
      + 'LA META DE RECAUDO la fija BPM y no esta en el anexo del 28 de noviembre.';
  },

  pendiente_facturar: (c) => {
    const r = c?.conciliacion?.resumen;
    if (!r || !ok(r.sin_facturar)) return null;
    return `${nf(r.sin_facturar)} certificaciones sin facturar`
      + (ok(r.valor_sin_facturar) ? ` · ${cop(r.valor_sin_facturar)}` : '');
  },

  tramites_cencosud: (c) => {
    const t = c?.tramites;
    const d = t?.duracion;
    if (!d || (!ok(d.abiertos) && !ok(d.cerrados))) return null;
    const et = t.etapas;
    return `${nf(d.abiertos)} abiertos y ${nf(d.cerrados)} cerrados (periodo ${t.periodo})`
      + (ok(d.dias_mediana) ? ` · mediana ${nf(d.dias_mediana)} dias, p90 ${nf(d.dias_p90)}` : '')
      + (et && ok(et.sin_asignar_total) ? ` · ${nf(et.sin_asignar_total)} etapas sin asignar` : '')
      + '. Los VENCIDOS por tramite y el ACTA SEMANAL no: el estado de vencimiento por '
      + 'tramite no viene en lo que publica la plataforma de tramites.';
  },

  cert_dia_semana: (c) => {
    const m = ultimoMes(c);
    if (!m || !ok(m.cert)) return null;
    const dias = diasDe(m.id);
    return `${nf(m.cert)} certificados en ${m.id}, ${nf(Math.round(m.cert / dias))} al dia`
      + (m.canal ? ` · empresa ${nf(m.canal.emp)}, particular ${nf(m.canal.par)}` : '')
      + '. POR SEMANA no: la plataforma entrega el total del mes, no la fecha de cada certificado.';
  },

  empresas_actividad: (c) => {
    const i = c?.inactivas?.resumen;
    const m = ultimoMes(c);
    if (!i && !m) return null;
    const p = [];
    if (m && ok(m.activas)) p.push(`${nf(m.activas)} activas en ${m.id}`);
    if (i) p.push(`${nf(i.en_riesgo)} en riesgo, ${nf(i.inactivas)} inactivas, ${nf(i.criticas)} criticas`);
    return p.join(' · ') || null;
  },

  anio_contra_anio: (c) => {
    const a = c?.yoy?.acum;
    if (!a || !ok(a.a2026)) return null;
    const dif = n(a.a2026) - n(a.a2025);
    return `${a.lbl}: ${nf(a.a2026)} este anio contra ${nf(a.a2025)} el anterior `
      /* 2026-12-26 · esto estaba escrito como si fuera una concatenacion con
         comillas simples DENTRO de una plantilla, asi que el ' + ' salia
         impreso tal cual y la frase se cortaba. Lo vio BPM el 24 (N08, error
         2), no nosotros, y llevaba publicado desde el 22. */
      + `(${dif >= 0 ? '+' : ''}${nf(dif)}). Reemplaza al resumen tipo WAYTIC, `
      + 'que BPM retiro el 22 de diciembre porque ya no se usa.';
  },

  funciones_persona: (c) => {
    const t = c?.trello;
    if (!t || !Array.isArray(t.tableros) || !t.tableros.length) return null;
    const col = t.tableros.flatMap((x) => x.columnas || []);
    if (!col.length) return null;
    return `${nf(col.length)} columnas en ${nf(t.tableros.length)} tableros, con sus tarjetas vencidas. `
      + 'En estos tableros el responsable es la COLUMNA, no un miembro asignado, asi que el '
      + 'semaforo es por columna y no por persona.';
  },

  dos_vistas: () => 'Las dos vistas existen y se sirven por separado: Gerencia ve el dinero y Equipo no. '
    + 'scripts/vista.mjs quita de la vista de Equipo la cartera, el cruce, los pesos de los '
    + 'vencimientos y la deriva de dinero de los meses cerrados, y una prueba vigila que no se '
    + 'escape ninguna cifra en pesos.',

  calidad_dato: (c) => {
    const q = c?.calidadResumen;
    if (!q || !ok(q.puntaje)) return null;
    return `${nf(q.puntaje)} de 100 (estado ${q.estado}). Mide la plataforma de formacion, `
      + 'no las hojas de BPM.';
  },
};

/* ------------------------------------------------------------------ ayudas */
const nf = (x) => (x === null || x === undefined ? 'sin dato' : Number(x).toLocaleString('es-CO'));
const cop = (x) => (x === null || x === undefined ? 'sin dato'
  : '$' + Math.round(Number(x)).toLocaleString('es-CO'));
const pc = (x) => Number(x).toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' %';
const diasDe = (id) => new Date(Date.UTC(+String(id).slice(0, 4), +String(id).slice(5, 7), 0)).getUTCDate();
const ultimoMes = (c) => (Array.isArray(c?.meses) && c.meses.length ? c.meses[c.meses.length - 1] : null);

/**
 * Los 39, cada uno con su cifra o con su motivo.
 *
 * @param corte  el corte ya armado
 * @param lista  data/indicadores-39.json
 */
export function evaluar39(corte, lista) {
  const items = (lista && Array.isArray(lista.lista)) ? lista.lista : [];
  if (!items.length) return { no_medible: 'data/indicadores-39.json no trae la lista de los 39.' };

  const filas = items.map((x) => {
    const lector = LECTORES[x.clave];
    let r = null;
    if (lector) {
      try { r = lector(corte); } catch { r = null; }
    }
    if (typeof r === 'string' && r) return { ...x, estado_hoy: 'se_ve', cifra: r };
    /* Sin cifra, el indicador NO desaparece: dice por que, y distingue una
       averia de hoy de un dato que no existe o que debe BPM. */
    if (r && r.falta) return { ...x, estado_hoy: 'sin_cifra', falta: r.falta, averia_de_hoy: true };
    /* P57 · El motivo dice POR QUE no se puede medir, no QUIEN lo debe. BPM
       pidió quitar los textos que les atribuían los datos que faltan, y
       tenían razón: una atribución solo dice de quién es la culpa, mientras
       un motivo dice qué hay que cambiar para que el indicador exista. El
       campo se llamaba `quien_debe_el_dato` y ahora es
       `por_que_no_se_puede_medir`, que es lo que de verdad guarda. */
    const falta = x.por_que_no_se_puede_medir || x.quien_debe_el_dato
      || (lector
        ? 'El tablero sabe calcularlo, pero este corte no trae la fuente que necesita.'
        : 'Sin lector en el tablero todavia.');
    return { ...x, estado_hoy: 'sin_cifra', falta };
  });

  const se_ven = filas.filter((f) => f.estado_hoy === 'se_ve').length;
  return {
    regla: 'indicadores-39-v1',
    total: filas.length,
    se_ven,
    sin_cifra: filas.length - se_ven,
    por_grupo: [...new Set(filas.map((f) => f.grupo))].map((g) => ({
      grupo: g,
      total: filas.filter((f) => f.grupo === g).length,
      se_ven: filas.filter((f) => f.grupo === g && f.estado_hoy === 'se_ve').length,
    })),
    indicadores: filas,
    nota: 'Los 39 estan TODOS en esta lista. Los que no traen cifra dicen por que y quien debe el '
      + 'dato; ninguno se omite. «se_ve» significa que el tablero publica hoy una cifra, no que '
      + 'el indicador este completo segun el pliego.',
  };
}
