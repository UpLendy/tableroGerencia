/* Pruebas de las alertas de cartera. Lo que se comprueba no es que corran,
   sino que no griten cuando no hay motivo, que no salgan hacia el Equipo, y
   que no afirmen nada que la cartera no diga. */
import { alertasDeCartera, alertasDeConciliacion, alertasDeFrescura, adjuntarCartera, generarAlertas, UMBRALES } from '../scripts/alertas.mjs';
import { despojarParaEquipo } from '../scripts/vista.mjs';
import { fichaDelCorte } from '../api/chat.mjs';

let fallos = 0;
const cierto = (v, q) => {
  console.log((v ? '  ok   ' : '  FALLA ') + q);
  if (!v) fallos++;
};
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  console.log((bien ? '  ok   ' : '  FALLA ') + q);
  if (!bien) { console.log('    esperado: ' + JSON.stringify(b)); console.log('    obtenido: ' + JSON.stringify(a)); fallos++; }
};

/** Una cartera con el reparto que se le pida, en porcentaje del total. */
const cartera = ({ vencidoPct = 10, concPct = 10, total = 100000000, dias = 400 } = {}) => ({
  regla: 'conciliacion-v1', corte: '2026-11-18', total, terceros: 20,
  por_antiguedad: {
    'hasta 30': total * (1 - vencidoPct / 100), '31 a 60': 0, '61 a 90': 0,
    'mas de 90': total * vencidoPct / 100, 'sin fecha': 0,
  },
  mayores: [
    { nit: '900155107', nombre: 'CLIENTE GRANDE S.A', saldo: total * concPct / 100, facturas: 3, mas_vieja_dias: dias },
    { nit: '800111222', nombre: 'CLIENTE CHICO S.A.S', saldo: total * 0.01, facturas: 1, mas_vieja_dias: 10 },
  ],
});

console.log('\n-- cuándo callan --');
iguales(alertasDeCartera(null).length, 0, 'sin cartera no dice nada');
iguales(alertasDeCartera({}).length, 0, 'cartera sin total no dice nada');
iguales(alertasDeCartera({ total: 0 }).length, 0, 'cartera en cero no dice nada');
iguales(alertasDeCartera(cartera({ vencidoPct: 10, concPct: 10 })).length, 0,
  'por debajo de los dos umbrales, ninguna alerta');

console.log('\n-- cuándo hablan --');
{
  const a = alertasDeCartera(cartera({ vencidoPct: UMBRALES.carteraVencida, concPct: 5 }));
  iguales(a.map((x) => x.id), ['cartera-vencida-2026-11'], 'justo en el umbral de vencido, sí avisa');
  iguales(a[0].severidad, 'atencion', 'en el umbral es atención, no crítica');
}
{
  const a = alertasDeCartera(cartera({ vencidoPct: UMBRALES.carteraVencida - 0.1, concPct: 5 }));
  iguales(a.length, 0, 'justo por debajo, no avisa');
}
iguales(alertasDeCartera(cartera({ vencidoPct: UMBRALES.carteraVencidaGrave, concPct: 5 }))[0].severidad,
  'critica', 'pasado el umbral grave, es crítica');
{
  const a = alertasDeCartera(cartera({ vencidoPct: 5, concPct: UMBRALES.carteraConcentracion }));
  iguales(a.map((x) => x.id), ['cartera-concentracion-2026-11'], 'concentración en el umbral, sí avisa');
}
iguales(alertasDeCartera(cartera({ vencidoPct: 5, concPct: UMBRALES.carteraConcentracionGrave }))[0].severidad,
  'critica', 'concentración grave es crítica');

console.log('\n-- qué dicen --');
{
  const a = alertasDeCartera(cartera({ vencidoPct: 50, concPct: 50, dias: 519 }));
  cierto(a.every((x) => x.para === 'gerencia'), 'las dos son de gerencia: nombran pesos y clientes');
  cierto(a.every((x) => x.accion && x.accion.length > 10), 'las dos traen acción');
  cierto(a.every((x) => x.seccion === 'cobrar'), 'las dos apuntan a la sección de cobrar');
  cierto(a[0].detalle.includes('519'), 'el detalle del vencido cita los días reales, no un redondeo');
  cierto(a[1].titulo.includes('CLIENTE GRANDE'), 'la de concentración nombra al cliente');
}
{
  /* Un tercero sin nombre útil en Siigo: se muestra el NIT, que sí sirve. */
  const c = cartera({ vencidoPct: 50, concPct: 50 });
  c.mayores[0].nombre = 'No aplica';
  const a = alertasDeCartera(c);
  cierto(a[1].titulo.includes('NIT 900155107'), 'sin nombre útil, se nombra por NIT');
  cierto(!a[1].titulo.includes('No aplica'), 'y no se repite el "No aplica" de Siigo');
}
{
  /* El mayor deudor puede no ser el más atrasado: la alerta de vencidos tiene
     que nombrar al mayor DE LOS VENCIDOS, no al mayor de todos. */
  const c = cartera({ vencidoPct: 50, concPct: 60 });
  c.mayores[0].mas_vieja_dias = 10;                       // el grande está al día
  c.mayores[1] = { nit: '800999', nombre: 'MOROSO S.A.S', saldo: c.total * 0.2, facturas: 9, mas_vieja_dias: 500 };
  cierto(alertasDeCartera(c)[0].detalle.includes('MOROSO'),
    'nombra al mayor de los vencidos, no al mayor deudor que está al día');
}

console.log('\n-- cómo se enganchan al corte --');
{
  const corte = { meses: [{ id: '2026-11', corto: 'Noviembre' }], alertas: [
    { id: 'vieja-aviso', severidad: 'aviso', para: 'todos', titulo: 'algo menor' },
  ] };
  adjuntarCartera(corte, cartera({ vencidoPct: 50, concPct: 50 }));
  cierto(!!corte.cartera, 'el bloque de cartera queda adjunto');
  /* Al 50 % las dos pasan su umbral grave, así que entran como críticas y
     tienen que quedar por delante del aviso que ya estaba. */
  iguales(corte.alertas.map((x) => x.severidad), ['critica', 'critica', 'aviso'],
    'las nuevas se ordenan con las viejas, lo grave primero');
}
{
  const corte = { meses: [{ id: '2026-11' }], alertas: [] };
  adjuntarCartera(corte, null);
  iguales([!!corte.cartera, corte.alertas.length], [false, 0], 'sin cartera no adjunta ni inventa alertas');
}

console.log('\n-- y no se le escapan al Equipo --');
{
  const corte = {
    corte: '2026-11-18', meses: [{ id: '2026-11', corto: 'Noviembre', cert: 10, personas: 9, ingreso: 100 }],
    alertas: [], empresas: [], serie: [],
  };
  adjuntarCartera(corte, cartera({ vencidoPct: 50, concPct: 50 }));
  const eq = despojarParaEquipo(JSON.parse(JSON.stringify(corte)));
  iguales(eq.cartera, undefined, 'el Equipo no recibe el bloque de cartera');
  iguales(eq.alertas.filter((a) => /cartera-/.test(a.id)).length, 0,
    'ni las alertas que salieron de ella');
  cierto(corte.alertas.some((a) => /cartera-/.test(a.id)),
    'pero Gerencia sí las conserva');
}

/* ===================================================== el cruce con Siigo */

/* Igual que lo que produce conciliar(), incluido sin_facturar, que es el
   campo que la alerta consume: el residuo despues del mes vencido. */
const emp = (codigo, cert, unidades, estado, extra = {}) => {
  const dif = estado === 'no_comparable_por_paquetes' ? null : unidades - cert;
  const ef = extra.posible_desfase ? Number(extra.diferencia_si_mes_vencido) : dif;
  const falta = Number.isFinite(ef) && dif != null ? Math.max(0, -ef) : 0;
  return {
    codigo, nombre: codigo.toUpperCase() + ' SAS', certificados: cert,
    unidades, diferencia: dif, estado,
    sin_facturar: falta, valor_sin_facturar: falta * 10000,
    ...extra,
  };
};
const cruce = (empresas, resumen = {}) => ({
  regla: 'conciliacion-v1', periodo: '2026-10', empresas,
  resumen: { total: empresas.length, cuadran: 0, difieren: 0, no_comparables: 0,
             certifican_sin_facturar: 0, sin_factura_en_el_periodo: 0,
             sin_nit: 0, nit_no_resuelto: 0, solo_en_siigo: 0, ...resumen },
});

console.log('\n-- el cruce: cuándo calla --');
iguales(alertasDeConciliacion(null).length, 0, 'sin cruce no dice nada');
iguales(alertasDeConciliacion({}).length, 0, 'un cruce sin resumen no dice nada');
iguales(alertasDeConciliacion(cruce([emp('a', 100, 100, 'cuadra')])).length, 0,
  'si todo cuadra, ninguna alerta');
iguales(alertasDeConciliacion(cruce([emp('a', 100, 90, 'difiere')])).length, 0,
  '10 sin facturar está por debajo del umbral: no avisa');

console.log('\n-- el cruce: lo que no se facturó --');
{
  const a = alertasDeConciliacion(cruce([emp('a', 100, 60, 'difiere')]));
  iguales(a.map((x) => x.id), ['cruce-sin-facturar-2026-10'], '40 sin facturar sí avisa');
  cierto(a[0].titulo.includes('40'), 'y dice cuántas');
  iguales(a[0].severidad, 'atencion', 'por debajo del umbral grave, es atención');
}
iguales(alertasDeConciliacion(cruce([emp('a', 400, 100, 'difiere')]))[0].severidad,
  'critica', '300 sin facturar es crítica');
{
  /* Facturar de MÁS no es lo mismo que no facturar, y no se mezcla. */
  const a = alertasDeConciliacion(cruce([emp('a', 100, 500, 'difiere')]));
  iguales(a.length, 0, 'que se facture de más no dispara la alerta de no facturado');
}
{
  /* Un paquete no se sabe cuántas certificaciones trae: sumarlo sería
     inventar el número que falta. */
  const a = alertasDeConciliacion(cruce([emp('a', 400, 0, 'no_comparable_por_paquetes')]));
  iguales(a.length, 0, 'los no comparables por paquete no se suman');
}
{
  const a = alertasDeConciliacion(cruce([
    emp('chica', 50, 10, 'difiere'), emp('grande', 300, 0, 'certifica_sin_facturar')]));
  cierto(a[0].detalle.includes('GRANDE'), 'nombra a la empresa con más sin facturar');
  cierto(a[0].titulo.includes('340'), 'y suma las dos');
}

{
  /* El caso Arcos, tal como lo corrigio BPM: se le factura a mes vencido, el
     desfase explica 122 de las 146, pero le quedan 24 SIN FACTURAR. Antes
     descontabamos la empresa entera y esos 24 desaparecian. */
  const arcos = emp('arcos', 353, 207, 'difiere',
    { posible_desfase: true, diferencia_si_mes_vencido: -24 });
  iguales(arcos.sin_facturar, 24, 'el residuo tras el mes vencido es 24, no 0 ni 146');
  const a = alertasDeConciliacion(cruce([arcos]));
  iguales(a.length, 0, '24 solo no pasa el umbral de 30, asi que no avisa');
}
{
  /* Y cuando ademas hay otra de verdad, el total los suma: el residuo del
     que va a mes vencido cuenta igual que el de los demas. */
  const a = alertasDeConciliacion(cruce([
    emp('arcos', 353, 207, 'difiere', { posible_desfase: true, diferencia_si_mes_vencido: -24 }),
    emp('otra', 100, 50, 'difiere'),
  ]));
  iguales(a.length, 1, 'la suma si pasa el umbral y avisa');
  cierto(a[0].titulo.includes('74'), 'suma el residuo de Arcos (24) con las 50 de la otra');
  cierto(/mes vencido/.test(a[0].detalle),
    'y marca cual lleva el mes vencido ya descontado');
  cierto(/ARCOS/.test(a[0].detalle) && /OTRA/.test(a[0].detalle),
    'y nombra a las dos, para saber a quien llamar');
}

console.log('\n-- el cruce: lo que hay que corregir --');
iguales(alertasDeConciliacion(cruce([], { total: 0, sin_nit: 2, nit_no_resuelto: 2 })).length, 0,
  '4 empresas por corregir está por debajo del umbral');
{
  const a = alertasDeConciliacion(cruce([], { total: 0, sin_nit: 17, nit_no_resuelto: 3 }));
  iguales(a.map((x) => x.id), ['cruce-datos-2026-10'], '20 sí avisa');
  cierto(a[0].titulo.includes('20'), 'con el total');
  cierto(a[0].detalle.includes('17') && a[0].detalle.includes('3'),
    'y separa las que no tienen NIT de las que lo tienen mal');
}

console.log('\n-- el cruce: a quién llega --');
{
  const a = alertasDeConciliacion(cruce([emp('a', 400, 0, 'certifica_sin_facturar')],
    { sin_nit: 10, nit_no_resuelto: 10 }));
  cierto(a.length === 2 && a.every((x) => x.para === 'gerencia'),
    'las dos son de gerencia');
  cierto(a.every((x) => x.seccion === 'cruce' && x.accion), 'con sección y acción');
}
{
  const corte = { meses: [{ id: '2026-11' }], alertas: [], empresas: [], serie: [], corte: '2026-11-18' };
  adjuntarCartera(corte, cartera({ vencidoPct: 50, concPct: 50 }),
    cruce([emp('a', 400, 0, 'certifica_sin_facturar')]));
  cierto(!!corte.conciliacion, 'el bloque del cruce queda adjunto');
  iguales(corte.alertas.filter((x) => /^cruce-/.test(x.id)).length, 1, 'y su alerta entra');
  const eq = despojarParaEquipo(JSON.parse(JSON.stringify(corte)));
  iguales(eq.conciliacion, undefined, 'el Equipo no recibe el cruce');
  iguales(eq.alertas.filter((x) => /^cruce-/.test(x.id)).length, 0, 'ni sus alertas');
}
{
  const corte = { meses: [], alertas: [], empresas: [], serie: [], corte: '2026-11-18' };
  adjuntarCartera(corte, cartera({ vencidoPct: 5, concPct: 5 }));
  iguales([corte.conciliacion, corte.alertas.length], [undefined, 0],
    'sin cruce no adjunta ni inventa alertas');
}

console.log('\n-- lo vencido no se diluye con la facturación nueva --');
{
  /* El 20 de noviembre la alerta decía «$28,5 M, el 36,5 % de la cartera». El
     24, con la misma deuda intacta, decía 24,4 % y se había callado: le habían
     facturado $37 M nuevos a Mall Plaza y el denominador crecio. La deuda no
     mejoro en un peso; el tablero dejo de hablar de ella. De ahi la segunda
     vara, que mide contra lo que BPM factura en un mes y no contra la cartera. */
  const mes = (v) => ({ facturado: v, cobrado: v, saldo: 0, facturas: 100 });
  const seisMeses = {
    '2026-05': mes(80e6), '2026-06': mes(80e6), '2026-07': mes(80e6),
    '2026-08': mes(80e6), '2026-09': mes(80e6), '2026-10': mes(80e6),
    '2026-11': mes(5e6),   // el mes en curso, a medias: no debe contar
  };
  const conDeuda = (total) => ({
    ...cartera({ vencidoPct: 28.6e6 / total * 100, concPct: 10, total }),
    facturado_por_mes: seisMeses,
  });

  const antes = alertasDeCartera(conDeuda(78e6)).filter((a) => /más de 90 días/.test(a.titulo));
  iguales(antes.length, 1, 'con $78 M de cartera, los $28,6 M vencidos avisan');

  const despues = alertasDeCartera(conDeuda(117e6)).filter((a) => /más de 90 días/.test(a.titulo));
  iguales(despues.length, 1, 'y con $117 M de cartera y la MISMA deuda, siguen avisando');
  cierto(/mes típico/.test(despues[0].detalle), 'diciendo a cuánto equivale en meses de facturación');
  cierto(/solo baja si se cobra/.test(despues[0].detalle),
    'y avisando de que esa cifra no baja porque se facture más');

  /* La mediana, no el promedio: un mes del doble no debe mover la vara. */
  const conMesRaro = {
    ...conDeuda(117e6),
    facturado_por_mes: { ...seisMeses, '2026-05': mes(400e6) },
  };
  const raro = alertasDeCartera(conMesRaro).filter((a) => /más de 90 días/.test(a.titulo));
  iguales(raro.length, 1, 'un mes atípico de $400 M no silencia la alerta');
  cierto(/\$80\./.test(raro[0].detalle), 'porque el mes típico sigue siendo la mediana, $80 M');

  /* Y que no avise cuando de verdad no hay por qué. */
  const sano = {
    ...cartera({ vencidoPct: 5, concPct: 10, total: 117e6 }),
    facturado_por_mes: seisMeses,
  };
  iguales(alertasDeCartera(sano).filter((a) => /más de 90 días/.test(a.titulo)).length, 0,
    'poca deuda vieja sobre mucha facturación: callado');

  /* Sin el bloque de facturación se comporta igual que antes. */
  const viejo = cartera({ vencidoPct: 10, concPct: 10 });
  iguales(alertasDeCartera(viejo).filter((a) => /más de 90 días/.test(a.titulo)).length, 0,
    'un corte sin facturado_por_mes vuelve a la regla de siempre');
  const viejoAlto = cartera({ vencidoPct: UMBRALES.carteraVencida + 1, concPct: 5 });
  iguales(alertasDeCartera(viejoAlto).filter((a) => /más de 90 días/.test(a.titulo)).length, 1,
    'y esa regla sigue funcionando sola');
}

console.log('\n-- el identificador de una alerta no cambia porque cambie su cifra --');
{
  /* La cabecera de alertas.mjs promete que el id es estable entre cortes,
     «lo que permite que el envio a Trello no cree una tarjeta nueva cada
     noche por el mismo problema». Tres alertas lo incumplian: la deriva de
     meses cerrados llevaba el valor metido en el id, de modo que un peso de
     diferencia era una tarjeta nueva. No molestaba mientras nadie usara los
     id; con Trello conectado seria un generador de duplicados. */
  const ids = (a) => a.map((x) => x.id).sort();

  const k1 = cartera({ vencidoPct: 50, concPct: 50, total: 100e6, dias: 400 });
  const k2 = cartera({ vencidoPct: 50, concPct: 50, total: 137e6, dias: 418 });
  iguales(ids(alertasDeCartera(k1)), ids(alertasDeCartera(k2)),
    'las alertas de cartera conservan su id aunque cambien las cifras y los días');

  /* generarAlertas se planta si no hay al menos un mes, asi que el corte de
     mentira lleva uno aunque esta prueba solo mire la deriva. */
  const deriva = (v) => ({
    corte: '2026-11-24',
    meses: [{ id: '2026-11', lbl: 'noviembre', cert: 100, personas: 90,
              canal: { emp: 90, par: 10 }, ingreso: 1e6, ingresoBPM: null,
              activas: 5, registradas: 10 }],
    serie: [],
    deriva_meses_cerrados: { cambios: [
      { periodo: '2026-10', campo: 'ingreso', cerrado: 35976000, ahora: v },
      { periodo: '2026-10', campo: 'cert', cerrado: 1848, ahora: 1847 },
    ] },
  });
  const a1 = ids(generarAlertas(deriva(35956000)));
  const a2 = ids(generarAlertas(deriva(35955000)));
  iguales(a1, a2, 'y la deriva de un mes cerrado conserva el suyo aunque se mueva el valor');
  cierto(a1.some((x) => /^mes-cerrado-deriva-2026-10-ingreso$/.test(x)),
    'su id es el periodo y el campo, sin la cifra dentro');
  cierto(!a1.some((x) => /\d{6,}/.test(x)),
    'ningún id lleva una cifra larga pegada, que es la señal de que depende del valor');
}

console.log('\n-- el dato viejo --');
{
  /* El 20 de noviembre la lectura de Siigo no corrió y el tablero no dijo
     nada: la fecha estaba, en gris, al lado de un título. Esto es para que
     la próxima vez grite. Lo primero que hay que probar, sin embargo, es
     que NO grite el resto de los días. */
  const ahora = Date.parse('2026-11-20T15:00:00Z');
  const hace = (h) => ({ corte: '2026-11-20', generado_en: new Date(ahora - h * 36e5).toISOString() });

  iguales(alertasDeFrescura(hace(2), hace(2), ahora).length, 0, 'un dato de hace dos horas no dice nada');
  iguales(alertasDeFrescura(hace(25), hace(25), ahora).length, 0, 'ni uno de ayer dentro de la corrida diaria');
  iguales(alertasDeFrescura(UMBRALES.datoViejoHoras - 1 && hace(UMBRALES.datoViejoHoras - 1), null, ahora).length, 0,
    'justo por debajo del umbral, callado');

  const una = alertasDeFrescura(hace(UMBRALES.datoViejoHoras + 1), null, ahora);
  iguales(una.length, 1, 'pasada una corrida perdida, avisa');
  iguales(una[0].severidad, 'atencion', 'y es de atención, no crítica');
  cierto(una[0].para === 'gerencia', 'va a Gerencia');
  cierto(/sí se lee en vivo/.test(una[0].detalle),
    'y aclara que el resto del tablero no está viejo, que es el error contrario');
  cierto(una[0].seccion === 'cobrar', 'enlaza a la sección donde está el dato viejo');

  const dos = alertasDeFrescura(hace(UMBRALES.datoMuyViejoHoras + 1), null, ahora);
  iguales(dos[0].severidad, 'critica', 'con dos corridas perdidas, crítica');
  cierto(/dos lecturas seguidas/.test(dos[0].detalle), 'y lo dice');

  /* Las dos fuentes son el mismo proceso: dos alertas para un fallo es ruido. */
  const ambas = alertasDeFrescura(hace(40), hace(60), ahora);
  iguales(ambas.length, 1, 'cartera y cruce viejos a la vez dan una sola alerta');
  iguales(ambas[0].severidad, 'critica', 'y manda la más vieja de las dos');

  iguales(alertasDeFrescura(null, null, ahora).length, 0, 'sin datos no inventa una alerta');
  iguales(alertasDeFrescura({ corte: 'x' }, null, ahora).length, 0, 'sin fecha de generación tampoco');
  iguales(alertasDeFrescura({ corte: 'x', generado_en: 'mañana' }, null, ahora).length, 0,
    'una fecha que no se entiende no produce una alerta inventada');
  iguales(alertasDeFrescura(hace(-5), null, ahora).length, 0,
    'un reloj adelantado no produce un dato "de hace menos cero horas"');

  /* Y que de verdad llegue al corte, que es lo que ve la Dirección. */
  const corte = {};
  adjuntarCartera(corte, hace(72), null);
  cierto((corte.alertas || []).some((x) => /sin refrescarse/.test(x.titulo)),
    'adjuntarCartera la pone en el corte');

  /* Y va delante de las demás de su severidad: dice que las cifras con las
     que están hechas esas otras pueden no ser de hoy. */
  /* El otro fallo, y es el que se me escapo al escribirlo: que la cartera
     corra y el corte no. Entonces el dato de Siigo esta fresco y la alerta
     de arriba calla, pero el cruce esta hecho contra una lista de empresas
     vieja. La primera version comprobaba esto DESPUES de la salida temprana
     por dato fresco, de modo que no se habria disparado nunca en el unico
     caso para el que existe. */
  console.log('\n-- el corte rezagado, con la cartera al dia --');
  {
    const recien = new Date(ahora - 1 * 36e5).toISOString();
    const viejo = (h) => new Date(ahora - h * 36e5).toISOString();
    const fresca = { corte: '2026-11-24', generado_en: recien };

    const sinRezago = alertasDeFrescura(fresca,
      { corte_usado: { corte: '2026-11-24', generado_en: viejo(3) }, generado_en: recien, periodo: '2026-10' }, ahora);
    iguales(sinRezago.length, 0, 'corte de hace dos horas mas que la cartera: nada que decir');

    const conRezago = alertasDeFrescura(fresca,
      { corte_usado: { corte: '2026-11-19', generado_en: viejo(50) }, generado_en: recien, periodo: '2026-10' }, ahora);
    iguales(conRezago.length, 1, 'cartera fresca pero corte rezagado: SÍ avisa');
    cierto(/lista de empresas de hace/.test(conRezago[0].titulo), 'y dice que lo viejo es la lista de empresas');
    cierto(/no está afectado/.test(conRezago[0].detalle),
      'aclarando que lo que viene de Siigo no está afectado');
    cierto(/no el de la cartera/.test(conRezago[0].accion),
      'y señala al proceso que no corre, que es el del corte');
    iguales(conRezago[0].seccion, 'cruce', 'enlaza al cruce, que es lo que se degrada');

    const grave = alertasDeFrescura(fresca,
      { corte_usado: { corte: '2026-11-18', generado_en: viejo(96) }, generado_en: recien, periodo: '2026-10' }, ahora);
    iguales(grave[0].severidad, 'critica', 'con cuatro días de rezago, crítica');

    iguales(alertasDeFrescura(fresca, { generado_en: recien }, ahora).length, 0,
      'una conciliación vieja que no declara su corte no produce una alerta inventada');
    iguales(alertasDeFrescura(fresca,
      { corte_usado: { corte: 'x', generado_en: 'cuando sea' }, generado_en: recien }, ahora).length, 0,
      'ni una fecha que no se entiende');
  }

  const conOtras = { alertas: [
    { severidad: 'critica', titulo: 'otra crítica anterior' },
    { severidad: 'atencion', titulo: 'una de atención' },
  ] };
  adjuntarCartera(conOtras, hace(72), null);
  cierto(/sin refrescarse/.test(conOtras.alertas[0].titulo),
    'y la pone delante de las demás críticas, no detrás');
  iguales(conOtras.alertas.length, 3, 'sin perder ninguna por el camino');
}

console.log('\n-- la mora de mas de 90 dias es del tramo, no del saldo total --');

/* Calcado de la cartera real del 4 de diciembre, que es donde se vio. La
   alerta leia `mayores` —que no trae el desglose por tramo—, ordenaba por
   saldo total y publicaba ese total dentro de una frase que habla de mora de
   mas de 90 dias. Resultado: nombraba al cliente equivocado Y con una cifra
   cinco veces mayor que su mora real. */
const carteraMora = {
  corte: '2026-12-04',
  total: 10000000,
  por_antiguedad: { 'hasta 30': 5000000, '31 a 60': 1000000, '61 a 90': 0, 'mas de 90': 4000000 },
  detalle: [
    { nit: '900641156', nombre: 'No aplica', saldo: 1489500, mas_vieja_dias: 422,
      por_antiguedad: { 'hasta 30': 1204500, 'mas de 90': 285000 } },
    { nit: '901299445', nombre: 'TIENDAS GUAYACAN S.A.S', saldo: 1418480, mas_vieja_dias: 557,
      por_antiguedad: { 'hasta 30': 0, 'mas de 90': 1418480 } },
    { nit: '800244387', nombre: 'ARCOS DORADOS', saldo: 7092020, mas_vieja_dias: 25,
      por_antiguedad: { 'hasta 30': 7092020, 'mas de 90': 0 } },
  ],
  mayores: [
    { nit: '800244387', nombre: 'ARCOS DORADOS', saldo: 7092020, mas_vieja_dias: 25 },
    { nit: '900641156', nombre: 'No aplica', saldo: 1489500, mas_vieja_dias: 422 },
  ],
  meses: { '2026-11': { facturado: 8000000 } },
};
const aMora = alertasDeCartera(carteraMora).filter((a) => /90 d[ií]as/.test(a.titulo));
cierto(aMora.length === 1, 'se emite la alerta de mora de mas de 90 dias');
const d = aMora[0].detalle;
cierto(/GUAYACAN/.test(d),
  'nombra a quien mas tiene VENCIDO, no a quien mas debe en total');
cierto(!/ARCOS/.test(d),
  'y no al cliente mayor, que no tiene ni un peso pasado de 90 dias');
cierto(/1.418.480/.test(d),
  'publica su mora de mas de 90 dias');
cierto(!/1.489.500/.test(d),
  'y no el saldo total de otro cliente, que era la cifra que salia antes');

/* Cuando el mayor moroso ademas debe otras cosas, las dos cifras van
   separadas: confundirlas fue el error original. */
const conSaldoMayor = JSON.parse(JSON.stringify(carteraMora));
conSaldoMayor.detalle[1].saldo = 2000000;
const d2 = alertasDeCartera(conSaldoMayor).filter((a) => /90 d[ií]as/.test(a.titulo))[0].detalle;
cierto(/1.418.480/.test(d2) && /2.000.000/.test(d2),
  'se dicen las dos: lo vencido y el saldo total, sin mezclarlas');

/* Un corte viejo sin `detalle` no debe reventar la alerta. */
const sinDetalle = { ...carteraMora, detalle: [] };
cierto(Array.isArray(alertasDeCartera(sinDetalle)),
  'sin detalle por tercero la alerta sigue saliendo, cayendo a mayores');

/* ------------------------------------------------------------------
   P46 · la alerta de mes vencido pasado el dia 10

   A las empresas se les factura a mes vencido: lo de noviembre se factura
   durante diciembre. Por eso un saldo a principios de mes es cadencia y no
   hay nada que avisar, y pasado el dia 10 deja de serlo. BPM pidio que el
   tablero lo dijera solo, en vez de tener que entrar a mirar si el saldo que
   se ve es normal o es facturacion que se quedo sin hacer.

   Lo que se prueba es justo el borde: que salte despues y NO salte antes. Una
   alerta que suena siempre no es una alerta.
   ------------------------------------------------------------------ */
console.log('\n-- mes vencido: la alerta mira el calendario --');
{
  const conc = {
    periodo: '2026-11', periodo_siguiente: '2026-12',
    resumen: { total: 2, comparables: 2, cuadran: 0, difieren: 2 },
    empresas: [
      { codigo: 'a', nombre: 'UNA S.A.S.', sin_facturar: 45, valor_sin_facturar: 540000 },
      { codigo: 'b', nombre: 'OTRA LTDA', sin_facturar: 24, valor_sin_facturar: 281000 },
    ],
  };
  const hay = (ms) => alertasDeConciliacion(conc, {}, ms)
    .some((a) => a.id.startsWith('mes-vencido-pasado'));

  cierto(!hay(Date.parse('2026-12-05T12:00:00Z')),
    'el dia 5 NO salta: facturar lo del mes pasado todavia va en plazo');
  cierto(!hay(Date.parse('2026-12-09T23:00:00Z')), 'el dia 9 tampoco');
  cierto(hay(Date.parse('2026-12-10T00:30:00Z')), 'el dia 10 si, que es el limite que pidio BPM');
  cierto(hay(Date.parse('2026-12-22T12:00:00Z')), 'y mas adelante en el mes tambien');

  /* Pasado el mes entero manda el saldo acumulado, que mide el atraso de
     verdad y tiene su propia alerta: repetir esta seria ruido. */
  cierto(!hay(Date.parse('2027-01-15T12:00:00Z')),
    'pasado el mes de facturacion ya no, porque entonces manda el saldo acumulado');

  const a = alertasDeConciliacion(conc, {}, Date.parse('2026-12-22T12:00:00Z'))
    .find((x) => x.id.startsWith('mes-vencido-pasado'));
  cierto(a && a.severidad === 'critica', 'sale como critica, no como aviso suave');
  cierto(a && /69 certificaciones de 2026-11/.test(a.titulo), 'con la cifra y el mes al que pertenece');
  cierto(a && /ya NO es cadencia/.test(a.detalle),
    'y explica por que importa, que es lo que no se puede deducir del numero');
  cierto(a && /UNA S\.A\.S\./.test(a.detalle), 'nombrando a quien hay que llamar');

  /* Sin saldo no hay alerta, por tarde que sea. */
  const limpio = { ...conc, empresas: [{ codigo: 'a', nombre: 'UNA', sin_facturar: 0 }] };
  cierto(!alertasDeConciliacion(limpio, {}, Date.parse('2026-12-28T12:00:00Z'))
    .some((x) => x.id.startsWith('mes-vencido-pasado')),
    'y si no falta nada por facturar, no suena aunque sea fin de mes');
}

/* ------------------------------------------------------------------
   P64 · el motivo de que no haya cartera neta tiene que ser legible

   La linea venia con el cuerpo crudo de Siigo pegado: un JSON con llaves,
   comillas y un enlace a su documentacion. Quien lee la ficha no puede hacer
   nada con eso, y lo unico que consigue es que parezca un error del tablero
   cuando es un fallo del servidor de Siigo.

   Se prueba que quede el endpoint y el codigo —que es lo accionable— y que
   se diga de quien es el fallo y que lo resolveria.
   ------------------------------------------------------------------ */
console.log('\n-- el motivo de la cartera neta se lee como una frase --');
{
  const k = {
    regla: 'siigo-v1', corte: '2026-12-22', total: 80903168.87, terceros: 40,
    facturas_revisadas: 4057, por_antiguedad: [], detalle: [], mayores: [],
    cartera_neta: { no_medible: 'Sin los saldos a favor no se puede calcular la neta. '
      + 'Siigo /v1/vouchers: HTTP 500 · {"Status":500,"Errors":[{"Code":"unhandled_error"}]}' },
  };
  const f = fichaDelCorte({ corte: '2026-12-22', meses: [], cartera: k });
  cierto(/Siigo \/v1\/vouchers: HTTP 500\./.test(f),
    'queda el endpoint y el codigo, que es lo unico accionable');
  cierto(!/\{"Status"/.test(f), 'y se tira el JSON crudo de Siigo');
  cierto(!/developer\.siigo\.com/.test(f), 'y el enlace a su documentacion');
  cierto(/del lado de Siigo, no del tablero/.test(f),
    'se dice de quien es el fallo, que es lo que evita que nos lo cobren a nosotros');
  cierto(/balance por tercero/.test(f),
    'y que lo resolveria de inmediato, que es lo que BPM puede hacer hoy');

  /* Un motivo que ya viene limpio no debe quedar mutilado. */
  const limpio = { ...k, cartera_neta: { no_medible: 'El corte de hoy no trajo los recibos.' } };
  const fl = fichaDelCorte({ corte: '2026-12-22', meses: [], cartera: limpio });
  cierto(/El corte de hoy no trajo los recibos\./.test(fl), 'un motivo ya legible pasa entero');
  cierto(!/del lado de Siigo/.test(fl),
    'y sin HTTP 5xx no se culpa a Siigo, que seria afirmar lo que no consta');
}

/* ------------------------------------------------------------------
   V19 · el error de fechas de Siigo, con cifras en vez de promesa

   BPM pregunto si el error de fechas tambien daño las notas credito y los
   recibos de caja. Si, y no por casualidad: la API acepta date_start y
   date_end y no los aplica, asi que alcanza por igual a las cuatro lecturas.

   Lo que faltaba no era el arreglo —las cuatro ya se acotaban en cliente—
   sino poder demostrarlo: acotarPorFecha cuelga sus contadores del array que
   devuelve, y JSON.stringify tira las propiedades que no son indices, de modo
   que la medicion se calculaba, se escribia en el log y se perdia al publicar.
   ------------------------------------------------------------------ */
console.log('\n-- el acotado por fecha se publica con su reparto --');
{
  const base = { regla: 'siigo-v1', corte: '2026-12-23', total: 1, terceros: 1,
    facturas_revisadas: 4063, detalle: [], mayores: [], por_antiguedad: [] };
  const con = { ...base, acotado_por_fecha: {
    nota: 'Siigo acepta date_start y date_end y NO los aplica.',
    ventana: { desde: '2024-12-01', hasta: '2026-12-23' },
    lecturas: [
      { lectura: 'facturas', devueltos_por_la_api: 4500, fuera_de_la_ventana: 437, sin_fecha: 0, se_quedaron: 4063 },
      { lectura: 'notas de crédito', devueltos_por_la_api: 560, fuera_de_la_ventana: 120, sin_fecha: 2, se_quedaron: 438 },
      { lectura: 'recibos de caja', devueltos_por_la_api: 3107, fuera_de_la_ventana: 0, sin_fecha: 0, se_quedaron: 3107 },
    ] } };
  const f = fichaDelCorte({ corte: '2026-12-23', meses: [], cartera: con });

  cierto(/notas de crédito: la API devolvió 560 documentos/.test(f),
    'las notas de credito salen con su cifra, que es por lo que preguntaron');
  cierto(/recibos de caja: la API devolvió 3\.107 documentos/.test(f), 'y los recibos tambien');
  cierto(/120 caían fuera de la ventana y 2 venían sin fecha/.test(f),
    'con el reparto entre lo que sobraba y lo que venia sin fecha');
  cierto(/SÍ alcanza a las 2 lectura\(s\)/.test(f),
    'y se concluye a cuantas lecturas alcanza, que es la respuesta al punto');
  cierto(/cuatro años de compras/.test(f),
    'nombrando el caso real, para que se vea que no es un riesgo teorico');

  /* Si en una corrida no sobra nada, NO se puede concluir que la API acote. */
  const limpio = { ...base, acotado_por_fecha: { ...con.acotado_por_fecha,
    lecturas: con.acotado_por_fecha.lecturas.map((x) => ({ ...x, fuera_de_la_ventana: 0, sin_fecha: 0 })) } };
  const fl = fichaDelCorte({ corte: '2026-12-23', meses: [], cartera: limpio });
  cierto(/que hoy no sobre nada no significa que la API acote/.test(fl),
    'y si hoy no sobro nada, no se concluye que el problema desaparecio');
  cierto(!/SÍ alcanza/.test(fl), 'ni se afirma que alcanzo a ninguna');

  /* Sin la medicion no se inventa la seccion. */
  cierto(!/FECHAS DE SIIGO/.test(fichaDelCorte({ corte: '2026-12-23', meses: [], cartera: base })),
    'y sin los contadores no se dice nada: es lo que pasaba antes y por eso no se podia probar');
}

/* P70 · el tablero declara lo que NO publica.
   Ocultar no basta: hay que decir que se oculta y a cuantos, o un lector no
   puede distinguir «aqui falta un dato» de «aqui hay un dato que no se publica
   a proposito», y lo segundo acaba reportandose como un fallo nuestro.
   Ademas esta linea sirve de prueba del punto sin nombrar a nadie. */
console.log('\n-- el tablero dice cuantos documentos no publica --');
{
  const k = { regla: 'siigo-v1', corte: '2026-12-23', total: 2000000, terceros: 2,
    facturas_revisadas: 10, mayores: [], por_antiguedad: [],
    detalle: [
      { nit: '1012345678', nombre: 'NOMBRE APELLIDO SEGUNDOAPELLIDO', saldo: 1000000, facturas: 1,
        por_antiguedad: { 'hasta 30': 1000000 } },
      { nit: '900155107', nombre: 'EMPRESA EJEMPLO S.A', saldo: 1000000, facturas: 1,
        por_antiguedad: { 'hasta 30': 1000000 } },
    ] };
  const f = fichaDelCorte({ corte: '2026-12-23', meses: [], cartera: k });
  cierto(/DATOS PERSONALES \(P70\): 1 de los 2 terceros/.test(f),
    'se dice cuantos son personas naturales, sobre el total');
  cierto(/su DOCUMENTO no se publica en ninguna parte/.test(f), 'y que no se publica su documento');
  cierto(/No es que falte el dato; es que no se publica/.test(f),
    'distinguiendo un dato que falta de uno que se calla a proposito');
  cierto(!/1012345678/.test(f), 'y la propia linea no filtra el documento que dice ocultar');
  cierto(/900155107/.test(f), 'mientras el NIT de la sociedad sigue publicandose');

  /* Sin personas naturales no se escribe la linea: diria «0» y seria ruido. */
  const soloEmpresas = { ...k, detalle: [k.detalle[1]] };
  cierto(!/DATOS PERSONALES \(P70\)/.test(fichaDelCorte({ corte: '2026-12-23', meses: [], cartera: soloEmpresas })),
    'y si no hay ninguna persona natural, no se dice nada');
}

/* ------------------------------------------------------------------
   P76 · la alerta de ritmo de VENTAS

   Ya existia una cuando caia el ritmo de certificaciones. BPM pidio la de
   ventas, que no es lo mismo y puede ir en sentido contrario: se puede
   certificar mucho y facturar poco, que es justo el problema que persigue
   todo el cruce de certificado contra facturado.

   Se compara por ritmo DIARIO y no por total, porque el mes en curso va a
   medias y compararlo entero contra uno cerrado da un derrumbe falso todos
   los meses. Lo que se prueba aqui es sobre todo eso.
   ------------------------------------------------------------------ */
console.log('\n-- el ritmo de facturacion avisa cuando cae --');
{
  const arma = (dia, mes, prev) => ({
    regla: 'siigo-v1', corte: `2026-12-${String(dia).padStart(2, '0')}`,
    total: 1, terceros: 1, detalle: [], mayores: [], por_antiguedad: [],
    facturado_por_mes: { '2026-12': { facturado: mes }, '2026-11': { facturado: prev } },
  });
  const ritmo = (c) => alertasDeCartera(c).find((a) => a.id.startsWith('ritmo-ventas'));

  /* Noviembre cerro en 112,9 M sobre 30 dias = 3,76 M/dia. A los 23 dias de
     diciembre, 53,8 M son 2,34 M/dia: un 38 % por debajo. */
  const cae = ritmo(arma(23, 53802523, 112911184));
  cierto(!!cae, 'con el ritmo un 38 % por debajo, la alerta salta');
  cierto(cae.severidad === 'critica', 'y por encima del 25 % sale como critica');
  cierto(/ritmo de FACTURACIÓN/.test(cae.titulo), 'el titulo dice que es facturacion, no certificaciones');
  cierto(/por ritmo diario y NO por total/.test(cae.detalle),
    'y explica que se compara por ritmo diario, que es lo que evita el derrumbe falso');
  cierto(/incluye trámites, asesorías y apto médico/.test(cae.detalle),
    'y advierte que lo facturado no es solo certificaciones');

  /* Al mismo ritmo que el mes pasado NO debe saltar. */
  cierto(!ritmo(arma(23, Math.round(112911184 / 30 * 23), 112911184)),
    'al mismo ritmo diario que el mes pasado no salta, aunque el total vaya muy por debajo');

  /* Y por encima tampoco. */
  cierto(!ritmo(arma(23, 112911184, 112911184)), 'ni cuando va por encima');

  /* Antes del dia 4 el ritmo no significa nada. */
  cierto(!ritmo(arma(2, 100000, 112911184)), 'antes del dia 4 no se opina del ritmo');

  /* Sin mes anterior no hay con que comparar. */
  cierto(!ritmo(arma(23, 1000, 0)), 'y sin mes anterior no se inventa una comparacion');
}

console.log(fallos ? `\n  ${fallos} FALLO(S)\n` : '\n  todo bien\n');
process.exit(fallos ? 1 : 0);
