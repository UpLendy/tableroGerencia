/* Pruebas de qué cuenta de la plataforma de trámites es una persona.

   BPM lo marcó el 26 de noviembre: el tablero decía «14 ingenieros activos» y
   entre ellos había cuentas que no son personas. Son dos problemas distintos
   y las pruebas los separan.

   El primero es de lenguaje y es el más grave: la plataforma informa que una
   cuenta EXISTE, no que esté habilitada. Llamarlos «activos» afirma algo que
   el dato no sostiene.

   El segundo es que algunas cuentas no parecen personas. Aquí lo importante
   es lo que NO se hace: no se excluyen. Excluir a alguien del reparto de
   carga por su nombre sería decidir por la Dirección quién trabaja. */
import { revisar, resumir, EXCLUIDAS, REGLA } from '../scripts/cuentas-de-ingeniero.mjs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  console.log((bien ? '  ok   ' : '  FALLA ') + q);
  if (!bien) { console.log('    esperado: ' + JSON.stringify(b)); console.log('    obtenido: ' + JSON.stringify(a)); fallos++; }
};

const sinNada = (nombre) => ({ ingeniero_id: nombre, nombre, solicitudes_abiertas: 0, citas_periodo: 0 });
const conCarga = (nombre, n) => ({ ingeniero_id: nombre, nombre, solicitudes_abiertas: n, citas_periodo: 0 });

console.log('\nLas dos cuentas que senalo BPM');

cierto(revisar(sinNada('BPM BARRANQUILLA')).a_revisar,
  '«BPM BARRANQUILLA» se marca para revisar');
cierto(revisar(sinNada('Eva Llerena Aguilar  2026')).a_revisar,
  'y «Eva Llerena Aguilar 2026», por el año en el nombre');

console.log('\nY ninguna persona de verdad');

for (const n of ['Luisa Garcia', 'Jannis Quijano', 'Anny Hieraldyn Guapacha Castro',
                 'María Isabel  López Huertas ', 'Maria Fernanda  Díaz pardo']) {
  cierto(!revisar(sinNada(n)).a_revisar, `«${n}» no se marca`);
}

console.log('\nTener trabajo pesa mas que el nombre');

cierto(!revisar(conCarga('BPM BARRANQUILLA', 7)).a_revisar,
  'una cuenta con trámites a su nombre NO se marca, se llame como se llame: '
  + 'alguien está trabajando ahí');
cierto(revisar(sinNada('SEDE MEDELLIN')).a_revisar,
  'pero sin un solo trámite ni cita, y con el nombre de una sede, sí');
cierto(!revisar({ ingeniero_id: 'x', nombre: 'OFICINA CALI', solicitudes_abiertas: 0, citas_periodo: 4 }).a_revisar,
  'y las visitas en sitio también cuentan como actividad: cero trámites no es cero trabajo');

console.log('\nMarcar no es excluir');

const det = [sinNada('BPM BARRANQUILLA'), sinNada('Eva Llerena Aguilar  2026'),
             conCarga('Luisa Garcia', 16), sinNada('Mariana Lopez')];
const r = resumir(det);
iguales(r.cuentas, 4, 'se cuentan todas las cuentas');
iguales(r.a_revisar, 2, 'dos para revisar');
iguales(r.excluidas_por_bpm, 0, 'y ninguna excluida, porque BPM no ha contestado');
cierto(r.cuentas_a_revisar.every((c) => c.por_que.length),
  'cada una dice por qué se marcó, para que la decisión no sea a ciegas');
iguales(EXCLUIDAS.length, 0,
  'la lista de excluidas está vacía: se llena cuando BPM diga cuáles, no antes');

console.log('\nLo que el tablero no puede afirmar, lo dice');

cierto(/no informa si un usuario está habilitado/i.test(r.nota_activos),
  'se declara que la plataforma no dice quién está habilitado');
cierto(/CUENTAS, no ingenieros activos/i.test(r.nota_activos),
  'y que por eso se cuentan cuentas y no ingenieros activos');
cierto(REGLA === 'cuentas-ingeniero-v1', 'el módulo declara su regla');

console.log(fallos ? `\n${fallos} fallos\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
