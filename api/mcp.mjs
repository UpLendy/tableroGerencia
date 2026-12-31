/* ---------------------------------------------------------------------------
 * /api/mcp — el tablero, para el Claude de la Dirección.
 *
 * Lo que decide qué contestar está en scripts/mcp.mjs y es una función pura.
 * Aquí solo va lo que necesita el mundo exterior: leer el token, comprobar
 * el origen, traer el corte y ejecutar la herramienta que toque.
 *
 * Es de SOLO LECTURA y de una sola vista. El token es fijo y lleva el rol
 * de Dirección pegado, así que quien tenga ese token ve lo que ve la
 * Dirección: la cartera con nombre y apellido de cada cliente, lo que falta
 * por facturar y el trabajo de cada persona. No hay forma de que un MCP con
 * token compartido distinga quién pregunta —eso exigiría OAuth— así que el
 * token es el perímetro entero y se revoca cambiando la variable.
 *
 * Y devuelve TEXTO, no JSON crudo. Todas las barandas de este proyecto están
 * escritas en la prosa: que un mes en curso va a medias, que la cartera es
 * bruta, que un cliente que aparece por primera vez no es uno perdido. Si se
 * mandaran los números pelados, el modelo del otro lado los recompondría a
 * su manera y afirmaría con soltura justo lo que llevamos meses impidiendo.
 * ------------------------------------------------------------------------- */
import { traerTodasLasFuentes } from '../scripts/llamadas.mjs';
import { armarConCerrados } from '../scripts/construir.mjs';
import { leerCartera, leerCarteraAyer, leerConciliacion, leerTrello, leerCencosud, leerAnexos, leerCamposQueBpmPide, leerDerivaHistoria, leerHistoriaEmpresas, leerMetas, leerNoSeBloquean, leerVigilante, leerIndicadores39, leerMesesCerrados } from '../scripts/datos.mjs';
import { adjuntarCartera, adjuntarTrello, adjuntarCencosud, adjuntarMetas, adjuntarReferencias, adjuntarVistas } from '../scripts/alertas.mjs';
import { fichaDelCorte } from './chat.mjs';
import { responder, resultado, tokenValido, ERR } from '../scripts/mcp.mjs';

export const config = { maxDuration: 60 };

/** Parte la ficha en secciones por sus títulos de nivel dos. */
export function secciones(texto) {
  const fuera = new Map();
  let actual = '(cabecera)', buf = [];
  for (const l of String(texto).split('\n')) {
    const m = /^## (.+)$/.exec(l);
    if (m) { fuera.set(actual, buf.join('\n').trim()); actual = m[1]; buf = []; continue; }
    buf.push(l);
  }
  fuera.set(actual, buf.join('\n').trim());
  return fuera;
}

/** Las secciones cuyo título empiece por alguno de estos trozos. */
const tomar = (mapa, prefijos) => {
  const partes = [];
  for (const [titulo, cuerpo] of mapa) {
    if (titulo === '(cabecera)') { partes.push(cuerpo); continue; }
    if (prefijos.some((p) => titulo.startsWith(p))) partes.push(`## ${titulo}\n${cuerpo}`);
  }
  return partes.filter(Boolean).join('\n\n');
};

export const HERRAMIENTAS = {
  corte_del_mes: {
    name: 'corte_del_mes',
    title: 'El corte del mes',
    description:
      'Las cifras de cabecera de BPM: certificaciones y personas del mes, índice de salud, ' +
      'comparativo contra el año pasado y la serie mensual. Trae además cada indicador contra ' +
      'la meta que aprobó BPM el 28 de noviembre, con su semáforo, y cuáles de esas metas no ' +
      'se pueden medir todavía y por qué. Usar para «cómo vamos», «cumplimos la meta» o ' +
      'cualquier pregunta por un indicador y su objetivo. Incluye cómo comparar un mes en ' +
      'curso contra uno cerrado, que no se hace con los totales en bruto. Trae también los ' +
      'cursos con movimiento del catálogo y de dónde vienen los registros (UTM). Trae además, ' +
      'con la serie día a día que lo demuestra, por qué la cifra de un mes YA CERRADO cambia de ' +
      'un día para otro: no se pierde ninguna certificación, se le cambia la fecha a algunas al ' +
      'renovar. Usar cuando pregunten por certificaciones perdidas o por qué un mes ya no dice ' +
      'lo mismo que antes. Explica además por qué el corte se paró algunos días de noviembre y ' +
      'diciembre, qué lo causó y cómo se resolvió, y qué falta para que las alertas lleguen a ' +
      'Trello. Trae además las ventas DÍA a día: cuánto se facturó cada día, quién compró ' +
      'ese día ordenado de mayor a menor y cómo va el promedio diario contra el del mes ' +
      'anterior en los mismos días.',
    inputSchema: { type: 'object', additionalProperties: false },
    /* «Metas» va aquí y no en una herramienta nueva a propósito: añadir una
       obliga a quitar y volver a poner el conector en el Claude de Gerencia,
       porque la lista de herramientas se queda en cache. Un semáforo no vale
       ese trastorno. */
    correr: (corte) => tomar(secciones(fichaDelCorte(corte)), [
      'Meses del corte', 'CÓMO COMPARAR', 'Metas', 'Índice de salud', 'Comparativo', 'Serie mensual',
      'Los 39 indicadores de Dirección',
      /* 2026-12-22: estas dos salian en la ficha y no las servia NINGUNA
         herramienta, de modo que para quien revisa por el conector no
         existian. Ver la prueba pruebas/mcp-sin-huerfanas.mjs. */
      'Cursos con movimiento', 'Origen de los registros',
      /* P94 · las ventas por dia. Van en el corte del mes porque son la misma
         facturacion que ya sirve esta herramienta, solo que sin tirar el dia. */
      'Ventas del día',
      /* P39 · por qué una cifra de un mes cerrado cambia de un día para otro.
         Va aquí porque es de los meses del corte, que es lo que sirve esta
         herramienta, y porque es la respuesta a la pregunta que más veces nos
         han hecho: «¿por qué ya no dice lo mismo?». */
      'Certificaciones que se mueven',
      /* P72 · por qué se paró el corte en noviembre y diciembre. Va aquí
         porque la pregunta es sobre el corte, y porque sin la explicación esas
         paradas se leen como que el tablero es inestable, cuando la causa está
         en el escudo del hosting de BPM. */
      'Por qué se paró el corte',
      /* P73 y P75 · van con el corte porque las dos son sobre el corte diario:
         dónde vive y cómo avisa cuando falla. */
      'Corte diario en el Drive',
    ]),
  },
  cencosud: {
    name: 'cencosud',
    title: 'La plataforma de Cencosud',
    description:
      'Las certificaciones de la plataforma propia de Cencosud, mes a mes: cuántas se ' +
      'completaron, cuántas PERSONAS distintas se certificaron (no es lo mismo: una persona ' +
      'puede completar dos programas el mismo mes) y cuántas llegan a los 360 minutos de ' +
      'dedicación que exige el informe de Cencosud. Es una plataforma APARTE de la de ' +
      'formación: sus cifras no se suman a las del corte del mes. Usar para cualquier ' +
      'pregunta sobre Cencosud, manipulación de alimentos, cárnicos o medicamentos OTC.',
    inputSchema: { type: 'object', additionalProperties: false },
    /* «La serie por mes» va con tres almohadillas dentro de este mismo
       bloque, asi que no es una seccion aparte y no hay que nombrarla. */
    correr: (corte) => tomar(secciones(fichaDelCorte(corte)), ['Cencosud']),
  },
  empresas: {
    name: 'empresas',
    title: 'Las empresas y su volumen',
    description:
      'La lista completa de empresas clientes con cuántas certificaciones hizo cada una, mes ' +
      'a mes, su NIT, cuáles dejaron de certificar y cuáles aparecen por primera vez. Usar ' +
      'para cualquier pregunta sobre qué empresas hicieron o dejaron de hacer algo.',
    inputSchema: { type: 'object', additionalProperties: false },
    correr: (corte) => tomar(secciones(fichaDelCorte(corte)), [
      'Lista COMPLETA', 'Empresas que aparecen', 'Empresas sin una sola',
      /* Añadida el 2026-12-22: estaba en la ficha y no llegaba al conector,
         y es de empresas, que es lo que sirve esta herramienta. */
      'Empresas que dejaron de certificar',
    ]),
  },
  cuentas_por_cobrar: {
    name: 'cuentas_por_cobrar',
    title: 'Lo que deben los clientes',
    description:
      'La cartera leída de Siigo: cuánto hay por cobrar, repartido por antigüedad, y la lista ' +
      'completa de clientes con saldo. Trae además quién lleva más de 45 días de mora y a quién ' +
      'alcanza el bloqueo a los 60, con DOS cifras por cliente —lo que debe y lo que de verdad ' +
      'está vencido— y los días contados desde la factura y desde el vencimiento. Es cartera ' +
      'Trae además el flujo del día: cuánta mora entró y cuánta se recuperó contra el corte ' +
      'anterior, cliente por cliente. Es ' +
      'BRUTA, sin descontar anticipos ni saldos a favor, así que no es la cartera neta de ' +
      'contabilidad.',
    inputSchema: { type: 'object', additionalProperties: false },
    /* Hasta el 22 de diciembre de 2026 esta herramienta devolvía solo la sección
       «Cuentas por cobrar». La mora y el bloqueo se calculaban en cada corte y
       no salían por ninguna herramienta del conector, así que para quien revisa
       por la conexión —como hace BPM— sencillamente no existían. */
    correr: (corte) => tomar(secciones(fichaDelCorte(corte)),
      ['Cuentas por cobrar', 'Mora ·', 'Bloqueo por mora', 'Cartera · las dos listas',
       /* P71 · el flujo del día. Entra aquí el 2026-12-23: la sección existía
          en la ficha y no la servía nadie, y además solo aparecía cuando había
          con qué compararla, de modo que casi nunca. */
       'Flujo de cartera del día']) ||
      'La lectura de Siigo no está disponible en este corte.',
  },
  sin_facturar: {
    name: 'sin_facturar',
    title: 'Certificado contra facturado',
    description:
      'Qué se certificó y qué se facturó, del mes cerrado y acumulado en seis meses, con las ' +
      'empresas a las que falta facturarles y cuántos meses llevan. El saldo acumulado es la ' +
      'medida buena del atraso; el mes suelto confunde cadencia con facturación no hecha. ' +
      'Incluye el ingreso por línea de negocio, el reparto de las ventas del mes por canal ' +
      '(empresa y particular) y de dónde sale cada cifra de dinero del tablero. Usar para ' +
      'cualquier pregunta por ingreso, margen, línea de negocio o reparto de ventas. Trae ' +
      'también el servicio ya prestado que espera la orden de compra del cliente, que NO es ' +
      'facturación pendiente de BPM y va aparte. Y, en su propia lista, los clientes que BPM dio ' +
      'por retirados, que no entran en ninguna cifra de «sin facturar».',
    inputSchema: { type: 'object', additionalProperties: false },
    correr: (corte) => tomar(secciones(fichaDelCorte(corte)),
      ['Certificado contra facturado', 'Saldo acumulado',
       /* P53 · en su propia seccion: no son facturacion pendiente. */
       'Clientes retirados',
       /* Las tres llegaron aquí el 2026-12-22 porque no las servía nadie. Son
          las secciones de dinero, y es donde las busca quien pregunta por
          ingreso, margen o reparto de ventas. */
       'Ingreso por línea', 'Ventas del mes por canal', 'De dónde sale cada cifra',
       /* P44 · el servicio prestado que espera la OC del cliente. Va con el
          cruce porque la pregunta que lo trae es siempre la misma —«¿qué falta
          por facturar?»— y la respuesta tiene que separar lo que depende de
          BPM de lo que depende del cliente. */
       'Servicio prestado en espera de orden de compra']) ||
      'El cruce contra Siigo no está disponible en este corte.',
  },
  trello: {
    name: 'trello',
    title: 'El trabajo del equipo',
    description:
      'Las tarjetas de Trello de BPM: cuántas hay pendientes, cuáles llevan tiempo vencidas y ' +
      'en qué columna, y qué columnas no toca nadie. En estos tableros el responsable es el ' +
      'nombre de la columna, no un miembro asignado.',
    inputSchema: { type: 'object', additionalProperties: false },
    correr: (corte) => tomar(secciones(fichaDelCorte(corte)), ['Trello']) ||
      'La lectura de Trello no está disponible en este corte.',
  },
  vencimientos: {
    name: 'vencimientos',
    title: 'Certificados que vencen y renovación',
    description:
      'Cuántos certificados vencen en los próximos treinta días, de qué empresas, y la tasa ' +
      'de renovación que se puede afirmar. La tasa de una cohorte cuya ventana sigue abierta ' +
      'no es una tasa y no debe presentarse como tal. Trae además cuánto dinero está en juego ' +
      'en esas renovaciones, los certificados en su mes 11 de vigencia y el reparto entre ' +
      'clientes nuevos y recompra.',
    inputSchema: { type: 'object', additionalProperties: false },
    correr: (corte) => tomar(secciones(fichaDelCorte(corte)),
      ['Vencimientos', 'Renovación',
       /* Añadidas el 2026-12-22: las tres hablan de lo mismo que esta
          herramienta y ninguna llegaba al conector. «Lo que está en juego»
          es la cifra de dinero de la renovación, que es justo lo que se
          pregunta después de ver cuántos vencen. */
       'Lo que está en juego', 'Certificados en su mes 11', 'Clientes nuevos y recompra']),
  },
  operacion: {
    name: 'operacion',
    title: 'Trámites, Alimentia y calidad del dato',
    description:
      'La plataforma de trámites INVIMA (carga de ingenieros, duración, etapas), el uso de ' +
      'Alimentia por empresa, y la calidad del dato del tablero con lo que la descuenta. ' +
      'Incluye las tarifas de los trámites y los campos que BPM ha pedido como indicador y que ' +
      'hoy no se pueden informar, con el motivo de cada uno: la sede (existe en la base pero no ' +
      'la expone ningún endpoint, y está vacía en el 97 %) y el vendedor de la factura (sí se ' +
      'lee, y viene puesto en 9 de 4.057). Usar cuando pregunten por sede, sucursal, punto, ' +
      'vendedor o ventas por vendedor: la respuesta NO es cero. Usar también cuando pregunten ' +
      'por los tiempos de las etapas, el plazo de los trámites por grupo, los documentos por ' +
      'corregir y su motivo, la tasa de éxito de las evaluaciones, los procesos pausados o la ' +
      'complejidad de los trámites.',
    inputSchema: { type: 'object', additionalProperties: false },
    correr: (corte) => tomar(secciones(fichaDelCorte(corte)),
      ['Plataforma de trámites', 'Alimentia', 'Calidad del dato', 'Universo',
       /* Añadida el 2026-12-22. Estaba en la ficha y no la servía nadie. */
       'Tarifas de los trámites',
       /* P43 y V21: lo que BPM pide y no se puede informar. Va con calidad del
          dato porque es de la misma familia: no es una cifra, es el estado de
          un dato que falta y de quién depende llenarlo. */
       'Campos que BPM pidió']),
  },
  alertas: {
    name: 'alertas',
    title: 'Lo que hay que mirar',
    description:
      'Las alertas vigentes del tablero, de más grave a menos: qué pasa, por qué importa y ' +
      'qué hacer. Cubre volumen, vencimientos, cartera, facturación pendiente, trámites, ' +
      'Alimentia y Trello. Avisa también cuando una de las fuentes lleva demasiado sin ' +
      'leerse, con las mismas tolerancias del vigilante: si sale esa alerta, las cifras de ' +
      'esa fuente son de la fecha que indica y no de hoy.',
    inputSchema: { type: 'object', additionalProperties: false },
    correr: (corte) => {
      const al = corte.alertas || [];
      if (!al.length) return 'Ningún umbral superado en este corte.';
      const sev = { critica: 'CRÍTICA', atencion: 'Atención', aviso: 'Aviso' };
      return [
        `Alertas del corte del ${corte.corte}: ${al.length}.`,
        '',
        ...al.map((a) => [
          `[${sev[a.severidad] || a.severidad}] ${a.titulo}`,
          a.detalle ? `  ${a.detalle}` : '',
          a.accion ? `  Qué hacer: ${a.accion}` : '',
        ].filter(Boolean).join('\n')),
      ].join('\n');
    },
  },
};

const origenValido = (req) => {
  const o = req.headers.origin;
  if (!o) return true;            // las peticiones de servidor no llevan Origin
  const h = req.headers.host || '';
  try { return new URL(o).host === h; } catch { return false; }
};

/* El campo de cabeceras de Claude manda el valor tal cual se escribe, y ahi
   es facil dejarse el «Bearer» o pegar un salto de linea. Se acepta con
   esquema y sin el, y se recorta: rechazar por un espacio seria hacer
   perder media tarde a alguien por nada. */
const tokenDe = (req) => {
  const a = String(req.headers.authorization || '').trim();
  if (a) {
    const m = /^Bearer\s+(.+)$/i.exec(a);
    return (m ? m[1] : a).trim();
  }
  const x = req.headers['x-tablero-token'];
  return x ? String(x).trim() : null;
};

export default async function handler(req, res) {
  /* Ninguna respuesta de este endpoint se guarda en ninguna caché, y menos
     en una compartida. Todas dependen del token: el saludo cambia de nombre
     y de instrucciones según lo haya o no, y tools/list devuelve el catálogo
     entero del negocio de BPM. Sin estas dos cabeceras, una caché en el
     camino puede guardar la respuesta del sondeo anónimo —que es siempre la
     primera, porque la aplicación sondea ANTES de pedir la credencial— y
     servírsela luego a quien sí se autenticó. El síntoma no se parece a un
     problema de caché: la persona solo ve «no se pudieron recargar las
     herramientas». */
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization, X-Tablero-Token, MCP-Protocol-Version');

  /* Esta revisión quitó el canal de GET. Lo que llegue por ahí es un cliente
     viejo, y la norma dice que se le conteste 405. */
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ jsonrpc: '2.0', id: null,
      error: { code: ERR.metodo, message: 'Este servidor solo admite POST' } });
  }

  let cuerpo;
  try { cuerpo = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}; }
  catch {
    return res.status(400).json({ jsonrpc: '2.0', id: null,
      error: { code: ERR.parse, message: 'El cuerpo no es JSON' } });
  }

  /* Durante la puesta en marcha esto escribia una linea por peticion, que
     fue lo que permitio ver que el conector hablaba la revision anterior.
     Ya conectado, una linea por peticion es ruido: se guarda solo para lo
     que sale mal, que es cuando hace falta. Nunca el token: solo si venia y
     las longitudes, que es lo que distingue «no llega» de «mal copiado». */
  const registrar = (estado, error) => {
    const h = req.headers || {};
    console.log('[mcp] rechazo', estado, JSON.stringify({
      motivo: error && error.message,
      metodo: cuerpo && cuerpo.method,
      version_cabecera: h['mcp-protocol-version'] || null,
      mcp_method: h['mcp-method'] || null,
      trae_token: Boolean(h.authorization || h['x-tablero-token']),
      largo_recibido: (tokenDe(req) || '').length,
      largo_esperado: String(process.env.MCP_TOKEN || '').length,
      agente: h['user-agent'] || null,
    }));
  };

  const d = responder(cuerpo, req.headers || {}, {
    herramientas: HERRAMIENTAS,
    autorizado: tokenValido(tokenDe(req), process.env.MCP_TOKEN),
    origenValido: origenValido(req),
  });

  if (!d.ejecutar) {
    if (d.estado >= 400) registrar(d.estado, d.cuerpo && d.cuerpo.error);
    if (d.cuerpo === null) return res.status(d.estado).end();
    return res.status(d.estado).json(d.cuerpo);
  }

  /* Solo aquí se tocan los datos, y solo después de que el token valiera. */
  try {
    const periodo = new Date().toISOString().slice(0, 7);
    const { muestras, fallaron } = await traerTodasLasFuentes(periodo);
    /* Con los meses cerrados aplicados. Sin esto, este camino publicaba la
       cifra viva de un mes ya informado —fue lo que BPM leyo el 22 de
       diciembre de 2026— y ademas se quedaba sin deriva, asi que no salia ni
       la alerta de la diferencia ni el rotulo que la explica. */
    const { corte } = armarConCerrados({ muestras, fallaron, registro: await leerMesesCerrados() });
    /* Se lee en vivo y se dice. Sin esto la ficha lo rotulaba «corte publicado»,
       y del 28 al 30 de diciembre de 2026, con el corte sin publicarse, parecia
       que habia una segunda copia en alguna parte. */
    corte.origen = 'vivo';
    const [cartera, carteraAyer, conciliacion, trello, cencosud, anexos, camposBpm, derivaHistoria, noSeBloquean, lista39, vigilante, historiaEmpresas, metasPorMes] = await Promise.all([
      leerCartera(), leerCarteraAyer(), leerConciliacion(), leerTrello(), leerCencosud(), leerAnexos(), leerCamposQueBpmPide(), leerDerivaHistoria(), leerNoSeBloquean(), leerIndicadores39(), leerVigilante(), leerHistoriaEmpresas(), leerMetas(),
    ]);
    adjuntarCartera(corte, cartera, conciliacion);
    adjuntarTrello(corte, trello);
    adjuntarCencosud(corte, cencosud);
    /* Al final: las metas se evaluan sobre el corte ya completo. */
    adjuntarReferencias(corte, anexos, camposBpm, derivaHistoria, metasPorMes);
    adjuntarVistas(corte, carteraAyer, anexos, noSeBloquean, vigilante, historiaEmpresas);
    adjuntarMetas(corte, lista39);
    const texto = HERRAMIENTAS[d.ejecutar.nombre].correr(corte, d.ejecutar.argumentos);
    return res.status(200).json(resultado(d.ejecutar.id, texto, false, d.antiguo === true));
  } catch (e) {
    /* Que una herramienta falle no es un error del protocolo: es un
       resultado con isError, y el modelo del otro lado puede decirlo. */
    console.error('[mcp]', e);
    return res.status(200).json(resultado(d.ejecutar.id,
      'No se pudo leer el tablero en este momento: ' + e.message, true, d.antiguo === true));
  }
}
