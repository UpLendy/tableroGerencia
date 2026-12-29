/* N09 · los indicadores de ingenieros que entrega la plataforma de tramites.
 *
 * Lo que puede hacer dano: presentar la duracion como cumplimiento, la
 * prioridad como complejidad, que una cifra por persona llegue a Equipo, y que
 * el registro siga diciendo «no se puede» de algo que ya se publica. */
import { readFileSync } from 'node:fs';
import { llamadasTramites } from '../scripts/fuentes.mjs';
import { armarTramites } from '../scripts/mapeo-extra.mjs';
import { despojarParaEquipo } from '../scripts/vista.mjs';
import { fichaDelCorte } from '../api/chat.mjs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const prio = (a, m, b) => [['ALTA', a], ['MEDIO', m], ['BAJA', b]].map(([prioridad, [cerradas, dias]]) =>
  ({ prioridad, cerradas, dias_mediana: dias, dias_max: dias }));
/* La forma exacta que devuelve GET /metrics/indicadores-ingenieros. */
const datos = {
  periodo: '2026-12',
  tasa_de_exito: { evaluaciones: 2, porcentaje_mediana: 63.8, porcentaje_minimo: 40, porcentaje_maximo: 87.5,
    visitas_completadas_sin_evaluacion: 1,
    por_tipo_de_visita: [{ tipo: 'AUDITORIA', evaluaciones: 1, porcentaje_mediana: 87.5 }, { tipo: 'ASESORIA', evaluaciones: 1, porcentaje_mediana: 40 }],
    por_ingeniero: [{ ingeniero_id: 'e1', nombre: 'Ana Prueba', evaluaciones: 1, porcentaje_mediana: 87.5 }] },
  duracion: { meta_en_dias: null,
    del_periodo: { con_cierre_anterior_a_la_entrada: 0, por_prioridad: prio([1, 20], [0, null], [0, null]) },
    ultimos_12_meses: { desde: '2026-01', hasta: '2026-12', con_cierre_anterior_a_la_entrada: 2, por_prioridad: prio([2, 15], [5, 44.6], [0, null]) } },
  documentos_rechazados: { total: 5, tramites_ya_cerrados: 1, sin_origen: 0,
    visitas: { total: 0, dias_mediana_desde_la_revision: null, dias_del_mas_viejo: null },
    tramites_abiertos: { total: 4, dias_mediana_desde_la_revision: 12, dias_del_mas_viejo: 30 } },
  reparto_de_tramites: { total: 3, por_seccion: { IMPORTADO_PH: 1, MARCA_PROPIA: 2, PERECEDEROS: 0 }, por_prioridad: { ALTA: 0, MEDIO: 3, BAJA: 0 },
    por_ingeniero: [{ nombre: 'Ana Prueba', total: 3, por_seccion: { MARCA_PROPIA: 2, IMPORTADO_PH: 1 }, por_prioridad: { MEDIO: 3 } }] },
};
const carga = { regla: 'r', generado_en: 'x', datos: { periodo: '2026-12', ingenieros_activos: 1, detalle: [] } };
const campos = JSON.parse(readFileSync(new URL('../data/campos-que-bpm-pide.json', import.meta.url), 'utf8'));
const corte = (m) => ({ corte: '2026-12-27', regla: 'r', meses: [], campos_que_bpm_pide: campos, tramites: armarTramites(m) });
const con = corte({ tr_carga: carga, tr_indicadores: { datos } });
const f = fichaDelCorte(con);

console.log('\n-- se pide, y sale con sus advertencias --');
cierto(llamadasTramites('2026-12').some((x) => x.ruta === 'indicadores-ingenieros'), 'el tablero pide la ruta');
cierto(/TASA DE ÉXITO.*mediana 63,8 % en 2 evaluaciones/.test(f), '21 · la tasa, con cuantas evaluaciones la sostienen');
cierto(/auditoría: mediana 87,5 %/.test(f) && /asesoría: mediana 40 %/.test(f), '    separada por tipo de visita');
cierto(/DURACIÓN.*Alta mediana 15 d.*Media mediana 44,6 d.*Baja mediana sin dato/.test(f), '19 · la duracion, y «sin dato» donde no hubo cierres');
cierto(/NO HAY META.*NO cumplimiento/.test(f), '    dice que no hay meta y que no es cumplimiento');
cierto(/2 tienen el cierre antes que la entrada/.test(f), '    y cuenta las fechas al reves');
cierto(/DOCUMENTOS RECHAZADOS HOY.*de visitas 0 · de trámites abiertos 4.*El motivo no se informa/.test(f), '20 · los rechazados, sin motivo');
cierto(/POR SECCIÓN.*3 en total.*Marca propia 2/.test(f), '23 · el reparto por seccion');
cierto(/NO qué tan complejo/.test(f), '    y la prioridad no se presenta como complejidad');

console.log('\n-- el registro dice la verdad antes y despues del despliegue --');
const antes = fichaDelCorte(corte({ tr_carga: carga }));
const pide = (t) => (t.match(/NO SE PUEDEN DAR \(N09\): (.*)\. NO son cero/) || [])[1] || '';
cierto(/Tasa de exito/.test(pide(antes)) && !/TASA DE ÉXITO/.test(antes), 'sin la ruta, la tasa sigue en la lista de lo que falta');
cierto(!/Tasa de exito/.test(pide(f)) && !/### tasa_de_exito/.test(f), 'con la ruta, sale de la lista');
cierto(pide(f).split(' · ').length === 4, 'y quedan cuatro, cada uno en lo que de verdad falta');
cierto(/La DURACION por grupo ya se publica/.test(f) && !/La DURACION por grupo ya se publica/.test(antes), 'el del plazo cambia su motivo solo');

console.log('\n-- Equipo no recibe nada de esto --');
const eq = despojarParaEquipo(con);
cierto(!JSON.stringify(eq).includes('Ana Prueba') && !JSON.stringify(eq).includes('tasa_de_exito'), 'ni la cifra por persona ni el bloque');

console.log(fallos ? `\n${fallos} FALLAN\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
