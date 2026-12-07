/* Pruebas de los festivos de Colombia.

   Un calendario de festivos escrito a mano es de las cosas que fallan en
   silencio: nadie revisa el año que viene hasta que una alerta suena en un
   puente. Por eso aquí casi nada se compara contra una lista memorizada, que
   tendría el mismo problema que el código. Se comprueban las REGLAS:

     · los que traslada la Ley 51 de 1983 caen SIEMPRE en lunes,
     · los fijos caen siempre en su fecha, caiga donde caiga,
     · el Jueves y el Viernes Santo caen siempre en jueves y en viernes,
     · y hay dieciocho al año, ni uno más.

   Lo único que se compara contra un valor externo es el domingo de Pascua de
   tres años conocidos, que es lo que valida el algoritmo entero: si Butcher
   está bien, los cinco festivos que dependen de él están bien. */
import { pascua, festivosDe, esFestivo, nombreDelFestivo, alLunes, diasNoLaborales, REGLA } from '../scripts/festivos.mjs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  console.log((bien ? '  ok   ' : '  FALLA ') + q);
  if (!bien) { console.log('    esperado: ' + JSON.stringify(b)); console.log('    obtenido: ' + JSON.stringify(a)); fallos++; }
};
const diaSemana = (iso) => new Date(iso + 'T12:00:00Z').getUTCDay();

console.log('\n-- el domingo de Pascua --');
iguales(pascua(2024).toISOString().slice(0, 10), '2024-03-31', 'Pascua de 2024');
iguales(pascua(2025).toISOString().slice(0, 10), '2025-04-20', 'Pascua de 2025');
iguales(pascua(2026).toISOString().slice(0, 10), '2026-04-05', 'Pascua de 2026');
let todosDomingo = true;
for (let y = 1990; y <= 2100; y++) if (pascua(y).getUTCDay() !== 0) todosDomingo = false;
cierto(todosDomingo, 'y en 111 años seguidos siempre cae en domingo');

console.log('\n-- el traslado al lunes --');
iguales(alLunes(new Date(Date.UTC(2026, 0, 6))).toISOString().slice(0, 10), '2026-01-12',
  'un martes se va al lunes siguiente');
iguales(alLunes(new Date(Date.UTC(2026, 5, 29))).toISOString().slice(0, 10), '2026-06-29',
  'un lunes se queda donde está');
iguales(alLunes(new Date(Date.UTC(2026, 10, 1))).toISOString().slice(0, 10), '2026-11-02',
  'un domingo se va al día siguiente');

console.log('\n-- las reglas, en veinte años seguidos --');
{
  const TRASLADAN = ['Reyes Magos', 'San José', 'Ascensión del Señor', 'Corpus Christi',
    'Sagrado Corazón', 'San Pedro y San Pablo', 'Asunción de la Virgen', 'Día de la Raza',
    'Todos los Santos', 'Independencia de Cartagena'];
  const FIJOS = { 'Año nuevo': '01-01', 'Día del trabajo': '05-01', 'Independencia': '07-20',
    'Batalla de Boyacá': '08-07', 'Inmaculada Concepción': '12-08', 'Navidad': '12-25' };

  let cuenta = true, lunes = true, fijos = true, santos = true, ordenados = true, unicos = true;
  for (let y = 2020; y <= 2040; y++) {
    const f = festivosDe(y);
    if (f.length !== 18) cuenta = false;
    if (new Set(f.map((x) => x.nombre)).size !== 18) unicos = false;
    const fechas = f.map((x) => x.fecha);
    if (JSON.stringify(fechas) !== JSON.stringify([...fechas].sort())) ordenados = false;
    for (const x of f) {
      if (TRASLADAN.includes(x.nombre) && diaSemana(x.fecha) !== 1) lunes = false;
      if (FIJOS[x.nombre] && x.fecha.slice(5) !== FIJOS[x.nombre]) fijos = false;
      if (x.nombre === 'Jueves Santo' && diaSemana(x.fecha) !== 4) santos = false;
      if (x.nombre === 'Viernes Santo' && diaSemana(x.fecha) !== 5) santos = false;
    }
  }
  cierto(cuenta, 'son dieciocho cada año, de 2020 a 2040');
  cierto(unicos, 'y dieciocho celebraciones distintas');
  cierto(lunes, 'los diez que traslada la Ley Emiliani caen siempre en lunes');
  cierto(fijos, 'los seis fijos caen siempre en su fecha');
  cierto(santos, 'el Jueves Santo siempre en jueves y el Viernes Santo en viernes');
  cierto(ordenados, 'y la lista sale ordenada por fecha');
}

console.log('\n-- cuando dos festivos caen el mismo día --');
{
  /* No es un error de cálculo y por eso tiene su prueba: con la Pascua tarde,
     el Sagrado Corazón aterriza en el mismo lunes que San Pedro y San Pablo.
     Esos años tienen diecisiete días no laborales, no dieciocho. Si algún día
     alguien «arregla» esto quitando un festivo, esta prueba lo para. */
  iguales(diasNoLaborales(2025).length, 17, '2025 tiene diecisiete días, no dieciocho');
  iguales(festivosDe(2025).filter((f) => f.fecha === '2025-06-30').map((f) => f.nombre),
    ['Sagrado Corazón', 'San Pedro y San Pablo'],
    'porque las dos celebraciones caen el 30 de junio');
  iguales(diasNoLaborales(2030).length, 17, 'en 2030 pasa lo mismo');
  iguales(diasNoLaborales(2038).length, 17, 'y en 2038');
  iguales(diasNoLaborales(2026).length, 18, 'un año normal tiene dieciocho');
  let bien = true;
  for (let y = 2020; y <= 2040; y++) {
    const n = diasNoLaborales(y).length;
    if (n !== 17 && n !== 18) bien = false;
  }
  cierto(bien, 'y nunca son menos de diecisiete ni más de dieciocho');
}

console.log('\n-- consultar un día suelto --');
cierto(esFestivo('2026-12-25'), 'Navidad de 2026');
cierto(esFestivo(new Date(Date.UTC(2026, 11, 25))), 'y también aceptando un Date');
cierto(!esFestivo('2026-12-24'), 'el 24 no es festivo en Colombia');
cierto(!esFestivo('2026-12-26'), 'ni el 26');
cierto(!esFestivo('cualquier cosa'), 'una cadena que no es fecha no es festivo');
cierto(!esFestivo(''), 'ni una vacía');
cierto(!esFestivo(null), 'ni null');
iguales(nombreDelFestivo('2026-04-03'), 'Viernes Santo', 'se puede decir cuál es');
iguales(nombreDelFestivo('2026-04-04'), null, 'y null cuando no lo es');
iguales(festivosDe(1900).length, 0, 'antes de la Ley 51 de 1983 no se responde');
iguales(festivosDe('mil').length, 0, 'ni a un año que no es un número');

console.log('\n-- que no se cuelen dos nombres iguales --');
{
  const f = festivosDe(2026);
  iguales(new Set(f.map((x) => x.nombre)).size, 18, 'los dieciocho nombres son distintos');
  iguales(REGLA, 'festivos-co-v1', 'el módulo declara su regla');
}

console.log(fallos ? `\n${fallos} FALLA(S)\n` : '\nTodo bien.\n');
process.exit(fallos ? 1 : 0);
