import { noEsEmpresa } from './no-son-empresa.mjs';
/* ---------------------------------------------------------------------------
 * congelado.mjs — el registro de los meses ya cerrados.
 *
 * Por qué existe. Las cifras mensuales de la plataforma NO son inmutables:
 * se mueven hacia atrás, por diseño y por dos rutas distintas.
 *
 *   1. Renovar un curso reutiliza el registro del certificado anterior y le
 *      sobre-escribe cert_date con la fecha del nuevo. El certificado no se
 *      duplica: se muda de mes. Sale del mes original y entra al mes en curso.
 *      Medido el 12 de noviembre de 2026: 209 certificados ya cambiaron de mes,
 *      85 de ellos salieron de octubre de 2025.
 *
 *   2. Asignar un código de empresa a un usuario sobre-escribe el cert_date de
 *      todos sus cursos activos con la fecha de la asignación. Esta ruta no
 *      deja rastro en el historial, así que no se puede contar.
 *
 * Consecuencia: octubre de 2025 marcaba 1.518 por la mañana y 1.512 por la
 * tarde del mismo día. No hay precisión posible contra un blanco móvil.
 *
 * La salida no es elegir un número sino dejar de perseguirlo: cuando un mes
 * cierra, su cifra se guarda aquí con la fecha en que se cerró y el precio con
 * el que se calculó, y no se vuelve a tocar nunca. De ahí en adelante el
 * tablero muestra la cifra cerrada y, si la plataforma empieza a reportar otra,
 * lo dice en voz alta en vez de recalcular en silencio.
 *
 * Eso convierte un problema irresoluble en un dato auditable: «octubre se
 * cerró en 1.845 el 1 de noviembre; hoy la plataforma reporta 1.843; estas
 * dos personas renovaron y su certificado cambió de fecha».
 *
 * El archivo es data/meses-cerrados.json y va al repositorio: es el único
 * lugar donde queda la cifra original, porque la plataforma ya no la tiene.
 * ------------------------------------------------------------------------- */

export const ARCHIVO = '../data/meses-cerrados.json';

/** Campos que se comparan para detectar deriva. El resto es contexto. */
export const CAMPOS = ['cert', 'personas', 'ingreso'];

export const registroVacio = () => ({ version: 1, meses: {} });

const mesDe = (fecha) => String(fecha || '').slice(0, 7);
const diaDe = (fecha) => Number(String(fecha || '').slice(8, 10)) || 0;

/** Distancia en meses entre dos periodos YYYY-MM. */
function mesesEntre(a, b) {
  const [aa, am] = a.split('-').map(Number);
  const [ba, bm] = b.split('-').map(Number);
  return (ba - aa) * 12 + (bm - am);
}

/**
 * ¿Se puede congelar este periodo con este corte?
 *
 * Dos condiciones, y la segunda importa más de lo que parece.
 *
 * Que el mes esté cerrado: ser anterior al mes del corte, y haber pasado del
 * día 1. La capa de métricas cachea la serie 24 horas, así que un corte del
 * día 1 puede traer todavía el valor calculado antes de medianoche, y eso
 * quedaría congelado para siempre.
 *
 * Y que el corte sea del mes INMEDIATAMENTE siguiente. Un mes que cerró hace
 * un año no se congela: su cifra de hoy no es la de cierre, porque los
 * certificados que se mudaron de mes ya se fueron y no hay forma de
 * recuperarlos. Congelarla sería declarar oficial un número ya derivado y
 * perder la única cosa que este registro aporta: que la cifra guardada sea
 * de verdad la del cierre. Los meses anteriores a este registro se quedan
 * leyéndose en vivo, que es menos cómodo y más honesto.
 */
export function sePuedeCongelar(periodo, fechaCorte) {
  const mesCorte = mesDe(fechaCorte);
  if (!periodo || !mesCorte || periodo >= mesCorte) return false;
  if (mesesEntre(periodo, mesCorte) !== 1) return false;
  return diaDe(fechaCorte) >= 2;
}

/** La cartera de un mes: cuántas certificaciones hizo cada empresa. */
function carteraDe(empresas, periodo) {
  return (empresas || [])
    .map((e) => ({
      codigo: e.codigo ?? e.id ?? null,
      nombre: e.nombre,
      certificados: Number((e.meses || {})[periodo] || 0),
    }))
    .filter((e) => e.certificados > 0)
    .sort((a, b) => b.certificados - a.certificados);
}

/** Lo que se guarda de un mes que viene del resumen (trae todo). */
function retratoDeMes(m) {
  const r = {
    periodo: m.id,
    cert: Number(m.cert),
    personas: Number(m.personas),
    ingreso: Number(m.ingreso),
    origen: 'resumen',
  };
  if (m.canal) r.canal = { emp: Number(m.canal.emp), par: Number(m.canal.par) };
  if (Number.isFinite(Number(m.activas))) r.empresas_activas = Number(m.activas);
  /* El precio queda congelado junto con la cifra. Es lo que impide que
     cambiar un co_price en la plataforma recalcule un mes ya informado, que
     es exactamente lo que la Dirección pidió en su observación B3. */
  if (Array.isArray(m.porCurso) && m.porCurso.length) {
    r.por_curso = m.porCurso.map((c) => ({
      course_id: c.course_id, nombre: c.nombre,
      precio: Number(c.precio), certificados: Number(c.certificados),
    }));
  }
  return r;
}

/** Lo que se guarda de un mes que solo aparece en la serie (trae menos). */
const retratoDeSerie = (p) => ({
  periodo: p.periodo,
  cert: Number(p.certificados),
  personas: Number(p.personas),
  origen: 'serie',
});

/**
 * Congela los meses cerrados que todavía no estén en el registro.
 * No modifica nunca uno existente: la primera cifra es la que vale.
 */
export function congelar(reg, corte) {
  const r = reg && reg.meses ? reg : registroVacio();
  const nuevos = [];
  const fecha = corte.corte;

  const candidatos = [];
  for (const m of corte.meses || []) {
    if (!m || !m.id) continue;
    candidatos.push([m.id, () => {
      const r = retratoDeMes(m);
      /* La cartera va junto con el total, no aparte. Congelar el total y
         dejar el desglose por empresa en vivo deja las dos cifras peleadas:
         el reparto suma una cosa y el canal dice otra, y el validador lo
         rechaza con razón. Lo encontró en la primera corrida real. */
      const cartera = carteraDe(corte.empresas, m.id);
      if (cartera.length) r.por_empresa = cartera;
      return r;
    }]);
  }
  for (const p of corte.serie || []) {
    if (p && p.periodo) candidatos.push([p.periodo, () => retratoDeSerie(p)]);
  }

  for (const [periodo, hacer] of candidatos) {
    if (r.meses[periodo]) continue;                  // ya cerrado: intocable
    if (!sePuedeCongelar(periodo, fecha)) continue;
    const retrato = hacer();
    if (!Number.isFinite(retrato.cert)) continue;
    retrato.cerrado_en = fecha;
    retrato.regla = corte.regla || null;
    /* Siempre es cierto, porque sePuedeCongelar ya solo admite el mes
       inmediatamente siguiente. Se escribe de todos modos: quien lea el
       archivo dentro de un año no tiene por qué saber esa regla de memoria. */
    retrato.al_cierre = true;
    r.meses[periodo] = retrato;
    nuevos.push(retrato);
  }

  r.actualizado_en = new Date().toISOString();
  nuevos.sort((a, b) => a.periodo.localeCompare(b.periodo));
  return { registro: r, nuevos };
}

/**
 * Congela un mes que cerró hace tiempo, diciendo que NO es su cifra de cierre.
 *
 * `congelar()` solo admite el mes inmediatamente anterior, y por una razón que
 * sigue siendo buena: la cifra de hoy de un mes viejo ya viene derivada —los
 * certificados que se mudaron de mes se fueron y no vuelven—, así que guardarla
 * como «cifra de cierre» sería declarar oficial un número que no lo es.
 *
 * Pero hay un caso que esa regla no cubre: un mes viejo que se sigue leyendo en
 * vivo se sigue moviendo en pantalla, y eso es justo lo que la Dirección pidió
 * que dejara de pasar. La salida no es relajar la regla sino separar las dos
 * cosas: este congelado deja el mes quieto y se marca `al_cierre: false`, con
 * la fecha en que se congeló y el motivo, para que nadie lo lea como la cifra
 * del cierre. Un mes así es «la cifra que la plataforma reportaba el día que se
 * congeló», y el archivo lo dice con esas palabras.
 *
 * No toca un mes ya congelado —la primera cifra sigue siendo la que vale— ni
 * uno que todavía puede congelarse bien: para ese, `congelar()` es mejor.
 */
export function congelarTarde(reg, corte, periodo, { ahora = new Date() } = {}) {
  const r = reg && reg.meses ? reg : registroVacio();
  const fecha = corte && corte.corte;
  const no = (motivo) => ({ registro: r, retrato: null, motivo });

  if (!/^\d{4}-\d{2}$/.test(String(periodo || ''))) return no(`«${periodo}» no es un periodo YYYY-MM`);
  if (!fecha) return no('el corte no trae su fecha');
  if (r.meses[periodo]) return no(`${periodo} ya está congelado; la primera cifra es la que vale`);
  if (periodo >= mesDe(fecha)) return no(`${periodo} no ha cerrado todavía (el corte es del ${fecha})`);
  if (sePuedeCongelar(periodo, fecha)) {
    return no(`${periodo} todavía se puede congelar bien, con su cifra de cierre: eso lo hace congelar(), no esto`);
  }

  const delResumen = (corte.meses || []).find((m) => m && m.id === periodo);
  const deLaSerie = (corte.serie || []).find((p) => p && p.periodo === periodo);
  if (!delResumen && !deLaSerie) return no(`${periodo} no viene en este corte, ni en el resumen ni en la serie`);

  const retrato = delResumen ? retratoDeMes(delResumen) : retratoDeSerie(deLaSerie);
  if (!Number.isFinite(retrato.cert)) return no(`${periodo} no trae un total de certificados legible`);

  if (delResumen) {
    const cartera = carteraDe(corte.empresas, periodo);
    if (cartera.length) retrato.por_empresa = cartera;
  }
  retrato.cerrado_en = fecha;
  retrato.regla = (corte && corte.regla) || null;
  retrato.al_cierre = false;
  retrato.congelado_tarde = true;
  retrato.congelado_en = new Date(ahora).toISOString();
  retrato.motivo = `Congelado el ${retrato.congelado_en.slice(0, 10)}, no al cerrar el mes. `
    + 'Es la cifra que la plataforma reportaba ese día, no la del cierre: los '
    + 'certificados que se mudaron de mes ya se habían ido. Se congela para que '
    + 'deje de moverse en pantalla, no para declararla oficial.';

  r.meses[periodo] = retrato;
  r.actualizado_en = retrato.congelado_en;
  return { registro: r, retrato, motivo: null };
}

/**
 * Compara lo cerrado contra lo que la plataforma reporta hoy.
 * Devuelve una entrada por campo que se movió.
 */
export function deriva(reg, corte) {
  if (!reg || !reg.meses) return [];
  const salida = [];

  const porResumen = new Map((corte.meses || []).map((m) => [m.id, m]));
  const porSerie = new Map((corte.serie || []).map((p) => [p.periodo, p]));

  for (const [periodo, cerrado] of Object.entries(reg.meses)) {
    const m = porResumen.get(periodo);
    const s = porSerie.get(periodo);
    if (!m && !s) continue;

    const ahora = {
      cert: m ? Number(m.cert) : Number(s.certificados),
      personas: m ? Number(m.personas) : Number(s.personas),
      ingreso: m ? Number(m.ingreso) : undefined,
    };

    for (const campo of CAMPOS) {
      const a = Number(cerrado[campo]);
      const b = Number(ahora[campo]);
      if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) continue;
      salida.push({
        periodo, campo,
        cerrado: a, ahora: b, diferencia: b - a,
        cerrado_en: cerrado.cerrado_en || null,
      });
    }
  }

  salida.sort((x, y) => y.periodo.localeCompare(x.periodo) || x.campo.localeCompare(y.campo));
  return salida;
}

/**
 * Sustituye en el corte las cifras de los meses ya cerrados por las que se
 * congelaron. Es lo que hace que un mes informado deje de moverse.
 *
 * Se aplica ANTES de calcular lo derivado —año contra año, índice de salud,
 * concentración, precio observado— para que todo salga de la misma cifra. Si
 * se aplicara después, el tablero mostraría el total cerrado y los indicadores
 * calculados sobre otro número.
 *
 * La cartera del mes se congela también. La primera version dejaba el
 * desglose por empresa en vivo, con el argumento de que esa seccion se mira
 * por tendencia; el resultado fue que las empresas sumaban 1.070 y el canal
 * congelado decia 1.071, y el validador rechazo el corte en la primera
 * corrida real. Tenia razon: dos cifras del mismo mes no pueden pelearse
 * porque una se congelo y la otra no.
 */
export function aplicarCerrados(corte, reg) {
  if (!reg || !reg.meses) return { aplicados: [] };
  const aplicados = [];

  /* Si hay cartera congelada y no llega corte.empresas, este saltaria el
     bloque sin decir nada y dejaria el mes contradiciendose consigo mismo.
     Paso una vez y lo encontro el validador en produccion, no aqui. Mejor
     reventar: un corte que no se arma se nota, uno incoherente no. */
  const necesitaCartera = (corte.meses || []).some(
    (m) => Array.isArray(reg.meses[m?.id]?.por_empresa));
  if (necesitaCartera && !Array.isArray(corte.empresas)) {
    throw new Error(
      'aplicarCerrados: hay cartera congelada pero no llego corte.empresas. ' +
      'Quien llama tiene que pasar { meses, serie, empresas }.');
  }

  for (const m of corte.meses || []) {
    const c = reg.meses[m.id];
    if (!c) continue;
    if (Number.isFinite(Number(c.cert))) m.cert = Number(c.cert);
    if (Number.isFinite(Number(c.personas))) m.personas = Number(c.personas);
    if (Number.isFinite(Number(c.ingreso))) m.ingreso = Number(c.ingreso);
    if (c.canal) m.canal = { emp: Number(c.canal.emp), par: Number(c.canal.par) };
    if (Number.isFinite(Number(c.empresas_activas))) m.activas = Number(c.empresas_activas);
    if (Array.isArray(c.por_curso) && c.por_curso.length) m.porCurso = c.por_curso.map((x) => ({ ...x }));
    m.cerrado = true;
    m.cerrado_en = c.cerrado_en || null;
    aplicados.push(m.id);

    /* La cartera congelada se escribe de vuelta sobre corte.empresas, para
       que el reparto por empresa cuadre con el total del mes. Una empresa que
       certificó ese mes y hoy ya no aparece en la lista se vuelve a crear:
       si no, su cifra se perdería y el mes dejaría de sumar. */
    if (Array.isArray(c.por_empresa) && Array.isArray(corte.empresas)) {
      const porCodigo = new Map(corte.empresas.map((e) => [String(e.codigo ?? e.id), e]));
      const congeladas = new Set();
      /* Lo que se deja fuera se cuenta y se escribe en el mes. Si se callara,
         el reparto sumaria menos que el canal sin que nadie pudiera explicar
         por que, y el validador que lo vigila tendria que relajarse. Asi el
         validador sigue siendo estricto: suma + excluidas = canal. */
      const fuera = { certificaciones: 0, codigos: [] };
      for (const x of c.por_empresa) {
        const clave = String(x.codigo);
        congeladas.add(clave);
        /* Salvo lo que no es una empresa. Octubre se congeló antes de que
           existieran las exclusiones, así que su detalle todavía trae la
           cuenta de super administrador y una empresa de pruebas; sin esto
           vuelven a aparecer cada noche y el tablero le pide a BPM que
           corrija el documento de registros que no son clientes.

           No se toca el archivo congelado ni las cifras del mes: cert,
           personas y empresas_activas siguen siendo las que se informaron al
           cerrar. Lo único que cambia es que la LISTA deja de resucitarlos.
           Que la lista sume dos menos que el agregado es la misma clase de
           diferencia que ya hay entre las 1.848 del mes y las 1.071 del canal
           empresa, y se explica igual. */
        if (noEsEmpresa(clave)) {
          congeladas.delete(clave);
          fuera.certificaciones += Number(x.certificados) || 0;
          fuera.codigos.push(clave);
          continue;
        }
        let e = porCodigo.get(clave);
        if (!e) {
          e = { codigo: x.codigo, nombre: x.nombre, meses: {} };
          corte.empresas.push(e);
          porCodigo.set(clave, e);
        }
        e.meses = { ...(e.meses || {}), [m.id]: Number(x.certificados) };
      }
      /* Y una que hoy aparece con certificaciones en ese mes pero no estaba
         cuando se cerró, vuelve a cero: entró después. */
      for (const e of corte.empresas) {
        if (congeladas.has(String(e.codigo ?? e.id))) continue;
        if (Number((e.meses || {})[m.id] || 0) > 0) e.meses[m.id] = 0;
      }
      if (fuera.codigos.length) m.no_son_empresa = fuera;
    }
  }

  for (const p of corte.serie || []) {
    const c = reg.meses[p.periodo];
    if (!c) continue;
    if (Number.isFinite(Number(c.cert))) p.certificados = Number(c.cert);
    if (Number.isFinite(Number(c.personas))) p.personas = Number(c.personas);
    p.cerrado = true;
    if (!aplicados.includes(p.periodo)) aplicados.push(p.periodo);
  }

  aplicados.sort();
  return { aplicados };
}

/** Resumen de una línea, para el log del proceso. */
export function resumirDeriva(d) {
  const meses = new Set((d || []).map((x) => x.periodo));
  const cert = (d || []).filter((x) => x.campo === 'cert')
    .reduce((a, x) => a + x.diferencia, 0);
  return { entradas: (d || []).length, meses: meses.size, certificados: cert };
}
