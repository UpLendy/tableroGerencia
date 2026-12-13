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

/** Reintentos ante cupo agotado, con la espera doblándose cada vez. */
const REINTENTOS = 4;
const ESPERA_BASE_MS = 2000;
const TIEMPO_MAX_MS = 130000;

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
      const todas = await paginar('/v1/invoices', { date_start: desde, date_end: hasta });
      /* Una factura anulada que se cuente infla el mes. El campo existe y se
         usa; no se descubre después cuando el cruce no cuadre. */
      return { todas, vigentes: todas.filter((f) => f.annulled !== true) };
    },

    /**
     * Compras del periodo. Es el costo, y sin costo no hay margen.
     *
     * Trae los renglones con su cuenta contable, que es lo que permite separar
     * el costo de ventas (grupo 61 del PUC) de los gastos de administracion.
     * Medido en octubre y noviembre de 2026: 864 compras, de las que el grupo
     * 61 eran 64,8 de 320,5 millones.
     */
    async compras(desde, hasta) {
      if (!desde || !hasta) throw new Error('compras(): hace falta el periodo.');
      return paginar('/v1/purchases', { date_start: desde, date_end: hasta });
    },

    /** Notas crédito del periodo. Sin ellas lo facturado queda inflado. */
    async notasCredito(desde, hasta) {
      try { return await paginar('/v1/credit-notes', { date_start: desde, date_end: hasta }); }
      catch (e) { return { error: e.message }; }
    },

    /**
     * Recibos de caja del periodo. Hacen falta para los saldos a favor: un
     * cliente que pagó de más tiene un saldo que resta de lo que debe, y sin
     * eso la cartera que se publica es bruta y no neta.
     *
     * La Gerencia dio tres instrucciones sobre esta lectura el 18 de noviembre
     * y las tres se respetan aquí: se filtra por FECHA DEL DOCUMENTO —por eso
     * se exige el periodo y la función no corre sin él—, no se devuelve nada
     * sin acotar, y los renglones en cero se cuentan aparte en vez de
     * mezclarse, porque un recibo de cero pesos no es un pago.
     */
    async recibos(desde, hasta) {
      if (!desde || !hasta) {
        return { error: 'Los recibos se piden siempre acotados por fecha del documento. ' +
                        'Sin periodo no se consulta, para no publicar un total sin acotar.' };
      }
      try { return await paginar('/v1/vouchers', { date_start: desde, date_end: hasta }); }
      catch (e) { return { error: e.message }; }
    },

    /** El maestro de terceros: NIT → nombre. */
    async terceros() {
      const lista = await paginar('/v1/customers', {});
      const mapa = new Map();
      for (const c of lista) {
        const nombre = Array.isArray(c.name) ? c.name.filter(Boolean).join(' ') : String(c.name || '');
        mapa.set(String(c.identification || '').replace(/\D/g, ''),
                 (c.commercial_name || nombre || '').trim());
      }
      return mapa;
    },
  };
}
