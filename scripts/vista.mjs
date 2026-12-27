/* ---------------------------------------------------------------------------
 * vista.mjs — qué ve cada quien.
 *
 * El bloque D de COT-2026-TABLERO-01 pide separar las vistas: «Gerencia con
 * dinero y cifras individuales, Equipo solo con semáforos», y su criterio de
 * aceptación es que «la vista de Equipo no exponga ninguna cifra de dinero ni
 * porcentaje individual».
 *
 * Eso no se cumple ocultando en pantalla. Si el corte completo llega al
 * navegador y el CSS tapa las cifras, cualquiera abre el inspector y las lee:
 * sería maquillaje, no separación. Aquí el corte se despoja ANTES de salir del
 * servidor, de modo que a la vista de Equipo la cifra no le llega.
 *
 * Qué se quita, y por qué cada cosa:
 *
 *   dinero              cualquier valor en pesos, en cualquier bloque.
 *   cifras individuales lo que se puede atribuir a una persona con nombre:
 *                       la carga de cada ingeniero, quién está sobrecargado,
 *                       su avance y su mediana de cierre, el retrabajo por
 *                       ingeniero. El equipo sí puede ver que hay reparto
 *                       desigual; no quién es el señalado.
 *
 * Qué se conserva: todo lo que es semáforo o volumen. Certificaciones,
 * personas, empresas activas, cumplimiento, calidad del dato, índice de salud,
 * cuellos de botella por etapa y conteos de vencimientos. El equipo tiene que
 * poder trabajar con esto.
 *
 * Una advertencia que no hay que perder de vista: mientras el tablero sea
 * público y no tenga autenticación, esto separa lo que cada vista RECIBE, no
 * quién puede pedir cada vista. Cualquiera que conozca la dirección puede
 * pedir la de Gerencia. Para que sea un control de acceso de verdad hace falta
 * autenticación, y así está dicho en el README.
 * ------------------------------------------------------------------------- */

export const VISTAS = ['gerencia', 'equipo'];

export const esVista = (v) => VISTAS.includes(String(v || '').toLowerCase().trim());

/** Campos en pesos, por bloque. Si se agrega uno nuevo, va aquí. */
const DINERO_MES = ['ingreso', 'ingresoBPM'];

/** Quita las claves indicadas de un objeto, si existe. */
const sin = (obj, claves) => {
  if (!obj || typeof obj !== 'object') return obj;
  const r = { ...obj };
  for (const k of claves) delete r[k];
  return r;
};

/**
 * Devuelve una copia del corte sin dinero ni cifras atribuibles a una persona.
 * No muta el original: el mismo proceso sirve las dos vistas.
 */
/* Las metas que son de dinero. Van por clave y no por el nombre del indicador,
   porque el nombre lo escribe BPM en el anexo y puede cambiar de un mes a otro;
   la clave la fija el tablero. */
const METAS_DE_DINERO = new Set([
  'ventas_mes', 'cartera_vencida', 'mas_90', 'concentracion_cartera',
]);

/* ---------------------------------------------------------------------------
 * QUÉ BLOQUES RECIBE EQUIPO: LOS DE ESTA LISTA, Y NINGUNO MÁS.
 *
 * Hasta el 27 de diciembre de 2026 era al revés: se mandaba todo menos lo que
 * alguien se hubiera acordado de borrar. Se borraban cartera, cruce y Trello, y
 * después se fueron colgando del corte la mora, los bloqueables, las ventas del
 * día, la recompra, las tarifas... con los mismos clientes y los mismos pesos.
 * Nadie los añadió a la lista de borrar y Equipo los recibió durante semanas.
 *
 * Ahora un bloque que nadie haya clasificado NO viaja, y además hace caer
 * pruebas/vista-equipo.mjs, para que clasificarlo sea una decisión y no un
 * olvido. Al añadir un bloque al corte, va en una de las dos listas.
 * ------------------------------------------------------------------------- */
export const BLOQUES_DE_EQUIPO = new Set([
  /* el corte y sus cifras de volumen */
  'corte', 'generado_en', 'origen', 'regla', 'fuente', 'periodo', 'sin_respuesta', 'tiempos_ms',
  'meses', 'empresas', 'serie', 'serie_realineada', 'yoy', 'universo', 'salud', 'cursos',
  'atribucion', 'calidad', 'calidadResumen', 'alertas',
  /* vencimientos y renovación, en certificados y tasas */
  'venc', 'venc60', 'mes_11', 'recompra', 'recompra_cerrada', 'cabecera', 'inactivas',
  /* meses cerrados */
  'meses_cerrados', 'meses_cerrados_registrados', 'cohortes_cerradas_registradas',
  'deriva_meses_cerrados', 'meses_cerrados_que_cambiaron', 'deriva_historia',
  /* las otras plataformas, y cómo se mide */
  'tramites', 'alimentia', 'cencosud', 'canal_de_aviso', 'procedencia',
  'metas', 'indicadores_39',
  'vista', 'vista_nota',
]);

/** Los que son de Gerencia, con su motivo. */
export const SOLO_GERENCIA = {
  precioMedioObservado: 'precio',
  cartera: 'lo que debe cada cliente',
  cartera_listas: 'lo que debe cada cliente',
  cartera_flujo: 'mora que entra y se recupera',
  mora_45: 'lo que debe cada cliente',
  bloqueables_60: 'lo que debe cada cliente',
  conciliacion: 'lo facturado a cada empresa',
  sin_facturar_desde: 'valor de la última factura',
  espera_orden_compra: 'valor del servicio sin facturar',
  ventas_diarias: 'ventas por cliente',
  ventas_por_canal: 'ventas del mes',
  participacion_por_linea: 'ventas por línea',
  recompra_en_juego: 'tarifa pactada de cada empresa',
  tarifas_tramites: 'tarifas del contrato de Cencosud',
  meta_ventas: 'meta de ventas',
  metas_por_mes: 'meta de ventas',
  indicadores_39_detalle: 'cifras de ventas y de cartera',
  campos_que_bpm_pide: 'cifras de cartera y de costos',
  trello: 'carga de cada persona',
  prioridades: 'las redacta una persona y pueden nombrar pesos',
  narrativa: 'la redacta una persona y puede nombrar pesos',
};

/** El NIT identifica a un tercero y solo sirve para cruzar con Siigo. */
const quitarNit = (nodo) => {
  if (Array.isArray(nodo)) { nodo.forEach(quitarNit); return; }
  if (!nodo || typeof nodo !== 'object') return;
  for (const k of Object.keys(nodo)) {
    if (/^nits?(_|$)/.test(k)) delete nodo[k]; else quitarNit(nodo[k]);
  }
};

export function despojarParaEquipo(corte) {
  if (!corte || typeof corte !== 'object') return corte;
  const c = structuredClone(corte);

  c.vista = 'equipo';
  c.vista_nota =
    'Vista de Equipo: sin cifras de dinero ni datos por persona. ' +
    'El corte se despoja en el servidor, de modo que esas cifras no llegan a esta página.';

  /* ---------------------------------------------------------------- meses
     El desglose por curso lleva el precio de cada uno: es dinero, aunque esté
     anidado. Se conserva el reparto de certificaciones por curso, que al
     equipo le sirve y no dice cuánto vale nada. Lo encontró el detector de
     fugas en vez de una revisión a ojo, que es para lo que está. */
  c.meses = (c.meses || []).map((m) => {
    const r = sin(m, DINERO_MES);
    if (Array.isArray(r.porCurso)) {
      r.porCurso = r.porCurso.map((x) => sin(x, ['precio']));
    }
    return r;
  });

  /* ------------------------------------------------------------ precio */
  delete c.precioMedioObservado;

  /* --------------------------------------------------------------- NIT
     El documento de cada empresa solo existe en el corte para cruzar contra
     Siigo, y ese cruce es de gerencia. Al equipo no le aporta nada y es un
     identificador de un tercero, asi que no viaja. */
  if (Array.isArray(c.empresas)) {
    c.empresas = c.empresas.map((e) => { const r = { ...e }; delete r.nit; delete r.nits; return r; });
  }

  /* ------------------------------------------------------------ cartera
     Entera. Cuánto debe cada cliente y desde cuándo es lo más sensible que
     va a tener el tablero: no es solo dinero, es dinero de un tercero con
     nombre propio. No se despoja por campos, se quita el bloque. */
  delete c.cartera;

  /* ------------------------------------------------------------ Trello
     Las columnas de Trello llevan nombre de persona —Ana, Sebas, Tomás— y
     lo que cuentan es cuánto trabajo tiene cada quien y qué lleva tarde.
     Es exactamente lo que de trámites se decidió que no viajara al Equipo:
     el reparto desigual es un hecho del equipo, pero quién carga con qué es
     de Gerencia. Se va el bloque entero, por la misma razón. */
  delete c.trello;

  /* ------------------------------------------------------------- cruce
     El cruce dice, empresa por empresa, cuánto se le facturó y cuánto
     queda por cobrarle. Es lo mismo que la cartera con otra forma, así
     que se va entero por la misma razón. */
  delete c.conciliacion;

  /* --------------------------------------------- deriva de meses cerrados
     La deriva en certificaciones o personas es volumen y se queda: al equipo
     le sirve saber que un mes informado se movió. La de dinero, no. */
  for (const k of ['deriva_meses_cerrados', 'meses_cerrados_que_cambiaron']) {
    if (c[k] && Array.isArray(c[k].cambios)) {
      c[k] = { ...c[k], cambios: c[k].cambios.filter((x) => x.campo !== 'ingreso') };
      if (!c[k].cambios.length) delete c[k];
    }
  }

  /* ------------------------------------------------------- vencimientos
     El conteo se queda —el equipo tiene que saber cuántos vencen— y se va
     todo lo que lo convierte en pesos. */
  if (c.venc) c.venc = sin(c.venc, ['valor', 'recompra_potencial']);

  /* ------------------------------------------------------------ recompra
     Las tasas son del conjunto, no de una persona, así que se quedan. Lo que
     se va es el dinero que no volvió. */
  for (const k of ['recompra', 'recompra_cerrada']) {
    if (c[k]) c[k] = sin(c[k], ['valor_no_renovado', 'recompra_potencial']);
  }

  /* -------------------------------------------------------------- cursos
     El catálogo se queda sin el precio de cada curso. El equipo puede ver qué
     se está certificando; cuánto vale es de Gerencia. */
  if (c.cursos && Array.isArray(c.cursos.cursos)) {
    c.cursos.cursos = c.cursos.cursos.map((x) => sin(x, ['precio', 'alerta_sin_precio']));
    c.cursos = sin(c.cursos, ['cursos_con_certificaciones_sin_precio']);
  }

  /* ------------------------------------------------------------ trámites
     Aquí está lo delicado. El reparto desigual es un hecho del equipo y se
     queda; quién carga con qué, no. Se conservan los conteos agregados y los
     tiempos por etapa, que es de lo que el equipo tiene que poder hablar. */
  if (c.tramites) {
    if (c.tramites.ingenieros) {
      const i = c.tramites.ingenieros;
      c.tramites.ingenieros = {
        activos: i.activos,
        con_carga: i.con_carga,
        sin_carga: i.sin_carga,
        carga_mediana: i.carga_mediana,
        reparto_desigual: i.reparto_desigual,
        criterio_sobrecarga: i.criterio_sobrecarga,
        que_mide_la_carga: i.que_mide_la_carga,
        sin_carga_con_citas: i.sin_carga_con_citas,
        citas_periodo_total: i.citas_periodo_total,
        /* El cumplimiento de visitas es del equipo entero, no de una persona:
           no nombra a nadie y no lleva pesos, así que el Equipo también lo ve.
           Lo que se le quita es el detalle por ingeniero, como todo lo demás. */
        citas: i.citas,
        /* Cuántos superan el criterio sí; quiénes son, no. */
        sobrecargados_total: (i.sobrecargados || []).length,
      };
    }
    if (c.tramites.retrabajo) {
      c.tramites.retrabajo = sin(c.tramites.retrabajo, ['por_ingeniero']);
    }
    if (c.tramites.duracion) {
      c.tramites.duracion = sin(c.tramites.duracion, ['valor', 'ingreso']);
    }
  }

  /* ----------------------------------------------------------- Alimentia
     El cumplimiento por empresa no es una cifra individual: una empresa no es
     una persona, y el equipo necesita ver qué cliente dejó de diligenciar.
     No hay dinero en este bloque. Se queda como está. */

  /* -------------------------------------------------------------- alertas
     Una alerta que nombra pesos o señala a una persona es de Gerencia. Se
     filtran aquí y no en pantalla, por lo mismo que todo lo demás. */
  if (Array.isArray(c.alertas)) {
    c.alertas = c.alertas.filter((a) => a.para !== 'gerencia');
  }

  /* ---------------------------------------------------------------- metas
     La tabla de semáforos se queda, porque al equipo le sirve saber qué
     indicador va mal, pero cuatro metas son de dinero y una de ellas lleva la
     cifra escrita en el propio texto («$75.000.000 al mes»), así que no basta
     con quitar el valor: se quita la fila entera. El resumen se recalcula
     después de quitarlas; si no, los colores no suman las filas y la pantalla
     dice «de 17» cuando muestra 13. */
  if (c.metas && Array.isArray(c.metas.filas)) {
    c.metas.filas = c.metas.filas.filter((f) => !METAS_DE_DINERO.has(f.clave));
    c.metas.bajo_la_meta = c.metas.filas.filter((f) => f.semaforo === 'rojo' || f.semaforo === 'amarillo');
    const cuenta = (x) => c.metas.filas.filter((f) => f.semaforo === x).length;
    c.metas.resumen = {
      ...c.metas.resumen,
      con_semaforo: c.metas.filas.length,
      medidas: c.metas.filas.filter((f) => f.semaforo !== 'sin dato').length,
      verde: cuenta('verde'), amarillo: cuenta('amarillo'), rojo: cuenta('rojo'),
      sin_dato: cuenta('sin dato'),
    };
    /* Y de lo que no se puede medir, las razones financieras tampoco viajan:
       explican cuánto falta por repartir de la meta de ventas. */
    if (Array.isArray(c.metas.no_medibles)) {
      c.metas.no_medibles = c.metas.no_medibles
        .filter((x) => !/margen|utilidad|rentabilidad|valor|por l[íi]nea/i.test(x.indicador || ''));
      c.metas.resumen.no_medibles = c.metas.no_medibles.length;
    }
    /* Los medidos sin meta son, hoy, las ventas por linea: pesos de Gerencia.
       Al Equipo no le llega ni la cifra ni el nombre del indicador. Si manana
       entra aqui uno que no sea de dinero, se filtra por el mismo criterio y
       ese si pasa. */
    if (Array.isArray(c.metas.medidos_sin_meta)) {
      c.metas.medidos_sin_meta = c.metas.medidos_sin_meta
        .filter((x) => !/ventas|margen|utilidad|rentabilidad|ingreso|por l[íi]nea/i.test(x.indicador || ''));
      c.metas.resumen.medidos_sin_meta = c.metas.medidos_sin_meta.length;
    }
    c.metas.nota_vista = 'Faltan las metas de dinero, que son de Gerencia.';
  }

  /* ---------------------------------------------------------- prioridades
     Las redacta una persona y pueden nombrar cifras de dinero. Hasta que haya
     una versión para equipo, no se envían. */
  delete c.prioridades;
  delete c.narrativa;

  /* --------------------------------------------------------- procedencia
     Las reglas de conteo son de volumen y la pantalla las explica al pie. De
     dónde sale el dinero, con su valor de hoy, es de Gerencia. */
  if (c.procedencia) c.procedencia = sin(c.procedencia, ['de_donde_sale_el_dinero']);

  /* ----------------------------------------------------------- inactivas
     El motivo del retiro lo escribe BPM a mano y trae NIT dentro del texto. */
  if (c.inactivas && Array.isArray(c.inactivas.fuera_por_retiro)) {
    c.inactivas.fuera_por_retiro = c.inactivas.fuera_por_retiro.map((x) => sin(x, ['motivo']));
  }

  /* Y al final, lo que de verdad cierra la puerta: solo pasa lo clasificado. */
  for (const k of Object.keys(c)) if (!BLOQUES_DE_EQUIPO.has(k)) delete c[k];
  quitarNit(c);

  return c;
}

/**
 * Recorre el corte y devuelve lo que no debería estar en la vista de Equipo.
 * Es la misma pregunta que hace el criterio de aceptación, y por eso el
 * validador y las pruebas la usan en vez de confiar en la lista de arriba:
 * si mañana aparece un campo nuevo con pesos, esto lo encuentra.
 */
export function fugasDeEquipo(corte) {
  const fugas = [];
  /* El 27 de diciembre de 2026 este detector no veia la mora ni las listas de
     cartera: el dinero iba en «saldo», «vencido», «tarifa» y «cobro», y solo
     buscaba «valor» e «ingreso». «cop» y «ventas» van como palabra suelta: por
     trozos, «copias» y «ventana» sonarian a dinero. */
  const TROZO = /(ingreso|precio|valor|recompra_potencial|facturad|pesos|saldo|tarifa|cobr[oa]|vencido|deuda|monto|costo|margen|a_favor|por_defecto|meta_del_mes)/i;
  const PALABRA = /(^|_)(cop|ventas?|neta|bruta|debe)(_|$)/i;
  const SOSPECHOSO = { test: (k) => TROZO.test(k) || PALABRA.test(k) };
  const PERMITIDO = /^(valor(es)?_(esperado|contado)|precioMedio_nota)$/;

  /* La tabla de metas guarda en «valor» lo que mida cada indicador, casi nunca
     pesos. Se perdona solo si la fila dice su unidad, no es de dinero y no es
     una de las metas de Gerencia; sin unidad, solo si la cifra es pequena. */
  const metaSinDinero = (o) => typeof o.clave === 'string' && typeof o.unidad === 'string'
    && 'semaforo' in o && !METAS_DE_DINERO.has(o.clave) && !/peso|\$|cop/i.test(o.unidad)
    && (o.unidad !== '' || Math.abs(Number(o.valor) || 0) < 1000);

  const mirar = (nodo, ruta) => {
    if (nodo === null || nodo === undefined) return;
    if (Array.isArray(nodo)) {
      nodo.forEach((x, i) => mirar(x, `${ruta}[${i}]`));
      return;
    }
    if (typeof nodo === 'object') {
      for (const [k, v] of Object.entries(nodo)) {
        if (k === 'valor' && metaSinDinero(nodo)) continue;
        if (/^nits?(_|$)/.test(k) && v) {
          fugas.push({ ruta: ruta ? `${ruta}.${k}` : k, motivo: 'documento de un tercero' });
          continue;
        }
        mirar(v, ruta ? `${ruta}.${k}` : k);
      }
      return;
    }
    const clave = ruta.split('.').pop().replace(/\[\d+\]$/, '');
    if (typeof nodo === 'number' && SOSPECHOSO.test(clave) && !PERMITIDO.test(clave)) {
      fugas.push({ ruta, valor: nodo, motivo: 'campo con aspecto de dinero' });
    }
    if (typeof nodo === 'string' && /\$\s?\d/.test(nodo)) {
      fugas.push({ ruta, valor: nodo.slice(0, 80), motivo: 'texto con una cifra en pesos' });
    }
    if (typeof nodo === 'string' && /\bNIT\s*:?\s*\d{6,}/i.test(nodo)) {
      fugas.push({ ruta, motivo: 'texto con el NIT de un tercero' });
    }
  };

  mirar(corte, '');

  /* Una alerta marcada para gerencia no puede quedar en la vista de equipo. */
  for (const [i, a] of (corte?.alertas || []).entries()) {
    if (a && a.para === 'gerencia')
      fugas.push({ ruta: `alertas[${i}]`, motivo: `alerta de gerencia: ${a.titulo}` });
  }

  /* Personas con nombre y una cifra al lado. */
  const ing = corte?.tramites?.ingenieros;
  if (ing) {
    if (Array.isArray(ing.detalle) && ing.detalle.length)
      fugas.push({ ruta: 'tramites.ingenieros.detalle', motivo: 'carga por persona con nombre' });
    if (Array.isArray(ing.sobrecargados) && ing.sobrecargados.length)
      fugas.push({ ruta: 'tramites.ingenieros.sobrecargados', motivo: 'señala a personas por nombre' });
  }
  if (Array.isArray(corte?.tramites?.retrabajo?.por_ingeniero) &&
      corte.tramites.retrabajo.por_ingeniero.length)
    fugas.push({ ruta: 'tramites.retrabajo.por_ingeniero', motivo: 'retrabajo atribuido a personas' });

  return fugas;
}
