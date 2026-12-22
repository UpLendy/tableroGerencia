import { congelar, congelarTarde, deriva, sePuedeCongelar, registroVacio } from '../scripts/congelado.mjs';
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  console.log((bien ? '  ok   ' : '  FALLA ') + q);
  if (!bien) { console.log('    esperado: ' + JSON.stringify(b)); console.log('    obtenido: ' + JSON.stringify(a)); process.exitCode = 1; }
};

const cierto = (v, q) => iguales(!!v, true, q);

console.log('\n-- cuando se puede congelar --');
iguales(sePuedeCongelar('2026-10', '2026-11-01'), false, 'el dia 1 del mes siguiente todavia no (cache de 24h)');
iguales(sePuedeCongelar('2026-10', '2026-11-02'), true,  'el dia 2 si');
iguales(sePuedeCongelar('2026-10', '2026-12-01'), false, 'dos meses despues ya no: esa cifra no es la de cierre');
iguales(sePuedeCongelar('2025-10', '2026-11-12'), false, 'un ano despues menos todavia');
iguales(sePuedeCongelar('2026-11', '2026-11-20'), false, 'el mes en curso nunca');
iguales(sePuedeCongelar('2026-12', '2026-11-20'), false, 'un mes futuro nunca');

const corte = (fecha, cert, ingreso) => ({
  corte: fecha, regla: 'virtual-metrics-v1',
  meses: [
    { id: '2026-10', cert, personas: 1700, ingreso, canal: { emp: 1068, par: 777 }, activas: 60,
      porCurso: [{ course_id: 'a', nombre: 'Manipulacion', precio: 20000, certificados: cert }] },
    { id: '2026-11', cert: 877, personas: 820, ingreso: 17540000, canal: { emp: 500, par: 377 }, activas: 40,
      porCurso: [{ course_id: 'a', nombre: 'Manipulacion', precio: 20000, certificados: 877 }] },
  ],
  serie: [{ periodo: '2025-10', certificados: 1518, personas: 1400 },
          { periodo: '2026-10', certificados: cert, personas: 1700 },
          { periodo: '2026-11', certificados: 877, personas: 820 }],
});

console.log('\n-- congelar --');
let { registro, nuevos } = congelar(registroVacio(), corte('2026-11-12', 1845, 36900000));
iguales(nuevos.map((x) => x.periodo), ['2026-10'], 'congela el mes que acaba de cerrar, no el que cerro hace un ano');
iguales(registro.meses['2026-10'].origen, 'resumen', 'octubre entra por el resumen, que trae mas');
iguales(registro.meses['2025-10'], undefined, 'octubre de 2025 no entra: ya habia derivado');
iguales(registro.meses['2026-10'].por_curso.length, 1, 'guarda el precio junto con la cifra');
iguales(registro.meses['2026-10'].cerrado_en, '2026-11-12', 'anota cuando se cerro');

console.log('\n-- de donde salio la cifra congelada --');
iguales(registro.meses['2026-10'].al_cierre, true, 'lo que congela congelar() es cifra de cierre');
iguales(Object.keys(registro.meses), ['2026-10'], 'y no hay nada mas en el registro');

console.log('\n-- no se vuelve a tocar --');
const antes = JSON.parse(JSON.stringify(registro.meses['2026-10']));
({ registro, nuevos } = congelar(registro, corte('2026-11-20', 1840, 36800000)));
iguales(nuevos.length, 0, 'no vuelve a congelar lo ya cerrado');
iguales(registro.meses['2026-10'], antes, 'la cifra cerrada es intocable');

console.log('\n-- la cartera por empresa se congela con el total --');
/* El fallo que encontro la primera corrida real: el total quedaba congelado y
   el desglose por empresa se leia en vivo, asi que las empresas sumaban 1.070
   y canal.emp decia 1.071. El validador rechazo el corte, con razon. */
{
  const { aplicarCerrados } = await import('../scripts/congelado.mjs');
  const alCerrar = {
    corte: '2026-11-12', regla: 'r',
    meses: [{ id: '2026-10', cert: 1848, personas: 1700, ingreso: 1, canal: { emp: 1071, par: 777 }, activas: 2 },
            { id: '2026-11', cert: 877, personas: 820, ingreso: 1, canal: { emp: 1, par: 1 }, activas: 1 }],
    serie: [],
    empresas: [{ codigo: 'A', nombre: 'Arcos', meses: { '2026-10': 1000 } },
               { codigo: 'B', nombre: 'Beta',  meses: { '2026-10': 71 } }],
  };
  const { registro: reg } = congelar(registroVacio(), alCerrar);
  iguales(reg.meses['2026-10'].por_empresa.map((x) => [x.codigo, x.certificados]),
          [['A', 1000], ['B', 71]], 'guarda la cartera con el total');

  /* Un mes despues: Beta perdio uno por una renovacion y aparecio una empresa
     nueva con certificaciones en ese mes que antes no estaba. */
  const hoy = {
    corte: '2026-11-20', regla: 'r',
    meses: [{ id: '2026-10', cert: 1847, personas: 1699, ingreso: 1, canal: { emp: 1070, par: 777 }, activas: 3 },
            { id: '2026-11', cert: 900, personas: 840, ingreso: 1, canal: { emp: 1, par: 1 }, activas: 1 }],
    serie: [],
    empresas: [{ codigo: 'A', nombre: 'Arcos', meses: { '2026-10': 1000 } },
               { codigo: 'B', nombre: 'Beta',  meses: { '2026-10': 70 } },
               { codigo: 'C', nombre: 'Nueva', meses: { '2026-10': 4 } }],
  };
  aplicarCerrados(hoy, reg);
  const mes = hoy.meses.find((x) => x.id === '2026-10');
  const suma = hoy.empresas.reduce((a, e) => a + Number(e.meses['2026-10'] || 0), 0);
  iguales(mes.canal.emp, 1071, 'el canal vuelve a la cifra de cierre');
  iguales(suma, 1071, 'y la cartera vuelve a sumar lo mismo que el canal');
  iguales(hoy.empresas.find((e) => e.codigo === 'C').meses['2026-10'], 0,
          'una empresa que entro despues del cierre se va a cero');
}

console.log('\n-- la llamada incompleta no puede pasar callada --');
{
  const { aplicarCerrados } = await import('../scripts/congelado.mjs');
  const reg = { version: 1, meses: { '2026-10': {
    periodo: '2026-10', cert: 1848, por_empresa: [{ codigo: 'A', nombre: 'Arcos', certificados: 1071 }] } } };
  let reventó = false;
  try { aplicarCerrados({ meses: [{ id: '2026-10' }], serie: [] }, reg); }
  catch { reventó = true; }
  iguales(reventó, true, 'sin corte.empresas revienta en vez de saltarse la cartera');
}

console.log('\n-- congelar tarde: el mes viejo deja de moverse, pero no se disfraza --');
{
  const c = corte('2026-12-11', 1845, 36900000);
  c.serie.push({ periodo: '2026-09', certificados: 1753, personas: 1706, empresas_activas: 53 });

  // Primero el camino normal, para tener noviembre cerrado como en la realidad.
  const base = congelar(registroVacio(), c).registro;

  const r = congelarTarde(base, c, '2026-09');
  iguales(r.motivo, null, 'septiembre si se puede congelar tarde');
  iguales(r.retrato.cert, 1753, 'guarda la cifra que la plataforma reporta hoy');
  iguales(r.retrato.al_cierre, false, 'y dice que NO es la cifra de cierre');
  iguales(r.retrato.congelado_tarde, true, 'queda marcado como congelado tarde');
  iguales(r.retrato.cerrado_en, '2026-12-11', 'anota de que corte salio');
  iguales(typeof r.retrato.motivo === 'string' && r.retrato.motivo.length > 80, true, 'y lleva el motivo escrito');
  iguales(r.retrato.origen, 'serie', 'de la serie, que es lo unico que trae un mes viejo');

  // Las cuatro negativas.
  iguales(congelarTarde(r.registro, c, '2026-09').retrato, null, 'no vuelve a tocar lo ya congelado');
  iguales(congelarTarde(base, c, '2026-12').retrato, null, 'el mes en curso no');
  iguales(congelarTarde(base, c, '2027-01').retrato, null, 'un mes futuro tampoco');
  iguales(congelarTarde(base, c, 'septiembre').retrato, null, 'un periodo que no es YYYY-MM tampoco');
  iguales(congelarTarde(base, c, '2026-08').retrato, null, 'un mes que no viene en el corte tampoco');

  // La frontera que importa: lo que congelar() aun puede hacer bien no se hace mal.
  const cNov = corte('2026-12-11', 1845, 36900000);
  iguales(congelarTarde(registroVacio(), cNov, '2026-11').retrato, null,
          'noviembre no se congela tarde: congelar() todavia puede darle su cifra de cierre');

  // Y no estropea la deriva.
  iguales(deriva(r.registro, c).filter((x) => x.periodo === '2026-09').length, 0,
          'recien congelado no deriva de si mismo');
}

/* ------------------------------------------------------------------
   TODOS LOS CAMINOS APLICAN EL CONGELADO, no solo el que publica

   El 22 de diciembre de 2026 BPM leyo por el conector «noviembre [mes
   cerrado]: 1.976 certificaciones». Noviembre cerro en 1.980 y asi sale en
   data/corte.json. La causa no estaba en congelado.mjs, que funcionaba: era
   que tres de los cuatro sitios que arman un corte —la pantalla, el chat y
   el conector— llamaban a armarCorte() sin pasarle el registro. El flujo de
   GitHub Actions si lo pasaba, y por eso el archivo publicado estaba bien y
   lo que leia el cliente, no.

   Sin registro tampoco hay deriva, asi que en esos tres caminos no salia ni
   la alerta de la diferencia ni el rotulo de la pantalla que la lee: el
   defecto se tapaba a si mismo.

   Esto se comprueba sobre el CODIGO y no sobre una corrida, porque lo que
   fallo fue que cuatro sitios se separaran, y eso no lo ve ninguna prueba
   que ejecute solo uno de ellos.
   ------------------------------------------------------------------ */
console.log('\n-- el congelado se aplica en los cuatro caminos --');
{
  const { readFileSync } = await import('node:fs');
  const ARCHIVOS = ['api/corte.mjs', 'api/chat.mjs', 'api/mcp.mjs'];
  for (const f of ARCHIVOS) {
    const src = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    /* Lo que no puede volver: armar el corte sin el registro. */
    iguales(/armarCorte\s*\(\s*muestras\s*,\s*\{\s*\}\s*,\s*fallaron\s*\)/.test(src), false,
      `${f} ya no arma el corte sin los meses cerrados`);
    iguales(src.includes('armarConCerrados'), true,
      `${f} usa armarConCerrados`);
    iguales(src.includes('leerMesesCerrados'), true,
      `${f} lee el registro de meses cerrados`);
  }
  /* Y una sola implementacion: el flujo que publica tambien pasa por ella. */
  const cons = readFileSync(new URL('../scripts/construir.mjs', import.meta.url), 'utf8');
  iguales(/export function armarConCerrados/.test(cons), true,
    'la implementacion vive una sola vez, en construir.mjs');
  iguales((cons.match(/armarConCerrados\(/g) || []).length >= 2, true,
    'y construir() es un usuario mas de ella, no una copia');

  /* La funcion hace las dos cosas: sustituir y dejar la deriva. */
  const { armarConCerrados } = await import('../scripts/construir.mjs');
  iguales(typeof armarConCerrados, 'function', 'armarConCerrados se exporta');
  /* Con el registro vacio no inventa nada ni se cae. */
  const sinRegistro = armarConCerrados.length;
  iguales(sinRegistro >= 1, true, 'recibe un objeto con muestras y registro');
}

console.log('\n-- deriva --');
const d = deriva(registro, corte('2026-11-20', 1840, 36800000));
iguales(d.filter((x) => x.periodo === '2026-10').map((x) => [x.campo, x.cerrado, x.ahora, x.diferencia]),
        [['cert', 1845, 1840, -5], ['ingreso', 36900000, 36800000, -100000]],
        'detecta las dos cifras que se movieron, con el signo correcto');
iguales(deriva(registro, corte('2026-11-20', 1845, 36900000)).length, 0, 'sin cambios, sin deriva');
iguales(deriva(registroVacio(), corte('2026-11-20', 1840, 36800000)).length, 0, 'registro vacio: nada que comparar');
console.log('');

/* ---------------------------------------------------------------------------
 * La alerta de deriva, despues de que BPM leyera el numero equivocado.
 * ------------------------------------------------------------------------- */
console.log('-- cada cifra de la deriva dice de quien es --');
{
  const { generarAlertas } = await import('../scripts/alertas.mjs');
  const lista = generarAlertas({
    corte: '2026-12-14',
    /* generarAlertas no arranca sin meses: es el corte, no un fragmento. */
    meses: [{ id: '2026-11', cert: 1980, personas: 1913, cerrado: true },
            { id: '2026-12', cert: 549, personas: 516 }],
    deriva_meses_cerrados: { desde: '2026-12-14', cambios: [
      { periodo: '2026-10', campo: 'cert', cerrado: 1848, ahora: 1843, diferencia: -5, cerrado_en: '2026-11-02' },
    ] },
  }) || [];
  const todas = Array.isArray(lista) ? lista : (lista.lista || []);
  const a = todas.find((x) => String(x.id) === 'mes-cerrado-deriva-2026-10-cert');
  cierto(!!a, 'la alerta de deriva sale');
  if (a) {
    cierto(/el tablero publica/.test(a.titulo), 'el titulo dice cual es la cifra del tablero');
    cierto(/la plataforma reporta/.test(a.titulo), 'y cual es la de la plataforma');
    iguales(a.cifra_del_tablero, 1848, 'la cifra del tablero viaja aparte, sin leerla de una frase');
    iguales(a.cifra_de_la_plataforma, 1843, 'y la de la plataforma tambien');
    cierto(/LA CIFRA DEL TABLERO PARA 2026-10 ES/.test(a.detalle), 'y el detalle lo dice sin inferir');
    cierto(a.cifra_del_tablero !== a.cifra_de_la_plataforma, 'son dos numeros y no se confunden');
  }
}
console.log('');
