# Revende

App personal (PWA) para decidir rápido si conviene comprar un artículo para revenderlo en México:
identificarlo, ver precios reales dentro de la app, calcular el precio máximo de compra y llevar
registro de compras y ventas. Un solo usuario (Pablo). Interfaz en español de México, precios en MXN.

Plan por fases y tareas: `docs/PLAN.md`. Léelo antes de empezar cualquier tarea y marca lo que termines.

## Estado actual (2027-01-01)

- App nativa de Android en `movil/` y Worker en `worker/`. La web anterior (Next.js) se retiró; está en el historial de Git (hasta `a33bc1a`).
- El Worker atiende `/api/*` (con el código del dispositivo) y el conector de Muse. En `/` solo dice que Revende es una app.
- `POST /api/analizar` (Gemini con búsqueda de Google): **inactivo**, la cuenta responde 402. No borrarlo; no es la ruta principal.
- `POST /api/precios` (Google Shopping) y `POST /api/identificar` (Google Lens) gastan búsquedas de SerpApi; `GET /api/cuota` no.
- Base D1 `revende-db` (binding `DB`), migraciones en `migrations/`. El deploy de Cloudflare corre `npm run build` (no hace nada, pero debe existir)
  y `npx wrangler d1 migrations apply revende-db --remote && npx wrangler deploy`. Local: `npx wrangler d1 migrations apply revende-db --local` y
  `npx wrangler dev`. No escribir datos de prueba en producción.
- Repo: github.com/InfamousRandom/revende (rama `main`).

## Revende 2.0 (app nativa, en desarrollo desde 2026-10-19)

Plan: `docs/PLAN-v2.md`. Análisis de referencia: `docs/analisis-sellraze.md`.

- App en `movil/`: Expo SDK 58 + Expo Router + TypeScript, solo Android (APK con EAS, perfil `apk`
  en `movil/eas.json`). Rutas en `movil/src/app/`; diseño en `movil/src/constants/theme.ts`.
  Antes de tocar APIs de Expo, leer `movil/AGENTS.md` (las APIs cambian entre versiones).
- Interfaz: usar la skill `ui-ux-pro-max` para decisiones de diseño. Estilo inspirado en SellRaze
  (azul marino, azul eléctrico, verde para dinero, amarillo-lima para destacar), claro y oscuro.
- Datos de ejemplo en `movil/src/datos/ejemplo.ts`: inventados, solo en desarrollo (`__DEV__`) y
  siempre con el aviso "Datos de ejemplo". Nunca en una compilación de producción.
- Acceso de la app: código del Secret `REVENDE_DISPOSITIVO` en el encabezado
  `x-revende-dispositivo` (`verificarAcceso` en `worker/util.js`); bloqueo de 15 min tras 5 fallos.
  La app lo guarda cifrado con `expo-secure-store`. Nunca pedirle a Pablo que pegue el código en el
  chat; él lo pone en `.dev.vars`.
- Actualizaciones sin recompilar (EAS Update, canal `apk`, desde el APK de 2026-10-20): cambios de
  pantallas y lógica se publican con `npm run actualizar -- "qué cambió"` (desde `movil/`; siempre
  apunta al Worker de producción). La app avisa "Versión nueva lista". Un paquete nuevo con código
  nativo sí requiere APK nuevo (`runtimeVersion` con política `fingerprint`). Desde el 2027-01-01 llegan solo al APK 8. Publicar una
  actualización llega al celular de Pablo: preguntar antes, igual que un push.
- Comandos de la app (desde `movil/`): `npx expo start --web` (vista previa), `npx tsc --noEmit` y
  `npx eslint src` antes de dar algo por terminado. `movil/.env.local` (ignorado) puede apuntar
  `EXPO_PUBLIC_API_URL` al Worker local (`http://127.0.0.1:8787`); el Worker solo acepta CORS de
  `http://localhost:8081` para estas pruebas.
- `wrangler dev` en Windows: si el almacenamiento local (KV/D1) da "internal error", revisar que no
  queden procesos `wrangler dev`/`workerd` viejos corriendo.
- Identificación (Revende 3): `/api/reconocer` y `/api/correcciones` (`worker/reconocer.js`), solo con el código del
  dispositivo. Lo que dice la IA siempre es aproximado; solo lo verificado (código, etiqueta o Pablo) entra al
  inventario. La app no opina si conviene comprar. `wrangler dev` pide sesión de Cloudflare por el binding `AI`.
  Todo precio de referencia pasa por `comparador` (`worker/coincide.js`): si el título no dice el modelo, o es otra versión, generación o
  capacidad, un juego o un accesorio, se marca y no cuenta. `mismoModelo` (`movil/src/datos/ventas.ts`) y `mismoArticulo` (`coincide.js`)
  siguen la misma regla: si cambia una, cambia la otra. Dos nombres son el mismo artículo solo si son la misma cosa: "Control PS4" no es la consola.
  En eBay las consolas se buscan en su categoría (139971) para no traer juegos.
- Rutas nuevas del Worker (2.0): `/api/emparejar`, `/api/operaciones/:id/fotos`, `/api/fotos/:id`
  (R2 `FOTOS_ARTICULOS`), `/api/catalogo` y `/api/codigo` (`worker/catalogo.js`), `/api/cartas`
  (`worker/cartas.js`), `/api/ebay?q=&c=<código>` (`worker/ebay.js`, precio medio de usados),
  `/api/valor-inventario` (historial.js; usa la tabla `precios_vistos` que llena `/api/precios`),
  `/api/gastos` (historial.js), `/api/operaciones/:id/fotos/orden` (fotos.js), `/api/insight` y `/api/autenticidad` (IA, ocultas en la app).
- Precio medio, ajustes y estado (Revende 3, Fase 2), solo con el código del dispositivo: `/api/ajustes` (`worker/ajustes.js`, tabla `ajustes`:
  porcentajes por estado y `dias_cache`) y `/api/estado` (`worker/estado.js`, tabla `estado_fuentes`). Toda fuente externa nueva debe
  apuntar si contestó o falló con `anotar(env, 'fuente', error?)` (`worker/anotar.js`) y estar en la lista `FUENTES` de `estado.js`.
  Acabarse lo gratis del día no es falla: va en `aviso`. `situacion` solo puede ser `bien`, `falla`, `sin-uso` o `sin-llave`: otra tumba la app ya instalada.
  `detalle` es cómo le fue a algo del celular: la cámara en vivo apunta cuánto tardó la última foto y en qué parte.
  Lo que no hace falta para contestar va con `sinEsperar(env, tarea)` (`worker/util.js`), menos la cuenta de la IA de respaldo: de ella depende
  que nunca haya un cobro. `/api/reconocer?nueva=1` (foto recién tomada) no pasa por la memoria KV.
  `/api/codigo` da `busqueda`, el nombre corto con el que se buscan precios y se guarda el artículo. Pregunta a la vez a Mercado
  Libre y a eBay (`anunciosDeCodigo`), y a UPCitemdb solo si no alcanzan. Manda lo que coinciden varios vendedores (`worker/nombre-comun.js`);
  si no, el catálogo, pero solo si concuerda con los anuncios (`worker/nombre-catalogo.js`), porque a veces trae otro artículo. Ante la duda
  no contesta (409 con lo que dice cada uno), porque un código da el artículo por verificado. No aflojar esa regla para que conteste más.
  Los anuncios de eBay se guardan máximo 6 h y se muestran con su antigüedad, sin mezclarlos con otras fuentes (lo pide su licencia).
- Inventario y ventas (Revende 3, Fase 4), solo con el código del dispositivo: `/api/inventario?desde=` (lo que cambió, para la copia del celular),
  `/api/inventario/:id/cambios` y `/api/inventario/importar` (`worker/inventario.js`). Los datos y las reglas de un artículo están en
  `worker/operaciones.js`; todo cambio pasa por `cambiarOperacion`, que apunta fecha y origen (`yo` o `muse`) en la tabla `cambios`. Todo registro
  nuevo manda `clave_unica`, para que un envío repetido no duplique.
  - El código R-0042 es el `id` de la operación. El precio publicado nunca se toma como el real: si falta el real, se le pregunta a Pablo.
  - Importar listas (`worker/lista.js`) revisa sin guardar y pregunta lo dudoso. El CSV de la app se reconoce por su columna `precio_nuevo_ref`
    y conserva los nombres tal cual. Lo que dice que está dañado (`DANADO` en `coincide.js`) lo conserva en el nombre, y en eBay no cuenta para el precio.
  - Lo que no cabe en los 10 ms de una llamada del plan gratuito corre en el Durable Object `Trabajos` (`worker/trabajos.js`): importar y, cada noche
    (cron `0 9 * * *`, 3 a.m. en México), el respaldo en R2 (`worker/respaldo.js`, carpeta `respaldos/`; se recupera con `scripts/recuperar.mjs`) y
    el precio medio de lo que no se ha vendido (tabla `precios_medios`). La cuenta permite 5 tareas programadas; Revende usa 2.
  - En la app, los artículos se leen y se guardan con `datos/articulos.tsx`; `datos/sincronia.ts` tiene la copia para verlos sin señal.
  - Guardar sin señal (`datos/cola.ts`): registros, cambios y fotos se forman, se ven de inmediato y se mandan solos, en orden. Mientras tanto el id es
    negativo: usar `idReal`/`useIdReal`. Las fotos siempre van por `guardarFotos`. Todo envío lleva clave; lo que el servidor rechaza se marca y
    detiene solo lo de ese artículo. Un 401, 429 o 5xx no es rechazo: se queda esperando.
  - Una foto sin señal se busca en lo guardado solo por lo que se lee en ella (`guardadoSegunLectura` en `datos/recientes.ts`). Reconocer por
    apariencia en el celular se midió y se descartó porque confunde modelos (Fase 5 en el plan): no volver a proponerlo sin algo mejor.
  - Tus ventas de un modelo salen del celular (`resumenDeVentas` en `datos/ventas.ts`), al instante; `/api/referencias` debe contestar lo mismo.
- Muse (Revende 3, Fases 6 y 7): `worker/conector.js` (permiso OAuth con `@cloudflare/workers-oauth-provider`; conexiones en `OAUTH_KV`, que es el
  mismo almacén que `CACHE`) y `worker/muse.js` (las herramientas). Pablo lo conecta desde `/muse` en la app con un código de 8 cifras.
  - Sin herramientas para borrar. Muse guarda solo el enlace del anuncio, que ya está publicado, el precio de Marketplace y listas de ventas por
    revisar. Vendido, apartado, otro modelo u otro precio los propone (`worker/avisos.js`) y Pablo contesta. Todo cambio se apunta con origen `muse`.
  - El precio de Marketplace va aparte y nunca alimenta la calculadora. Las fotos le llegan con direcciones firmadas que duran 2 h (`fotos.js`).
  - Publicar: precio aprobado, fotos y texto van por el menú de compartir (`movil/modules/compartir`, código nativo propio).
- Avisos (Fase 8): `worker/avisos.js` los prepara cada noche (días publicado y cambio del precio medio, con los límites de Ajustes). En la app,
  `datos/avisos.ts`, y como notificación `datos/tarea-avisos.ts`, que se declara en `movil/index.ts` antes que las pantallas.
- Tarjetas deportivas: `/api/deportivas` (`worker/deportivas.js`): POST identifica con la IA de `reconocer.js` y GET da lo que piden en
  eBay, siempre con el código del dispositivo. En eBay, con envío a México, una consulta en inglés casi no da resultados porque la
  traduce: el año entre paréntesis (`(2018,2018-19)`) lo evita, y `Accept-Language: en-US` deja los títulos en inglés. Las
  buscadas se guardan en el celular (`movil/src/datos/deportivas.ts`).
- Cartas Pokémon: `worker/guia-pokemon.js` arma una vez al día (cron 20:45 UTC, Durable Object `GUIA`, guardada en KV) la guía de
  precios de TCGplayer con TCGCSV; la app la baja con `/api/cartas/guia` y busca en el celular, sin conexión
  (`movil/src/datos/guia-pokemon.ts` y `pokemon.ts`). `/api/cartas/foto` lee la carta con la IA y `/api/cartas` (TCGdex) es el respaldo.
  TCGCSV se consulta solo desde el Worker, máximo una vez al día, con pausas y un User-Agent genérico (sin datos de Pablo ni del
  proyecto). En pruebas, usar una copia local con `--var TCGCSV_URL:<dirección>`.
- Cámara en vivo (Revende 3, Fase 3): `movil/src/app/en-vivo.tsx`, `datos/toma.ts` y `movil/src/vivo/` (seguimiento y lector, corren en el
  hilo de la cámara). Una foto por toma a `/api/reconocer`, nunca video ni SerpApi. Usa `react-native-vision-camera` 5: solo existe desde el APK 6,
  y las actualizaciones nuevas ya no llegan al APK 5.
  - La cámara en vivo y la de siempre (expo-camera) no pueden estar abiertas a la vez: al cambiar de modo se cierra una, se espera y se abre la otra.
  - A la cámara no se le manda nada (linterna, enfoque) hasta que se ve la imagen, y nunca se usa `torchMode`: Android lo rechaza con un error
    mientras enciende. Un error no la cierra si la imagen llega; qué hacer si no abre lo decide `vivo/vigia.ts`, y el motivo se apunta con
    `POST /api/estado` (pantalla de estado), porque en la computadora no se puede probar la cámara de verdad.
  - Los lectores de Google (ML Kit: códigos, etiquetas y quitar el fondo) no arrancan en el APK 6; en el 7 los conserva la regla de
    `plugins/con-mlkit.js`, porque al reducir el APK se perdían sin avisar. Nada debe depender de que funcionen:
    `leerEtiqueta` regresa null si el lector falló (vacío es que no leyó nada), y la falla se apunta con `avisarDelCelular` (`datos/api.ts`).
    Sin ese lector tampoco se sabe si una foto trae una contraseña: hay que decirlo, no mandarla como si nada.
  - Se abre con hasta tres intentos: 1 cuadros grandes, 2 chicos, 3 sin leerlos (sin recuadros). Un error nativo puede cerrar la app sin dejar
    rastro: `vivo/cierre.ts` apunta con cuál estaba abierta, y si se cerró sola, la siguiente vez empieza con el que sigue.
  - La foto de una toma sale de un cuadro nítido (`sacar` en `vivo/mandos.ts`) y, si no hay, de la cámara: ese respaldo no se quita. La de una
    etiqueta siempre es de la cámara. `NITIDO` y `PASABLE` se midieron con la IA y fotos reales: no cambiarlos sin volver a medir.
  - Para ganar tiempo se puede adelantar todo menos mandar la foto: antes hay que saber si se ve una contraseña.
  - En `motor.ts` y `lector.ts` cada función `'worklet'` va escrita después de las que usa; si no, falla solo en el celular.
  - `react-native-vision-camera-resizer` no sirve: pide Android más nuevo que el mínimo de la app.
  - Busca una cosa a la vez (`tipo` en `datos/toma.ts`): aparatos, Pokémon o deportivas, con `?varias=1` en `/api/cartas/foto` y `/api/deportivas`.
    Las reglas de las tarjetas están en `datos/tarjetas-vivo.ts`, y el valor de cualquier objeto sale de `valorDe`. En Pokémon solo hay precio si
    coinciden nombre, número y total (`exactas`). En deportivas la IA inventa el año y el número en el frente, y la calificación por atrás:
    `leerVarias` (`worker/deportivas.js`) los quita. No aflojar esas reglas para que salgan más precios.
  - Las correcciones de Pablo se aplican con `conCorreccion` y se guardan con `recordarModelo` (`datos/busqueda.ts`); el resultado sigue aproximado.
- Para probar la app en local sin el código real: `npx wrangler dev --var REVENDE_DISPOSITIVO:<prueba>`.
  La búsqueda de precios en local sí gasta SerpApi real.

## Stack

- App: ver "Revende 2.0". Los íconos se importan de `@/components/iconos` y los tipos de letra uno por uno, para no inflar el paquete.
- Servidor: Cloudflare Workers, `main: worker/index.js` (`wrangler.jsonc`). JavaScript sin compilar; la única librería es la del permiso de Muse.
- Deploy automático: Cloudflare Workers Builds en cada push a `main` (build: `npm run build`, que no hace nada pero debe existir).
- Entorno del usuario: Windows con Git Bash.

## Comandos

```bash
npx wrangler dev                 # Worker en local
npx wrangler deploy --dry-run    # validar config sin publicar
```

Secretos locales en `.dev.vars` (está en .gitignore). Nunca subirlo.

## Secretos (Cloudflare → Worker → Settings → Variables and Secrets, tipo Secret)

| Nombre | Uso | Estado |
| --- | --- | --- |
| `REVENDE_CLAVE` | Ya no se usa | Configurado, se puede borrar |
| `GEMINI_API_KEY` | Gemini: identificar por foto (gratis) | Configurado |
| `SERPAPI_KEY` | Google Shopping y Google Lens vía SerpApi | Configurado |
| `REVENDE_DISPOSITIVO` | Código para emparejar la app nativa | Configurado |
| `ML_CLIENT_ID`, `ML_CLIENT_SECRET` | Catálogo de Mercado Libre (app propia de Pablo) | Configurado |
| `EBAY_CLIENT_ID`, `EBAY_CLIENT_SECRET` | eBay Browse API, keyset Production (cuenta de Pablo) | Configurado |

## Decisiones tomadas (y por qué)

- **Precio nuevo:** SerpApi, motor Google Shopping, México (`gl=mx`, `hl=es`). Datos reales y
  estructurados. Plan gratuito: 250 búsquedas al mes (la cuenta reporta 250 por hora como límite). Más exacto que pedirle precios
  a un LLM.
- **Identificar por foto:** SerpApi, motor Google Lens (`country=mx`). Necesita la imagen en una
  URL pública: el Worker la guarda unos minutos en un Durable Object (`FotoTemporal`) y la sirve
  en una ruta temporal (`/api/img/:id.jpg`).
- **Gemini con búsqueda:** pausado. Requiere $5 USD de prepago. Opción futura, no principal.
- **API de Mercado Libre:** solo el catálogo de productos (probado el 2026-10-19 con la app propia
  de Pablo y token `client_credentials`): nombre oficial, marca, modelo, año de lanzamiento y a veces
  precios de nuevo. La búsqueda de publicaciones (`/sites/MLM/search`) responde 403 incluso con token
  de app o de usuario, así que no sirve para precios de usados. Claves: `ML_CLIENT_ID` y
  `ML_CLIENT_SECRET` (en `.dev.vars` en local). Detalle en `docs/PLAN-v2.md`.
- **eBay:** precio medio de usados, como referencia (Browse API, gratis, no gasta SerpApi): usados que piden
  en eBay con envío a México, en pesos convertidos por eBay. Son precios de publicaciones activas, no
  ventas; se muestran aparte y nunca alimentan la calculadora. Nada de publicar en eBay.
- **Facebook Marketplace:** el servidor y la app no entran ni automatizan nada (viola términos). Los precios los anota Pablo o los manda Muse, su
  asistente, por el conector.
- **Datos del usuario (historial de ventas, capturas de usado):** en Cloudflare D1 desde el inicio
  (binding `DB`, migraciones de Wrangler en `migrations/`). Es el dato más valioso de la app; lo
  del celular es una copia. Acceso solo vía Worker, con el código del dispositivo.
- **Catálogo de productos:** cada operación se liga a un producto de un catálogo (categoría, marca,
  modelo, variante, código de barras) elegido con autocompletado, para agrupar ventas del mismo
  artículo aunque se escriba distinto.
- **Plataforma única:** todo en Cloudflare (Workers, KV, D1). No agregar Vercel ni Supabase.

## Reglas

- Ninguna llave en el frontend ni en el repo. Toda llamada a servicios externos pasa por el Worker.
- Pantalla de Ajustes mínima en la app nativa (decisión de Pablo, 2026-12-28; antes no había):
  solo porcentajes por estado, días de caché, regla de precio, avisos y captura automática.
- Acceso: todas las rutas `/api` piden el código del dispositivo (`verificarAcceso` en `worker/util.js`). Solo hay dos direcciones sin él, imposibles de
  adivinar y que duran poco: `/api/img/:id.jpg` (la descarga Google Lens) y las fotos firmadas para Muse. El conector pide su propio permiso.
- Cuidar la cuota de SerpApi: cachear resultados en KV por consulta normalizada (24 h) y no
  repetir búsquedas automáticas. Nunca disparar búsquedas al escribir; solo al confirmar. Tomar
  una foto cuenta como confirmación: identifica y busca precios sola (2 búsquedas por foto, pedido
  de Pablo); elegir otra opción del nombre vuelve a buscar.
- Nunca mostrar un precio sin su fuente (tienda + link). Nunca inventar ni estimar precios de
  mercado. Única excepción: la estimación por factor de categoría de la Fase 3 (a partir de las
  ventas de Pablo), siempre etiquetada con su origen.
- Pablo vende en persona o por Marketplace: no hay comisiones; no volver a agregarlas (ni en la
  calculadora ni en el historial). El historial sí guarda el canal donde se vendió (en persona,
  Marketplace, otro) solo para comparar.
- Resultados sin ocultar (decisión de Pablo, 2026-10-16): mostrar todos los resultados de Google
  Shopping de todas las tiendas, separados en nuevos y usados/reacondicionados. Lo que parece
  accesorio, paquete o precio fuera de lo normal se muestra marcado en gris, al final, y no cuenta
  para el rango (mediana, mín, máx). Nunca quitar resultados de la lista.
- Registrar una compra o venta debe tomar menos de 30 segundos: autocompletar producto, valores
  por defecto, y obligatorio solo producto, precio y fecha.
- Móvil primero: botones grandes, una mano, legible al sol, modo claro y oscuro.
- Mantener el lenguaje visual actual (etiqueta amarilla, tipografías, variables de color).
- Cambios pequeños y probados con `npx wrangler dev` antes de hacer commit. Preguntar antes de
  hacer `git push`, porque cada push publica a producción.
- Textos de la interfaz en español de México, sin tecnicismos.
- Nunca dos archivos cuyo nombre solo cambie en mayúsculas (`Checklist.js` y `checklist.js`):
  en Windows son el mismo archivo y uno borra al otro; Cloudflare compila en Linux, donde son distintos.
- Que la app no se sienta saturada (Pablo, 2027-01-01): una sola forma de hacer cada cosa, lo principal a la vista y el detalle al tocar. Antes de
  agregar un botón o un texto, ver si ya se dice en la misma pantalla. Lo que ya se sabe sale al instante y lo demás va llegando.
