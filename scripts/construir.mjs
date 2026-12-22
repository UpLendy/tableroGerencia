/* ---------------------------------------------------------------------------
 * construir.mjs — armar el corte a partir de lo ya traído. Sin tocar disco.
 *
 * Esto estaba dentro de extraer-corte.mjs, que es un comando de terminal. Al
 * moverlo a Vercel hacían falta los mismos pasos en otro sitio, y copiarlos
 * habría dejado dos versiones del congelado conviviendo. Ya nos pasó dos veces
 * que un detalle de orden en esa parte rompiera el corte en silencio, así que
 * la lógica vive aquí una sola vez y los dos extremos solo hacen entrada y
 * salida: el comando escribe archivos, la función escribe en GitHub.
 *
 * No lee ni escribe nada. Recibe lo traído y el registro, devuelve el corte y
 * el registro actualizado. Lo que haga quien llame con eso es asunto suyo.
 * ------------------------------------------------------------------------- */
import { armarCorte } from './mapeo.mjs';
import * as congelado from './congelado.mjs';
import * as cohortes from './cohortes.mjs';
import { despojarParaEquipo, fugasDeEquipo } from './vista.mjs';

export const registroVacio = congelado.registroVacio;
export const ARCHIVO_REGISTRO = congelado.ARCHIVO;
export const registroDeCohortesVacio = cohortes.registroVacio;
export const ARCHIVO_COHORTES = cohortes.ARCHIVO;

/**
 * EL CORTE CON LOS MESES CERRADOS YA APLICADOS.
 *
 * Esta función existe porque la cabecera de este archivo prometía algo que no
 * se estaba cumpliendo. Decía que la lógica del congelado vive aquí una sola
 * vez y que los extremos solo hacen entrada y salida. Era cierto para el
 * flujo que publica data/corte.json, y falso para los otros tres: la
 * pantalla (api/corte.mjs), el chat (api/chat.mjs) y el conector
 * (api/mcp.mjs) llamaban a armarCorte() SIN el registro, así que en esos tres
 * caminos un mes cerrado seguía moviéndose.
 *
 * Lo encontró BPM el 22 de diciembre de 2026, leyendo por el conector:
 * «noviembre [mes cerrado]: 1.976 certificaciones», cuando noviembre cerró en
 * 1.980 y así sale en data/corte.json. Octubre igual: 1.843 servido contra
 * 1.848 cerrado. Y sin registro no hay deriva, así que tampoco salía la
 * alerta que avisa de la diferencia, ni el rótulo de la pantalla que la lee.
 *
 * Se arma dos veces por la misma razón que abajo: la primera para poder
 * comparar contra lo cerrado, la segunda ya con la deriva dentro, porque las
 * alertas se calculan en armarCorte y tienen que verla. Armar es cálculo
 * sobre datos ya traídos; no cuesta una llamada más a nadie.
 *
 * @param muestras   lo que devolvió traerTodasLasFuentes
 * @param registro   data/meses-cerrados.json, o el registro vacío
 * @returns { corte, deriva }
 */
export function armarConCerrados({ muestras, narrativa = {}, fallaron = {}, registro }) {
  const reg = registro && registro.meses ? registro : congelado.registroVacio();
  const preliminar = armarCorte(muestras, narrativa, fallaron);
  const deriva = congelado.deriva(reg, preliminar);
  const corte = armarCorte(muestras, narrativa, fallaron, {
    cerrados: reg,
    ...(deriva.length ? {
      deriva_meses_cerrados: { desde: preliminar.corte, cambios: deriva },
      meses_cerrados_que_cambiaron: {
        desde: preliminar.corte,
        cambios: deriva.map((x) => ({
          periodo: x.periodo, campo: x.campo,
          antes: x.cerrado, despues: x.ahora, diferencia: x.diferencia,
        })),
      },
    } : {}),
  });
  return { corte, deriva };
}

/**
 * @param muestras   lo que devolvió traerTodasLasFuentes
 * @param tiempos    milisegundos por fuente
 * @param fallaron   { fuente: motivo } de las que no respondieron
 * @param narrativa  data/narrativa.json, o {} si no hay
 * @param registro   data/meses-cerrados.json, o registroVacio()
 * @param msTotal    cuánto tardó la consulta, para dejarlo anotado
 *
 * @returns { corte, registro, deriva, nuevos, fugas }
 *          fugas con algo dentro significa NO PUBLICAR.
 */
export function construir({ muestras, tiempos = {}, fallaron = {},
                            narrativa = {}, registro, cohortesCerradas, msTotal = 0 }) {
  const reg = registro && registro.meses ? registro : congelado.registroVacio();
  const regCoh = cohortesCerradas && cohortesCerradas.cohortes
    ? cohortesCerradas : cohortes.registroVacio();

  /* La misma funcion que usan la pantalla, el chat y el conector. Vivia aqui
     en linea y por eso los otros tres caminos podian quedarse sin ella sin
     que nada lo notara; ahora hay una sola implementacion y este flujo es un
     usuario mas de ella. */
  const { corte, deriva } = armarConCerrados({ muestras, narrativa, fallaron, registro: reg });

  /* La cohorte de renovacion cerrada, con el mismo trato que un mes cerrado:
     se muestra como se cerro y, si la plataforma reporta otra cosa, se dice.
     Hizo falta porque la de julio se movio de 1.878 elegibles a 1.876 estando
     ya cerrada, y la tasa subio dos centesimas sin que nadie renovara nada. */
  const derivaCohorte = cohortes.derivaDeCohorte(regCoh, corte.recompra_cerrada);
  corte.recompra_cerrada = cohortes.aplicarCohorte(corte.recompra_cerrada, regCoh);
  const { registro: cohActualizado, nueva: cohorteNueva } =
    cohortes.congelarCohorte(regCoh, corte.recompra_cerrada);
  corte.cohortes_cerradas_registradas = Object.keys(cohActualizado.cohortes || {}).length;

  corte.tiempos_ms = { ...tiempos, total: msTotal };

  /* Congelar va DESPUÉS de comparar: un mes que se cierra en este mismo corte
     no puede aparecer como deriva de sí mismo. */
  const { registro: actualizado, nuevos } = congelado.congelar(reg, corte);
  corte.meses_cerrados_registrados = Object.keys(actualizado.meses || {}).length;

  /* La vista de Equipo se comprueba antes de publicar, no después. Si se le
     escapa dinero, el corte no sale: ni a disco ni a GitHub. */
  const fugas = fugasDeEquipo(despojarParaEquipo(JSON.parse(JSON.stringify(corte))));

  return { corte, registro: actualizado, deriva, nuevos, fugas,
           cohortes: cohActualizado, derivaCohorte, cohorteNueva };
}

/** El resumen en texto, para que el comando y la función digan lo mismo. */
export function resumir({ corte, deriva, nuevos, fallaron = {},
                          derivaCohorte = [], cohorteNueva = null }) {
  const l = [];
  const n = Object.keys(fallaron).length;
  if (n) l.push(`${n} fuente(s) no respondieron: ` + Object.keys(fallaron).join(', '));
  for (const x of deriva) {
    l.push(`${x.periodo} · ${x.campo}: cerrado en ${x.cerrado} → hoy ${x.ahora} ` +
           `(${x.diferencia > 0 ? '+' : ''}${x.diferencia})`);
  }
  if (nuevos.length) l.push('se cierran: ' + nuevos.map((x) => `${x.periodo}=${x.cert}`).join(', '));
  for (const x of cohortes.resumirDerivaDeCohorte(derivaCohorte)) l.push(x);
  if (cohorteNueva) l.push(`se cierra la cohorte ${cohorteNueva.periodo} con ${cohorteNueva.elegibles} elegibles`);
  l.push(`corte ${corte.corte} · ${(JSON.stringify(corte).length / 1024).toFixed(1)} KB`);
  return l;
}
