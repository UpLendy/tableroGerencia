/* La alerta de ritmo lleva su contexto dentro, y el contexto es verdad tambien
 * cuando no conviene. Cifras del 30 de diciembre de 2026, leidas por el conector. */
import { generarAlertas } from '../scripts/alertas.mjs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const E = (nombre, a, b) => ({ nombre, meses: { '2026-11': a, '2026-12': b } });
const serie = Array.from({ length: 22 }, (_, i) => ({
  periodo: new Date(Date.UTC(2025, i, 1)).toISOString().slice(0, 7), certificados: 1200 + i * 30 }));
const corte = (o = {}) => ({
  corte: `2026-12-${String(o.dia || 30).padStart(2, '0')}`,
  meses: [{ id: '2026-11', corto: 'noviembre', cert: 1980 }, { id: '2026-12', corto: 'diciembre', cert: o.cert ?? 1386 }],
  yoy: { mes: { lbl: 'Diciembre', a2026: 0, a2025: o.antes ?? 1094 } },
  serie: [...(o.serie || serie), { periodo: '2026-11', certificados: 1980 }, { periodo: '2026-12', certificados: 1386 }],
  empresas: o.empresas || [E('DISLICORES', 197, 12), E('J&D', 83, 1), E('DISPROLACTEOS', 71, 0), E('ROYAL', 124, 57), E('CINEPOLIS', 52, 97)],
});
const de = (o) => generarAlertas(corte(o)).find((a) => a.id === 'ritmo-2026-12');

console.log('\n-- el caso real --');
let a = de();
console.log('     ' + a.titulo + '\n     ' + a.detalle);
cierto(/30,0 % por debajo de noviembre y 26,7 % por encima de diciembre de 2025/.test(a.titulo), 'el titulo lleva las dos comparaciones');
cierto(/Ya supera en 26,7 % a todo diciembre de 2025: 1.386 contra 1.094/.test(a.detalle), 'el año pasado, con sus cifras');
cierto(/Noviembre fue el mes más alto desde 2025-01/.test(a.detalle), 'noviembre fue el mas alto de la serie');
cierto(/Tres empresas explican 338 de las 594/.test(a.detalle), 'y tres empresas explican 338 de las 594');
cierto(/DISLICORES \(197 en noviembre, 12 en diciembre\)/.test(a.detalle), 'nombradas y con sus dos meses');

console.log('\n-- a mitad de mes no se inventa nada --');
a = de({ dia: 10, cert: 400 });
cierto(/por ritmo diario, va 13,3 % por encima/.test(a.detalle), 'el año pasado se compara por ritmo, no 400 contra 1.094');
cierto(/de las 260 certificaciones de diferencia a la fecha/.test(a.detalle), 'y la diferencia es a la fecha: 660 - 400, no 1.980 - 400');

console.log('\n-- lo malo tambien se dice --');
a = de({ antes: 1800 });
cierto(/y 20,4 % por debajo de diciembre de 2025/.test(a.titulo), 'si va peor que el año pasado, el titulo lo dice');
cierto(a.severidad === 'critica', 'y el contexto no le baja la severidad');

console.log('\n-- lo que no es cierto, o no se sabe, no se dice --');
cierto(!/más alto/.test(de({ serie: [...serie.slice(1), { periodo: '2025-01', certificados: 2500 }] }).detalle), 'si hubo un mes mejor, noviembre no es el mas alto');
cierto(!/más alto/.test(de({ serie: serie.slice(-4) }).detalle), 'con cuatro meses de serie no se habla de records');
a = de({ empresas: [E('GRANDE', 900, 0), E('OTRA', 0, 500)] });
cierto(/Las que más bajaron: GRANDE/.test(a.detalle) && !/explica /.test(a.detalle), 'si las caidas superan la diferencia, no dice «explican 900 de 594»');
a = de({ antes: 0, empresas: [], serie: [] });
cierto(/por debajo de noviembre$/.test(a.titulo) && !/undefined|NaN|null/.test(a.titulo + a.detalle), 'sin datos queda la alerta de siempre');
cierto(!de({ cert: 1900 }), 'y sin caida no hay alerta');

console.log(fallos ? `\n${fallos} fallos\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
