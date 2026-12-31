/* ---------------------------------------------------------------------------
 * alertas.mjs — qué tiene que llegarle a alguien sin que abra el tablero.
 *
 * Bloque D de COT-2026-TABLERO-01: «motor de alertas sobre umbrales y
 * patrones». Un tablero que hay que acordarse de abrir no avisa de nada; lo
 * que cambia la operación es que la alerta salga a buscar a la persona.
 *
 * Cada alerta trae:
 *
 *   id          estable entre cortes. Es lo que permite que el envío a Trello
 *               no cree una tarjeta nueva cada noche por el mismo problema.
 *   severidad   'critica' | 'atencion' | 'aviso'.
 *   para        'gerencia' si menciona dinero o señala a una persona; 'todos'
 *               si es operativa. Con las vistas separadas, una alerta que
 *               nombra pesos no puede llegarle al equipo.
 *   accion      qué hacer. Una alerta sin acción es ruido con formato.
 *
 * Los umbrales van declarados y en un solo sitio: discutirlos con la Dirección
 * es parte del trabajo, y para eso tienen que poder leerse sin abrir el código.
 * ------------------------------------------------------------------------- */

import { evaluar as evaluarMetas, cobertura39 } from './metas.mjs';
import { metaDelMes, resumenDeMetas } from './metas-mes.mjs';
import { evaluar39 } from './indicadores39.mjs';
import { clasificar, alertasDeInactivas } from './inactivas.mjs';
import { participacionPorLinea } from './lineas.mjs';

/** P58 · la meta de ventas del mes que aprobó BPM el 28 de noviembre de 2026. */
export const META_VENTAS_MES = 75000000;
import { cabecera, listasDeCartera, flujoDeCartera, moraA45, bloqueables, recompraEnJuego,
         ventasPorCanal, mesOnce, sinFacturarDesdeHace, ventasDiarias,
         terceroEnCartera, empresasConMismoNit, ocultarDocumento } from './vistas-derivadas.mjs';
import { procedencia } from './procedencia.mjs';
import { tarifasDeTramites, notaDeTarifasDeTramites } from './anexos.mjs';
/* Las tolerancias de cada fuente las fija el vigilante y se leen de ahi, no
   se vuelven a escribir aqui. Habia dos varas para lo mismo: la pantalla y el
   vigilante daban Cencosud por grave a las 60 horas y esta alerta a las 54, de
   modo que durante seis horas el tablero decia una cosa y el correo otra. */
import { FUENTES } from './vigilar.mjs';

/** Las horas de aviso y de grave de una fuente del vigilante. */
export const toleranciaDe = (clave) => {
  const f = FUENTES.find((x) => x.clave === clave);
  return { aviso: f ? f.aviso : 30, grave: f ? f.grave : 54 };
};

/**
 * Una fuente que se lee de archivo y lleva demasiado sin refrescarse.
 *
 * Existe porque faltaba justo donde mas se notaba: Trello llevo tres dias
 * sin leerse —del 4 al 7 de diciembre— y de las tres cosas que miran lo
 * mismo, la pantalla lo pintaba en rojo, el vigilante hacia fallar el Action
 * y las alertas no decian nada. O sea que la Direccion, que pregunta por las
 * alertas y no por la pantalla, leia las 118 tarjetas vencidas del jueves
 * como si fueran las de hoy.
 *
 * La cartera y el cruce NO pasan por aqui: tienen su propia alerta, que
 * ademas distingue el caso de que la cartera corra y el corte no.
 */
/**
 * El vigilante no pudo avisar.
 *
 * El aviso de que una fuente se detuvo va por Trello, y Trello es una de las
 * fuentes vigiladas: comparten la clave de aplicacion. Del 4 al 7 de diciembre
 * de 2026 esa clave estaba mal guardada, la lectura de Trello se cayo y el
 * aviso de que se habia caido tampoco pudo publicarse. El vigilante enmudecio
 * justo cuando hacia falta.
 *
 * Esta alerta es el canal que no comparte credencial con nada: sale en la
 * pantalla y en la herramienta `alertas` del conector, que es por donde la
 * Gerencia pregunta. Si el aviso de Trello falla, este llega igual.
 */
export function alertaDeVigilanteMudo(vig) {
  if (!vig || !vig.aviso || vig.aviso.enviado) return null;
  const caidas = vig.caidas || [];
  if (!caidas.length) return null;                 // no habia nada que avisar

  /* Un ensayo no es un silencio. */
  if (vig.aviso.por_que === 'solo-mirar') return null;

  /* NO HAY CANAL frente a EL CANAL FALLO. La primera no es una averia: es que
     nadie configuro por donde avisar, y gritarlo como fallo critico cada noche
     entrena a la Gerencia a ignorar la alerta. Se dice lo que es, con la
     severidad que le toca, y se nombra la consecuencia real: el aviso vive solo
     en esta pantalla. */
  if (vig.aviso.por_que === 'sin-canal') {
    return {
      id: `vigilante-sin-canal-${String(vig.revisado_en || '').slice(0, 10)}`,
      severidad: 'atencion',
      para: 'gerencia',
      titulo: 'Hay fuentes detenidas y no hay canal automatico para avisar',
      detalle: `Detenidas: ${caidas.join(', ')}. No es una averia del aviso: no hay canal `
        + 'automatico configurado' + (vig.aviso.falta ? ` (falta ${vig.aviso.falta.join(', ')})` : '')
        + '. La consecuencia practica es que este aviso vive solo aqui y en la herramienta '
        + '`alertas` del conector: nadie recibe nada fuera del tablero.',
      accion: 'Decidir si BPM quiere canal automatico. Si lo quiere, configurar los secretos '
        + 'en GitHub; si no, esta pantalla es el canal y conviene mirarla a diario.',
      seccion: 'trello',
    };
  }

  return {
    id: `vigilante-mudo-${String(vig.revisado_en || '').slice(0, 10)}`,
    severidad: 'critica',
    para: 'gerencia',
    titulo: 'El vigilante detecto fuentes detenidas y el aviso FALLO',
    detalle: `Detenidas: ${caidas.join(', ')}. El canal esta configurado y aun asi el aviso no `
      + `salio: ${vig.aviso.motivo || 'sin motivo registrado'}. `
      + (vig.aviso.canal === 'github'
        ? 'El aviso se manda por GitHub. '
        : 'El aviso automatico va por Trello y Trello es una de las fuentes vigiladas, asi que '
          + 'un problema con esa credencial deja mudo al vigilante. ')
      + 'Esta alerta es el canal de respaldo.',
    accion: vig.aviso.canal === 'github'
      ? 'Abrir la ultima corrida del flujo «Vigilante» en Actions: ahi esta por que no salio.'
      : 'Revisar los secretos TRELLO_CLAVE_LECTURA, TRELLO_TOKEN_ESCRITURA y '
        + 'TRELLO_LISTA_AVISOS en GitHub, y el ultimo flujo «vigilante» en Actions.',
    seccion: 'trello',
  };
}

export function alertaDeFuenteDetenida(clave, nombre, datos, ahora = Date.now(), extra = {}) {
  if (!datos || !datos.generado_en) return null;
  const t = Date.parse(datos.generado_en);
  if (!Number.isFinite(t)) return null;
  const horas = (ahora - t) / 36e5;
  const { aviso, grave } = toleranciaDe(clave);
  if (horas < aviso) return null;
  const dias = Math.floor(horas / 24);
  const cuanto = dias >= 1 ? `${nf(dias)} dia${dias === 1 ? '' : 's'}` : `${nf(Math.floor(horas))} horas`;
  return {
    id: `fuente-detenida-${clave}-${String(datos.generado_en).slice(0, 10)}`,
    severidad: horas >= grave ? 'critica' : 'atencion',
    para: 'gerencia',
    titulo: `${nombre} lleva ${cuanto} sin refrescarse`,
    detalle: `Lo ultimo que se leyo es del ${String(datos.generado_en).slice(0, 10)}. ` +
      'Las cifras de esta seccion son de entonces y no de hoy, y el resto del tablero ' +
      'no esta afectado: cada fuente corre por su cuenta.' +
      (horas >= grave ? ' Han fallado al menos dos lecturas seguidas.' : ''),
    cifra: Math.round(horas),
    ...extra,
  };
}


export const UMBRALES = {
  saludCritica: 50,
  saludAtencion: 70,
  calidadCritica: 60,
  calidadAtencion: 80,
  concentracionAlta: 30,          // % del canal empresa en un solo cliente
  cumplimientoBajo: 50,           // % de diligenciamiento de Alimentia
  diasSinAsignar: 30,             // trámite abierto sin ingeniero
  caidaEmpresa: 50,               // % de caída contra el mes anterior
  minimoParaCaida: 20,            // no se avisa por una empresa de 3 certificados
  vencimientosSemana: 300,        // concentración en una sola semana
  ritmoCaida: 10,                 // % de caída del ritmo diario
  carteraVencida: 25,             // % del total por cobrar con más de 90 días
  carteraVencidaGrave: 40,
  /* El porcentaje de la cartera se diluye solo: el 24 de noviembre los mismos
     $28,6 M vencidos pasaron del 36,5 % al 24,4 % porque se le facturaron $37 M
     nuevos a Mall Plaza, y la alerta se callo sin que la deuda mejorara en un
     peso. Hace falta una vara que no dependa de cuanto se facture despues: lo
     vencido medido contra lo que BPM factura en un mes tipico. */
  carteraVencidaMes: 25,          // % de la facturación de un mes típico
  carteraVencidaMesGrave: 50,
  /* Un pago de alguien que ya iba tarde cambia a quien hay que llamar hoy;
     uno de un cliente al dia solo es caja. El corte esta en el primer tramo
     de antiguedad de la cartera, para no inventar una vara nueva. */
  pagoVeniaEnMoraDias: 31,
  carteraConcentracion: 30,       // % de lo que se debe, en un solo cliente
  carteraConcentracionGrave: 45,
  certSinFacturar: 30,            // certificaciones del mes cerrado sin factura
  certSinFacturarGrave: 150,
  /* P46 · A las empresas se les factura a mes vencido, así que el mes cerrado
     se factura durante el siguiente. Pasado el día 10 de ese mes siguiente ya
     no es cadencia: es facturación que no se hizo. BPM pidió que el tablero lo
     dijera solo en vez de que haya que ir a mirarlo. */
  diaLimiteMesVencido: 10,
  empresasSinNit: 5,              // empresas que el cruce no puede resolver
  /* La lectura de Siigo corre una vez al día. Treinta horas es una corrida
     perdida contando el margen de que se retrase; cincuenta y cuatro son
     dos, y entonces ya no es un tropiezo sino que algo está roto. */
  datoViejoHoras: 30,
  datoMuyViejoHoras: 54,
  /* Una tarjeta un día tarde no es noticia; el ruido mata la alerta. Se avisa
     a partir de una semana de atraso, y pasa a crítica a las tres. */
  trelloVencidaDias: 7,
  trelloVencidaDiasGrave: 21,
  trelloColumnaParadaDias: 14,
  /* Avisar ANTES. El compromiso del 5.44 no es informar del incumplimiento
     sino evitarlo, y para eso la alerta tiene que salir mientras todavía
     queda margen. Tres días es el margen con el que BPM pidió que se avise;
     lo que vence hoy o mañana sube de severidad porque ya no hay semana
     para reorganizar nada. */
  trelloPorVencerDias: 3,
  trelloPorVencerYaDias: 1,
};

const nf = (n) => Number(n).toLocaleString('es-CO');
const cop = (n) => '$' + Number(Math.round(n)).toLocaleString('es-CO');
const pc = (n) =>
  Number(n).toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' %';

/** Días del mes de un periodo YYYY-MM. */
const diasDe = (id) => new Date(Date.UTC(+id.slice(0, 4), +id.slice(5, 7), 0)).getUTCDate();

/**
 * EL CONTEXTO DE LA CAIDA DE RITMO.
 *
 * El 30 de diciembre de 2026 la alerta decia «va 30,0 % por debajo de
 * noviembre» y nada mas. Era cierto y asustaba solo: noviembre habia sido el mes
 * mas alto de la serie, diciembre iba por encima del año anterior y tres
 * empresas explicaban mas de la mitad. BPM lee la alerta suelta, por el
 * conector, asi que el contexto tiene que ir DENTRO.
 *
 * Todo sale del corte. Lo que falte no se dice, y lo que sea malo tambien se
 * dice: esto explica la caida, no la disculpa.
 */
export function contextoDelRitmo(c, mes, prev, dia) {
  const dias = diasDe(mes.id), diasPrev = diasDe(prev.id);
  const conAnio = (id, lbl) => `${lbl} de ${id.slice(0, 4)}`;
  const salida = { anual: null, frases: [] };

  /* 1 · contra el mismo mes del año pasado. Si ya paso el total de aquel mes
     entero, se dice asi, que no necesita proyeccion ni explicacion. Si no, por
     ritmo diario: comparar totales a mitad de mes daria una caida falsa. */
  const antes = Number(c.yoy && c.yoy.mes && c.yoy.mes.a2025);
  if (antes > 0) {
    const id = `${Number(mes.id.slice(0, 4)) - 1}${mes.id.slice(4)}`;
    const nombre = conAnio(id, mes.corto);
    if (mes.cert > antes) {
      salida.anual = (mes.cert / antes - 1) * 100;
      salida.frases.push(`Ya supera en ${pc(salida.anual)} a todo ${nombre}: ${nf(mes.cert)} contra ${nf(antes)}.`);
    } else {
      salida.anual = ((mes.cert / dia) / (antes / diasDe(id)) - 1) * 100;
      salida.frases.push(`Contra ${nombre}, por ritmo diario, va ${pc(Math.abs(salida.anual))} por `
        + `${salida.anual >= 0 ? 'encima' : 'debajo'}.`);
    }
    salida.contra = nombre;
  }

  /* 2 · contra que mes se esta comparando. */
  const serie = (c.serie || []).filter((x) => x.periodo < prev.id);
  if (serie.length >= 11 && serie.every((x) => Number(x.certificados) < Number(prev.cert))) {
    salida.frases.push(`${prev.corto[0].toUpperCase()}${prev.corto.slice(1)} fue el mes más alto `
      + `desde ${serie.map((x) => x.periodo).sort()[0]}, que es hasta donde llega la serie.`);
  }

  /* 3 · quien explica la diferencia. Las dos cifras a la misma fecha: lo que
     cada una llevaria hoy al ritmo del mes anterior, menos lo que lleva. */
  const aHoy = (v) => (Number(v) || 0) * dia / diasPrev;
  const falta = Math.round(aHoy(prev.cert) - mes.cert);
  const tres = (c.empresas || []).map((e) => {
    const p = Number((e.meses || {})[prev.id]) || 0, h = Number((e.meses || {})[mes.id]) || 0;
    return { nombre: String(e.nombre || '').trim(), p, h, d: aHoy(p) - h };
  }).filter((x) => x.d >= 1).sort((x, y) => y.d - x.d).slice(0, 3);
  if (falta > 0 && tres.length) {
    const suma = Math.round(tres.reduce((t, x) => t + x.d, 0));
    const quienes = tres.map((x) => `${x.nombre} (${nf(x.p)} en ${prev.corto}, ${nf(x.h)} en ${mes.corto})`).join('; ');
    const cuantas = tres.length === 1 ? 'Una empresa explica' : `${tres.length === 2 ? 'Dos' : 'Tres'} empresas explican`;
    /* Si suman mas que la diferencia es que otras subieron: ahi «explican X de
       Y» seria un disparate. */
    salida.frases.push(suma <= falta
      ? `${cuantas} ${nf(suma)} de las ${nf(falta)} certificaciones de diferencia a la fecha: ${quienes}.`
      : `Las que más bajaron: ${quienes}. Otras subieron y compensan una parte.`);
  }
  return salida;
}

export function generarAlertas(c, umbrales = {}) {
  const U = { ...UMBRALES, ...umbrales };
  const A = [];
  const añadir = (a) => A.push({ para: 'todos', ...a });

  if (!c || !Array.isArray(c.meses) || !c.meses.length) return A;

  const mes = c.meses[c.meses.length - 1];
  const prev = c.meses.length > 1 ? c.meses[c.meses.length - 2] : null;
  const corte = String(c.corte || '');
  const esParcial = mes.id === corte.slice(0, 7);
  const diaCorte = Number(corte.slice(8, 10)) || diasDe(mes.id);

  /* --------------------------------------------- un mes cerrado se movió
     Observación A1 de la Dirección, con la causa ya establecida. La cifra de
     un mes cerrado se mueve por dos rutas del código de la plataforma:

       · renovar un curso reutiliza el registro del certificado anterior y le
         sobre-escribe cert_date, así que el certificado se muda de mes;
       · asignar un código de empresa sobre-escribe el cert_date de todos los
         cursos activos de esa persona con la fecha de la asignación.

     Ninguna de las dos es un error de alguien dando de baja un registro, que
     es lo que esta alerta decía antes. El tablero muestra la cifra que se
     congeló al cerrar el mes; esto informa cuánto se ha movido desde entonces
     y por qué, para que la diferencia sea auditable en vez de invisible. */
  const mc = c.deriva_meses_cerrados || c.meses_cerrados_que_cambiaron;
  if (mc && Array.isArray(mc.cambios) && mc.cambios.length) {
    const unidad = { cert: 'certificaciones', personas: 'personas', ingreso: 'el valor' };
    for (const x of mc.cambios) {
      /* Los dos nombres de campo conviven: 'cerrado'/'ahora' es el registro
         congelado, 'antes'/'despues' el formato anterior. */
      const antes = Number(x.cerrado ?? x.antes);
      const ahora = Number(x.ahora ?? x.despues);
      const esDinero = x.campo === 'ingreso';
      const fmt = esDinero ? cop : nf;
      añadir({
        /* Sin el valor dentro. La cabecera de este archivo promete que el id
           es estable entre cortes, justo para que el envio a Trello no cree
           una tarjeta nueva cada noche por el mismo problema, y meter la
           cifra en el id rompia esa promesa: la deriva de octubre cambia de
           un peso y el identificador cambia con ella. La cifra va en el
           detalle, que es lo que se actualiza. */
        id: `mes-cerrado-deriva-${x.periodo}-${x.campo}`,
        severidad: Math.abs(x.diferencia) > 5 ? 'critica' : 'atencion',
        para: esDinero ? 'gerencia' : 'todos',
        /* Las dos cifras, cada una con dueño en el propio título.
           
           Antes decía «2026-10 se cerró con 1.848 y la plataforma hoy reporta
           1.843», que es correcto y aun así se leyó al revés: la auditoría de
           BPM del 14 de diciembre de 2026 tomó el 1.843 como la cifra del
           tablero y reportó que octubre «varió tres veces». Entre 24 alertas,
           el último número de una frase se lee como el vigente. Así que ahora
           cada número lleva de quién es, antes de decirlo. */
        titulo: `${x.periodo} · el tablero publica ${fmt(antes)} · la plataforma reporta `
              + `${fmt(ahora)} (${x.diferencia > 0 ? '+' : '−'}${fmt(Math.abs(x.diferencia))})`,
        detalle: `LA CIFRA DEL TABLERO PARA ${x.periodo} ES ${fmt(antes)}, la del cierre, y no `
               + 'cambia. Lo que se movió es la plataforma de formación, que hoy reporta '
               + `${fmt(ahora)} en ${unidad[x.campo] || x.campo}`
               + (x.cerrado_en ? `, ${fmt(Math.abs(x.diferencia))} menos que cuando el mes se cerró el ${x.cerrado_en}.` : '.')
               + ' Esta alerta informa de esa diferencia para que sea auditable; no es un '
               + 'cambio del tablero. La causa habitual es una renovación: el certificado '
               + 'anterior cambia de fecha y se muda de mes.',
        /* Y por separado, para que ningún lector —ni humano ni máquina— tenga
           que deducir cuál es cuál de una frase. */
        cifra_del_tablero: antes,
        cifra_de_la_plataforma: ahora,
        cifra: x.diferencia,
        seccion: 'volumen',
        accion: x.diferencia < 0
          ? 'Confirmar que son renovaciones; si no lo son, buscar el registro que salió.'
          : 'Confirmar qué registros entraron a un mes que ya estaba informado.',
      });
    }
  }

  /* ------------------------------------------------------------- salud */
  if (c.salud && Number.isFinite(Number(c.salud.total))) {
    const v = Number(c.salud.total);
    if (v < U.saludAtencion) {
      const flojos = (c.salud.comp || [])
        .filter((x) => Number.isFinite(Number(x.v)) && Number(x.v) < 50)
        .map((x) => x.n);
      añadir({
        id: `salud-${mes.id}`,
        severidad: v < U.saludCritica ? 'critica' : 'atencion',
        titulo: `Índice de salud en ${nf(v)} de 100`,
        detalle: flojos.length
          ? `Lo que más pesa: ${flojos.join(', ')}.`
          : 'Ningún componente por debajo de 50, pero el promedio está bajo.',
        cifra: v,
        seccion: 'salud',
        accion: 'Revisar en la reunión qué componente se puede mover este mes.',
      });
    }
  }

  /* ------------------------------------------------------- calidad del dato */
  const q = c.calidadResumen;
  if (q && Number.isFinite(Number(q.puntaje)) && Number(q.puntaje) < U.calidadAtencion) {
    const peor = Object.values(c.calidad || {})
      .filter((x) => Number(x.p) > 0)
      .sort((a, b) => Number(b.p) - Number(a.p))[0];
    añadir({
      id: `calidad-${mes.id}`,
      severidad: Number(q.puntaje) < U.calidadCritica ? 'critica' : 'atencion',
      titulo: `Calidad del dato en ${nf(q.puntaje)} de 100`,
      detalle: peor ? `Lo que más descuenta: ${peor.n} (${peor.r}).` : '',
      cifra: Number(q.puntaje),
      seccion: 'calidad',
      accion: 'Corregir en la plataforma de origen; el tablero solo lo reporta.',
    });
  }

  /* ------------------------------------------------------- ritmo del mes */
  if (prev && esParcial && diaCorte > 3) {
    const ritmo = mes.cert / diaCorte;
    const ritmoPrev = prev.cert / diasDe(prev.id);
    if (ritmoPrev > 0) {
      const dif = (ritmo / ritmoPrev - 1) * 100;
      if (dif < -U.ritmoCaida) {
        const ctx = contextoDelRitmo(c, mes, prev, diaCorte);
        añadir({
          id: `ritmo-${mes.id}`,
          severidad: dif < -25 ? 'critica' : 'atencion',
          /* El contexto va tambien en el titulo, que es lo que se copia suelto. */
          titulo: `El ritmo de ${mes.corto} va ${pc(Math.abs(dif))} por debajo de ${prev.corto}`
            + (ctx.anual === null ? '' : ` y ${pc(Math.abs(ctx.anual))} por ${ctx.anual >= 0 ? 'encima' : 'debajo'} de ${ctx.contra}`),
          detalle: `${ritmo.toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} certificaciones por día contra `
                 + `${ritmoPrev.toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}. ` +
                   `Comparación por ritmo diario, no por total: ${mes.corto} lleva ${diaCorte} de ${diasDe(mes.id)} días.`
                 + ctx.frases.map((x) => ' ' + x).join(''),
          cifra: Number(dif.toFixed(1)),
          seccion: 'volumen',
          accion: 'Mirar qué empresas dejaron de certificar en la cartera.',
        });
      }
    }
  }

  /* ---------------------------------------------------------- vencimientos */
  if (c.venc && Number(c.venc.total) > 0) {
    const v = c.venc;
    añadir({
      id: `vencimientos-${mes.id}`,
      severidad: 'atencion',
      titulo: `${nf(v.total)} certificados vencen en los próximos ${nf(v.ventana_dias)} días`,
      detalle: `${nf(v.emp)} vinculados a empresa, que se contactan en bloque, y ${nf(v.par)} ` +
               `particulares, que son uno a uno.`,
      cifra: Number(v.total),
      seccion: 'vencimientos',
      accion: 'Lanzar el contacto del canal corporativo antes de que venzan.',
    });

    /* N08 · el VALOR de esos vencimientos ya no se avisa desde aqui. Se
       calculaba con el precio promedio porque en este punto todavia no estan
       las tarifas; ahora lo pone alertaDeRecompra(), en adjuntarVistas. */

    const pico = (v.por_semana || []).slice().sort((a, b) => b.vencen - a.vencen)[0];
    if (pico && Number(pico.vencen) >= U.vencimientosSemana) {
      añadir({
        id: `vencimientos-pico-${mes.id}-${pico.semana}`,
        severidad: 'atencion',
        titulo: `${nf(pico.vencen)} vencimientos concentrados en la semana ${pico.semana}`,
        detalle: `Es el ${pc(pico.vencen / v.total * 100)} de toda la cola en una sola semana.`,
        cifra: Number(pico.vencen),
        seccion: 'vencimientos',
        accion: 'Preparar la capacidad de esa semana con anticipación.',
      });
    }
  }

  /* ------------------------------------------------------------- empresas */
  if (prev && Array.isArray(c.empresas)) {
    const dejaron = [];
    const cayeron = [];
    for (const e of c.empresas) {
      const ahora = Number((e.meses || {})[mes.id] || 0);
      const antes = Number((e.meses || {})[prev.id] || 0);
      if (antes < U.minimoParaCaida) continue;
      if (ahora === 0) { dejaron.push({ n: e.nombre, antes }); continue; }
      /* En un mes parcial se compara el ritmo, no el acumulado. */
      const caida = esParcial
        ? ((ahora / diaCorte) / (antes / diasDe(prev.id)) - 1) * 100
        : (ahora / antes - 1) * 100;
      if (caida < -U.caidaEmpresa) cayeron.push({ n: e.nombre, antes, ahora, caida });
    }

    if (dejaron.length) {
      dejaron.sort((a, b) => b.antes - a.antes);
      añadir({
        id: `empresas-dejaron-${mes.id}`,
        severidad: dejaron.length > 3 ? 'critica' : 'atencion',
        titulo: `${nf(dejaron.length)} empresa${dejaron.length === 1 ? '' : 's'} dejó de certificar`,
        detalle: dejaron.slice(0, 5).map((d) => `${d.n} (tenía ${nf(d.antes)})`).join('; ') +
                 (dejaron.length > 5 ? `; y ${nf(dejaron.length - 5)} más.` : '.'),
        cifra: dejaron.length,
        seccion: 'empresas',
        accion: 'Contactar al responsable comercial de cada una.',
      });
    }

    for (const e of cayeron.sort((a, b) => a.caida - b.caida).slice(0, 3)) {
      añadir({
        id: `empresa-caida-${mes.id}-${e.n.replace(/\W+/g, '-').toLowerCase().slice(0, 40)}`,
        severidad: 'atencion',
        titulo: `${e.n} cayó ${pc(Math.abs(e.caida))}`,
        detalle: `${nf(e.antes)} en ${prev.corto} contra ${nf(e.ahora)} en ${mes.corto}` +
                 (esParcial ? ', comparado por ritmo diario.' : '.'),
        cifra: Number(e.caida.toFixed(1)),
        seccion: 'empresas',
        accion: 'Averiguar si es estacional o si se fueron.',
      });
    }
  }

  /* -------------------------------------------------------- concentración */
  if (Array.isArray(c.empresas) && mes.canal && mes.canal.emp > 0) {
    const mayor = c.empresas
      .map((e) => ({ n: e.nombre, v: Number((e.meses || {})[mes.id] || 0) }))
      .sort((a, b) => b.v - a.v)[0];
    if (mayor && mayor.v > 0) {
      const share = mayor.v / mes.canal.emp * 100;
      if (share >= U.concentracionAlta) {
        añadir({
          id: `concentracion-${mes.id}`,
          severidad: share >= 45 ? 'critica' : 'atencion',
          titulo: `${mayor.n} concentra el ${pc(share)} del canal empresa`,
          detalle: 'Perder ese cliente se siente de inmediato en el mes.',
          cifra: Number(share.toFixed(1)),
          seccion: 'empresas',
          accion: 'Revisar el plan de diversificación con la Dirección.',
        });
      }
    }
  }

  /* -------------------------------------------------------------- trámites */
  const t = c.tramites;
  if (t) {
    const e = t.etapas;
    if (e && Number(e.sin_asignar_total) > 0 &&
        Number(e.dias_del_mas_viejo_sin_asignar) >= U.diasSinAsignar) {
      añadir({
        id: `tramites-sin-asignar-${t.periodo}`,
        severidad: Number(e.dias_del_mas_viejo_sin_asignar) >= 90 ? 'critica' : 'atencion',
        titulo: `${nf(e.sin_asignar_total)} trámite${e.sin_asignar_total === 1 ? '' : 's'} sin ingeniero asignado`,
        detalle: `El más viejo lleva ${nf(e.dias_del_mas_viejo_sin_asignar)} días. ` +
                 'Es un problema de reparto, no de ejecución.',
        cifra: Number(e.sin_asignar_total),
        seccion: 'tramites',
        accion: 'Asignar responsable; nadie los está mirando.',
      });
    }

    const i = t.ingenieros;
    const cuantos = Array.isArray(i?.sobrecargados) ? i.sobrecargados.length : i?.sobrecargados_total;
    if (Number(cuantos) > 0) {
      /* Nombra personas: es de Gerencia. */
      añadir({
        id: `tramites-sobrecarga-${t.periodo}`,
        severidad: 'atencion',
        para: 'gerencia',
        titulo: `${nf(cuantos)} ingeniero${cuantos === 1 ? '' : 's'} por encima del criterio de carga`,
        detalle: (Array.isArray(i.sobrecargados) ? i.sobrecargados : [])
          .map((x) => `${x.nombre} (${nf(x.solicitudes_abiertas)})`).join(', ') +
          '. La carga cuenta solo trámites INVIMA, no visitas en sitio.',
        cifra: Number(cuantos),
        seccion: 'tramites',
        accion: 'Redistribuir, o confirmar que las visitas compensan.',
      });
    }
  }

  /* ------------------------------------------------------------- Alimentia */
  const al = c.alimentia;
  if (al) {
    for (const d of (al.detenidas || [])) {
      añadir({
        id: `alimentia-detenida-${al.periodo}-${String(d.company_id || d.nombre).slice(0, 36)}`,
        severidad: d.nunca_empezo ? 'critica' : 'atencion',
        titulo: d.nunca_empezo
          ? `${d.nombre} nunca ha diligenciado`
          : `${d.nombre} lleva ${nf(d.dias_sin_diligenciar)} días sin diligenciar`,
        detalle: d.nunca_empezo
          ? 'Tiene formatos habilitados y ningún registro: es un problema de puesta en marcha.'
          : 'Venía registrando y se detuvo: es señal temprana de abandono.',
        cifra: d.nunca_empezo ? 0 : Number(d.dias_sin_diligenciar),
        seccion: 'alimentia',
        accion: d.nunca_empezo ? 'Acompañar el arranque.' : 'Llamar antes de que se vaya.',
      });
    }

    if (Number.isFinite(Number(al.cumplimiento)) &&
        Number(al.cumplimiento) * 100 < U.cumplimientoBajo) {
      añadir({
        id: `alimentia-cumplimiento-${al.periodo}`,
        severidad: 'aviso',
        titulo: `Cumplimiento de Alimentia en ${pc(Number(al.cumplimiento) * 100)}`,
        /* Ya no se pide definir nada: la Dirección lo definió el 11 de
           noviembre. Se dice contra qué se mide y se pasa a lo accionable,
           que es contactar a quien dejó de diligenciar. */
        detalle: (al.regla_dias || al.advertencia_definicion || '') +
          ' Una empresa que no opera a diario saldrá baja contra esta regla, así que conviene '
          + 'mirar quién dejó de diligenciar antes que el porcentaje general.',
        cifra: Number((Number(al.cumplimiento) * 100).toFixed(1)),
        seccion: 'alimentia',
        accion: 'Revisar qué empresas llevan más días sin registro y contactarlas.',
      });
    }
  }

  /* ---------------------------------------------------------------- cursos */
  if (c.cursos && Array.isArray(c.cursos.cursos)) {
    /* Por debajo de mil pesos es un precio mal escrito —Colgranja estaba en
       $20 en vez de $20.000— y por encima de cincuenta mil, en un catálogo
       donde todo vale 14.000 o 20.000, es un curso de prueba que no debería
       estar en producción. Las dos cosas descuadran el cruce. */
    const malos = c.cursos.cursos.filter((x) => {
      const n = Number(x.certificados ?? x.certificados_ultimos_12m ?? 0);
      const pr = Number(x.precio);
      return n > 0 && Number.isFinite(pr) && (pr < 1000 || pr > 50000);
    });
    if (malos.length) {
      añadir({
        id: `cursos-precio-${mes.id}`,
        severidad: 'atencion',
        para: 'gerencia',
        titulo: `${nf(malos.length)} curso${malos.length === 1 ? '' : 's'} con precio mal configurado`,
        detalle: malos.map((x) => `${x.nombre} a ${cop(x.precio)}`).join('; ') +
                 '. Descuadra el cruce contra lo facturado.',
        cifra: malos.length,
        seccion: 'cursos',
        accion: 'Corregir el precio en la plataforma de formación.',
      });
    }
  }

  const orden = { critica: 0, atencion: 1, aviso: 2 };
  return A.sort((a, b) => orden[a.severidad] - orden[b.severidad]);
}

/* ---------------------------------------------------------------- cartera
 * Las alertas de lo que está por cobrar van aparte porque la cartera llega
 * aparte: la produce su propio flujo, vive en su propio archivo y se adjunta
 * al servir, cuando generarAlertas ya corrió. Mezclarlas allá obligaría a
 * armar el corte dos veces.
 *
 * Las dos nombran pesos y nombran clientes, así que son de gerencia y nunca
 * salen hacia la vista de Equipo.
 * ----------------------------------------------------------------------- */
export function alertasDeCartera(cartera, umbrales = {}, ahora = Date.now()) {
  const U = { ...UMBRALES, ...umbrales };
  const A = [];
  if (!cartera || !Number.isFinite(Number(cartera.total)) || Number(cartera.total) <= 0) return A;

  const total = Number(cartera.total);
  /* El id se renueva cada mes: si el problema sigue en diciembre es otra
     tarjeta, y si se arregla dentro del mes no se crea una cada noche. */
  const periodo = String(cartera.corte || '').slice(0, 7) || 'sin-fecha';
  const nombreDe = (m) => {
    if (m && m.nombre && !/^no aplica$/i.test(String(m.nombre).trim())) return m.nombre;
    const t = m && terceroEnCartera(cartera, m.nit);   // N08
    return t ? t.nombre : 'NIT ' + (m && m.nit);
  };

  /* ----------------------------------------------- 7.1 · pago entrante
     La unica alerta del tablero que da una buena noticia, y existe por una
     razon operativa: quien acaba de pagar deja de ser alguien a quien
     perseguir, y la lista de cobro de hoy cambia por eso. Va como aviso y
     no como atencion: no hay que hacer nada, hay que saberlo. */
  const pagos = cartera.pagos_recibidos;
  if (pagos && !pagos.no_medible && (pagos.terceros || []).length) {
    const conMora = pagos.terceros.filter((t) => Number(t.debia_dias) >= U.pagoVeniaEnMoraDias);
    const mayor = pagos.terceros[0];
    A.push({
      /* Lleva el dia: un pago de ayer y uno de hoy no son el mismo aviso. */
      id: `cartera-pago-entrante-${String(cartera.corte || '').slice(0, 10)}`,
      severidad: 'aviso',
      para: 'gerencia',
      titulo: `Entraron ${cop(pagos.total)} de ${nf(pagos.terceros.length)} cliente${pagos.terceros.length === 1 ? '' : 's'} en ${nf(pagos.ventana.dias)} días`,
      detalle:
        `El mayor, ${nombreDe(mayor)}: ${cop(mayor.valor)} el ${mayor.ultimo}. ` +
        (conMora.length
          ? `${nf(conMora.length)} de los que pagaron venían con más de 30 días de mora: ${conMora.slice(0, 4).map((t) => nombreDe(t)).join(', ')}. `
          : 'Ninguno venía con más de 30 días de mora. ') +
        `El saldo que el tablero muestra para cada uno es el del corte del ${cartera.corte} y puede ser anterior al pago.`,
      cifra: Number(pagos.total),
      seccion: 'cobrar',
      accion: 'Sacarlos de la lista de cobro de hoy antes de llamar.',
    });
  }

  /* ------------------------------------------------- lo que lleva vencido */
  const vencido = Number((cartera.por_antiguedad || {})['mas de 90']) || 0;
  const share = vencido / total * 100;

  /* Un mes tipico de facturacion: la mediana de los ultimos seis completos.
     Mediana y no promedio porque hay meses sueltos del doble que el resto
     —mayo de 2026 fueron $140 M— y uno solo bastaria para mover la vara. Se
     deja fuera el mes en curso, que va a medias y siempre sale corto. */
  const porMes = cartera.facturado_por_mes || null;
  const mesTipico = (() => {
    if (!porMes) return null;
    const meses = Object.keys(porMes).sort();
    const completos = meses.slice(0, -1).slice(-6)
      .map((m) => Number(porMes[m] && porMes[m].facturado))
      .filter((x) => Number.isFinite(x) && x > 0)
      .sort((a, b) => a - b);
    if (!completos.length) return null;
    const i = Math.floor(completos.length / 2);
    return completos.length % 2 ? completos[i] : (completos[i - 1] + completos[i]) / 2;
  })();
  const vsMes = mesTipico ? vencido / mesTipico * 100 : null;

  /* Dos varas independientes: basta que salte una. La del porcentaje de la
     cartera avisa cuando lo vencido pesa dentro de lo que hay por cobrar; la
     del mes tipico avisa aunque le facturen de mas a otro cliente manana. */
  const porShare = share >= U.carteraVencida;
  const porMesTipico = vsMes !== null && vsMes >= U.carteraVencidaMes;
  if (vencido > 0 && (porShare || porMesTipico)) {
    /* Quien mas debe DE LO VENCIDO A MAS DE 90 DIAS, que no es lo mismo que
       quien mas debe en total.

       Esto estaba mal de dos maneras a la vez, y BPM vio una de ellas el 26
       de noviembre. Se leia de `mayores`, que no trae el desglose por tramo,
       asi que se ordenaba por el saldo TOTAL del cliente y se publicaba ese
       total dentro de una alerta que habla de mora de mas de 90 dias. Con
       los datos del 4 de diciembre eso nombraba a un cliente con $1.489.500
       —de los cuales solo $285.000 pasaban de 90 dias— mientras el mayor
       moroso real era otro, con $1.418.480 integros vencidos.

       `detalle` si trae por_antiguedad por tercero desde que se publico la
       lista completa; lo que quedo sin actualizar fue esta alerta. Se usa
       `detalle` y se cae a `mayores` solo si un corte viejo no lo trae. */
    const porTercero = (cartera.detalle && cartera.detalle.length)
      ? cartera.detalle : (cartera.mayores || []);
    const vencidoDe = (m) => Number((m.por_antiguedad || {})['mas de 90']) || 0;
    const hayTramo = porTercero.some((m) => m.por_antiguedad);
    /* Un corte anterior a este cambio no trae el tramo por tercero. En ese
       caso se vuelve al criterio viejo —el mayor entre los que arrastran mas
       de 90 dias— pero NO se llama mora a su saldo total: se dice que es su
       saldo. Es la diferencia entre una cifra imprecisa y una falsa. */
    const moroso = hayTramo
      ? porTercero.filter((m) => vencidoDe(m) > 0).sort((a, b) => vencidoDe(b) - vencidoDe(a))[0]
      : porTercero.filter((m) => Number(m.mas_vieja_dias) > 90)
          .sort((a, b) => Number(b.saldo) - Number(a.saldo))[0];
    A.push({
      id: `cartera-vencida-${periodo}`,
      severidad: (share >= U.carteraVencidaGrave ||
                  (vsMes !== null && vsMes >= U.carteraVencidaMesGrave)) ? 'critica' : 'atencion',
      para: 'gerencia',
      titulo: `${cop(vencido)} llevan más de 90 días sin cobrarse`,
      /* Se dicen las dos cifras siempre. Que el porcentaje de la cartera baje
         no significa que se haya cobrado nada: puede ser que se haya facturado
         mas, y quien lee tiene que poder distinguir una cosa de la otra. */
      detalle: `Es el ${pc(share)} de los ${cop(total)} que hay por cobrar` +
        (vsMes !== null
          ? `, y equivale al ${pc(vsMes)} de lo que BPM factura en un mes típico (${cop(mesTipico)}). ` +
            `Ese segundo dato no baja porque se facture más: solo baja si se cobra`
          : '') +
        /* Se dice su mora de mas de 90 dias y, aparte, su saldo total si es
           mayor: son dos cifras distintas y juntarlas en una fue el error. */
        (moroso
          ? (hayTramo
            ? `. Quien más tiene vencido a más de 90 días es ${nombreDe(moroso)}, ` +
              `con ${cop(vencidoDe(moroso))}` +
              (Number(moroso.saldo) > vencidoDe(moroso)
                ? ` de un saldo total de ${cop(moroso.saldo)}`
                : '') +
              `, y hasta ${nf(moroso.mas_vieja_dias)} días de atraso.`
            : `. El mayor de los que arrastran mora es ${nombreDe(moroso)}, ` +
              `con un saldo total de ${cop(moroso.saldo)} y hasta ` +
              `${nf(moroso.mas_vieja_dias)} días de atraso. Este corte no trae el ` +
              `desglose por tramo de cada cliente, así que esa cifra es su saldo, no su mora.`)
          : '.'),
      cifra: Number(share.toFixed(1)),
      seccion: 'cobrar',
      accion: 'Decidir qué se gestiona y qué se da por perdido.',
    });
  }

  /* --------------------------------------------- todo en un solo cliente */
  const mayor = (cartera.mayores || [])[0];
  if (mayor && Number(mayor.saldo) > 0) {
    const conc = Number(mayor.saldo) / total * 100;
    if (conc >= U.carteraConcentracion) {
      A.push({
        id: `cartera-concentracion-${periodo}`,
        severidad: conc >= U.carteraConcentracionGrave ? 'critica' : 'atencion',
        para: 'gerencia',
        titulo: `${nombreDe(mayor)} debe el ${pc(conc)} de toda la cartera`,
        detalle: `${cop(mayor.saldo)} en ${nf(mayor.facturas)} factura` +
          (Number(mayor.facturas) === 1 ? '' : 's') +
          `. Que ese cliente se demore mueve la caja del mes entero.`,
        cifra: Number(conc.toFixed(1)),
        seccion: 'cobrar',
        accion: 'Confirmar la fecha de pago antes de contar con esa plata.',
      });
    }
  }

  /* P76 · EL RITMO DE VENTAS, NO SOLO EL DE CERTIFICACIONES.
   *
   * Ya existía una alerta cuando caía el ritmo de certificaciones. BPM pidió
   * la de VENTAS, que no es lo mismo y puede ir en sentido contrario: se puede
   * certificar mucho y facturar poco, que es justo el problema que persigue
   * todo el cruce de certificado contra facturado.
   *
   * Se compara por ritmo diario y no por total, porque el mes en curso va a
   * medias: compararlo entero contra uno cerrado da un derrumbe falso todos
   * los meses. Es el mismo criterio que la alerta de certificaciones.
   *
   * OJO con lo que mide: lo facturado en Siigo incluye trámites, asesorías y
   * apto médico, no solo certificaciones. Va dicho en la alerta para que nadie
   * la cruce contra el valor a precio de lista del tablero, que mide otra cosa. */
  const fm = cartera && cartera.facturado_por_mes;
  if (fm && cartera.corte) {
    const hoy = new Date(ahora);
    const mesId = String(cartera.corte).slice(0, 7);
    const dia = Number(String(cartera.corte).slice(8, 10)) || hoy.getUTCDate();
    const [a0, m0] = mesId.split('-').map(Number);
    const prevId = `${m0 === 1 ? a0 - 1 : a0}-${String(m0 === 1 ? 12 : m0 - 1).padStart(2, '0')}`;
    const vMes = Number((fm[mesId] || {}).facturado || 0);
    const vPrev = Number((fm[prevId] || {}).facturado || 0);
    const diasMes = new Date(Date.UTC(a0, m0, 0)).getUTCDate();
    /* Antes del día 4 el ritmo de un mes no significa nada: un festivo o un
       lunes flojo lo mueven entero. */
    if (vPrev > 0 && dia > 3 && dia < diasMes) {
      const ritmo = vMes / dia;
      const ritmoPrev = vPrev / new Date(Date.UTC(a0, m0 - 1, 0)).getUTCDate();
      const dif = (ritmo / ritmoPrev - 1) * 100;
      if (dif < -(Number(U.ritmoCaida) || 10)) {
        A.push({
          id: `ritmo-ventas-${mesId}`,
          severidad: dif < -25 ? 'critica' : 'atencion',
          para: 'gerencia',
          titulo: `El ritmo de FACTURACIÓN de ${mesId} va ${pc(Math.abs(dif))} por debajo de ${prevId}`,
          detalle: `${cop(Math.round(ritmo))} facturados por día contra ${cop(Math.round(ritmoPrev))} `
            + `el mes pasado. ${mesId} lleva ${nf(dia)} de ${nf(diasMes)} días y va en `
            + `${cop(vMes)}; ${prevId} cerró en ${cop(vPrev)}. Se compara por ritmo diario y NO por `
            + 'total, porque el mes en curso va a medias. OJO: esto es lo facturado en Siigo, que '
            + 'incluye trámites, asesorías y apto médico, no solo certificaciones; no se compara '
            + 'contra el valor a precio de lista del tablero, que mide otra cosa.',
          cifra: Number(dif.toFixed(1)),
          seccion: 'cartera',
          accion: 'Mirar si es menos venta o es facturación que no se ha emitido: el cruce de '
            + 'certificado contra facturado lo distingue.',
        });
      }
    }
  }

  return A;
}

/* ----------------------------------------------------------- el cruce
 * Dos alertas, y las dos de gerencia: una nombra plata sin facturar y la
 * otra señala registros que hay que corregir.
 *
 * El cruce es del último mes CERRADO. Eso importa para leer las cifras: no
 * dicen cómo va el mes, dicen qué pasó en uno que ya terminó y cuya
 * facturación ya tuvo tiempo de salir.
 * --------------------------------------------------------------------- */
export function alertasDeConciliacion(conc, umbrales = {}, ahora = Date.now()) {
  const U = { ...UMBRALES, ...umbrales };
  const A = [];
  if (!conc || !conc.resumen || !Array.isArray(conc.empresas)) return A;
  const periodo = conc.periodo || 'sin-periodo';

  /* Lo que falta por facturar DESPUES de aplicar el mes vencido. El calculo
     vive en conciliacion.mjs, no aqui: cuando cada quien lo contaba a su
     manera, la alerta y la pantalla decian cosas distintas. Esta funcion
     antes excluia a la empresa entera cuando se marcaba como mes vencido, y
     asi los 24 que a Arcos Dorados le siguen faltando desaparecian del total.
     Lo explicado por el desfase se descuenta; el resto sigue siendo plata
     sin facturar y tiene que salir. */
  const faltantes = conc.empresas
    .filter((e) => Number(e.sin_facturar) > 0)
    .sort((a, b) => Number(b.sin_facturar) - Number(a.sin_facturar));
  const total = faltantes.reduce((a, e) => a + Number(e.sin_facturar), 0);
  const valor = faltantes.reduce((a, e) => a + Number(e.valor_sin_facturar || 0), 0);

  if (total >= U.certSinFacturar) {
    const quien = (e) => e.nombre || e.codigo;
    A.push({
      id: `cruce-sin-facturar-${periodo}`,
      severidad: total >= U.certSinFacturarGrave ? 'critica' : 'atencion',
      para: 'gerencia',
      titulo: `${nf(total)} certificaciones de ${periodo} sin facturar` +
        (valor ? ` · ${cop(valor)}` : ''),
      /* Empresa por empresa, no solo el total: sin el detalle nadie sabe a
         quien llamar. */
      detalle: faltantes.slice(0, 6).map((e) =>
        `${quien(e)} ${nf(e.sin_facturar)}` +
        (e.valor_sin_facturar ? ` (${cop(e.valor_sin_facturar)})` : '') +
        (e.posible_desfase ? ', tras descontar el mes vencido' : '')).join('; ') +
        (faltantes.length > 6 ? `; y ${nf(faltantes.length - 6)} más.` : '.'),
      cifra: total,
      seccion: 'cruce',
      accion: 'Revisar con Siigo si falta facturar o si se facturó en otro mes.',
    });
  }

  /* P46 · PASADO EL DIA 10, EL MES VENCIDO YA NO EXCUSA NADA.
   *
   * A las empresas se les factura a mes vencido: lo que se certifica en
   * noviembre se factura durante diciembre. Por eso un saldo a principios de
   * mes es cadencia normal y no hay nada que avisar.
   *
   * Pasado el día 10 deja de serlo. BPM pidió exactamente esto: que el tablero
   * avise solo cuando se pasa la fecha, en vez de tener que entrar a mirar si
   * el saldo que se ve es normal o es facturación que se quedó sin hacer.
   *
   * La alerta es la misma plata que la de arriba, mirada desde el calendario,
   * y por eso lleva su propio id: la de arriba dice CUANTO, esta dice que YA
   * SE PASO LA FECHA. Quien la lee no tiene que saber la regla de negocio para
   * entender que hay que llamar hoy. */
  const siguiente = conc.periodo_siguiente;
  if (total > 0 && siguiente) {
    const d = new Date(ahora);
    const hoyPeriodo = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const dia = d.getUTCDate();
    const limite = Number(U.diaLimiteMesVencido) || 10;
    /* Solo mientras se está DENTRO del mes en que tocaba facturar. Si ya pasó
       entero, el que manda es el saldo acumulado, que mide el atraso de
       verdad y tiene su propia alerta. */
    if (hoyPeriodo === siguiente && dia >= limite) {
      A.push({
        id: `mes-vencido-pasado-el-dia-${limite}-${periodo}`,
        severidad: 'critica',
        para: 'gerencia',
        titulo: `Se pasó el día ${limite} de ${siguiente} y ${nf(total)} certificaciones de `
          + `${periodo} siguen sin facturar` + (valor ? ` · ${cop(valor)}` : ''),
        detalle: `A las empresas se les factura a mes vencido, así que lo de ${periodo} tocaba `
          + `facturarlo durante ${siguiente}. Hoy es ${dia} y todavía falta. `
          + `Esto ya NO es cadencia: a principios de mes un saldo es normal, pasado el día `
          + `${limite} es facturación que no se ha hecho. `
          + `Son ${nf(faltantes.length)} empresa(s); las mayores: `
          + faltantes.slice(0, 4).map((e) => `${e.nombre || e.codigo} ${nf(e.sin_facturar)}`).join('; ') + '.',
        cifra: total,
        seccion: 'cruce',
        accion: `Facturar lo de ${periodo} antes de que cierre ${siguiente}, o anotar por qué no va.`,
      });
    }
  }

  /* Lo que el cruce no puede resolver. No es una diferencia de negocio: es
     un dato mal escrito, y se arregla en otro sitio y por otra persona. */
  const porCorregir = Number(conc.resumen.sin_nit || 0) + Number(conc.resumen.nit_no_resuelto || 0);
  if (porCorregir >= U.empresasSinNit) {
    A.push({
      id: `cruce-datos-${periodo}`,
      severidad: 'atencion',
      para: 'gerencia',
      titulo: `${nf(porCorregir)} empresas quedan fuera del cruce por su documento`,
      detalle: `${nf(conc.resumen.sin_nit || 0)} sin NIT en la plataforma y ` +
        `${nf(conc.resumen.nit_no_resuelto || 0)} con uno que no existe en Siigo. ` +
        'Mientras no se corrijan, lo que certifiquen no se puede cruzar.',
      cifra: porCorregir,
      seccion: 'cruce',
      accion: 'Corregir el documento de esas empresas en la plataforma de formación.',
    });
  }

  return A;
}

/* Adjunta la cartera al corte y suma sus alertas, ordenadas con las demás.
   Lo hacen los dos endpoints, así que vive aquí y no duplicado en cada uno. */

/* ------------------------------------------------------------ frescura
   El 20 de noviembre la lectura automática de Siigo no corrió, y lo único
   que lo decía era un «Al 19 de noviembre» en gris claro al lado de un
   título. Nadie lee eso. El tablero existe para que la Dirección no decida
   con cifras viejas creyéndolas de hoy, de modo que un dato viejo tiene que
   gritar igual que grita cualquier otro problema.

   Solo se mide la cartera y el cruce, que son lo único que sale de archivo:
   las certificaciones, las empresas y los vencimientos se leen de la
   plataforma en cada carga, y si esa lectura falla la página ya lo dice por
   su cuenta. Decir «el tablero está viejo» cuando solo lo está una parte
   haría que se desconfiara de todo, que es el error contrario. */
export function alertasDeFrescura(cartera, conciliacion, ahora = Date.now()) {
  const a = [];

  /* Un segundo fallo, distinto del anterior y que el anterior no ve: que la
     cartera corra y el corte no. Entonces el cruce es reciente pero esta
     hecho contra una lista de empresas vieja, y las dos fechas se ven igual
     de frescas porque las dos son la del extractor. Asi es como Waytic y la
     cuenta de super administrador siguieron saliendo en los datos por
     corregir durante dias despues de haberlas excluido. */
  const cu = conciliacion && conciliacion.corte_usado;
  if (cu && cu.generado_en && conciliacion.generado_en) {
    const atraso = (Date.parse(conciliacion.generado_en) - Date.parse(cu.generado_en)) / 36e5;
    if (Number.isFinite(atraso) && atraso >= UMBRALES.datoViejoHoras) {
      const d = Math.floor(atraso / 24);
      a.push({
        id: `corte-rezagado-${cu.corte || 'sin-fecha'}`,
        severidad: atraso >= UMBRALES.datoMuyViejoHoras ? 'critica' : 'atencion',
        para: 'gerencia',
        titulo: `El cruce se hizo contra una lista de empresas de hace ${d >= 1 ? `${nf(d)} día${d === 1 ? '' : 's'}` : `${nf(Math.floor(atraso))} horas`}`,
        detalle:
          `La lectura de Siigo sí corrió, pero la del corte no: el cruce de ${conciliacion.periodo || 'el mes'} ` +
          `está hecho contra las empresas del ${cu.corte}. Las que se hayan dado de alta, renombrado o ` +
          `excluido desde entonces salen mal en el cruce, en la lista de datos por corregir y en el saldo. ` +
          `Lo que viene de Siigo —lo que hay por cobrar— no está afectado.`,
        cifra: Math.round(atraso),
        seccion: 'cruce',
        accion: 'Volver a generar el corte; es ese proceso el que no está corriendo, no el de la cartera.',
      });
    }
  }

  const fuentes = [
    ['la cartera', cartera, 'cobrar'],
    ['el cruce contra lo facturado', conciliacion, 'cruce'],
  ].filter(([, x]) => x && x.generado_en);
  if (!fuentes.length) return a;

  /* Se avisa por la más vieja de las dos y una sola vez: son el mismo
     proceso y la misma causa, y dos alertas para un fallo son ruido. */
  const conEdad = fuentes.map(([que, x, seccion]) => {
    const t = Date.parse(x.generado_en);
    return { que, seccion, corte: x.corte, t, horas: Number.isFinite(t) ? (ahora - t) / 36e5 : null };
  }).filter((x) => x.horas !== null && x.horas >= 0);
  if (!conEdad.length) return a;

  const peor = conEdad.reduce((m, x) => (x.horas > m.horas ? x : m));
  if (peor.horas < UMBRALES.datoViejoHoras) return a;

  const dias = Math.floor(peor.horas / 24);
  const cuanto = dias >= 1
    ? `${nf(dias)} día${dias === 1 ? '' : 's'}`
    : `${nf(Math.floor(peor.horas))} horas`;
  const grave = peor.horas >= UMBRALES.datoMuyViejoHoras;

  a.push({
    id: `dato-viejo-${peor.corte || 'sin-fecha'}`,
    severidad: grave ? 'critica' : 'atencion',
    para: 'gerencia',
    titulo: `Las cifras de Siigo llevan ${cuanto} sin refrescarse`,
    detalle:
      `Lo último que se leyó de Siigo es del ${peor.corte}. Lo que hay por cobrar y el ` +
      `cruce contra lo facturado son de entonces, no de hoy. El resto del tablero ` +
      `—certificaciones, empresas, vencimientos— sí se lee en vivo y está al día.` +
      (grave ? ' Han fallado al menos dos lecturas seguidas.' : ''),
    cifra: Math.round(peor.horas),
    seccion: peor.seccion,
    accion: 'Revisar que la lectura automática de Siigo esté corriendo; mientras tanto, no dar estas cifras por actuales.',
  });
  return a;
}

/* ---------------------------------------------------------------- Trello
   Las tarjetas de Trello son el trabajo del equipo, y las columnas llevan
   nombre de persona. Es la misma clase de dato que la carga de los
   ingenieros, así que estas alertas son de Gerencia y el bloque entero se
   le quita al Equipo en vista.mjs. */
/* `ahora` se puede pasar para que las pruebas no dependan del dia en que se
   corren: la frescura se mide contra un instante y el instante es un dato. */
export function alertasDeTrello(trello, umbrales = {}, ahora = Date.now()) {
  const U = { ...UMBRALES, ...umbrales };
  const a = [];
  if (!trello || !trello.resumen) return a;

  /* Lo primero, si la lectura esta detenida: todo lo que sigue son cifras de
     ese dia y no de hoy, y leer «118 vencidas» sin saberlo es el orden
     equivocado. Va delante dentro de su severidad, como la de dato viejo. */
  const detenida = alertaDeFuenteDetenida('trello', 'La lectura de Trello', trello,
    ahora, { seccion: 'trello', accion: 'Revisar el flujo «Trello» en GitHub Actions: es esa lectura la que no esta corriendo, no el tablero.' });
  if (detenida) a.push(detenida);

  /* Lo vencido de verdad: más de una semana. Una tarjeta de ayer no. */
  const tarde = (trello.vencidas || []).filter((v) => Number(v.dias) >= U.trelloVencidaDias);
  if (tarde.length) {
    const peor = tarde[0];
    const grave = Number(peor.dias) >= U.trelloVencidaDiasGrave;
    /* Si una sola columna concentra lo atrasado, eso es lo que hay que decir:
       no es que el equipo vaya tarde, es que una columna no se está mirando. */
    const porColumna = new Map();
    for (const v of tarde) porColumna.set(v.columna, (porColumna.get(v.columna) || 0) + 1);
    const mayor = [...porColumna.entries()].sort((x, y) => y[1] - x[1])[0];
    const concentrada = mayor && mayor[1] / tarde.length >= 0.4;

    a.push({
      id: `trello-vencidas-${String(trello.generado_en || '').slice(0, 7)}`,
      severidad: grave ? 'critica' : 'atencion',
      para: 'gerencia',
      titulo: `${nf(tarde.length)} tarjeta${tarde.length === 1 ? '' : 's'} de Trello llevan ${nf(U.trelloVencidaDias)} días o más vencidas`,
      /* El orden importa. Si media docena de columnas tienen una tarjeta
         tarde cada una, eso es el equipo yendo justo; si la mitad están en
         una sola columna, eso es otra cosa y es lo primero que hay que
         decir. La más atrasada va después, porque es una anécdota al lado
         de dónde se acumula el atraso. */
      detalle:
        (concentrada
          ? `${nf(mayor[1])} de las ${nf(tarde.length)} están en una sola columna, «${mayor[0]}». `
          : `Repartidas entre ${nf(porColumna.size)} columnas. `) +
        `La más atrasada lleva ${nf(peor.dias)} días, en «${peor.columna}»: ${String(peor.nombre).slice(0, 70)}. ` +
        (trello.resumen.sin_fecha
          ? `Es un piso y no un total: ${nf(trello.resumen.sin_fecha)} tarjetas no llevan fecha, así que de esas no se puede saber si van tarde.`
          : ''),
      cifra: tarde.length,
      seccion: 'trello',
      accion: 'Revisar con quien corresponda; si ya están hechas, cerrarlas para que dejen de contar.',
    });
  }

  /* Lo que está POR vencer. Esta alerta existe para que la de arriba deje de
     tener trabajo: la de arriba cuenta incumplimientos, esta cuenta plazos
     que todavía se pueden cumplir. Si algún día hay que elegir cuál quitar,
     se quita la de arriba. */
  const pronto = (trello.por_vencer || [])
    .filter((v) => Number(v.faltan) <= U.trelloPorVencerDias);
  if (pronto.length) {
    const ya = pronto.filter((v) => Number(v.faltan) <= U.trelloPorVencerYaDias);
    const primera = pronto[0];
    const cuando = (v) => (Number(v.faltan) <= 0 ? 'hoy'
      : Number(v.faltan) === 1 ? 'mañana'
      : `en ${nf(v.faltan)} días`);
    /* El reparto por columna se dice entero y no solo la mayor: aquí el
       destinatario tiene que saber a quién avisar, y son pocas. */
    const porColumna = new Map();
    for (const v of pronto) porColumna.set(v.columna, (porColumna.get(v.columna) || 0) + 1);
    const reparto = [...porColumna.entries()].sort((x, y) => y[1] - x[1])
      .map(([c, n]) => `«${c}» ${nf(n)}`).join(', ');

    a.push({
      /* El id lleva el día, no el mes: esta alerta habla de un plazo concreto
         y la de mañana no es la misma. Con el id mensual, el aviso del lunes
         habría impedido el del martes, que es el que llega a tiempo. */
      id: `trello-por-vencer-${String(trello.generado_en || '').slice(0, 10)}`,
      severidad: ya.length ? 'critica' : 'atencion',
      para: 'gerencia',
      titulo: ya.length
        ? `${nf(ya.length)} tarjeta${ya.length === 1 ? '' : 's'} de Trello vence${ya.length === 1 ? '' : 'n'} hoy o mañana`
        : `${nf(pronto.length)} tarjeta${pronto.length === 1 ? '' : 's'} de Trello vence${pronto.length === 1 ? '' : 'n'} dentro de ${nf(U.trelloPorVencerDias)} días`,
      detalle:
        `La más próxima vence ${cuando(primera)} (${primera.vence}), en «${primera.columna}»: ` +
        `${String(primera.nombre).slice(0, 70)}. ` +
        `Reparto por columna: ${reparto}. ` +
        'Ninguna de estas está vencida todavía: se avisa para que no lo esté. ' +
        (trello.resumen.sin_fecha
          ? `Es un piso y no un total: ${nf(trello.resumen.sin_fecha)} tarjetas no llevan fecha, y de esas no se puede avisar.`
          : ''),
      cifra: pronto.length,
      seccion: 'trello',
      accion: ya.length
        ? 'Confirmar hoy con cada responsable si llega a tiempo; si no llega, avisar al cliente ANTES del plazo.'
        : 'Repasar con cada responsable que el plazo se cumple, mientras todavía hay margen para moverlo.',
    });
  }

  /* Una columna entera sin tocarse. Una tarjeta quieta no dice nada; que
     NINGUNA de las seis se haya movido en un mes, sí. */
  for (const p of trello.columnas_paradas || []) {
    if (Number(p.dias) < U.trelloColumnaParadaDias) continue;
    a.push({
      id: `trello-columna-parada-${String(p.columna).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`,
      severidad: 'atencion',
      para: 'gerencia',
      titulo: `Nadie toca «${p.columna}» desde hace ${nf(p.dias)} días`,
      detalle: `Sus ${nf(p.tarjetas)} tarjetas llevan todas quietas, en ${p.tablero}. ` +
        'No es una tarjeta olvidada: es la columna entera.',
      cifra: Number(p.dias),
      seccion: 'trello',
      accion: 'Decidir si esa columna sigue viva o si lo que hay dentro ya no aplica.',
    });
  }
  return a;
}

export function adjuntarTrello(corte, trello) {
  if (!corte || !trello) return corte;
  corte.trello = trello;
  const nuevas = alertasDeTrello(trello);
  if (nuevas.length) {
    const orden = { critica: 0, atencion: 1, aviso: 2 };
    corte.alertas = [...(Array.isArray(corte.alertas) ? corte.alertas : []), ...nuevas]
      .sort((a, b) => orden[a.severidad] - orden[b.severidad]);
  }
  return corte;
}

/**
 * Las alertas de la plataforma de Cencosud.
 *
 * Deliberadamente pocas. Es una plataforma de una sola empresa y de volumen
 * conocido, y lo que hay que vigilar no es el volumen —sube y baja con los
 * grupos que abra Cencosud— sino dos cosas que significan que algo se rompió:
 * que el dato esté viejo, y que la permanencia se caiga de golpe.
 *
 * Mónica ya tiene veintidós alertas y pidió podarlas, así que esta fuente no
 * añade una por cada mes flojo.
 */
export function alertasDeCencosud(c, ahora = Date.now()) {
  if (!c || !c.por_mes) return [];
  const salida = [];
  const meses = (c.total && c.total.meses) || Object.keys(c.por_mes).sort();
  if (!meses.length) return [];

  /* Dato viejo. Lo produce un proceso diario; si lleva más de dos días sin
     correr, las cifras que se están mostrando no son de esta semana. */
  const detenida = alertaDeFuenteDetenida('cencosud', 'La lectura de Cencosud', c,
    ahora, { ir: 'cencosud', seccion: 'cencosud', accion: 'Revisar el flujo «Cencosud» en GitHub Actions.' });
  if (detenida) salida.push(detenida);

  /* La permanencia, solo sobre lo que tiene umbral. Se compara el último mes
     cerrado contra la mediana de los anteriores: un mes en curso va a medias
     y no se compara contra uno cerrado. */
  const cerrados = meses.slice(0, -1);
  const ult = cerrados[cerrados.length - 1];
  if (ult) {
    const tasa = (m) => {
      const x = c.por_mes[m];
      return x && x.permanencia_medida ? x.cumplen_permanencia / x.permanencia_medida : null;
    };
    const previas = cerrados.slice(0, -1).slice(-6).map(tasa).filter((t) => t !== null).sort((a, b) => a - b);
    const actual = tasa(ult);
    if (actual !== null && previas.length >= 3) {
      const i = Math.floor(previas.length / 2);
      const tipica = previas.length % 2 ? previas[i] : (previas[i - 1] + previas[i]) / 2;
      if (tipica > 0 && actual < tipica - 0.15) {
        salida.push({
          severidad: 'atencion',
          titulo: 'En Cencosud cayó la permanencia',
          detalle: `En ${ult} cumplió los 360 minutos el ${(100 * actual).toFixed(0)} % ` +
            `de las certificaciones medidas, cuando lo habitual es el ${(100 * tipica).toFixed(0)} %. ` +
            'Son las que en el informe de Cencosud saldrían como «revisar permanencia».',
          ir: 'cencosud',
        });
      }
    }
  }

  return salida;
}

export function adjuntarCencosud(corte, cencosud) {
  if (!corte || !cencosud) return corte;
  corte.cencosud = cencosud;
  const nuevas = alertasDeCencosud(cencosud);
  if (nuevas.length) {
    const orden = { critica: 0, atencion: 1, aviso: 2 };
    corte.alertas = [...(Array.isArray(corte.alertas) ? corte.alertas : []), ...nuevas]
      .sort((a, b) => orden[a.severidad] - orden[b.severidad]);
  }
  return corte;
}

/* El punto 7.15 del pliego: una alerta cuando un indicador queda por debajo de
   su meta. Va UNA sola alerta con la lista, no una por indicador: hoy hay siete
   en rojo y siete avisos seguidos no se leen, se cierran. Varios de ellos ya
   tienen además su alerta propia y más concreta —Alimentia, lo sin facturar,
   Trello—; esta no las reemplaza, resume. */
export function alertasDeMetas(corte) {
  if (!corte) return [];
  const r = evaluarMetas(corte);
  const rojas = r.filas.filter((f) => f.semaforo === 'rojo');
  if (!rojas.length) return [];

  const linea = (f) => {
    const v = f.valor === null ? 'sin dato' : String(f.valor).replace('.', ',');
    return `· ${f.indicador}: ${v} ${f.unidad || ''}`.trimEnd() + ` (meta ${f.meta})`;
  };

  return [{
    /* Crítica cuando la mitad o más de lo medido está en rojo: ahí el problema
       ya no es un indicador, es el mes. */
    severidad: rojas.length * 2 >= r.resumen.medidas ? 'critica' : 'atencion',
    titulo: rojas.length === 1
      ? 'Un indicador está por debajo de su meta'
      : `${rojas.length} indicadores están por debajo de su meta`,
    detalle: `De ${r.resumen.medidas} indicadores medidos, ${r.resumen.verde} cumplen la meta, `
      + `${r.resumen.amarillo} están en amarillo y ${rojas.length} en rojo:\n`
      + rojas.map(linea).join('\n')
      + `\nMetas y semáforos aprobados por BPM el 28 de noviembre de 2026.`,
    accion: 'Revisar en la reunión los que están en rojo y decidir cuáles se atacan este mes.',
    ir: 'metas',
    /* De Gerencia, y no por prudencia de más: el texto puede nombrar la meta de
       ventas, que está escrita en pesos. La vista de Equipo sigue viendo su
       tabla de semáforos, ya despojada; lo que no recibe es este resumen. */
    para: 'gerencia',
  }];
}

/* Datos de referencia del anexo que no son una medicion sino una tabla de
   consulta: lo que BPM le cobra a Cencosud por cada tramite. No generan
   alerta ni semaforo; estan para poder contestar «cuanto cobramos por una
   renovacion» sin que nadie tenga que abrir el contrato. */
export function adjuntarReferencias(corte, anexos, campos = null, derivaHistoria = null,
                                    metasPorMes = null) {
  /* P62.3 · LA META DEL MES, LO PRIMERO.
     Va al principio y fuera de todo `if` porque mas abajo esta función tiene
     un `return` temprano cuando no hay anexos, y porque participacionPorLinea
     y la tabla de metas la necesitan las dos: si cada una la resolviera por su
     cuenta volveriamos a tener la misma cifra en dos sitios, que es justo como
     empezo esto. (El 23 de diciembre la puse dentro del if de la deriva y
     `node --check` lo dio por bueno: las llaves cuadraban.) */
  if (corte) {
    const m = (corte.meses || []).find((x) => x && x.cerrado);
    const mesId = (m && m.id) || String(corte.periodo || '').slice(0, 7) || null;
    corte.meta_ventas = metaDelMes(metasPorMes, mesId);
    corte.metas_por_mes = resumenDeMetas(metasPorMes, mesId);
  }

  /* P43 y V21 · lo que BPM pide y no se puede informar. Se cuelga del corte
     para que la ficha lo escriba una sola vez y los tres caminos lo lleven. */
  if (campos && Array.isArray(campos.campos) && campos.campos.length) {
    corte.campos_que_bpm_pide = campos;
  }
  /* P39 · la serie de la deriva. Va por el mismo sitio para no anadir una
     septima llamada que haya que acordarse de poner en los tres caminos. */
  if (derivaHistoria && Array.isArray(derivaHistoria.dias) && derivaHistoria.dias.length) {
    corte.deriva_historia = derivaHistoria;
  }
  if (!corte || !anexos) return corte;
  const tarifas = tarifasDeTramites(anexos);
  if (tarifas.length) {
    corte.tarifas_tramites = {
      filas: tarifas,
      nota: notaDeTarifasDeTramites(anexos),
      aviso: 'Son las tarifas de CENCOSUD, del contrato CW2346039 y de la cotización '
        + 'complementaria de agosto de 2026. No se le aplican a los trámites de otros '
        + 'clientes: hacerlo inventaría ingreso.',
    };
  }
  /* P58 · LA PARTICIPACIÓN DE CADA LÍNEA EN LOS ÚLTIMOS 12 MESES.
   *
   * La regla la dio BPM el 28 de noviembre: 75 millones al mes repartidos por
   * la participación de cada línea en las ventas de los últimos doce.
   *
   * Parecía imposible y no lo era: el tablero publicaba el ingreso por línea
   * de UN mes, el del cruce, y de ahí salió la idea de que no había historia.
   * La hay, en lo facturado mes a mes de la cartera, y son veinticinco meses.
   *
   * Va aquí porque hace falta el anexo con el mapa de servicio a línea, y
   * aquí es donde llega. */
  if (corte.cartera && corte.cartera.facturado_por_mes) {
    corte.participacion_por_linea = participacionPorLinea(
      corte.cartera.facturado_por_mes, anexos,
      { meses: 12, meta: (corte.meta_ventas && corte.meta_ventas.ventas) || META_VENTAS_MES });
  }

  /* P44 · EL SERVICIO PRESTADO QUE ESPERA LA ORDEN DE COMPRA DEL CLIENTE.
   *
   * BPM entregó esta lista el 28 de noviembre y el tablero la recibía, la
   * cruzaba contra el mes del cruce y la dejaba en cero: las entradas son de
   * julio, septiembre y octubre, y el cruce mira noviembre, así que nunca
   * casaban. Entregaron un dato y el tablero lo enseñaba como si no existiera.
   *
   * Va como sección propia y no colgada del mes del cruce, porque es
   * justamente servicio viejo que sigue sin facturarse. */
  const esperaOC = Array.isArray(anexos.espera_orden_compra) ? anexos.espera_orden_compra : [];
  if (esperaOC.length) {
    corte.espera_orden_compra = {
      filas: esperaOC,
      personas: esperaOC.reduce((a, x) => a + Number(x.personas || 0), 0),
      valor_sin_iva: esperaOC.reduce((a, x) => a + Number(x.valor_sin_iva || 0), 0),
      clientes: [...new Set(esperaOC.map((x) => x.cliente))].length,
      fecha_del_anexo: anexos.fecha_del_anexo || null,
    };
  }

  return corte;
}

/* Las vistas derivadas y la clasificacion de empresas paradas. No calculan
   nada nuevo: reordenan lo publicado para poder mirarlo como BPM pidio. Van
   juntas porque las tres salen del mismo corte ya completo. */
/* 7.15 · El aviso de que llevamos dias habiles sin emitir una factura. Va
   aqui y no dentro del modulo que lo calcula porque es una alerta, y todas las
   alertas se arman en este archivo. */
export function alertasDeFacturacion(corte) {
  const s = (corte || {}).sin_facturar_desde;
  if (!s || s.no_medible || !s.hay_que_avisar) return [];
  const d = s.dias_habiles;
  const fest = s.festivos_en_medio || [];
  return [{
    /* Sin id esta alerta se escapaba del unico mecanismo que impide que el
       aviso a Trello cree una tarjeta nueva cada noche por lo mismo. Lleva el
       dia de la ultima factura, que es de lo que habla: mientras no se
       facture es la misma alerta, y en cuanto se facture ya no existe. */
    id: `facturacion-sin-emitir-${s.ultima_factura.fecha}`,
    severidad: d >= 6 ? 'atencion' : 'aviso',
    titulo: `${d} días hábiles sin emitir una factura`,
    detalle: `La última factura en Siigo es del ${s.ultima_factura.fecha}`
      + (s.ultima_factura.facturas_ese_dia
        ? ` (${s.ultima_factura.facturas_ese_dia} ese día).` : '.')
      + ` Son ${s.dias_corridos} días corridos y ${d} hábiles: no se cuentan los fines de `
      + 'semana ni los festivos de Colombia.'
      + (fest.length
        ? ` Hubo ${fest.length === 1 ? 'un festivo' : fest.length + ' festivos'} en medio: `
          + fest.map((f) => `${f.nombre} (${f.fecha})`).join(', ') + '.'
        : ''),
    cifra: d,
    seccion: 'cobrar',
    accion: 'Comprobar si hay facturación pendiente de emitir o si el proceso de Siigo falló.',
    ir: 'cobrar',
    para: 'gerencia',
  }];
}

/* N08 · el valor de la recompra, con la tarifa pactada. BPM vio $25.410.280,
   que era el total de vencimientos por el precio promedio. Conserva el id de
   la alerta de siempre: es el mismo aviso, con la cifra bien. */
export function alertaDeRecompra(corte) {
  const j = (corte || {}).recompra_en_juego;
  if (!j || j.no_medible || !j.personas_valoradas) return [];
  const mes = String(corte.corte || j.corte || '').slice(0, 7);
  const st = j.sin_tarifa;
  return [{
    id: `vencimientos-valor-${mes}`,
    severidad: 'aviso',
    para: 'gerencia',
    titulo: `La recompra en juego vale ${cop(j.valor)} con la tarifa pactada`,
    detalle: `Son ${nf(j.personas_valoradas)} de las ${nf(j.vencen_en_total)} certificaciones que vencen, `
      + 'cada una a la tarifa de su empresa. Es un piso: quedan sin valorar '
      + (st ? `${nf(st.personas)} de empresas sin tarifa pactada y ` : '')
      + `${nf(j.sin_empresa)} que no están en esa lista de empresas.`,
    cifra: Math.round(j.valor),
    seccion: 'vencimientos',
    accion: 'Decidir si se prioriza el canal corporativo o el particular.',
  }];
}

/* N08 · una alerta por empresa registrada dos veces. El arreglo es de la
   plataforma; lo del tablero es decirlo y no contar mal mientras tanto. */
export function alertasDeNitRepetido(corte) {
  return empresasConMismoNit((corte || {}).empresas).map((g) => ({
    id: `empresa-nit-repetido-${g.map((e) => e.codigo).sort().join('-')}`,
    severidad: 'aviso',
    para: 'gerencia',
    titulo: `${g[0].nombre} está registrada ${nf(g.length)} veces en la plataforma`,
    detalle: 'Es el mismo NIT con y sin dígito de verificación: '
      + g.map((e) => `${e.nombre} (código ${e.codigo}${ocultarDocumento(e) ? '' : `, NIT ${e.nit}`})`).join(' y ')
      + '. Cada ficha lleva sus propias certificaciones. El tablero no las suma: lo avisa.',
    cifra: g.length,
    seccion: 'empresas',
    accion: 'Decidir en la plataforma cuál ficha queda y corregir el NIT de la otra.',
  }));
}

export function adjuntarVistas(corte, carteraAyer = null, anexos = null, noSeBloquean = null,
                               vigilante = null, historiaEmpresas = null) {
  if (!corte) return corte;
  /* Si el vigilante detecto algo caido y no pudo avisar, eso va en las
     alertas: es el canal que no comparte credencial con las fuentes. */
  /* P75 · el estado del canal de aviso se cuelga del corte para que la ficha
     pueda decir si las alertas llegan a Trello o no, y qué falta. El vigilante
     ya lo mide en cada corrida; lo que no hacía era llegar a quien pregunta. */
  if (vigilante && vigilante.canal_de_aviso) {
    corte.canal_de_aviso = vigilante.canal_de_aviso;
  }
  const mudo = alertaDeVigilanteMudo(vigilante);
  if (mudo) corte.alertas = [mudo, ...(Array.isArray(corte.alertas) ? corte.alertas : [])];
  corte.inactivas = clasificar(corte, { retirados: noSeBloquean, anexos, historia: historiaEmpresas });

  /* P94 · las ventas del dia. Va aqui y no dentro del if de cartera: si la
     cartera todavia no trae el dia, la vista lo DICE en vez de desaparecer,
     que es el fallo de P71 y no se repite. */
  corte.ventas_diarias = ventasDiarias(
    (corte.cartera && corte.cartera.facturado_por_dia) || null,
    { hasta: (corte.cartera && String(corte.cartera.generado_en || '').slice(0, 10)) || null,
      empresas: (corte.conciliacion && corte.conciliacion.empresas) || null,
      cartera: corte.cartera || null });

  corte.cabecera = cabecera(corte);
  corte.recompra_en_juego = recompraEnJuego(corte, anexos);
  /* Los cortes ya publicados traen DENTRO la alerta calculada con el precio
     promedio. Se quita siempre, haya o no tarifas con que poner la buena. */
  corte.alertas = (Array.isArray(corte.alertas) ? corte.alertas : [])
    .filter((a) => !/^vencimientos-valor-/.test(a.id || ''));
  corte.ventas_por_canal = ventasPorCanal(corte);
  corte.procedencia = procedencia(corte);
  corte.mes_11 = mesOnce(corte.venc, corte.venc60);
  if (corte.cartera) {
    /* El tercer argumento es la lista de empresas del cruce: es de donde se
       rescata el nombre de los terceros que en Siigo no tienen razon social.
       adjuntarCartera corre antes que esto en los tres caminos, asi que ya
       esta puesta. */
    corte.cartera_listas = listasDeCartera(corte.cartera, null,
      (corte.conciliacion && corte.conciliacion.empresas) || null);
    corte.mora_45 = moraA45(corte.cartera, noSeBloquean, anexos,
      (corte.conciliacion && corte.conciliacion.empresas) || null);
    /* A quién le tocaría el bloqueo a los 60. Se calcula, no se ejecuta: el
       botón escribe en la plataforma de formación y eso va aparte. */
    corte.bloqueables_60 = bloqueables(corte.mora_45);
    corte.sin_facturar_desde = sinFacturarDesdeHace(corte.cartera);
    /* Se llama SIEMPRE, tambien sin cartera de ayer. La funcion devuelve un
       no_medible que explica que el flujo aparece desde el segundo corte, y
       antes ese mensaje se tiraba: la seccion desaparecia sin decir por que,
       que es justo lo que hace pensar que algo no esta hecho. */
    corte.cartera_flujo = flujoDeCartera(corte.cartera, carteraAyer);
  }
  const nuevas = [...alertasDeInactivas(corte.inactivas), ...alertasDeFacturacion(corte),
                  ...alertaDeRecompra(corte), ...alertasDeNitRepetido(corte)];
  if (nuevas.length) {
    const orden = { critica: 0, atencion: 1, aviso: 2 };
    corte.alertas = [...(Array.isArray(corte.alertas) ? corte.alertas : []), ...nuevas]
      .sort((a, b) => orden[a.severidad] - orden[b.severidad]);
  }
  return corte;
}

export function adjuntarMetas(corte, lista39 = null) {
  if (!corte) return corte;
  corte.metas = evaluarMetas(corte);
  if (lista39) {
    corte.indicadores_39 = cobertura39(lista39, corte.metas);
    /* Y los 39 UNO POR UNO, con su cifra o con el motivo y el dueño del dato.
       cobertura39() da los conteos por grupo, que es lo único que había y es
       lo que llevó a BPM a reportar que 25 indicadores «no se ven»: no se
       veían porque el dato no los nombraba. */
    corte.indicadores_39_detalle = evaluar39(corte, lista39);
  }
  const nuevas = alertasDeMetas(corte);
  if (nuevas.length) {
    const orden = { critica: 0, atencion: 1, aviso: 2 };
    corte.alertas = [...(Array.isArray(corte.alertas) ? corte.alertas : []), ...nuevas]
      .sort((a, b) => orden[a.severidad] - orden[b.severidad]);
  }
  return corte;
}

export function adjuntarCartera(corte, cartera, conciliacion) {
  if (!corte) return corte;
  if (cartera) corte.cartera = cartera;
  if (conciliacion) corte.conciliacion = conciliacion;
  const nuevas = [...(cartera ? alertasDeCartera(cartera) : []),
                  ...(conciliacion ? alertasDeConciliacion(conciliacion) : [])];
  /* La de dato viejo va primera dentro de su severidad, y no por capricho:
     dice que las cifras con las que estan hechas las demas pueden no ser de
     hoy. Leer «Cencosud debe el 36 %» antes de saber que ese 36 % es de
     anteayer es el orden equivocado. El sort de JavaScript es estable, asi
     que basta ponerla delante. */
  const frescura = alertasDeFrescura(cartera, conciliacion);
  if (nuevas.length || frescura.length) {
    const orden = { critica: 0, atencion: 1, aviso: 2 };
    corte.alertas = [...frescura, ...(Array.isArray(corte.alertas) ? corte.alertas : []), ...nuevas]
      .sort((a, b) => orden[a.severidad] - orden[b.severidad]);
  }
  return corte;
}

/** Solo las que puede ver el equipo: ninguna que nombre pesos ni personas. */
export const alertasParaEquipo = (alertas) =>
  (alertas || []).filter((a) => a.para !== 'gerencia');

/** Resumen corto, para el asunto de un correo o el título de una tarjeta. */
export function resumirAlertas(alertas) {
  const n = (s) => (alertas || []).filter((a) => a.severidad === s).length;
  return { criticas: n('critica'), atencion: n('atencion'), avisos: n('aviso'), total: (alertas || []).length };
}
