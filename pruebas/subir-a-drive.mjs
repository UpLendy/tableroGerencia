/* Pruebas de subir-a-drive.mjs. No llaman a Google: comprueban lo que se
   puede comprobar sin red, que es donde estan los errores caros. */
import { generateKeyPairSync, createVerify } from 'node:crypto';
import { leerCuenta, armarJwt, resumen } from '../scripts/subir-a-drive.mjs';

let fallos = 0;
const iguales = (a, b, q) => {
  const bien = JSON.stringify(a) === JSON.stringify(b);
  console.log((bien ? '  ok   ' : '  FALLA ') + q);
  if (!bien) { console.log('    esperado: ' + JSON.stringify(b)); console.log('    obtenido: ' + JSON.stringify(a)); fallos++; }
};
const cierto = (v, q) => iguales(!!v, true, q);

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
const cuenta = { client_email: 'tablero@bpm.iam.gserviceaccount.com', private_key: pem };

console.log('\n-- leer la cuenta de servicio --');
iguales(leerCuenta(JSON.stringify(cuenta)).client_email, cuenta.client_email, 'en JSON tal cual');
iguales(leerCuenta(Buffer.from(JSON.stringify(cuenta)).toString('base64')).client_email,
  cuenta.client_email, 'y en base64, que es como se guarda en GitHub');

console.log('\n-- lo que falla, falla diciendo que falta, nunca enseñando la clave --');
{
  const intentar = (x) => { try { leerCuenta(x); return null; } catch (e) { return e.message; } };
  cierto(/Falta GOOGLE_CUENTA_SERVICIO/.test(intentar('')), 'sin variable se dice');
  const m = intentar('{"client_email":"x", roto');
  cierto(/no se pudo interpretar/.test(m), 'un JSON roto se explica');
  cierto(!/roto|client_email/.test(m), 'y el mensaje NO repite el contenido, que seria la clave privada');
  cierto(/Largo \d+/.test(m), 'se describe la forma: largo y primer caracter');
  cierto(/private_key/.test(intentar(JSON.stringify({ client_email: 'x' }))), 'si falta la clave, se nombra el campo');
  cierto(/client_email/.test(intentar(JSON.stringify({ private_key: 'x' }))), 'y si falta el correo, tambien');
}

console.log('\n-- el JWT --');
{
  const jwt = armarJwt(cuenta, 1800000000);
  const [cab, cuerpo, firma] = jwt.split('.');
  iguales(JSON.parse(Buffer.from(cab, 'base64url')), { alg: 'RS256', typ: 'JWT' }, 'la cabecera es RS256');
  const c = JSON.parse(Buffer.from(cuerpo, 'base64url'));
  iguales(c.iss, cuenta.client_email, 'lo firma la cuenta de servicio');
  iguales(c.aud, 'https://oauth2.googleapis.com/token', 'y va dirigido al endpoint de token');
  iguales(c.scope, 'https://www.googleapis.com/auth/drive', 'con el ambito de Drive');
  iguales(c.exp - c.iat, 3600, 'dura una hora, que es el maximo que admite Google');

  /* La firma se verifica de verdad: una firma mal armada se acepta en las
     pruebas y solo falla contra Google, donde el error no dice por que. */
  const ok = createVerify('RSA-SHA256').update(`${cab}.${cuerpo}`).end()
    .verify(publicKey, Buffer.from(firma, 'base64url'));
  cierto(ok, 'y la firma verifica contra la clave publica');

  const otro = armarJwt(cuenta, 1800003600);
  cierto(otro !== jwt, 'dos momentos distintos dan JWT distintos');
}

console.log('\n-- el resumen legible --');
{
  const r = resumen({ corte: '2026-12-12', regla: 'virtual-metrics-v1',
    meses: [{ id: '2026-11', cert: 1980, personas: 1913, ingreso: 39600000 }],
    cartera: { total: 103607813 }, empresas: [1, 2, 3] });
  cierto(/2026-12-12/.test(r), 'lleva la fecha del corte');
  cierto(/1\.980/.test(r), 'y las certificaciones con separador de miles');
  cierto(/\$103\.607\.813/.test(r), 'la cartera en pesos');
  cierto(/bruta, no la neta/.test(r), 'y repite que la cartera es bruta, como exige la norma del tablero');
  cierto(/mes en curso van a medias/.test(r), 'y que un mes en curso no se compara');
  cierto(!/undefined|NaN/.test(r), 'un corte incompleto no escribe «undefined»');
  const vacio = resumen({});
  cierto(!/undefined|NaN/.test(vacio), 'ni siquiera con un corte vacio');
}

console.log(fallos ? `\n${fallos} fallos\n` : '\nTodo bien\n');
process.exit(fallos ? 1 : 0);
