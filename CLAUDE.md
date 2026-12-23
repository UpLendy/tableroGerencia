# Tablero gerencial de BPM Consulting — cómo se trabaja aquí

Reglas de este repositorio. No son preferencias de estilo: cada una viene de un
error concreto que ya se cometió y que costó caro.

---

## 1. VERIFICAR POR EL CONECTOR MCP, SIEMPRE

**BPM no mira la pantalla. Lee por el conector MCP.** Lo dicen ellos por escrito:
«Se revisó lo que entrega la conexión del tablero, no la pantalla».

Por lo tanto, **un cambio no está terminado hasta que se ha comprobado por una
herramienta del conector, contra producción, después del push.** No vale:

- mirar `data/corte.json`,
- mirar la ficha generada en local,
- mirar la pantalla,
- que pasen las pruebas.

Todo eso puede estar bien y el dato no llegarle a BPM igualmente. Ya pasó:

- **P38**: la regla de meses cerrados se aplicaba solo en el Action. La pantalla
  mostraba noviembre en 1.980 y el conector servía 1.976. BPM leyó la mala.
- **22 dic**: diez de las treinta y dos secciones de la ficha no las servía
  **ninguna** herramienta. Un tercio del tablero existía, se publicaba y no
  llegaba. Eso explica una parte de lo que nos reclaman como no entregado.

Cómo se verifica: llamar la herramienta del conector que corresponda
(`corte_del_mes`, `cuentas_por_cobrar`, `cencosud`, `operacion`, …), con
`_save_result_to_file: true` si es larga, y buscar en el resultado la línea
nueva. Si no aparece, el trabajo no está hecho.

**Y comprobar que la copia local está al día antes de sacar conclusiones.** El
Action publica cortes nuevos durante el día; razonar sobre un `data/*.json` de
ayer lleva a afirmar cosas falsas. Ya pasó con `/v1/vouchers`: se informó de una
caída «de una semana» que para entonces ya se había recuperado.

### 1.1 No citar un hecho de antes en la sesión sin releer su fuente

Esto vale para la hora, el estado de un archivo, una cifra, el contenido de una
rama, lo que sea. **Una afirmación propia de hace dos horas no es evidencia: es
un recuerdo.** Si el dato no se acaba de leer, se vuelve a leer antes de
repetirlo.

Es el mismo error que P39, cometido por nosotros en vez de por el tablero: una
cifra que fue correcta el día que alguien la anotó y que se sigue citando
después. En una sola sesión pasó dos veces:

- se dijo que Siigo llevaba «una semana caído» leyendo un `cartera.json` de
  ayer, cuando esa misma mañana ya había funcionado;
- se dijo «son casi las once de la noche» durante horas, porque lo era al
  empezar la sesión, mientras el reloj ya iba por las once de la **mañana** del
  día siguiente.

En sesiones largas el contexto se resume, y entonces los hechos dejan de ser «lo
que dice el archivo» y pasan a ser «lo que dije que decía el archivo». Lo
segundo no caduca solo. Por eso: **releer, no recordar.** Y al terminar un
bloque grande, mejor empezar sesión nueva: una sesión nueva con este archivo
delante arranca leyendo.

### 1.2 La evidencia se saca en el momento, no después

**Un punto no se cierra cuando el código funciona: se cierra cuando existe la
prueba.** Y la prueba se saca en el mismo momento en que se termina el trabajo,
con la verificación por el conector todavía en pantalla.

La regla de BPM es suya y es explícita: *lo que no esté en su Drive o en Trello
con captura fechada no cuenta como entregado*. Da igual que lleve meses
funcionando. Si no hay prueba, para ellos no está hecho, y tienen razón en
exigirla.

Qué es una evidencia válida aquí:

- la **salida literal** de la herramienta del conector que sirve ese dato,
- con la **fecha y hora de generación** que la propia salida trae,
- y una línea diciendo **qué punto cierra** y qué pedían.

No vale una captura de la pantalla, ni «ya está en el código», ni una prueba en
verde. Ellos no miran nada de eso.

Por qué en el momento y no al final: dejarlo para después obliga a volver a
deducir qué se tocó, a reconstruir qué salida lo demuestra y a comprobar otra
vez que sigue ahí. Es trabajo hecho dos veces, y es cuando se cuelan los puntos
que se dan por entregados sin estarlo. Ya pasó: hay trabajo terminado hace
meses que BPM tiene anotado como no entregado —P45 «sin captura», P63 «sigue
contando desde la factura», P44 mostrándose en cero— porque nadie sacó la
prueba el día que se hizo.

**El código va por delante de la evidencia, y esa brecha es la que retrasa el
cierre.** Programar un punto más no acerca el cierre; demostrar quince sí.

---

## 2. Toda sección de la ficha tiene que servirla alguna herramienta

`npm run probar` incluye `pruebas/mcp-sin-huerfanas.mjs`, que falla si una
sección de la ficha no la sirve nadie. Si cae, hay que repartir la sección en
`api/mcp.mjs`.

**Nunca crear herramientas nuevas en el conector.** La lista de herramientas se
queda en caché: añadir una obliga a Mónica a quitar y volver a poner el conector.
Se amplía la lista de secciones de una herramienta existente y se actualiza su
`description`, que es lo que hace que el Claude de Gerencia elija la correcta.

---

## 3. Los cuatro caminos arman el corte igual

`api/corte.mjs` (pantalla), `api/chat.mjs` (chat), `api/mcp.mjs` (conector) y
`scripts/construir.mjs` (Action). Añadir un dato obliga a tocar los tres primeros,
y acordarse no es un mecanismo: `pruebas/tres-caminos-iguales.mjs` comprueba que
peguen los mismos anexos y lean los mismos archivos de `data/`.

Si un anexo nuevo se puede colgar de `adjuntarReferencias`, mejor: evita una
séptima llamada que haya que recordar en tres sitios.

---

## 4. Nunca afirmar lo que el tablero no mide

- Si un dato no se puede leer, se escribe **por qué**, no un cero. Un cero
  publicado es una afirmación.
- Si una cifra se midió **fuera** del tablero (consulta a la base, respuesta de
  BPM), se publica con **criterio, fecha y fuente**, y diciendo que no es una
  cifra del tablero. Ver `data/campos-que-bpm-pide.json`.
- Un mes en curso no se compara contra uno cerrado.
- Una cohorte con la ventana abierta no tiene tasa de renovación.
- Lo que es un piso se dice que es un piso.
- Si dos vías de cálculo dan distinto, se dice en voz alta; no se elige una.

---

## 5. Datos personales

**Ningún listado nominal va al tablero, ni a `data/`, ni a git.** El tablero lo
consulta un conector de IA y su contenido se copia a chats, documentos y carpetas
compartidas: publicar nombres ahí es ponerlos a circular sin control.

Es una **decisión**, no una limitación técnica, y se dice con esa palabra. Lo que
sí se puede hacer es extraerlo de la base y entregarlo por un canal controlado, a
una persona concreta de BPM que quede como responsable del tratamiento.

Lo agregado (por empresa, por canal) no tiene este problema y se entrega sin
reparo.

---

## 6. Siigo es de solo lectura, por construcción

`scripts/siigo.mjs` tiene **exactamente un `method: 'POST'`**, y es `/auth`.
`pedir()` lleva `method: 'GET'` fijo. Comprobarlo después de tocar ese archivo:

```
grep -c "method: 'POST'" scripts/siigo.mjs   # tiene que dar 1
```

`trello.mjs` es solo GET. `trello-avisar.mjs` solo POST a `cards` y `comments`,
con `RUTAS` como guarda. No hay PUT ni DELETE en ninguna parte: el tablero no
puede archivar, mover ni borrar tarjetas.

Siigo **ignora sus propios parámetros de fecha**: toda lectura barre el corpus
completo y filtra en cliente con `acotarPorFecha`.

---

## 7. Pruebas

`npm run probar` tiene que salir en verde y **cada prueba nueva se registra en
`package.json`**, o no corre.

Una prueba comprueba el **borde**, no el camino feliz: que la alerta no suene el
día 9 y sí el día 10; que si el reparto no cuadra no se diga que cuadra; que si no
hubo recuperación no se afirme que la hubo.

`node --check` valida sintaxis, **no** que una función exista. Antes de usar un
helper en `api/chat.mjs`, comprobar que está definido ahí: una vez se coló un
`n(...)` inexistente que habría tumbado la ficha entera, y con ella el chat y las
nueve herramientas del conector.

---

## 8. Git

- **Nunca `git add -A`.** Se nombran los archivos uno por uno.
- Quedan sin seguir, a propósito: `.claude/`, `_viejo/`, `_servir.mjs`,
  `ENTREGA-1-ACTA.md`, `INFORME-ENTREGA-1-CLAUDE.md`.
- Orden correcto: **add → commit → pull --rebase → push**.
- **Los comandos de git los corre Felipe.** Claude edita archivos y entrega los
  comandos; no los ejecuta.
- El repositorio guarda un corte por día desde octubre. Ese historial es
  evidencia: con él se contestaron P39 (la deriva de los meses cerrados), P41 (de
  dónde salía el 1.805) y la caída de `/v1/vouchers`. Antes de decir «no se puede
  reproducir», mirar en git.

---

## 9. Credenciales

Fuera del repositorio y fuera del contenedor. Siigo en
`~/respaldo_bpm/diag/.env.siigo`, Trello en `~/respaldo_bpm/diag/.env.trello`,
los dos en `chmod 600`. `MCP_TOKEN` solo en Vercel. Los secretos de Trello y
Cencosud, en los secrets de GitHub Actions.

Nunca se pegan credenciales en el chat ni se copian al contenedor.

---

## 10. Despliegue

**Nunca correr `prisma migrate deploy` ni `db push` contra producción.**

No afirmar nada sobre producción sin haber mirado producción.
