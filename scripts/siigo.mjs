/* ---------------------------------------------------------------------------
 * siigo.mjs — hablar con Siigo, de solo lectura.
 *
 * Es la cuarta fuente del tablero, después de formación, trámites y
 * Alimentia, y la única que es contabilidad: lo que aquí se lea sale en
 * cifras que BPM usa para cobrar. Por eso este módulo es más estricto que
 * los otros tres.
 *
 * SOLO LECTURA, y no por disciplina sino por construcción: pedir() emite
 * GET y no acepta otro método. La única petición que no es GET en todo el
 * módulo es la de autenticación, que está escrita aparte y a la vista. La
 * cotización excluye escribir en Siigo en dos lugares; esto lo hace difícil
 * de incumplir por accidente.
 *
 * Tres cosas que se aprendieron probando contra la cuenta real y que
 * conviene no volver a descubrir:
 *
 *   · El token dura 24 horas. Pedir uno por llamada desperdicia la mitad
 *     del cupo, así que se reutiliza mientras valga.
 *   · El límite es de 100 peticiones por minuto en una empresa real y 10 en
 *     la de pruebas. La documentación recomienda retirada exponencial ante
 *     el error requests_limit, y con 10 por minuto eso no es teórico.
 *   · Siigo pide esperar al menos 120 segundos antes de cortar una
 *     conexión, así que el tiempo de espera es generoso a propósito.
 *
 * Las credenciales van en el entorno y nunca en el código ni en el
 * repositorio, igual que los tres tokens que ya maneja el tablero.
 * ------------------------------------------------------------------------- */

export const REGLA = 'siigo-v1';

const BASE = process.env.SIIGO_API_BASE || 'https://api.siigo.com';

/** El NIT genérico de consumidor final. No es una empresa: es el canal
 *  particular entero bajo un solo tercero, y por eso sus cantidades no son
 *  certificaciones sino ventas agregadas. */
export const CONSUMIDOR_FINAL = '222222222';

/** Reintentos ante cupo agotado o Siigo caído, con la espera doblándose.
 *
 *  2026-12-22: el Action de la cartera murió con «HTTP 500» en /v1/invoices
 *  después de 64 segundos de barrido, y se perdió la extracción entera.
 *
 *  La causa no fue que faltara el reintento: ya existía. Fue que la ventana
 *  era de TREINTA SEGUNDOS (2+4+8+16) en un proceso que corre cada DOS HORAS.
 *  Un parpadeo de medio minuto del lado de Siigo bastaba para tumbar el
 *  barrido completo y dejar la cartera de ayer sin que nadie lo pidiera.
 *
 *  Aquí el que espera no es una persona mirando una pantalla: es un proceso
 *  de fondo al que no le cuesta nada esperar cuatro minutos. Con 7 reintentos
 *  la ventana pasa a 2+4+8+16+32+64+128 = 254 s, algo más de cuatro minutos,
 *  que cubre el parpadeo típico y sigue muy por debajo del hueco de dos horas
 *  hasta la siguiente corrida.
 *
 *  Lo que NO se hace, a propósito: publicar una cartera a medias. Si faltan
 *  páginas de facturas los saldos salen mal, y una cartera equivocada es
 *  exactamente de lo que se quejó la Gerencia. Más vale morir con ruido y
 *  conservar la de ayer, que es lo que hace `process.exit(1)` aguas arriba.
 *  El vigilante ya marca «día saltado» cuando el dato no se renueva. */
const REINTENTOS = 7;
const ESPERA_BASE_MS = 2000;
const TIEMPO_MAX_MS = 130000;

/** La ventana total de espera, en milisegundos. Existe para que una prueba
 *  pueda fijarla: si alguien vuelve a bajar los reintentos, la prueba cae en
 *  vez de que nos enteremos por un Action muerto seis semanas después. */
export function ventanaDeReintentosMs() {
  let t = 0;
  for (let i = 0; i < REINTENTOS; i++) t += ESPERA_BASE_MS * 2 ** i;
  return t;
}

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

export function faltaConfiguracion() {
  const faltan = [];
  if (!process.env.SIIGO_USERNAME) faltan.push('SIIGO_USERNAME');
  if (!process.env.SIIGO_ACCESS_KEY) faltan.push('SIIGO_ACCESS_KEY');
  if (!process.env.SIIGO_PARTNER_ID) faltan.push('SIIGO_PARTNER_ID');
  return faltan;
}

/**
 * Un cliente con el token ya resuelto. Se crea uno por corrida.
 * No guarda nada en disco y no imprime las credenciales en ningún caso.
 */
/* ---------------------------------------------------------------------------
 * ACOTAR POR FECHA, EN EL CLIENTE.
 *
 * Siigo acepta `date_start` y `date_end` y los IGNORA en /v1/purchases,
 * /v1/credit-notes y /v1/vouchers: devuelve el historico completo, sin error y
 * sin aviso. Comprobado el 14 de diciembre de 2026 pidiendo un solo dia, el
 * 2026-12-01: devolvio 864 compras, 560 notas credito y 3.107 recibos, los
 * mismos que pidiendo cualquier otra ventana, y la primera compra del resultado
 * estaba fechada el 29 de octubre.
 *
 * Lo que costo no verificarlo: a BPM se le informo un costo de ventas de
 * «octubre y noviembre» de $64.822.219 que en realidad eran cuatro anos. Los
 * dos meses son $4.038.110. Un factor de dieciseis, y nadie lo vio porque nada
 * comprobaba que lo que volvia estuviera dentro de lo que se pidio.
 *
 * Asi que se acota aqui, por la fecha propia de cada documento, y se CUENTA lo
 * que se descarta en vez de descartarlo en silencio. Un documento sin fecha no
 * se cuela: se descarta y se cuenta aparte, porque uno que no dice cuando
 * ocurrio no se puede imputar a ningun periodo.
 *
 * Los contadores viajan como propiedades del arreglo devuelto. No salen en el
 * JSON —`JSON.stringify` las ignora— y por eso no cambian la forma de nada;
 * estan para que quien extrae pueda publicarlas y para el log.
 * ------------------------------------------------------------------------- */
export function acotarPorFecha(lista, desde, hasta, ruta = '') {
  const dentro = [];
  let fuera = 0, sinFecha = 0;
  for (const x of lista || []) {
    const f = String((x && x.date) || '').slice(0, 10);
    if (!f) { sinFecha++; continue; }
    if (f < desde || f > hasta) { fuera++; continue; }
    dentro.push(x);
  }
  dentro.fuera_de_la_ventana = fuera;
  dentro.sin_fecha = sinFecha;
  dentro.ventana = { desde, hasta };
  dentro.devueltos_por_la_api = (lista || []).length;
  if (fuera || sinFecha) {
    console.warn(`  [siigo] ${ruta}: la API devolvio ${(lista || []).length} documentos y solo `
      + `${dentro.length} caen en ${desde}..${hasta} `
      + `(${fuera} fuera de la ventana, ${sinFecha} sin fecha). `
      + 'La API no acota por fecha; se acota aqui.');
  }
  return dentro;
}

export async function crearCliente() {
  const faltan = faltaConfiguracion();
  if (faltan.length) {
    throw new Error('Siigo: faltan variables de entorno · ' + faltan.join(', '));
  }

  const socio = process.env.SIIGO_PARTNER_ID;
  let token = null;
  let vence = 0;

  async function autenticar() {
    /* La única petición que no es GET en todo el módulo. */
    const res = await fetch(new URL('/auth', BASE), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Partner-Id': socio },
      body: JSON.stringify({
        username: process.env.SIIGO_USERNAME,
        access_key: process.env.SIIGO_ACCESS_KEY,
      }),
      signal: AbortSignal.timeout(TIEMPO_MAX_MS),
    });
    const texto = await res.text();
    if (!res.ok) {
      /* El cuerpo del error de Siigo no trae credenciales, pero se recorta
         igual: un log que crece sin control es un log que nadie lee. */
      throw new Error(`Siigo /auth: HTTP ${res.status} · ${texto.slice(0, 300)}`);
    }
    const j = JSON.parse(texto);
    if (!j.access_token) throw new Error('Siigo /auth: la respuesta no trae access_token');
    token = j.access_token;
    /* Un minuto de margen: si el token vence a mitad de la paginación, la
       corrida se cae por un segundo de diferencia de reloj. */
    vence = Date.now() + (Number(j.expires_in || 86400) - 60) * 1000;
    return j;
  }

  const datosAuth = await autenticar();

  async function pedir(ruta, params = {}, intento = 0) {
    if (!token || Date.now() >= vence) await autenticar();

    const url = new URL(ruta, BASE);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }

    let res;
    try {
      res = await fetch(url, {
        /* GET fijo. No hay forma de que este módulo escriba en la
           contabilidad del cliente por un parámetro mal puesto. */
        method: 'GET',
        headers: { Accept: 'application/json', 'Partner-Id': socio, Authorization: token },
        signal: AbortSignal.timeout(TIEMPO_MAX_MS),
      });
    } catch (e) {
      throw new Error(`Siigo ${ruta}: no respondió · ${e.message}`);
    }

    const texto = await res.text();

    if (!res.ok) {
      const cupo = res.status === 429 || /requests_limit/i.test(texto);
      const caido = res.status >= 500 || /service_unavailable|request_timeout/i.test(texto);
      if ((cupo || caido) && intento < REINTENTOS) {
        await dormir(ESPERA_BASE_MS * 2 ** intento);
        return pedir(ruta, params, intento + 1);
      }
      /* unauthorized puede ser token vencido O usuario bloqueado del lado de
         Siigo. No es lo mismo y reintentar no arregla lo segundo, así que se
         distingue en el mensaje para que quien lea el log no pierda el rato. */
      if (res.status === 401 && intento < 1) {
        token = null;
        return pedir(ruta, params, intento + 1);
      }
      if (res.status === 401) {
        /* El cuerpo se descartaba, y es justo donde Siigo dice POR QUE. Un
           401 tras renovar el token puede ser el usuario bloqueado, el plan
           sin permiso sobre facturas o un Partner-Id que ya no vale, y cada
           uno se arregla en un sitio distinto. Sin el cuerpo, el log decia
           «puede ser» y habia que adivinar; con el, se sabe.

           Se recorta a 300 caracteres y NUNCA lleva credenciales: lo que
           devuelve Siigo aqui es un codigo y un mensaje, no lo que se envio. */
        throw new Error('Siigo ' + ruta + ': no autorizado después de renovar el token. ' +
          'La autenticación sí funcionó, así que el usuario y la clave valen; ' +
          'lo que falla es el permiso sobre este recurso. ' +
          'Puede ser el usuario bloqueado, el plan sin acceso a facturas o el Partner-Id. ' +
          'Siigo responde: ' + (texto ? texto.slice(0, 300) : '(sin cuerpo)'));
      }
      throw new Error(`Siigo ${ruta}: HTTP ${res.status} · ${texto.slice(0, 300)}`);
    }

    try { return JSON.parse(texto); }
    catch { throw new Error(`Siigo ${ruta}: la respuesta no es JSON · ${texto.slice(0, 200)}`); }
  }

  /** Recorre todas las páginas de un listado. */
  async function paginar(ruta, params = {}, tope = 200) {
    const todo = [];
    let pagina = 1, total = null;
    do {
      const r = await pedir(ruta, { ...params, page: pagina, page_size: 100 });
      total = Number(r?.pagination?.total_results ?? 0);
      const lote = r?.results || [];
      todo.push(...lote);
      if (!lote.length) break;
      pagina++;
    } while (todo.length < total && pagina <= tope);
    return todo;
  }

  return {
    regla: REGLA,
    duracionToken: Number(datosAuth.expires_in || 0),

    /** Facturas de venta del periodo, sin las anuladas. */
    async facturas(desde, hasta) {
      if (!desde || !hasta) throw new Error('facturas(): hace falta el periodo.');
      const todas = acotarPorFecha(
        await paginar('/v1/invoices', { date_start: desde, date_end: hasta }),
        desde, hasta, '/v1/invoices');
      /* Una factura anulada que se cuente infla el mes. El campo existe y se
         usa; no se descubre después cuando el cruce no cuadre. */
      const vigentes = todas.filter((f) => f.annulled !== true);
      return {
        todas,
        vigentes,
        acotado: {
          devueltos_por_la_api: todas.devueltos_por_la_api,
          fuera_de_la_ventana: todas.fuera_de_la_ventana,
          sin_fecha: todas.sin_fecha,
          ventana: { desde, hasta },
        },
      };
    },

    /**
     * Compras del periodo. Es el costo, y sin costo no hay margen.
     *
     * Trae los renglones con su cuenta contable, que es lo que permite separar
     * el costo de ventas (grupo 61 del PUC) de los gastos de administracion.
     *
     * OJO: /v1/purchases ignora el periodo y devuelve el historico. Se acota
     * aqui. Medido asi, octubre y noviembre de 2026 son $4.038.110 de costo de
     * ventas, no los $64,8 millones que salen de sumar las cuatro anualidades.
     */
    async compras(desde, hasta) {
      if (!desde || !hasta) throw new Error('compras(): hace falta el periodo.');
      return acotarPorFecha(
        await paginar('/v1/purchases', { date_start: desde, date_end: hasta }),
        desde, hasta, '/v1/purchases');
    },

    /**
     * Notas crédito del periodo. Sin ellas lo facturado queda inflado.
     *
     * /v1/credit-notes tampoco acota: el 14 de diciembre devolvio las mismas
     * 560 para un dia que para once meses. Se acota aqui.
     */
    async notasCredito(desde, hasta) {
      if (!desde || !hasta) {
        return { error: 'notasCredito(): hace falta el periodo. La API no acota por '
                      + 'fecha, asi que sin periodo no hay nada que acotar y lo que '
                      + 'volveria seria el historico entero.' };
      }
      try {
        return acotarPorFecha(
          await paginar('/v1/credit-notes', { date_start: desde, date_end: hasta }),
          desde, hasta, '/v1/credit-notes');
      } catch (e) { return { error: e.message }; }
    },

    /**
     * Recibos de caja del periodo. Hacen falta para los saldos a favor: un
     * cliente que pagó de más tiene un saldo que resta de lo que debe, y sin
     * eso la cartera que se publica es bruta y no neta.
     *
     * La Gerencia dio tres instrucciones sobre esta lectura el 18 de noviembre
     * y las tres se respetan aquí: se filtra por FECHA DEL DOCUMENTO, no se
     * devuelve nada sin acotar, y los renglones en cero se cuentan aparte en
     * vez de mezclarse, porque un recibo de cero pesos no es un pago.
     *
     * Hasta el 14 de diciembre de 2026 este comentario decia que se filtraba
     * por fecha del documento y NO ERA CIERTO: se le pasaba el periodo a Siigo,
     * que lo ignora. /v1/vouchers devolvio 3.107 recibos para un solo dia. El
     * filtro existe ahora, aqui, y no en una promesa del comentario.
     */
    async recibos(desde, hasta) {
      if (!desde || !hasta) {
        return { error: 'Los recibos se piden siempre acotados por fecha del documento. ' +
                        'Sin periodo no se consulta, para no publicar un total sin acotar.' };
      }
      try {
        return acotarPorFecha(
          await paginar('/v1/vouchers', { date_start: desde, date_end: hasta }),
          desde, hasta, '/v1/vouchers');
      } catch (e) { return { error: e.message }; }
    },

    /** El maestro de terceros: NIT → nombre. */
    async terceros() {
      const lista = await paginar('/v1/customers', {});
      const mapa = new Map();
      /* P70 · QUIEN ES UNA PERSONA NATURAL.
       *
       * Siigo lo dice en person_type, y aqui se descartaba junto con todo lo
       * demas: del maestro solo se guardaba el nombre. Sin ese dato el tablero
       * no podia distinguir el NIT de una empresa de la CEDULA de una persona,
       * y publicaba las dos igual.
       *
       * Va en un Set colgado del mapa en vez de cambiar el tipo de sus valores,
       * para no tocar a quien ya lo usa como «documento -> nombre». */
      const personas = new Set();
      for (const c of lista) {
        const nombre = Array.isArray(c.name) ? c.name.filter(Boolean).join(' ') : String(c.name || '');
        const doc = String(c.identification || '').replace(/\D/g, '');
        mapa.set(doc, (c.commercial_name || nombre || '').trim());
        if (/^person$/i.test(String(c.person_type || ''))) personas.add(doc);
      }
      mapa.personas = personas;
      return mapa;
    },
  };
}
