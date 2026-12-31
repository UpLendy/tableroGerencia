/* Pruebas de las dos vistas derivadas: las listas de cartera (6.3) y las
   cifras de cabecera (7.19).

   Estas vistas no calculan nada nuevo: reordenan lo publicado. El riesgo no es
   equivocarse en una suma, es que una fila desaparezca sin que nadie lo note.
   Apartar a Mall Plaza de una lista es exactamente el tipo de operación en la
   que se pierde dinero de vista, así que se comprueba que lo apartado siga
   saliendo, con su cifra, y no simplemente borrado. */
import { REGLA, listasDeCartera, cabecera, flujoDeCartera, moraA45, nuncaSeBloquea,
  ocultarDocumento, nombreDeTercero,
  recompraEnJuego, ventasPorCanal, mesOnce, diasHabiles, sinFacturarDesdeHace,
  festivosEnMedio, porVendedor, bloqueables, DIAS_BLOQUEO, avisoDeBloqueo,
  SALDO_QUE_DA_QUE_PENSAR, codigoDeEmpresa, mismoNit, digitoDeVerificacion, directorioDeEmpresas,
  directorioSirve }
  from '../scripts/vistas-derivadas.mjs';

let fallos = 0;
const cierto = (v, q) => { console.log((v ? '  ok   ' : '  FALLA ') + q); if (!v) fallos++; };
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  console.log((bien ? '  ok   ' : '  FALLA ') + q);
  if (!bien) { console.log('    esperado: ' + JSON.stringify(b)); console.log('    obtenido: ' + JSON.stringify(a)); fallos++; }
};

const cli = (nombre, nit, t) => ({ nit, nombre, facturas: 1,
  saldo: (t['hasta 30'] || 0) + (t['31 a 60'] || 0) + (t['61 a 90'] || 0) + (t['mas de 90'] || 0),
  por_antiguedad: { 'hasta 30': 0, '31 a 60': 0, '61 a 90': 0, 'mas de 90': 0, ...t } });

const cartera = {
  total: 1000,
  detalle: [
    cli('MALL PLAZA', '901120943', { 'hasta 30': 600, 'mas de 90': 40 }),
    cli('TIENDAS GUAYACAN', '900111', { 'mas de 90': 200 }),
    cli('', '900641156', { 'mas de 90': 100 }),
    cli('No aplica', '900222', { '61 a 90': 50 }),
    cli('AL DIA', '900333', { 'hasta 30': 10 }),
  ],
};

console.log('\n6.3 · la lista de más de 90 sin el mayor');

const l = listasDeCartera(cartera);

/* ------------------------------------------------------------------
   P68 y P97 · el nombre, cuando Siigo no lo tiene

   BPM lleva semanas diciendo «5 clientes salen solo con NIT». Es cierto que
   Siigo no les tiene razon social, pero la lista de empresas conciliada SI los
   conoce: el tablero tenia el nombre a mano y publicaba el numero pelado.

   Lo que se prueba, mas que el rescate, es el LIMITE del rescate. Se probo a
   caer de vuelta en la lista de empresas del corte y hubo que quitarlo: el NIT
   901120943 aparece alli como «Mallplaza cc», y el anexo del 28 de noviembre
   dice que ese NIT es MALL PLAZA SERVICIOS S A S —que si es cliente— y avisa
   de no confundirla con Mallplaza cc, que esta RETIRADA. Publicar el nombre de
   una empresa retirada como deudora es peor que publicar el NIT: el NIT no
   afirma nada y el nombre equivocado si.
   ------------------------------------------------------------------ */
console.log('\n-- el nombre se rescata solo de la lista conciliada --');
{
  const sinNombre = {
    total: 1000000,
    detalle: [
      { nit: '900641156', nombre: null, saldo: 600000, facturas: 2,
        por_antiguedad: { 'mas de 90': 600000 } },
      { nit: '999999999', nombre: 'No aplica', saldo: 400000, facturas: 1,
        por_antiguedad: { 'mas de 90': 400000 } },
    ],
  };
  const empresas = [{ nit: '9006411565', nombre: 'OSYA OCUPACIONAL IPS S.A.S' }];

  const sin = listasDeCartera(sinNombre, 'nada', null);
  const t0 = sin.mas_60.clientes.map((x) => x.nombre).join(' | ');
  cierto(/Sin razón social en Siigo · NIT 900641156/.test(t0),
    'sin la lista de empresas, se publica el NIT y se dice que falta la razon social');

  const con = listasDeCartera(sinNombre, 'nada', empresas);
  const t1 = con.mas_60.clientes.map((x) => x.nombre).join(' | ');
  cierto(/OSYA OCUPACIONAL IPS S\.A\.S/.test(t1),
    'con la lista, se rescata el nombre cruzando por NIT');
  cierto(/NIT 900641156/.test(t1), 'y se deja el NIT al lado, que es con lo que se busca en Siigo');
  cierto(con.mas_60.nombre_rescatado_de_la_plataforma === 1,
    'se cuenta cuantos nombres hubo que rescatar');
  cierto(con.mas_60.sin_razon_social === 2,
    'y siguen contando como sin razon social: en Siigo el dato sigue mal');

  const rescatado = con.mas_60.clientes.find((x) => /OSYA/.test(x.nombre));
  cierto(/NO de Siigo/.test(rescatado.nota || ''),
    'y la fila dice que el nombre no viene de Siigo, para que nadie lo de por corregido');

  /* El que no esta en la lista conciliada NO se inventa. */
  cierto(/Sin razón social en Siigo · NIT 999999999/.test(t1),
    'y al que no esta en la lista conciliada no se le inventa un nombre');

  /* El digito de verificacion no puede impedir el cruce: la cartera trae
     nueve digitos y la plataforma diez. */
  const alReves = listasDeCartera(
    { total: 1000, detalle: [{ nit: '9006411565', nombre: null, saldo: 1000, facturas: 1,
      por_antiguedad: { 'mas de 90': 1000 } }] },
    'nada', [{ nit: '900641156', nombre: 'OSYA OCUPACIONAL IPS S.A.S' }]);
  cierto(/OSYA/.test(alReves.mas_60.clientes[0].nombre),
    'y el cruce funciona en los dos sentidos del digito de verificacion');
}

/* La misma regla tiene que valer en la lista de mora, que es OTRA lista y
   antes construia el nombre por su cuenta. Y hay un limite que importa mas
   que el rescate: el nombre rescatado es para MOSTRAR, nunca para emparejar.
   Las exentas y las retiradas se siguen emparejando con el nombre que da
   Siigo, porque cambiar eso alteraria en silencio a quien alcanza una
   exencion. */
/* ------------------------------------------------------------------
   P70 · el documento de una persona natural no se publica

   BPM pidio el 12 de diciembre que la conciliacion se reemitiera sin numeros
   de documento, y tenia razon: la cartera trae personas naturales y su
   documento es la cedula. El tablero las publicaba igual que a una empresa,
   de modo que el nombre y el documento de varias personas salian por el
   conector y de ahi a chats y documentos compartidos.

   El dato bueno lo da Siigo en person_type y llega en `es_persona_natural`.
   Mientras un corte no lo traiga, se decide por dos señales a la vez: que el
   documento no empiece por 8 ni 9 —asi son los NIT de sociedad en Colombia— y
   que el nombre no lleve sufijo de sociedad.

   El respaldo se equivoca hacia ocultar de mas, a proposito: taparle el
   identificador a una sociedad extranjera es cosmetico; publicar una cedula
   no lo es.

   OJO: los datos de esta prueba son INVENTADOS. Una prueba va al repositorio,
   y meter aqui la cedula de una persona real seria cometer el mismo error que
   esta prueba existe para impedir.
   ------------------------------------------------------------------ */
console.log('\n-- el documento de una persona natural no se publica --');
{
  const t = (nit, nombre, flag) => ({ nit, nombre, ...(flag === undefined ? {} : { es_persona_natural: flag }) });

  cierto(ocultarDocumento(t('1012345678', 'NOMBRE APELLIDO SEGUNDOAPELLIDO')),
    'un documento con pinta de cedula y nombre de persona se oculta');
  cierto(ocultarDocumento(t('40123456', 'OTRO NOMBRE DE PERSONA')),
    'tambien uno corto');
  cierto(!ocultarDocumento(t('900155107', 'EMPRESA EJEMPLO S.A')),
    'y el NIT de una sociedad colombiana NO se oculta');
  cierto(!ocultarDocumento(t('11223344', 'SOCIEDAD EXTRANJERA SL')),
    'ni el de una sociedad extranjera, que se reconoce por su sufijo');
  cierto(!ocultarDocumento(t('70111222', 'OTRA SOCIEDAD SA')), 'ni con el sufijo SA');

  /* Lo que diga Siigo manda sobre el respaldo, en los dos sentidos. */
  cierto(!ocultarDocumento(t('1012345678', 'ALGO QUE PARECE PERSONA', false)),
    'si Siigo dice que NO es persona, se publica aunque el respaldo dijera lo contrario');
  cierto(ocultarDocumento(t('900155107', 'EMPRESA EJEMPLO S.A.S', true)),
    'y si Siigo dice que SI lo es, se oculta aunque parezca una sociedad');

  /* El nombre sigue saliendo: ocultar el documento no puede dejar una fila que
     nadie sepa a quien cobrar. */
  const r = nombreDeTercero([], '1012345678', 'NOMBRE APELLIDO SEGUNDOAPELLIDO', true);
  cierto(r.nombre === 'NOMBRE APELLIDO SEGUNDOAPELLIDO', 'el nombre se publica entero');
  cierto(!/1012345678/.test(r.nombre), 'y el documento no aparece por ningun lado');
  cierto(r.documento_oculto === true, 'y queda marcado que se oculto, no que falte el dato');

  /* Sin nombre Y con documento oculto no se publica una fila anonima a secas:
     se dice lo que pasa. */
  const sinNada = nombreDeTercero([], '1012345678', null, true);
  cierto(/Persona natural/.test(sinNada.nombre) && !/1012345678/.test(sinNada.nombre),
    'sin razon social se dice que es una persona natural, sin el numero');

  /* Y en las listas, el campo nit tampoco lo lleva. */
  const l = listasDeCartera({ total: 1000, detalle: [
    { nit: '1012345678', nombre: 'NOMBRE APELLIDO SEGUNDOAPELLIDO', saldo: 1000, facturas: 1,
      por_antiguedad: { 'mas de 90': 1000 } }] }, 'nada', null);
  cierto(l.mas_60.clientes[0].nit === null,
    'en la lista el campo nit va vacio, no solo oculto en el texto');
}

console.log('\n-- la mora usa el mismo rescate, y no cambia los emparejamientos --');
{
  const cartera = {
    total: 1000000,
    detalle: [{ nit: '900641156', nombre: null, saldo: 1506000, facturas: 6,
      mas_vieja_dias: 447, mas_vieja_vencida_dias: 440, vencido: 912000,
      facturas_con_vencimiento: 6, facturas_sin_vencimiento: 0,
      por_antiguedad: { 'mas de 90': 1506000 } }],
  };
  const empresas = [{ nit: '9006411565', nombre: 'OSYA OCUPACIONAL IPS S.A.S' }];

  const sin = moraA45(cartera, null, null);
  cierto(/Sin razón social en Siigo · NIT 900641156/.test(sin.clientes[0].nombre),
    'sin la lista, la mora publica el NIT');

  const con = moraA45(cartera, null, null, empresas);
  cierto(/OSYA OCUPACIONAL IPS S\.A\.S/.test(con.clientes[0].nombre),
    'con la lista, la mora rescata el nombre igual que las otras listas');
  cierto(con.clientes[0].sin_razon_social === true,
    'y sigue marcado como sin razon social: en Siigo el dato sigue mal');

  /* Una exenta se empareja por el nombre de Siigo. Si el rescate se colara en
     el emparejamiento, una empresa sin razon social pasaria a ser exenta por
     su nombre de plataforma, que es una decision de la Gerencia y no nuestra. */
  const lista = { empresas: [{ nombre: 'OSYA OCUPACIONAL IPS S.A.S' }] };
  const conExenta = moraA45(cartera, lista, null, empresas);
  cierto(conExenta.clientes[0].nunca_se_bloquea !== true,
    'el nombre rescatado NO convierte a nadie en exento: eso se empareja con el nombre de Siigo');
}

const m90 = l.mas_90_sin_el_mayor;

iguales(m90.apartado.nombre, 'MALL PLAZA', 'se aparta al de mayor saldo');
iguales(m90.apartado.porcentaje_de_la_cartera, 64, 'y se dice cuánto pesa en la cartera');
iguales(m90.apartado.mas_90, 40, 'con SU cifra de más de 90, que no se pierde');
cierto(/no borrada/.test(m90.nota), 'y la nota lo dice: apartada, no borrada');

iguales(m90.clientes.map((c) => c.saldo), [200, 100],
  'quedan los demás con mora, de mayor a menor');
iguales(m90.total, 300, 'y el total es solo el de ellos');
cierto(!m90.clientes.some((c) => c.nombre === 'MALL PLAZA'), 'el apartado no sale en la lista');
cierto(!m90.clientes.some((c) => c.nit === '900333'),
  'y quien no debe nada a más de 90 tampoco: la lista es de mora, no de clientes');

console.log('\nUna fila sin razón social dice qué pasa, no se queda en blanco');

const anonima = m90.clientes.find((c) => c.nit === '900641156');
cierto(/Sin razón social en Siigo/.test(anonima.nombre), 'se nombra el problema');
cierto(/900641156/.test(anonima.nombre), 'y va el NIT, que es con lo que se puede buscar');
iguales(anonima.sin_razon_social, true, 'queda marcada para poder contarlas');
iguales(m90.sin_razon_social, 1, 'y el bloque dice cuántas hay');

console.log('\n6.3 · la lista de más de 60 incluye los dos tramos');

iguales(l.mas_60.clientes.map((c) => c.saldo).sort((a, b) => b - a), [200, 100, 50, 40],
  'de 61 a 90 y más de 90, de todos los clientes, el mayor incluido');
iguales(l.mas_60.total, 390, 'y su total');
const noAplica = l.mas_60.clientes.find((c) => c.nit === '900222');
cierto(/Sin razón social/.test(noAplica.nombre), '«No aplica» también se trata como sin nombre');
cierto(/desde la fecha de la factura/.test(l.mas_60.nota),
  'y se avisa de que la antigüedad se mide desde la factura, no desde el vencimiento');

console.log('\nSe puede apartar a otro cliente, si BPM lo pide');

const otra = listasDeCartera(cartera, 'guayacan');
iguales(otra.mas_90_sin_el_mayor.apartado.nombre, 'TIENDAS GUAYACAN', 'se aparta al que se nombre');
cierto(otra.mas_90_sin_el_mayor.clientes.some((c) => c.nombre === 'MALL PLAZA'),
  'y entonces Mall Plaza sí sale en la lista');

console.log('\nSin detalle no se inventa una lista');

const vacia = listasDeCartera({ total: 100 });
iguales(vacia.mas_90_sin_el_mayor, null, 'sin detalle por cliente no hay lista');
cierto(!!vacia.no_medible, 'y se dice por qué');
iguales(listasDeCartera(null).mas_90_sin_el_mayor, null, 'null tampoco revienta');

console.log('\n7.19 · clientes nuevos y recompra en la cabecera');

const corte = {
  meses: [{ id: '2026-12', cert: 191 },
          { id: '2026-11', cert: 1980, cerrado: true, activas: 55, nuevas: 5 }],
  recompra_cerrada: { periodo: '2026-08', tasa_recompra: 0.0733, elegibles: 1146 },
};
const h = cabecera(corte);

iguales(h.periodo, '2026-11', 'se mide sobre el mes cerrado');
iguales(h.clientes_nuevos.porcentaje, 9.09, '5 nuevas de 55 activas son el 9,09 %');
iguales(h.recompra.porcentaje, 7.33, 'la recompra se presenta en porcentaje, no en fracción');
cierto(/personas/.test(h.recompra.es_de),
  'y se dice que es de personas, no de empresas: se llaman parecido y se confunden');

console.log('\nLa recompra de EMPRESAS se declara, no se calcula a medias');

iguales(h.recompra_de_empresas.porcentaje, null, 'no se da un número');
cierto(/tres meses/.test(h.recompra_de_empresas.por_que_no),
  'y se dice exactamente qué falta: la serie larga por empresa');
cierto(/cambio del tablero/.test(h.recompra_de_empresas.por_que_no),
  'y de quién es la tarea, que no es de BPM');

console.log('\nSin mes cerrado no hay cabecera');

/* El mes en curso sale del reloj: escrito a mano, dejaba de serlo el 1 de enero. */
cierto(!!cabecera({ meses: [{ id: new Date().toISOString().slice(0, 7), cert: 10 }] }).no_medible,
  'un corte sin mes cerrado lo dice');
cierto(!!cabecera({}).no_medible, 'y uno vacío también');
iguales(cabecera(corte).clientes_nuevos.porcentaje !== null, true, 'con datos, sí sale');
/* Una división por cero no puede dar un porcentaje. */
iguales(cabecera({ meses: [{ id: '2026-11', cerrado: true, activas: 0, nuevas: 0 }] })
  .clientes_nuevos.porcentaje, null, 'sin empresas activas el porcentaje es null, no cero');

console.log('\n7.17 · el flujo diario de cartera');

const dia = (clientes) => ({ corte: '2026-12-06', detalle: clientes });
const ayer = dia([
  cli('EMPEORA', '1', { 'hasta 30': 100, '31 a 60': 50 }),
  cli('MEJORA',  '2', { 'mas de 90': 300 }),
  cli('IGUAL',   '3', { '61 a 90': 70 }),
  cli('SE VA',   '4', { 'mas de 90': 20 }),
]);
const hoy = { corte: '2026-12-07', detalle: [
  cli('EMPEORA', '1', { 'hasta 30': 100, '31 a 60': 50, '61 a 90': 80 }),
  cli('MEJORA',  '2', { 'mas de 90': 100 }),
  cli('IGUAL',   '3', { '61 a 90': 70 }),
  cli('LLEGA',   '5', { '31 a 60': 40 }),
] };
const f = flujoDeCartera(hoy, ayer);

iguales(f.entro.valor, 120, 'entró: 80 del que empeoró más 40 del que aparece');
iguales(f.recuperada.valor, 220, 'recuperada: 200 del que mejoró más 20 del que desaparece');
iguales(f.neto, -100, 'y el neto');
iguales(f.entro.clientes.map((c) => c.nombre), ['EMPEORA', 'LLEGA'], 'quién entró');
iguales(f.recuperada.clientes.map((c) => c.nombre), ['MEJORA', 'SE VA'], 'quién bajó');
cierto(!f.entro.clientes.some((c) => c.nombre === 'IGUAL'), 'el que no se movió no aparece');

console.log('\nUna factura nueva no es mora que entró');

const conVenta = { corte: '2026-12-07', detalle: [
  cli('EMPEORA', '1', { 'hasta 30': 5000, '31 a 60': 50 }),   // vendió, no empeoró
  cli('MEJORA',  '2', { 'mas de 90': 300 }),
  cli('IGUAL',   '3', { '61 a 90': 70 }),
  cli('SE VA',   '4', { 'mas de 90': 20 }),
] };
const g = flujoDeCartera(conVenta, ayer);
iguales(g.entro.valor, 0, 'el saldo subió 4.900 pero nada de eso está vencido');
iguales(g.recuperada.valor, 0, 'y nada se recuperó: el día fue plano en mora');
cierto(/no cuenta como mora que entró/.test(g.nota), 'y la nota lo explica');

console.log('\nEntrada y recuperación no se netean');

const mismoDia = flujoDeCartera({ corte: '2026-12-07', detalle: [
  cli('UNO', '1', { 'mas de 90': 1000 }),
  cli('DOS', '2', { 'mas de 90': 0 }),
] }, { corte: '2026-12-06', detalle: [
  cli('UNO', '1', { 'mas de 90': 0 }),
  cli('DOS', '2', { 'mas de 90': 1000 }),
] });
iguales(mismoDia.neto, 0, 'el neto es cero');
iguales([mismoDia.entro.valor, mismoDia.recuperada.valor], [1000, 1000],
  'pero se ve que hubo mil de entrada y mil de recuperación, no un día tranquilo');

console.log('\nSin cartera anterior se dice, no se da cero');

const sinAyer = flujoDeCartera(hoy, null);
cierto(!!sinAyer.no_medible, 'sin cartera anterior no hay flujo');
iguales(sinAyer.entro, undefined, 'y no se publica un cero que parezca un resultado');
cierto(/segundo corte/.test(sinAyer.no_medible), 'se dice cuándo aparecerá');
cierto(!!flujoDeCartera(null, ayer).no_medible, 'y sin cartera de hoy, tampoco revienta');

console.log('\n7.1 · la mora a 45 días');

const lista = {
  nunca_se_bloquean: [
    { nombre: 'Arcos Dorados', motivo: 'Cliente grande · solo alerta' },
    { nombre: 'Cinépolis',     motivo: 'Cliente grande · solo alerta' },
    { nombre: 'Mall Plaza',    motivo: 'No se bloquea, pero sí entra en la alerta' },
  ],
  responsable_del_cobro: 'Sebastián',
  bloqueo: { dias: 60, estado: 'no cotizado' },
};
const anexos45 = { razon_social: [
  { en_plataforma: 'Cinépolis', en_siigo: 'Operadora Colombiana de Cines S.A.S.', nota: 'Mismo NIT' },
] };

const conDias = (nombre, nit, dias, saldo) => ({
  nit, nombre, facturas: 2, saldo, mas_vieja_dias: dias,
  por_antiguedad: { 'hasta 30': 0, '31 a 60': 0, '61 a 90': 0, 'mas de 90': saldo },
});
const cart = { corte: '2026-12-07', detalle: [
  conDias('TIENDAS GUAYACAN S.A.S', '1', 565, 1418480),
  conDias('MALL PLAZA  SERVICIOS  S A S', '2', 90, 500000),
  conDias('SUPER POLLO AL CARBON MALL PLAZA S.A', '3', 120, 300000),
  conDias('OPERADORA COLOMBIANA DE CINES SAS', '4', 70, 200000),
  conDias('AL DIA S.A.S', '5', 10, 900000),
  conDias('SIN SALDO', '6', 300, 0),
] };

const m = moraA45(cart, lista, anexos45);

iguales(m.dias_aviso, 45, 'el aviso es a los 45 días, como pidió BPM');
iguales(m.clientes.map((c) => c.nit), ['1', '3', '2', '4'],
  'salen los de 45 días o más, de más antiguo a menos');
cierto(!m.clientes.some((c) => c.nit === '5'), 'el de 10 días no entra');
cierto(!m.clientes.some((c) => c.nit === '6'), 'y el que no debe nada tampoco, aunque sea viejo');
iguales(m.total, 1418480 + 300000 + 500000 + 200000, 'el total es la suma de los que salen');
iguales(m.responsable_del_cobro, 'Sebastián', 'y se dice quién cobra');

console.log('\nLa lista de exentas: estrecha a propósito');

const porNit = (nit) => m.clientes.find((c) => c.nit === nit);
iguales(porNit('2').nunca_se_bloquea, true, 'Mall Plaza no se bloquea…');
cierto(/sí entra en la alerta/.test(porNit('2').motivo_exencion),
  '…pero sí sale en la lista, que es lo que pidió la Gerencia');
iguales(porNit('3').nunca_se_bloquea, false,
  '«Super Pollo al Carbón Mall Plaza» NO queda exenta: es otra empresa');
iguales(porNit('1').nunca_se_bloquea, false, 'y una cualquiera, tampoco');

console.log('\nY se empareja también por la razón social de Siigo');

iguales(porNit('4').nunca_se_bloquea, true,
  'Cinépolis en Siigo es «Operadora Colombiana de Cines» y aun así casa');
iguales(nuncaSeBloquea(lista, 'OPERADORA COLOMBIANA DE CINES SAS'), null,
  'sin el anexo no casaría: el puente es la equivalencia de razón social');

console.log('\nLo que no casa con nadie se reporta');

/* En este fixture no hay ningún cliente de Arcos Dorados, así que debe salir
   como no emparejada. Es el comportamiento correcto: callarlo haría creer que
   la exención está activa cuando no se aplicó a nadie. */
iguales(m.exentas_sin_emparejar, ['Arcos Dorados'],
  'la exenta que no aparece en la cartera se nombra, no se da por emparejada');
const faltante = moraA45(cart, { nunca_se_bloquean: [
  ...lista.nunca_se_bloquean, { nombre: 'Alkosto', motivo: 'Cliente grande' },
] }, anexos45);
iguales(faltante.exentas_sin_emparejar, ['Arcos Dorados', 'Alkosto'],
  'y si se añade otra que tampoco está, salen las dos');

console.log('\nLo que no se puede afirmar, se avisa');

cierto(/FECHA DE LA FACTURA/.test(m.aviso_antiguedad),
  'se avisa de que los días son desde la factura y no desde el vencimiento');
cierto(/sin tocar código/.test(m.lista_editable),
  'y de que la lista la edita la Gerencia');
iguales(m.bloqueo.estado, 'no cotizado', 'el estado del bloqueo viaja con la lista, tal como la Gerencia lo deje');
/* El fixture dice «no cotizado» porque es un fixture. Lo que se comprueba es que el
   estado VIAJE desde el archivo a la pantalla, no cual sea: hoy el archivo real dice
   «hecho», y el dia que cambie no hay que tocar ninguna prueba. */

console.log('\nSin cartera no se inventa una lista de cobro');

cierto(!!moraA45(null, lista).no_medible, 'sin cartera se dice');
cierto(!!moraA45({ corte: 'x' }, lista).no_medible, 'y sin detalle por cliente, también');
iguales(moraA45(cart, null).clientes.length, 4,
  'sin la lista de exentas la mora igual se calcula: nadie queda exento, que es lo prudente');

console.log('\n5.25 · el valor de la recompra en juego');

const anexosTar = { tarifas: [
  { empresa: 'Arcos Dorados', tarifa: 10500 },
  { empresa: 'Cinépolis',     tarifa: 11500 },
  { empresa: 'Sin Tarifa',    tarifa: null },
] };
const corteVenc = { venc: { corte: '2026-12-07', ventana_dias: 30, total: 1085, por_empresa: [
  { codigo: 'a', nombre: 'ARCOS DORADOS COLOMBIA S.A.S.', vencen: 100 },
  { codigo: 'c', nombre: 'Cinépolis .',                   vencen: 50 },
  { codigo: 's', nombre: 'Sin Tarifa S.A.S',              vencen: 20 },
] } };
const rj = recompraEnJuego(corteVenc, anexosTar);

iguales(rj.valor, 100 * 10500 + 50 * 11500, 'personas por su tarifa pactada');
iguales(rj.personas_valoradas, 150, 'y solo las que se pudieron valorar');
iguales(rj.es_un_piso, true, 'se declara piso, no total');
cierto(/nunca el total/.test(rj.por_que_es_un_piso), 'y se dice por qué');
cierto(/1085/.test(rj.por_que_es_un_piso), 'nombrando cuántos vencimientos quedan fuera');
iguales(rj.sin_tarifa.empresas, 1, 'la empresa con la tarifa en blanco no se valora');
iguales(rj.sin_tarifa.personas, 20, 'y sus personas se cuentan aparte, no se pierden');
cierto(!rj.empresas.some((e) => e.nombre === 'Sin Tarifa S.A.S'), 'no entra en la lista valorada');
cierto(/pactada/.test(rj.tarifa_usada), 'y se dice qué tarifa se usó');
cierto(!!recompraEnJuego({}, anexosTar).no_medible, 'sin vencimientos por empresa se dice');
iguales(recompraEnJuego(corteVenc, null).valor, 0, 'y sin anexo no se valora nada, en vez de inventar');

console.log('\n5.9 · las ventas por canal');

/* El particular sale del MES, no de `conciliacion.particular`, que era un valor
   unico y hacia que los tres meses mostraran la misma cifra. */
const corteVentas = {
  meses: [{ id: '2026-11', cerrado: true, canal: { emp: 1283, par: 697 } }],
  cartera: {
    facturado_por_mes: { '2026-11': { facturado: 1000 } },
    particular_por_mes: { '2026-10': { valor: 999, facturas: 9 }, '2026-11': { valor: 200, facturas: 3 } },
  },
  conciliacion: { particular: { valor_total: 999 } },
};
const vc = ventasPorCanal(corteVentas);

iguales(vc.total, 1000, 'el total son las facturas de Siigo del mes');
iguales(vc.canales.map((x) => [x.canal, x.valor]), [['Empresa', 800], ['Particular', 200]],
  'el particular es lo de consumidor final, y el resto es empresa');
iguales(vc.canales.reduce((a, x) => a + x.valor, 0), vc.total, 'los dos canales suman el total');
iguales(vc.certificaciones, { empresa: 1283, particular: 697 },
  'y las certificaciones por canal van al lado, que son otra cosa');
iguales(vc.por_vendedor.valor, null, 'por vendedor no se da un número');
cierto(/Todavía no se ha mirado/.test(vc.por_vendedor.por_que_no),
  'y se dice por qué no: todavía no se ha mirado, que no es lo mismo que no existir');
cierto(!!ventasPorCanal({ meses: [{ id: '2026-11', cerrado: true }] }).no_medible,
  'sin la facturación de Siigo del mes no se calcula');
cierto(vc.canales.find((x) => x.canal === 'Particular').valor !== 999,
  'y NO usa el particular de la conciliación, que es de otro periodo');
iguales(vc.facturas_particulares, 3, 'dice cuántas facturas de consumidor final hubo ese mes');
{
  /* Un mes del que no hay lectura del particular: no se reparte, y se dice. */
  const sinLectura = ventasPorCanal({
    meses: [{ id: '2026-09', cerrado: true }],
    cartera: { facturado_por_mes: { '2026-09': { facturado: 500 } },
               particular_por_mes: { '2026-11': { valor: 200, facturas: 3 } } },
  });
  cierto(!!sinLectura.no_medible, 'un mes sin su particular se declara no medible');
  iguales(sinLectura.total, 500, 'pero el total del mes sigue firme');
  cierto(!sinLectura.canales, 'y no se inventa un reparto con el particular de otro mes');
}
cierto(!!ventasPorCanal({}).no_medible, 'ni sin mes cerrado');

console.log('\n7.6 · el mes 11 de vigencia');

const v30 = { total: 100, corte: '2026-12-07', por_empresa: [
  { codigo: 'a', nombre: 'A', vencen: 60 }, { codigo: 'b', nombre: 'B', vencen: 40 }] };
const v60 = { total: 170, corte: '2026-12-07', por_empresa: [
  { codigo: 'a', nombre: 'A', vencen: 95 }, { codigo: 'b', nombre: 'B', vencen: 40 },
  { codigo: 'c', nombre: 'C', vencen: 35 }] };
const m11 = mesOnce(v30, v60);

iguales(m11.total, 70, 'el mes 11 es lo de 60 menos lo de 30');
iguales(m11.empresas.map((e) => [e.codigo, e.vencen_en_el_mes_11]), [['a', 35], ['c', 35]],
  'por empresa, también restando');
cierto(!m11.empresas.some((e) => e.codigo === 'b'),
  'la empresa cuyos vencimientos caen todos en los 30 días no entra');
cierto(/campaña de renovación/.test(m11.que_es), 'se dice para qué sirve la lista');
iguales(m11.campana.enviada, null, 'y que la campaña no la envía el tablero');

console.log('\nSi la resta sale negativa, no se publica el número a secas');

const raro = mesOnce({ total: 200, por_empresa: [] }, { total: 100, por_empresa: [] });
cierto(!!raro.aviso, 'se avisa de que las dos lecturas no parecen del mismo momento');
cierto(!!mesOnce(v30, null).no_medible, 'y sin la lectura de 60 días se declara');
cierto(!!mesOnce(null, null).no_medible, 'igual que sin ninguna de las dos');

console.log('\n5.25 / 7.6 · la lista de vencimientos completa, no el top diez');
{
  /* El recorte a diez empresas no era inocente. Rompía dos cosas distintas y
     las dos se prueban aquí, porque las dos volverían solas si alguien
     reintrodujera el slice(0, 10) «para que la pantalla cargue más rápido». */

  const anexos = { tarifas: [
    { empresa: 'ALFA S.A.S', tarifa: 10000 },
    { empresa: 'BETA S.A.S', tarifa: 20000 },
    { empresa: 'GAMMA S.A.S', tarifa: 5000 },
  ] };
  const emp = (nombre, vencen, codigo) => ({ codigo: codigo || nombre, nombre, vencen });

  // ---- 5.25: valorar todas, no solo las que caben en pantalla
  const corteNuevo = { venc: { corte: '2026-12-07', ventana_dias: 30, total: 100,
    por_empresa: [emp('ALFA S.A.S', 50)],
    por_empresa_todas: [emp('ALFA S.A.S', 50), emp('BETA S.A.S', 30)] } };
  const r = recompraEnJuego(corteNuevo, anexos);
  iguales(r.valor, 50 * 10000 + 30 * 20000, 'valora las dos empresas, no solo la del top');
  iguales(r.empresas_en_la_lista, 2, 'y dice sobre cuántas empresas trabajó');
  iguales(r.lista_completa, true, 'declarando que la lista venía completa');
  cierto(/Las otras 20 son de particulares/.test(r.por_que_es_un_piso),
    'sigue siendo un piso, pero ahora por los particulares y no por las empresas que faltan');

  const corteViejo = { venc: { corte: '2026-12-01', ventana_dias: 30, total: 100,
    por_empresa: [emp('ALFA S.A.S', 50)] } };
  const v = recompraEnJuego(corteViejo, anexos);
  iguales(v.valor, 500000, 'un corte anterior se sigue leyendo, con su lista de diez');
  iguales(v.lista_completa, false, 'y se marca que la lista no estaba completa');
  cierto(/anterior al 7 de diciembre/.test(v.por_que_es_un_piso),
    'diciendo por qué, en vez de dar la cifra como si fuera comparable');

  // ---- 7.6: el bug de la resta entre dos listas recortadas por separado
  const v30 = { corte: '2026-12-07', total: 100,
    por_empresa: [emp('ALFA S.A.S', 60)],
    por_empresa_todas: [emp('ALFA S.A.S', 60), emp('BETA S.A.S', 40)] };
  const v60 = { corte: '2026-12-07', total: 180,
    por_empresa: [emp('BETA S.A.S', 70)],
    por_empresa_todas: [emp('BETA S.A.S', 70), emp('ALFA S.A.S', 65)] };
  const once = mesOnce(v30, v60);
  iguales(once.total, 80, 'el total es la resta de los totales, como siempre');
  iguales(once.lista_completa, true, 'con las dos listas completas');
  const beta = once.empresas.find((e) => e.nombre === 'BETA S.A.S');
  const alfa = once.empresas.find((e) => e.nombre === 'ALFA S.A.S');
  iguales(beta.vencen_en_el_mes_11, 30, 'BETA: 70 a 60 días menos 40 a 30 días son 30');
  iguales(alfa.vencen_en_el_mes_11, 5, 'ALFA: 65 menos 60 son 5');

  /* El mismo caso con las listas recortadas: BETA no aparece en el top de 30
     y sus 40 vencimientos de ESTE mes se cuentan como del mes que viene. */
  const roto = mesOnce({ corte: '2026-12-07', total: 100, por_empresa: v30.por_empresa },
                       { corte: '2026-12-07', total: 180, por_empresa: v60.por_empresa });
  iguales(roto.empresas.find((e) => e.nombre === 'BETA S.A.S').vencen_en_el_mes_11, 70,
    'con las listas recortadas BETA decía 70: 40 de ellos eran de este mes');
  iguales(roto.lista_completa, false, 'por eso un corte así se marca como incompleto');
  cierto(/puede atribuir/.test(roto.aviso_lista),
    'y lleva escrito el aviso, en vez de dar la lista como buena');
}

console.log('\n5.9 / 7.15 · el reparto por vendedor se MIDE, no se supone');
{
  /* El tablero venía afirmando que «Siigo no entrega el vendedor». Nadie lo
     había comprobado contra una factura. Ahora la lectura lo mide y estas
     pruebas amarran las tres respuestas posibles, para que ninguna de ellas
     vuelva a ser una afirmación sin dato detrás. */
  const sinMirar = porVendedor(null);
  iguales(sinMirar.valor, null, 'si nadie lo ha mirado, no hay reparto');
  cierto(/Todavía no se ha mirado/.test(sinMirar.por_que_no),
    'y se dice eso, no que el campo no exista');

  const noHay = porVendedor({ hay: false, facturas_miradas: 173, campos_vistos: ['date', 'total'] });
  iguales(noHay.valor, null, 'si se miró y no está, tampoco hay reparto');
  cierto(/Se miraron 173 facturas/.test(noHay.por_que_no), 'pero ahora se dice cuántas se miraron');
  iguales(noHay.campos_que_si_trae, ['date', 'total'],
    'y qué campos SÍ trae, que es lo que permite decidir dónde registrarlo');

  const hay = porVendedor({ hay: true, campo: 'seller', facturas_miradas: 173,
    facturas_con_vendedor: 170,
    vendedores: [{ vendedor: '312', facturas: 100, valor: 5000000 },
                 { vendedor: '87', facturas: 70, valor: 2000000 }] });
  iguales(hay.valor.length, 2, 'si está, se reparte');
  iguales(hay.de_cuantas_facturas, 170, 'diciendo sobre cuántas facturas');
  iguales(hay.de_un_total_de, 173, 'y de cuántas en total: 3 no lo traen');
  cierto(/identificador de usuario, no un nombre/.test(hay.advertencia),
    'con la advertencia de que es un identificador y no una persona');
}

console.log('\n7.15 · días hábiles, no corridos');

iguales(diasHabiles('2026-12-04', '2026-12-07'), 1,
  'de viernes a lunes es UN día hábil, aunque sean tres corridos');
/* Ojo con estas tres: el 8 de diciembre de 2026 es la Inmaculada Concepción y
   cae en martes. Desde el 7 de diciembre los festivos se descuentan, así que
   estas cuentas bajaron en uno respecto de lo que decían antes. Esa es
   exactamente la corrección: el aviso ya no suena después de un puente. */
iguales(diasHabiles('2026-12-07', '2026-12-10'), 2,
  'de lunes a jueves son DOS, porque el martes 8 es festivo');
iguales(diasHabiles('2026-12-07', '2026-12-10', false), 3,
  'con el conteo viejo eran tres: la diferencia es el festivo');
iguales(diasHabiles('2026-12-07', '2026-12-07'), 0, 'el mismo día, cero');
iguales(diasHabiles('2026-12-04', '2026-12-14'), 5,
  'cruzando dos fines de semana y un festivo');
iguales(diasHabiles('nada', '2026-12-07'), null, 'una fecha ilegible no da un número');
iguales(festivosEnMedio('2026-12-04', '2026-12-14').map((f) => f.nombre),
  ['Inmaculada Concepción'], 'y se puede decir QUÉ festivo se descontó');
iguales(festivosEnMedio('2026-11-02', '2026-11-06').length, 0,
  'un festivo que cae el día de partida no cuenta: ese día no se cuenta nunca');

const sf = sinFacturarDesdeHace(
  { ultima_factura: { fecha: '2026-12-01', facturas_ese_dia: 3 } }, new Date('2026-12-08'));
iguales(sf.dias_habiles, 4, 'del 1 al 8 de diciembre son cuatro hábiles, no cinco');
iguales(sf.dias_corridos, 7, 'y siete corridos: las dos cifras se publican juntas');
iguales(sf.festivos_en_medio.map((f) => f.fecha), ['2026-12-08'],
  'con el festivo que explica la diferencia');
iguales(sf.hay_que_avisar, true, 'y cuatro pasa del umbral de tres');
iguales(sinFacturarDesdeHace(
  { ultima_factura: { fecha: '2026-12-04' } }, new Date('2026-12-07')).hay_que_avisar, false,
  'pero un viernes seguido de fin de semana no dispara nada');
cierto(!!sinFacturarDesdeHace({}).no_medible,
  'y mientras el extractor no publique la fecha, se declara en vez de callar');

console.log('\n7.1 (segunda parte) · a quién le tocaría el bloqueo a los 60 días');

{
  const b = bloqueables(m);

  iguales(DIAS_BLOQUEO, 60, 'el bloqueo es a los 60 días, como pidió BPM');
  iguales(b.dias_bloqueo, 60, 'y la lista lo dice');
  iguales(b.candidatas.map((c) => c.nit), ['1', '3'],
    'candidatas: las que pasan de 60 y NO están exentas');
  iguales(b.exentas_en_umbral.map((c) => c.nit), ['2', '4'],
    'y las exentas que cumplen el criterio salen aparte, no desaparecen');
  cierto(!!b.exentas_en_umbral[0].motivo_exencion, 'con su motivo al lado');
  iguales(b.saldo_candidatas, 1418480 + 300000, 'el saldo es el de las candidatas, no el de todas');
  iguales(b.corte, '2026-12-07', 'y arrastra la fecha del corte');

  /* El nombre largo del campo es deliberado: quien lea esta lista tiene que
     tropezar con que los días no son desde el vencimiento. */
  iguales(b.candidatas[0].dias_de_mora_desde_la_factura, 565,
    'los días se publican con su nombre completo, no como «días de mora»');
  cierto(/FECHA DE LA FACTURA/.test(b.aviso_antiguedad),
    'y la lista entera lleva el aviso de que el dato adelanta la mora real');
  cierto(/certificado/.test(b.que_hace_el_bloqueo),
    'se dice qué hace el bloqueo, incluido que corta la descarga del certificado');
  cierto(/siguiente inicio de sesion/.test(b.que_hace_el_bloqueo),
    'y que no es inmediato');

  // El umbral filtra de verdad.
  const cerca = { corte: '2026-12-07', detalle: [
    conDias('JUSTO DEBAJO S.A.S', '7', 59, 100000),
    conDias('JUSTO ENCIMA S.A.S', '8', 60, 100000),
  ] };
  const bc = bloqueables(moraA45(cerca, null));
  iguales(bc.candidatas.map((c) => c.nit), ['8'],
    '59 días no entra y 60 sí: el umbral es «60 o más»');

  // Negativas.
  cierto(!!bloqueables(null).no_medible, 'sin lista de mora se dice, no se inventa');
  cierto(!!bloqueables(moraA45(null, lista)).no_medible, 'y si la mora no era medible, se arrastra');
  cierto(!!bloqueables(m, { dias: 30 }).no_medible,
    'pedir un umbral menor que el aviso se rechaza: daría una lista incompleta sin decirlo');

  // Sin lista de exentas no se exenta a nadie, que es lo prudente.
  const sinLista = bloqueables(moraA45(cart, null));
  iguales(sinLista.candidatas.map((c) => c.nit), ['1', '3', '2', '4'],
    'sin lista de exentas salen todas como candidatas');
  iguales(sinLista.exentas_en_umbral, [], 'y ninguna exenta');
}

console.log('\n7.1 (tercera parte) · la ventana de confirmación');

{
  const b = bloqueables(m);
  const grande = b.candidatas.find((c) => c.nit === '1');   // debe $1.418.480
  const a = avisoDeBloqueo(grande);

  iguales(a.titulo, 'Bloquear a TIENDAS GUAYACAN S.A.S', 'la ventana nombra a la empresa');
  iguales(a.saldo_texto, '$1.418.480', 'y dice cuánto debe, en pesos y con puntos');
  iguales(a.dias_desde_la_factura, 565, 'con los días a la vista');
  iguales(a.confirmar, 'Bloquear', 'hay botón de confirmar');
  cierto(/mismo boton/.test(a.reversible), 'y se dice que es reversible');

  /* Las cuatro consecuencias, con la que más se olvida de primera. */
  iguales(a.consecuencias.length, 4, 'se enumeran las cuatro consecuencias');
  cierto(/certificado/.test(a.consecuencias[0]),
    'la primera es que no podrán seguir el curso NI bajar el certificado');
  cierto(/ya termino/.test(a.consecuencias[1]),
    'la segunda, que alcanza a quien ya terminó: es la que se olvida');

  /* El reparo de los días va SIEMPRE, deba lo que deba. */
  cierto(a.reparos.some((r) => /fecha de la factura/.test(r)),
    'siempre se advierte que los días no son de mora real');

  // Una que debe poco: reparo extra.
  const chica = avisoDeBloqueo({ nit: '9', nombre: 'LA QUE DEBE POCO S.A.S',
    dias_de_mora_desde_la_factura: 316, saldo: 15000, vencido: 15000, facturas: 1 });
  iguales(chica.reparos.length, 2, 'si debe poco, la ventana pone dos reparos');
  cierto(/\$15\.000/.test(chica.reparos[0]), 'y el primero dice la cifra exacta');
  cierto(/ya terminaron/.test(chica.reparos[0]),
    'recordando a quién le cae encima');

  // Una que debe mucho: solo el reparo de los días.
  iguales(a.reparos.length, 1, 'si debe bastante, solo queda el reparo de los días');

  // La frontera del subrayado.
  const justo = (saldo) => avisoDeBloqueo({ nombre: 'X', saldo, dias_de_mora_desde_la_factura: 100 }).reparos.length;
  iguales(SALDO_QUE_DA_QUE_PENSAR, 50000, 'el subrayado está en $50.000');
  iguales(justo(49999), 2, 'justo por debajo se subraya');
  iguales(justo(50000), 1, 'y justo en el umbral ya no');
  iguales(justo(0), 1, 'un saldo cero no se subraya: no es el caso que preocupa');

  cierto(!!avisoDeBloqueo(null).no_medible, 'sin empresa no se arma ventana');
}

console.log('\n7.1 · de NIT a código de empresa: la traducción que no puede fallar');

{
  /* El dígito de verificación, contra un caso conocido: el NIT de BPM es
     900.725.437-1, y así está escrito en su propia política de privacidad. */
  iguales(digitoDeVerificacion('900725437'), 1, 'el DV de BPM es 1, como en su política de privacidad');
  iguales(digitoDeVerificacion('90012345'), 5, 'y se calcula, no se supone');
  iguales(digitoDeVerificacion(''), null, 'sin NIT no hay DV');

  // Lo que Siigo y la plataforma hacen de verdad con el NIT.
  iguales(mismoNit('900725437', '900725437'), true, 'el mismo NIT, igual escrito');
  iguales(mismoNit('900.725.437-1', '900725437'), true, 'con puntos y DV correcto, casa');
  iguales(mismoNit('900725437', '900.725.437-1'), true, 'y al revés también');
  iguales(mismoNit('900725437-1', '9007254371'), true, 'el guion no cambia nada');
  iguales(mismoNit('900725437-9', '900725437'), false, 'un DV equivocado delata que no es el mismo');

  /* La que importa: dos NIT consecutivos NO son el mismo. Recortar dígitos a
     lo bruto los haría casar, y eso bloquearía a la empresa equivocada. */
  iguales(mismoNit('900123456', '900123457'), false, 'dos NIT seguidos NO son el mismo');
  iguales(mismoNit('900123456', '90012345'), false,
    'ni uno que sea el otro sin su última cifra: el DV de 90012345 es 5, no 6');
  iguales(mismoNit('900123456', '9001234568'), true, 'pero sí con su DV de verdad (8) al final');
  iguales(mismoNit('900123456', '9001234567'), false, 'y una cifra de más que NO es el DV, no casa');
  iguales(mismoNit('900123456', '90012345678'), false, 'dos cifras de más ya no');
  iguales(mismoNit('', '900123456'), false, 'sin NIT no casa');
  iguales(mismoNit(null, null), false, 'y dos vacíos tampoco');

  const empresas = [
    { codigo: 'ABC123', nombre: 'Tiendas Guayacán', nit: '900725437-1' },
    { codigo: 'DEF456', nombre: 'Maltaurbana', nit: '901222069' },
    { codigo: 'GHI789', nombre: 'Otra', nit: '900123456' },
  ];

  iguales(codigoDeEmpresa(empresas, '900725437').codigo, 'ABC123', 'encuentra el código por NIT');
  iguales(codigoDeEmpresa(empresas, '900725437').nombre, 'Tiendas Guayacán', 'y devuelve el nombre para confirmar');
  iguales(codigoDeEmpresa(empresas, '901222069').codigo, 'DEF456', 'y el de otra');

  // Las tres negativas, que son las que de verdad protegen.
  cierto(!!codigoDeEmpresa(empresas, '999999999').no_medible,
    'un NIT que no está en la plataforma no devuelve código: no se bloquea nada');
  cierto(!!codigoDeEmpresa(empresas, '').no_medible, 'sin NIT tampoco');
  cierto(!!codigoDeEmpresa([], '900725437').no_medible, 'sin lista de empresas tampoco');

  const duplicado = [...empresas, { codigo: 'ZZZ999', nombre: 'Repetida', nit: '900725437' }];
  const dup = codigoDeEmpresa(duplicado, '900725437');
  cierto(!!dup.no_medible, 'un NIT en dos empresas NO devuelve código');
  iguales(dup.candidatas.map((c) => c.codigo), ['ABC123', 'ZZZ999'], 'y nombra las dos, para resolverlo');

  // Una empresa sin código no cuenta como candidata.
  iguales(codigoDeEmpresa([{ nombre: 'Sin código', nit: '900725437' }], '900725437').codigo, undefined,
    'una empresa sin código no sirve para bloquear');

  // Las dos fuentes, juntadas.
  const dir = { empresas: {
    AAA111: { codigo: 'AAA111', nombre: 'Vieja', nit: '800111222' },
    ABC123: { codigo: 'ABC123', nombre: 'Nombre viejo', nit: '900725437-1' },
  } };
  const junto = directorioDeEmpresas(dir, empresas);
  iguales(junto.length, 4, 'juntar las dos fuentes no duplica por código');
  iguales(junto.find((e) => e.codigo === 'ABC123').nombre, 'Tiendas Guayacán',
    'cuando una está en las dos, manda el corte, que es lo más fresco');
  iguales(codigoDeEmpresa(junto, '800111222').codigo, 'AAA111',
    'y una que solo está en el directorio sí se puede traducir: es el caso de los morosos');
  iguales(directorioDeEmpresas(null, empresas).length, 3, 'sin directorio, el corte basta');
  iguales(directorioDeEmpresas(dir, null).length, 2, 'y sin corte, el directorio también');
  iguales(directorioDeEmpresas(null, null), [], 'sin ninguna de las dos, lista vacía');

  /* Existir no es servir: el directorio se escribió vacío una vez y el fallo
     solo se notó al no poder bloquear a nadie. */
  iguales(directorioSirve(dir), true, 'un directorio con empresas sirve');
  iguales(directorioSirve({ version: 1, empresas: {} }), false, 'uno vacío NO sirve, aunque exista');
  iguales(directorioSirve(null), false, 'y uno que no está, tampoco');
  iguales(directorioSirve({ version: 1 }), false, 'ni uno sin el campo empresas');

}

cierto(REGLA === 'vistas-derivadas-v1', 'el módulo declara su regla');

/* ---------------------------------------------------------------------------
 * Las dos cifras de la lista de bloqueo (descuadre que BPM vio el 14 dic 2026).
 * ------------------------------------------------------------------------- */
console.log('\n-- la lista de bloqueo separa lo vencido de lo que el cliente debe ademas --');
{
  const cli = (nit, saldo, dias, tramos) => ({
    nit, nombre: 'E' + nit, saldo, dias_de_mora: dias, vencido: saldo,
    facturas: 2, por_antiguedad: tramos, nunca_se_bloquea: false,
  });
  /* Un cliente con una factura vieja y otra reciente: entra entero a la lista
     de bloqueo, pero solo una parte esta de verdad en mora. */
  const mora = { clientes: [
    cli('900111', 1000, 200, { 'hasta 30': 300, '31 a 60': 0, '61 a 90': 0, 'mas de 90': 700 }),
    cli('900222', 500, 70, { 'hasta 30': 0, '31 a 60': 100, '61 a 90': 400, 'mas de 90': 0 }),
  ] };
  const b = bloqueables(mora, { dias: 60 });
  const c1 = b.candidatas.find((x) => x.nit === '900111');
  iguales(c1.saldo, 1000, 'el saldo completo sigue publicandose: es lo que se bloquea');
  iguales(c1.saldo_en_mora, 700, 'y aparte, lo que de verdad pasa de 60 dias');
  iguales(c1.saldo_no_vencido, 300, 'y lo que no esta vencido, dicho sin que haya que restar');
  const c2 = b.candidatas.find((x) => x.nit === '900222');
  iguales(c2.saldo_en_mora, 400, 'los 31-60 NO cuentan para un umbral de 60');
  iguales(c2.saldo_no_vencido, 100, 'quedan como no vencido');
  iguales(b.saldo_candidatas, 1500, 'el total de la lista es el saldo completo');
  iguales(b.saldo_en_mora_candidatas, 1100, 'y el total en mora cuadra con los tramos');
  cierto(b.saldo_candidatas - b.saldo_en_mora_candidatas === 400,
    'la diferencia entre los dos totales es justo lo no vencido: el descuadre explicado');
  cierto(/saldo_en_mora_candidatas/.test(b.por_que_no_cuadra_con_los_tramos),
    'y el tablero explica por escrito por que las dos pantallas difieren');
}

console.log('\n-- si el umbral no cae en un borde de tramo, se dice --');
{
  const mora = { clientes: [{ nit: '9', nombre: 'E', saldo: 100, dias_de_mora: 80, vencido: 100,
    facturas: 1, por_antiguedad: { 'hasta 30': 0, '31 a 60': 0, '61 a 90': 100, 'mas de 90': 0 } }] };
  const b = bloqueables(mora, { dias: 75 });
  cierto(/cota inferior/.test(b.por_que_no_cuadra_con_los_tramos),
    'un umbral de 75 avisa de que la cifra se mide desde 60 y es una cota inferior');
}

console.log('\n-- la lista de bloqueo dice sobre que base cuenta cada fila --');
{
  const cli = (nit, saldo, dias, venc, sinVenc, tramos) => ({
    nit, nombre: 'E' + nit, saldo, dias_de_mora: dias, vencido: saldo, facturas: 2,
    dias_desde_el_vencimiento: venc, facturas_sin_vencimiento: sinVenc,
    por_antiguedad: tramos, nunca_se_bloquea: false,
  });
  const T = { 'hasta 30': 0, '31 a 60': 0, '61 a 90': 0, 'mas de 90': 100 };
  const b = bloqueables({ clientes: [
    cli('900111', 100, 120, 90, 0, T),     // todas con vencimiento
    cli('900222', 100, 120, 90, 1, T),     // mezcla
    cli('900333', 100, 120, null, 2, T),   // ninguna lo trae
  ] }, { dias: 60 });

  const a = b.candidatas.find((x) => x.nit === '900111');
  iguales(a.dias_de_mora_desde_el_vencimiento, 90, 'se publica la cifra desde el vencimiento');
  iguales(a.dias_de_mora_desde_la_factura, 120, 'y la de la factura, al lado y sin mezclar');
  iguales(a.base_del_conteo, 'vencimiento', 'y se dice sobre que base esta contada');

  const m = b.candidatas.find((x) => x.nit === '900222');
  cierto(/mezcladas/.test(m.base_del_conteo), 'si alguna factura no trae vencimiento, se advierte');
  iguales(m.facturas_sin_vencimiento, 1, 'y cuantas son');

  const s = b.candidatas.find((x) => x.nit === '900333');
  iguales(s.dias_de_mora_desde_el_vencimiento, null, 'sin vencimiento no se inventa cifra');
  cierto(/fecha de la factura/.test(s.base_del_conteo), 'y se dice que se cuenta desde la factura');

  cierto(/payments\[\].due_date/.test(b.aviso_antiguedad),
    'y el aviso ya no afirma que Siigo no de el vencimiento: dice donde viene');
}

console.log(fallos ? `\n${fallos} fallos\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
