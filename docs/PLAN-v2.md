# Plan de Revende 2.0 (app nativa)

Revende 2.0 es una actualización de Revende: app nativa de Android con más funciones y una interfaz
nueva inspirada en SellRaze (ver `docs/analisis-sellraze.md`). Sigue siendo personal (solo Pablo),
en español de México y con precios en MXN. Marca cada tarea con [x] al terminarla. Las tareas
marcadas **(Pablo)** las hace el usuario; Claude Code no las puede hacer.

La app web anterior (Next.js, `docs/PLAN.md`) se retiró del código el 2027-01-01; está en el historial de Git (hasta `a33bc1a`).

## Decisiones tomadas (2026-10-19)

| Tema | Decisión |
| --- | --- |
| Plataforma | React Native con Expo. Solo Android, instalada con un APK (sin Play Store). |
| Web | El mismo código genera la web después (Expo web). Se programa sin romperla desde el inicio. |
| Nombre | Revende. No comercial por ahora. |
| Repo y backend | Mismo repo y mismo Worker de Cloudflare (D1, KV, Durable Object). Se conserva el historial. |
| Acceso | Emparejar el celular una vez con un código; el Worker solo responde a quien lo traiga. |
| Estilo | Como SellRaze: fondo azul marino oscuro, azul eléctrico para la acción principal, verde para dinero, etiqueta amarilla-lima para destacar. Modo claro y oscuro. Logo, nombre y tonos propios. |
| SerpApi | Plan gratis (250 búsquedas al mes). Se mide el uso y luego se decide. Si no alcanza: Starter ($25/mes) o SearchApi ($40/mes, confirmar que incluya Lens). |
| Búsqueda | Por foto y por texto (nombre y/o modelo). Las dos terminan en el mismo resultado. |
| Identificar | De lo más barato a lo más caro: código de barras → etiqueta leída en el teléfono → Google Lens → IA con visión (respaldo). Texto va directo al catálogo. |
| Mercado Libre | Probado el 2026-10-19 con una app propia. Sí: catálogo de productos con token de app (nombre oficial, marca, modelo, color, año de lanzamiento y a veces precios de nuevo). No: la búsqueda de publicaciones (`/sites/MLM/search`) responde 403 incluso con permiso de usuario, así que no da precios de usados. |
| Precio de usado | Tu historial de ventas, capturas manuales de Marketplace, usados de Google Shopping y precios de Lens. Es el número que decide la compra; el precio nuevo es el techo. |
| Año de lanzamiento | Del catálogo de Mercado Libre (`RELEASE_YEAR`); si no viene, Wikidata. Se muestra discreto junto a la marca. |
| Calculadora | Precio máximo = precio de venta − ganancia buscada. Sin gastos. |
| Cartas | Pokémon y, desde el 2026-12-30, tarjetas deportivas (pedido de Pablo). |
| Inventario | Estados: En inventario, Publicado, Vendido, Descartado. |
| Fuera | Marketplace propio, Racks, Chat, publicar en marketplaces (incluido eBay), retiro automático, peso y medidas, IA de moda. |
| Ocultas | Autenticidad e Insight con IA: se construyen, pero no aparecen hasta activar un interruptor en el código. |

Reglas de `CLAUDE.md` que siguen vigentes: nunca un precio sin su fuente, no inventar precios,
sin comisiones, cuidar la cuota de SerpApi (cache 24 h, nada de búsquedas al escribir), registrar
en menos de 30 segundos, móvil primero, textos sin tecnicismos y preguntar antes de cada `git push`.
Al empezar la Fase V1 hay que actualizar `CLAUDE.md` (stack nativo, acceso por código).

## Navegación propuesta

Barra inferior de 5: **Inventario** (inicio), **Buscar**, **＋** (cámara), **Ventas** (antes Historial), **Estadísticas**.

Flujo del ＋: Cámara (Identificar / Código / Lote / Cartas) → Procesando → Resultado (sugerencia,
precios con fuente, precio máximo de compra) → "Lo compré" (precio, fecha, condición en una sola
pantalla) → Guardado en inventario.

## Fase V1: base de la app

- [x] Proyecto Expo en `movil/` (Expo SDK 58, TypeScript, Expo Router), compatible con web.
- [x] Sistema de diseño (`movil/src/constants/theme.ts`): colores claro y oscuro con contraste
      revisado, Plus Jakarta Sans, espacios en múltiplos de 4/8, botones en píldora, íconos Lucide.
- [x] Barra inferior con las 5 secciones y pantallas vacías con su mensaje e invitación.
- [x] Pantallas con datos de ejemplo (solo en desarrollo, con aviso visible): inventario, ficha,
      historial, estadísticas, búsqueda por texto y escaneo simulado.
- [x] Logo e ícono propios de Revende (ícono, ícono adaptable de Android, splash y favicon).
- [x] Worker: emparejamiento por código.
  - [x] **(Pablo)** Guardar el código en Cloudflare como Secret `REVENDE_DISPOSITIVO`.
  - [x] Las rutas aceptan el código en el encabezado `x-revende-dispositivo` o, mientras exista la
        web actual, el mismo origen (`verificarAcceso` en `worker/util.js`). `GET /api/emparejar`.
  - [x] Bloqueo de 15 minutos tras 5 códigos incorrectos seguidos desde la misma IP.
  - [x] La app pide el código la primera vez y lo guarda cifrado (`expo-secure-store`).
  - [x] Worker publicado (2026-10-19).
  - [x] Si el Worker responde 401 en uso normal, volver a la pantalla de emparejar.
- [x] Generar el APK (versión 4 del 2026-10-20, con actualizaciones sin recompilar).
  - [x] **(Pablo)** Crear cuenta gratis en expo.dev (compila el APK en la nube).
  - [x] Perfil de compilación `apk` en `movil/eas.json`.
  - [x] **(Pablo)** Primer APK compilado e instalado (2026-10-19); emparejó con su código.
        Para otro: desde `movil/`, `npx eas-cli@latest build -p android --profile apk`.

Terminado cuando: el APK se instala, se empareja con el código y muestra las 5 secciones en claro y oscuro.

## Fase V2: inventario e historial

- [x] Migración `0002`: estado Descartado (`fecha_descartado`) y tabla `fotos` (solo agrega).
- [x] Worker: columna `situacion` (4 estados; la web sigue con `estado`), `marca`, `portada_id` y
      `fotos` en cada operación; rutas de fotos en `worker/fotos.js` (subir, ver, portada, borrar);
      al borrar una operación se borran sus fotos de R2. CSV incluye `fecha_descartado`.
- [x] Fotos en Cloudflare R2.
  - [x] Bucket R2 `revende-fotos` creado (2026-10-19) y binding `FOTOS_ARTICULOS` en `wrangler.jsonc`.
- [x] Inventario con pestañas En inventario / Publicado / Vendido / Descartado, en cuadrícula de 2
      columnas (foto, nombre, precio de compra), con datos reales de D1 y "jalar para actualizar".
- [x] Ficha del artículo: fotos (agregar con cámara o galería, portada, borrar) y datos en la misma
      pantalla. Pendiente: reordenar fotos arrastrando.
- [x] Marcar como publicado, vendido o descartado en uno o dos toques; deshacer y borrar en el menú.
- [x] Registrar compra (`movil/src/app/registrar.tsx`): autocompletado con tu catálogo, precio,
      hoy/ayer/otra fecha y condición; desde el + ("Registrar sin foto"), el botón + del inventario y
      "Lo compré" del resultado.
- [x] Historial y estadísticas con datos reales. El respaldo CSV sigue en la web.
- [x] Si el Worker rechaza el código guardado (401), la app vuelve a pedir emparejar.
- [x] Se publica junto con las fases V3 a V8 en un solo push y un solo APK (pedido de Pablo).

Terminado cuando: registrar una compra con foto toma menos de 30 segundos y el historial anterior aparece completo.

## Fase V3: cámara, identificación y precios

- [x] Cámara a pantalla completa con `expo-camera` (en lugar de vision-camera): disparador grande,
      galería, voltear, esquinas guía, cuadrícula y modos IDENTIFICAR / CÓDIGO / LOTE / CARTAS.
- [x] Leer el texto de la etiqueta en el teléfono (`expo-text-extractor`, ML Kit; no en la web).
- [x] Código de barras desde la misma cámara (`GET /api/codigo`: Mercado Libre, UPCitemdb o eBay, gratis).
- [x] Orden para identificar una foto: etiqueta con modelo reconocido por el catálogo → Lens.
      Pendiente: IA con visión como respaldo (depende de Gemini).
- [x] Búsqueda por texto (nombre y/o modelo) en Buscar y "¿No es? Corrige el nombre" en el resultado.
- [x] Catálogo de Mercado Libre en el Worker (`worker/catalogo.js`):
  - [x] **(Pablo)** Crear la app en developers.mercadolibre.com.mx (hecho el 2026-10-19).
  - [x] **(Pablo)** Guardar `ML_CLIENT_ID` y `ML_CLIENT_SECRET` en Cloudflare como Secrets
        (en local ya están en `.dev.vars`). Sin ellos la app funciona, pero sin catálogo ni año.
  - [x] Token de app con `client_credentials` (6 h), guardado en KV y renovado solo.
  - [x] `GET /api/catalogo?q=` → nombre oficial, marca, modelo, color, año e imagen, en cache 24 h;
        ordenado por palabras que coinciden y con `completo` cuando trae todas.
  - [x] Precios de nuevo del catálogo cuando hay publicaciones, con link a Mercado Libre.
  - [x] Filtrar accesorios (fundas, cargadores, lectores, etc.).
- [x] Año de lanzamiento: catálogo de Mercado Libre. Pendiente: Wikidata cuando no viene.
- [x] Pantalla de procesando con avance por pasos (según foto, código o texto).
- [x] Resultado: sugerencia con origen, marca y año discreto, alternativas, precios nuevos y usados
      con tienda y link, tus ventas, Mercado Libre, Lens, calculadora sin gastos y "Lo compré"
      (la foto del escaneo se guarda como portada).
- [x] Capturas manuales de precio de usado en la app nativa (ver Fase V8b).

## Fase V4: editor de fotos

- [x] Recortar (cuadrado o vertical), girar, deshacer y rehacer; borrar o descartar.
- [x] Quitar el fondo en el teléfono (`@six33/react-native-bg-removal`, ML Kit; solo Android).
- [x] Elegir portada (desde la ficha). Pendiente: reordenar fotos arrastrando.

## Fase V5: escaneo masivo de lotes

- [x] Modo LOTE en la cámara (fotos y códigos), pantalla `lote` con búsqueda uno por uno y botón
      para parar, valor de reventa del lote con su fuente y veredicto contra lo que piden.
- [x] Avisa cuántas búsquedas puede gastar y cuántas quedan en el mes antes de empezar.

## Fase V6: cartas Pokémon

- [x] Modo CARTAS en la cámara: lee nombre y número de la carta en el teléfono.
- [x] `GET /api/cartas` (Pokémon TCG API): precio de mercado de TCGplayer en USD por variante.
- [x] Pesos con tipo de cambio del día (BCE vía Frankfurter), siempre con fecha y fuente.
- [x] La Pokémon TCG API dejó de servir (2026-12-30: 502 en 5 de 5 consultas, y sus precios eran del 15 de octubre). Se
      cambió por TCGCSV y TCGdex: ver "Tarjetas: precios y sin conexión" al final.

## Fase V7: estadísticas

- [x] Ganancia del mes, invertido ahora, días para vender y ganancia por categoría (mejor a peor).
- [x] Pantallas vacías con explicación cuando todavía no hay datos.

## Fase V8: funciones ocultas (IA)

- [x] Interruptor `FUNCIONES` en `movil/src/constants/funciones.ts`, apagado.
- [x] "¿Es original?" (`POST /api/autenticidad`) e Insight (`POST /api/insight`, con fuentes).
- [ ] Activarlas cuando haya saldo en Gemini (hoy responde 402).

## Fase V8b: decidir y vender mejor (2026-10-20)

Sale de la comparación con otras apps de reventa (Flippd, Underpriced, Pocket Pricer, CollX). En el
orden que eligió Pablo:

- [x] Veredicto "Cómpralo / Regatea / No lo compres" en el resultado, con lo que piden
      (`datos/decision.ts`). El precio que piden pasa como precio de compra al registrar.
- [x] Precios que viste publicados (Marketplace, Mercado Libre, otro) anotados en el resultado:
      `POST /api/capturas`. Cuentan para la calculadora después de tus ventas y antes de Google.
      "Tus ventas" ya no mezcla las capturas.
- [x] Crear anuncio desde la ficha: título y descripción editables y compartir el texto (las fotos se
      agregan aparte; compartir imágenes necesitaría `expo-sharing`).
- [x] Historial de precios: cada búsqueda nueva de Google Shopping guarda su mediana del día en D1
      (`precios_vistos`, migración 0003) y el resultado muestra si subió o bajó.
- [x] Valor del inventario hoy (`GET /api/valor-inventario`): precio publicado o última mediana de
      usados buscada; sin dato no se estima. En Inicio y en la ficha.
- [x] Inventario estancado: más del doble de tus días típicos de venta (o 30 días). Aviso en Inicio
      y en la ficha.
- [x] Lote comprado: "Compré el lote" registra cada artículo con su parte de lo pagado (según lo que
      vale cada uno; si falta algún precio, en partes iguales).

## Antes del APK 4 (2026-10-20)

- [x] EAS Update (`expo-updates`, canal `apk`, `runtimeVersion` por fingerprint) y aviso "Versión
      nueva lista" en la app. Publicar: `npm run actualizar` desde `movil/`.
- [x] Anuncio con foto: comparte la portada (`expo-sharing`) y copia el texto (`expo-clipboard`).
- [x] Buscar por voz (`expo-speech-recognition`, es-MX) en los campos de búsqueda. Solo llena el
      texto; la búsqueda se confirma con la lupa. Necesita el permiso de micrófono.
- [x] Mercado Libre: la memoria del catálogo era anterior al campo `completo` (por eso no salían
      marca, año ni precios); ahora se busca dentro de la categoría que adivina ML
      (`domain_discovery`), con lo que "iPhone 13" ya no trae fundas ni "PS5" juegos. La categoría se
      sugiere al registrar. Los precios del catálogo casi nunca vienen (ML responde "No winners").
- [x] Miniaturas en los resultados de Google Shopping y búsquedas restantes de SerpApi en Inicio.
- [x] Gastos del mes (`gastos`, migración 0004, `/api/gastos`) en Estadísticas, con ganancia después
      de gastos. No se incluyen todavía en el respaldo CSV.
- [x] Reordenar fotos: mantener presionada y arrastrar (`/api/operaciones/:id/fotos/orden`).
- [x] Búsquedas sin señal: se guardan en el celular (`datos/pendientes.ts`, fotos copiadas) y se
      hacen solas al volver el internet (`expo-network`), con 30 s entre reintentos; el resultado
      queda en la pestaña Buscar.

## Fase V9: versión web

Ya no se hace: la web vieja se retiró sin reemplazo (ver "Retirar la web vieja" en Revende 3). Expo web queda solo para probar en la computadora.

## Pendiente externo

- [x] eBay (2026-10-20): `/api/ebay` (`worker/ebay.js`, Browse API con token de app). Usados de
      precio fijo con envío a México; eBay convierte a pesos y traduce títulos. Accesorios y precios
      raros marcados (no cuentan para el rango). En el resultado, sección "Referencia internacional"
      aparte, sin contar para la calculadora. Requiere la exención de borrado de cuentas (ya aprobada).
- [x] Claves `EBAY_CLIENT_ID` y `EBAY_CLIENT_SECRET` en Cloudflare (2026-10-20).

## Pendientes por decidir

- [ ] Uso real de SerpApi después de un mes: ¿alcanza el plan gratis?

## Revende 3: cámara en vivo, identificación verificada y Muse (pedido del 2026-12-28)

Pedido completo de Pablo: cámara en vivo con varios objetos, estados "aproximado" y "verificado",
código único por artículo (R-0042), sincronía con Muse (agente de Meta) por compartir y luego por
conector MCP, precio medio de usados, Ajustes mínimos, cron nocturno y reporte mensual. Revende
identifica; Muse solo publica con lo que Revende le da.

### Decisiones (2026-12-28)

| Tema | Decisión |
| --- | --- |
| Plataforma | Sigue la app nativa (APK). La cámara en vivo necesita APK nuevo (vision-camera). |
| Veredicto | Se quita "Cómpralo / Regatea / No lo compres" (resultado y lote). La calculadora de precio máximo se queda. |
| SerpApi | Google Shopping y Lens se quedan como fuente aparte, no como precio medio. |
| Estados | Por publicar, publicado, apartado, vendido. Descartado se queda solo para Pablo (no lo ve Muse). |
| Condición | Se queda la escala actual (sellado, como nuevo, usado bueno, con detalles), sin "para piezas"; se agrega trae cargador / trae caja. |
| Fuente del precio | Cada precio dice de dónde salió y trae un botón "Ver anuncio" que abre la página solo si Pablo lo toca. |
| Ajustes | Sí, pantalla mínima (ver CLAUDE.md). |
| Web vieja | Se retira: todas las rutas exigen el código del dispositivo. Excepción: `/api/img/:id.jpg` de Lens (id aleatorio, dura minutos). |
| IA | Proveedor intercambiable: Gemini Flash-Lite en capa gratuita (proyecto sin facturación) y Workers AI con visión de respaldo. Sin búsqueda de Google. |

### Fase 0: validación (resultados del 2026-12-28)

- [x] Gemini: la llave actual responde 402 "prepayment credits are depleted" (proyecto con prepago).
      En `.dev.vars` está vacía. El código usa `gemini-3-flash-preview` con `google_search` y no
      hay ruta para identificar fotos. Llave nueva de Pablo
      en `.dev.vars` (2026-12-28): responde bien, sin el 402.
- [x] eBay Browse API: funciona con token de app, sin aprobación extra. Usados por palabra y por
      GTIN (UPC 12 y EAN 13 responden). Convierte a MXN con su tipo de cambio (USD 19.86 vs 19.96 de
      Frankfurter). Trae vendedores de EE. UU., Japón, Europa, etc. y basura (cajas vacías): hay que
      filtrar. Exención de borrado de cuentas ya aprobada y es veraz (no se guardan datos de usuarios).
- [x] Mercado Libre: `/products/search` sí; `/products/{id}/items` ahora responde 403
      "At least one policy returned UNAUTHORIZED" (también con `condition=used`). **No da usados.**
      Se queda solo para nombre oficial, marca y año.
- [x] Workers AI responde (10,000 neuronas gratis al día). Prueba preliminar con 5 fotos de eBay, un
      aparato principal por foto (no sustituye las 20 fotos de Pablo):
  - Gemma 4 (`@cf/google/gemma-4-26b-a4b-it`) con `chat_template_kwargs: {enable_thinking: false}`:
    1.5 a 6 s, 4 a 11 neuronas por foto, recuadros precisos. Modelo exacto 1 de 5 (la cámara, con el
    modelo impreso); en las otras 4 dio un nombre general, sin errores. Con razonamiento tarda de 7
    a 40 s y falló 2 (Switch Lite, Xbox original).
  - Llama 4 Scout (`@cf/meta/llama-4-scout-17b-16e-instruct`): 1 a 5 s, 25 a 43 neuronas, recuadros
    malos. Modelo exacto 2 de 5 y un error con confianza 0.9 (Series S como Series X).
  - La confianza que reporta la IA no sirve para dar por bueno un modelo: siempre "aproximado".
- [ ] **(Pablo)** Confirmar que la cuenta de Cloudflare está en plan Free (en Paid cobra el excedente).
- [x] Gemini Flash-Lite, misma prueba preliminar de 5 fotos (JSON directo, sin búsqueda, 1.5 a 9 s, unos
      1,300 tokens por foto, recuadros precisos): `gemini-3.1-flash-lite` 4 de 5 modelos exactos;
      `gemini-3.5-flash-lite` 3 de 5. Fallas, todas con confianza 0.95: JBL Flip 7 como Flip 6 (los dos)
      y Sony XM4 como XM3 (3.5). `gemini-2.5-flash-lite` ya no acepta cuentas nuevas. El 3.5 a veces
      anida el recuadro (`[[...]]`): usar `responseSchema` y validar en el Worker.
- [ ] **(Pablo)** Ver en AI Studio los límites diarios reales del proyecto (la API no los informa).
- [x] 18 fotos reales de Pablo pasadas por Gemini 3.1 y 3.5 Flash-Lite y Gemma 4 (2026-12-28; carpeta
      `fotos-prueba/`, fuera de Git). Pablo confirmó el modelo de 13 (1 a 10, 13, 14 y 15); 11, 12, 16,
      17 y 18 quedan sin calificar.

  | 13 fotos confirmadas | Correcto o entre candidatos | Familia bien, versión no | Equivocado |
  | --- | --- | --- | --- |
  | `gemini-3.1-flash-lite` | 9 | 1 | 3 |
  | `gemini-3.5-flash-lite` | 8 | 3 | 2 |
  | Gemma 4 | 4 | 4 | 5 |

  - Modelos confirmados: 1 Crosley Cruiser, 2 Blue Yeti, 3 Dell D6000, 4 Google Home, 5 Apple Keyboard
    A1243, 6 Netgear R8000, 7 R7000 o R7000P, 8 Orbi serie RBK750, 9 Bose SoundLink Color II, 10 Dyson V10,
    13 Echo Spot 1.ª gen, 14 Astro A40 TR + MixAmp Pro TR, 15 Dell HD22Q.
  - Los dos Gemini confundieron 10 (V11) y 15 (WD15); el 3.1 además 3 (WD19).
  - Elección: `gemini-3.1-flash-lite` principal y Gemma 4 de respaldo. La diferencia entre los dos Gemini
    es mínima con esta muestra; el modelo debe poder cambiarse en un solo lugar.
  - La IA rara vez distingue la versión exacta (routers, bocinas, docks): da familia y candidatos, y a
    veces el modelo correcto no viene entre ellos. La app necesita "Ninguno de estos" y leer etiqueta.
  - En la capa gratuita hay límite por minuto (429 al pasar ~17 fotos en un minuto) y 503 ocasionales:
    reintentar una vez y luego pasar a Gemma.
  - Las fotos pueden traer datos sensibles (la etiqueta del router con la clave WiFi): avisar.
- [x] Comparar Gemini y Workers AI con fotos de Pablo (13 calificadas de 18; el pedido era de 20).
- [ ] Muse: **(Pablo)** probar compartir fotos y texto desde Android y si deja crear un conector
      con URL. Su soporte de MCP no está en la documentación de Meta (solo fuentes de terceros).
- [ ] **(Pablo)** CSV de ejemplo exportado de Muse.

### Fase 1: identificar una foto, aproximado o verificado (en producción desde el 2026-12-28)

- [x] `POST /api/reconocer` (`worker/reconocer.js`): Gemini 3.1 Flash-Lite, y Gemma 4 si Gemini falla o llega a su
      límite. Los proveedores se cambian en `PROVEEDORES`. Memoria por foto (7 días), contador diario en D1
      (`uso_ia`) y tope de 9,000 neuronas al día, para que Workers AI nunca cobre. Exige el código del dispositivo.
- [x] Orden en la app: código de barras, etiqueta (se lee en el celular), IA y, solo si la IA no pudo, Google Lens.
- [x] Verificado (`operaciones.verificado_por`): código, etiqueta o confirmado por Pablo. Lo aproximado no se
      puede registrar, ni en lote, ni sirve para anotar precios vistos. Lo ya registrado quedó como confirmado.
- [x] "Ninguno de estos", "Leer la etiqueta" y elegir otro aparato de la misma foto. Corregir recalcula precios
      y se ofrece primero la próxima vez (`correcciones`).
- [x] Una foto con una contraseña a la vista (WiFi) no se manda a ningún servicio.
- [x] Se quitó el veredicto (resultado, lote y registro); la calculadora solo hace cuentas.
- [x] Probado en local con las fotos de Pablo. Con `temperature: 0` las respuestas son estables; el acierto varía
      algo entre configuraciones (la 7 salió R7000 en una prueba y R6400 en otra).
- [ ] **(Pablo)** Probar en el celular lo que no se puede probar en la computadora: cámara, lectura de etiqueta y
      de código de barras, y el aviso de contraseña.
- [x] Publicada: Worker y migración 0005, y actualización del canal `apk` (misma versión nativa, sin APK nuevo).
- [x] Corrección tras la primera prueba de Pablo (publicada el 2026-12-28): la app mandaba a la IA solo la
      primera foto. Ahora manda todas las del artículo (hasta 5) en una sola consulta (`?tamanos=`). Medido con 10 mouse
      Logitech de anuncios de eBay: nombre principal correcto en 3 de 10 con una foto y en 8 de 10 con todas.
      La etiqueta solo verifica si la marca del catálogo coincide ("M110" también es una bomba de aceite).
- [x] Segunda corrección (publicada el 2026-12-29). A Pablo le salió "Logitech Cordless Mouse", que es una
      descripción, y con eso las referencias mezclaban cualquier mouse ($2,194 típico):
      - Una descripción ya no cuenta como modelo. Se usa el número de la etiqueta (M/N) y se busca en los títulos de eBay con
        qué nombres se vende (M-U0026 → B100, M100, M90). Sin modelo o con solo la familia no se buscan precios.
      - `worker/coincide.js`: Google, eBay y Mercado Libre solo cuentan anuncios cuyo título dice el modelo; otro modelo, otra
        versión, refacciones, lotes y libros se marcan y quedan detrás de un botón. Usados y eBay: mínimo 3 para dar precio típico.
      - Segundo Gemini gratis (`gemini-3.5-flash-lite`) si el primero falla o tarda más de 5 s; Gemma queda al final.

### Tarjetas: precios y sin conexión (pedido del 2026-12-30)

Pablo pidió ver el precio de tarjetas deportivas y Pokémon, también sin conexión, y eligió empezar por las deportivas.

**Deportivas (publicadas el 2026-12-30; en la app, desde el APK 6)**

- [x] `POST /api/deportivas`: la IA gratuita lee frente y reverso (jugador, año, colección, número, calificación).
      `GET /api/deportivas`: anuncios de eBay, 1 h en memoria. Código en `worker/deportivas.js`.
- [x] App: modo DEPORTIVAS en la cámara y botón en Buscar (`movil/src/app/deportivas.tsx`). También se pueden escribir los datos.
- [x] El precio es lo que **piden** en eBay, no ventas: no hay fuente gratuita de ventas. Se separa por versión (color o
      acabado) y calificación, con mínimo 3 anuncios. Lo que es de otra tarjeta se marca y no cuenta.
- [x] Sin reverso y sin calificación no se buscan precios: con solo el frente, el año o el número fallaron en cerca de la mitad.
- [x] Sin conexión: cada tarjeta buscada se guarda en el celular (hasta 200) con la fecha del precio. Una nunca buscada no
      tiene precio sin internet.
- [x] Medido con 16 tarjetas de anuncios de eBay, frente y reverso: jugador y número bien en las 16 y colección en unas 15. En la
      repetición final 15 dieron resultado y 1 dio error por saturación. La versión falla seguido: la elige Pablo de una lista.
- [x] Con Gemini caído responde Gemma: bien de una en una (7 a 11 s); con varias a la vez algunas no alcanzan a responder.
- [ ] **(Pablo)** Probar en el celular: cámara con tarjetas reales, y ver una guardada en modo avión.

**Pokémon (publicado el 2026-12-30; en la app, desde el APK 6)**

- [x] Guía con todas las cartas en inglés (28,256; 27,843 con precio) y el precio de mercado de TCGplayer del día. El Worker la arma
      una vez al día con TCGCSV (gratis, sin llave) y la guarda en KV: `worker/guia-pokemon.js`, `GET /api/cartas/guia`. Por la red
      pesa unos 0.6 MB. Si nadie abre la pantalla en 14 días, deja de actualizarse sola.
- [x] Sin conexión: la app guarda la guía (`movil/src/datos/guia-pokemon.ts`), la actualiza al abrir la pantalla si tiene más de un
      día y siempre dice de qué fecha es. Las imágenes de las cartas sí necesitan internet.
- [x] Foto: primero lee el celular, sin internet; si no queda claro y hay señal, la lee la IA gratuita (`POST /api/cartas/foto`).
      Medido con 42 imágenes de cartas (no fotos de celular), y con el lector de Windows en lugar del lector del celular: el lector
      solo dejó clara la carta en 15, sin equivocarse; con la IA, la carta correcta salió en la lista en 40 de 42.
- [x] Mientras no hay guía en el celular, `/api/cartas` busca en TCGdex (gratis, sin llave).
- [x] Aviso "No te fíes" cuando lo más barato en venta cuesta más de 1.5 veces el precio de mercado: son ventas viejas o muy pocas
      (Charizard 1a edición: mercado 500 USD, en venta desde 100,000). Pasa en 1,131 de 41,811 precios.
- [x] Límites: solo cartas en inglés y sin calificar. El precio cambia una vez al día, no es en tiempo real.
- [ ] **(Pablo)** Probar en el celular: cámara con cartas reales, y buscar una en modo avión.
- [x] Primera guía armada en producción el 2026-12-30: 28,256 cartas en cerca de 1 minuto.

**En vivo** (precio encima mientras se mueve la cámara): Fase 3, desde el APK 6.

### Fase 2: precio medio de usados, estado del artículo, códigos y pantalla de estado (2026-12-30)

Publicado el 2026-12-30 junto con las tarjetas y la Fase 3; en la app, desde el APK 6. Sin probar en un celular.

- [x] **Precio medio de usados** (`worker/ebay.js`, `movil/src/components/precio-medio.tsx`): mediana de hasta 100 anuncios de eBay con
      envío a México. No cuentan otro modelo, accesorios, refacciones, lotes, "para piezas" ni precios de menos de 0.35 o más de 2 veces la
      mediana. Con menos de 3 dice "Sin datos". Muestra rango, cuántos anuncios, hace cuánto se consultó y el tipo de cambio de eBay.
      Siempre dice que es lo que piden, no ventas, y que no incluye el envío. No entra a la calculadora.
- [x] **6 horas y no 7 días para los anuncios.** La licencia de la API de eBay no deja mostrar anuncios de más de 6 h sin avisar qué tan
      viejos son. Se renuevan cada 6 h (es gratis) y los "días de caché" de Pablo (7 por defecto, de 1 a 30) son para el precio medio: el
      último guardado se usa, con aviso, solo si eBay no contesta. La licencia tampoco deja mezclarlos con otras fuentes ni entrenar IA.
- [x] **Estado del artículo**: sellado, como nuevo, usado o con detalles, y si trae cargador o caja. Los porcentajes los pone Pablo en
      Ajustes, se suman y vienen en 0. Se elige al ver el precio, pasa al registro y se cambia en la ficha ("Cambiar el estado").
      Sin marcar cargador o caja queda "no se sabe", no "no trae".
- [x] **Ajustes** (`/ajustes`, engrane en Inventario): porcentajes y días. Se guardan solos en D1, con copia en el celular; sin señal
      quedan pendientes. La captura automática llegó con la Fase 3; la regla de precio y los avisos llegan con su fase.
- [x] **Código de barras sin IA**: Mercado Libre y luego UPCitemdb dan el nombre; `busqueda` es la forma corta con la que sí hay precios
      ("JBL Flip 6") y queda como nombre del artículo. En eBay se busca primero por código (solo UPC) y, si hay menos de 5, por nombre:
      casi ningún vendedor pone el código (0 a 7 usados en casi todos los probados).
- [x] **Pantalla de estado** (`/estado`): qué fuente, IA o tarea falló, cuándo y por qué; búsquedas de Google que quedan y cuándo se
      renuevan; uso de la IA de respaldo. Inventario avisa si algo falló en las últimas 24 h o si se acaban las búsquedas.
- [x] "Ver anuncio" visible en cada precio de eBay y de Google. Las sugerencias "¿No es?" solo traen los mismos números de modelo.
- [x] Pruebas: 12 artículos con listas reales de eBay, 12 códigos reales (los 12 con nombre), eBay caído, servidor apagado y llaves malas.
      Una búsqueda real de Google. Revisión en vista previa web, claro y oscuro.
- [ ] **(Pablo)** Poner sus porcentajes en Ajustes y probar en el celular.
- [x] **Respaldo para códigos de barras** (autorizado y publicado el 2026-12-30; no necesita APK nuevo). UPCitemdb da 100 consultas al día por
      dirección IP y el Worker comparte la suya con otros: falló 1 de 7 veces. Ahora se reintenta una vez y, si no contesta o no lo conoce,
      se busca el código en eBay (`articuloDeCodigo` en `worker/ebay.js`, gratis) y el nombre sale de lo que coinciden los títulos y las
      fichas de varios vendedores (`worker/nombre-comun.js`). Si no coinciden, o falta un dato que cambia el artículo (generación,
      capacidad, "Pro", "Plus"), no contesta: un código da el artículo por verificado. Se guarda 6 h, por la licencia de eBay.
  - Quedarse sin esas consultas ya no sale como falla (2026-12-31): la pantalla de estado lo dice aparte, 24 h como máximo.
- [x] Pruebas del respaldo: 320 códigos reales de eBay. En los últimos 52 artículos, que no se usaron para ajustarlo, 34 tenían código: dio
      18 nombres (16 completos y 2 incompletos, ya corregidos: un juguete y una cámara sin decir el lente) y no contestó 16. 17 pruebas con las fuentes caídas o rechazando.
- [x] **Códigos de barras con el nombre equivocado** (corregido el 2026-12-30; solo servidor, no necesita APK nuevo). Existía desde la Fase 2:
      Elden Ring quedaba como "Standard PlayStation 5" y el precio era el de la consola; además, de 149 códigos que conoce Mercado Libre, en 5
      dice otro artículo (Archer AX12 por AX21, Tab M10 Plus por M10 HD), y UPCitemdb da "PS5 Digital" por el de disco.
  - Ahora cada código se pregunta a la vez en Mercado Libre y en eBay (`anunciosDeCodigo`); UPCitemdb, solo si ninguno de los dos alcanza.
  - Si varios vendedores coinciden, ese es el nombre (`worker/nombre-comun.js`). Si no alcanzan, vale el del catálogo solo cuando concuerda con
    los anuncios que haya (`worker/nombre-catalogo.js`), con lo que ellos agregan: generación, "Pro", capacidad, piezas del paquete.
  - Si se contradicen, no se guarda nada: contesta 409 con lo que dice el catálogo y cómo lo venden en eBay, y pide el nombre o una foto.
  - De los videojuegos se toma el título y la consola que el catálogo dice aparte: "Elden Ring PlayStation 5".
  - Lo que sale de anuncios se guarda 6 h; sin anuncios, 30 días; si eBay no contestó, 1 h.
- [x] El precio medio también mejora: "Series X|S" ya cuenta como "Series X" en los controles, los de otra marca (PowerA, Razer) o de gama alta
      (Elite, Edge) no cuentan como el oficial, un control no es su consola y los AirPods 4 con cancelación de ruido no son los normales.
- [x] Pruebas: 389 códigos reales ya vistos y 65 de artículos que no se usaron para ajustarlo: 54 con nombre, 5 en duda y 6 que nadie conoce;
      ninguno con el nombre de otro artículo. De 1,257 parejas con el catálogo cambiado a propósito, 1 quedó mal. Fuentes caídas o rechazando.
- Límite: de algunos aparatos casi no hay usados en eBay (NETGEAR R7000P: ninguno); ahí saldrá "Sin datos". El precio "Vendí / Medio" encima de la
  cámara es de la Fase 3 y "Precio Marketplace (Muse)", de la 7.

### Fase 3: cámara en vivo con varios objetos (2026-12-30)

Publicada el 2026-12-30: servidor en producción y app en el APK 6. Probada en la vista previa web con una cámara simulada; en el celular
de Pablo abre con recuadros desde el 2026-12-31. Lleva piezas nativas nuevas (`react-native-vision-camera` 5), así que
las actualizaciones nuevas ya no llegan al APK 5.

- [x] **Pantalla en vivo** (`/en-vivo`, modo "En vivo" de la cámara): recuadro y nombre de cada aparato, "Vendí $X" arriba a la izquierda
      (última venta de ese modelo) y "Medio $Y" arriba a la derecha con rango y número de anuncios. Al tocar un objeto: detalle, fuentes,
      corregir modelo, leer la etiqueta, registrar la compra. Con poco espacio los letreros van cortos ("$557 prov.").
- [x] **Una foto por toma, no video.** La IA dice qué hay y dónde (`datos/toma.ts`); el celular sigue los objetos (`vivo/motor.ts`) y al
      volver a una toma ya vista no manda otra foto. El precio sale de eBay: aquí nunca se usa SerpApi.
- [x] **Captura automática** cuando la imagen está quieta y nítida; se apaga en la pantalla o en Ajustes. Se detiene sola sin señal, sin
      cuota, tras 2 fotos sin aparatos o tras 15 seguidas.
- [x] **Código de barras y etiqueta en el celular** (`vivo/lector.ts`, `verificarConEtiqueta`): dejan el modelo verificado. El artículo se
      llama como dice la etiqueta y el nombre del catálogo queda como detalle. Una foto con una contraseña a la vista no se manda.
- [x] **Total del lote**: suma de los precios medios de lo que se ve, y dice cuántos tienen precio y si es provisional.
- [x] **Correcciones**: si la IA repite un nombre que Pablo ya corrigió, se usa el corregido (sigue "aproximado") en vivo, foto y lote.
- [x] **Versiones sin mezclar** en precios y ventas (`worker/coincide.js`; la app compara igual en `datos/ventas.ts`): otra generación,
      otra capacidad u otra variante ("SoundLink Color" y "Color II", "Echo Dot" y "Echo Dot 3ª generación") se marca y no cuenta. Las
      versiones que más se anuncian se ofrecen para elegir. Las consolas se buscan en su categoría de eBay y los juegos no cuentan: el
      medio de la Nintendo Switch pasó de $995 a $2,786 y el de la PlayStation 4 de $1,094 a $2,867. Las correas tampoco cuentan.
- [x] Permiso de cámara negado para siempre: el botón abre los ajustes del celular.
- [x] Si la cámara no abre o deja de dar imagen, `vivo/vigia.ts` decide: la abre hasta 3 veces, la última sin leer cuadros (sin recuadros ni
      captura automática, pero con el botón de foto), y si no se puede la pantalla dice por qué ("Detalle: …"). El motivo y el modelo del
      celular quedan en la pantalla de estado (`POST /api/estado`, fuente `camara-en-vivo`): es lo primero que hay que ver si falla.
- [x] **No abría en el celular** (2026-12-31; confirmado por Pablo: ya abre). No era cosa de permisos: al preparar la
      cámara se mandaba apagar la linterna, y Android lo rechaza si la cámara todavía no enciende ("Camera is not active"). La app tomaba
      ese error como grave, y cerraba y abría la cámara hasta rendirse. Ahora la linterna se manda hasta que se ve la imagen, y un error ya
      no cierra la cámara si la imagen llega.
  - Se reprodujo con una cámara de Android simulada que corre el código real de la biblioteca: con 0.9 s para encender, antes nunca abría.
  - Pruebas con esa cámara: rápida, lenta (hasta 5 s), ocupada por otra app, sin imagen, sin cuadros, que se congela, que falla al
    prepararse, linterna, foto, salir a otra app o a otro modo y volver.
- [x] **Abría sin recuadros y tardaba** (2026-12-31; confirmado por Pablo: ya salen). El lector de códigos de barras, que es de Google (ML Kit),
      truena al crearse en su celular y tumbaba todo lo que lee la imagen: la app lo intentaba dos veces y a la tercera abría en modo
      sencillo. Ahora va aparte: si falla, hay recuadros y captura automática, solo sin códigos. Y si algo se cae al dibujarse, se pasa de
      una vez al siguiente intento.
  - Causa: Expo 58 reduce el APK y al hacerlo se pierden piezas que ML Kit arma por nombre. Es una falla conocida (expo/expo#52274).
  - Por lo mismo, en el APK 6 no funcionan el modo Código, los códigos en fotos, la lectura de etiquetas ni quitar el fondo, y **tampoco se
    revisa si una foto trae una contraseña a la vista**. La app lo dice: la cámara en vivo se detiene una vez antes de mandar la primera
    foto, y la búsqueda normal lo avisa en el resultado. Los dos lectores salen en la pantalla de estado.
  - Si leer la imagen llegara a cerrar la app (ahí no hay error que atrapar), queda una marca y la siguiente vez abre sin recuadros y dice
    por qué en la pantalla de estado (`vivo/cierre.ts`).
  - Publicado el 2026-12-31 en el servidor y como actualización para el APK 6.
- [x] **APK 7** (2026-12-31, 57.6 MB; tardó 17 minutos): `plugins/con-mlkit.js` conserva las piezas de los lectores de Google (la misma regla que publicó Expo) y
      `plugins/con-arm64.js` lo compila solo para celulares de 64 bits, como el de Pablo. Las actualizaciones nuevas ya no llegan al APK 6.
      En su celular ya funcionan el lector de códigos y el de etiquetas (visto en la pantalla de estado).
- [ ] **Tardaba en detectar** (publicado el 2026-12-31 en el servidor y como actualización para el APK 7; falta que Pablo lo pruebe). De
      dejar quieto el celular a ver los nombres pasaban unos 5 s, y con el pulso normal la segunda foto casi nunca salía sola.
  - Basta dejarlo quieto 0.35 s para la primera foto y 0.5 s para las siguientes (antes 0.65 y 1.2). Con pulso normal simulado, la primera
    sale a los 0.33 s (antes 0.87) y la siguiente a los 0.5 (antes, en 11 de 12 veces no salía). Ir paseando la cámara no toma fotos de más.
  - La foto es uno de los cuadros que ya se están viendo (1440×1920), el primero nítido, sin esperar a que la cámara tome otra. Si en medio
    segundo ninguno sale nítido, o el celular no puede, se toma la foto de siempre. La de una etiqueta siempre es la completa.
  - Qué tan nítido se midió con la IA y fotos reales desenfocadas a propósito: hasta el límite elegido contesta lo mismo que con la perfecta.
  - En el celular, leer la etiqueta y preparar la copia van a la vez, y el lector se despierta al abrir la cámara. Lo que no se adelanta es
    mandar la foto: nada sale del celular antes de saber si se ve una contraseña.
  - En el servidor, el permiso, la base y la foto van a la vez, y lo que no hace falta para contestar termina después. Con demoras
    simuladas, lo que le agrega a la IA bajó de 291 a 60 ms, y a eBay de 197 a 58 ms.
  - Si un celular no puede con cuadros grandes, se abre con chicos, y se recuerda hasta la siguiente actualización.
  - La pantalla de estado dice cuánto tardó la última foto y en qué parte (migración 0008).
  - Estimado: de 4.5 a 5 s baja a 2.3 a 3 s. Lo que queda es casi todo de la IA (1 a 2 s).
  - Pruebas: unos 30 casos con la cámara simulada (fallas de los cuadros, sin señal, contraseña, borrosa, moviéndose, salir a media foto) y el
    servidor de verdad en local con 3 fotos.
- Pruebas: 4 aparatos con la IA real en una foto; 8 con IA simulada (recuadros a 5 px o menos); 360x640 y 375x812; claro y oscuro.
- [x] Revisión antes del APK: Lote con correcciones, paquete de Android exportado, `npm run build` y `wrangler deploy --dry-run` bien.
      Avisos de seguridad de npm: 30, los mismos que antes de la cámara; en la app solo entra `semver` y no recibe texto de afuera.
      El proyecto de Android se arma con todas las piezas, sin permisos nuevos y con el mismo Android mínimo. La cámara nueva sube
      CameraX de 1.6.0 a 1.7.0-rc02 también para `expo-camera`: sus 126 llamadas existen en esa versión. Falta compilarlo en la nube.
- [x] `react-native-worklets` pasó de 0.13.0 a 0.13.3 (la que pide Expo): la anterior podía cerrar la app al abrir la cámara por segunda vez.
- [ ] Aparte, después de probar el APK: actualizar Expo (quedan 24 paquetes con versión menor atrasada según `expo install --check`).
- [x] Pablo autorizó publicar el servidor y compilar el APK (2026-12-30).
- [x] APK 6 compilado (2026-12-30, 160 MB; la compilación tardó 37 minutos).
- [x] **(Pablo)** Probar en el celular que salgan los recuadros (2026-12-31).
- [ ] **(Pablo)** Con el APK 7: quitar el fondo, y que una foto con una contraseña a la vista no se mande.
- Límites: el detector de MediaPipe solo conoce 80 clases y casi ninguna es de estos aparatos, y el de ML Kit sigue 5 objetos como máximo
  y no dice qué son; por eso identifica la IA y el celular solo sigue. Si la cámara se mueve mucho o hay poca textura, los recuadros se
  pierden. Un aparato cambiado por otro muy parecido puede no notarse. Identificar tarda lo que tarda la IA (lo instantáneo, para lo que
  Pablo ya vendió, es la Fase 5).

#### Cartas Pokémon y tarjetas deportivas en vivo (2026-12-31)

- [x] **Selector "Aparatos, Pokémon, Deportivas"** en la cámara. Cada tipo conserva su lista; al cambiar, lo que se ve se mira otra vez.
- [x] **Servidor**: `?varias=1` en `/api/cartas/foto` y `/api/deportivas` lee hasta 12 tarjetas por foto, cada una con su recuadro, en una consulta.
- [x] **Pokémon**: el precio sale de la guía del celular solo si coinciden nombre, número y total. Si hay varias impresiones pregunta cuál; si no
      hay ninguna pide acercarse. Lo que la IA no alcanza a leer lo intenta el lector del celular con el recorte. Sin señal lee una carta a la vez.
- [x] **Deportivas**: hay precio al ver el reverso, o el frente de una funda con su etiqueta. El frente suelto solo da jugador y color, y pide
      voltearla; los dos lados se juntan. Si solo se vio por atrás, dice que el precio es "si es la normal".
- [x] Al tocarla: confirmar, elegir versión, corregir y registrar la compra. Un precio dudoso se marca y no se suma al total.
- [x] Medido con 27 fotos simuladas: Pokémon, número correcto en 49 a 51 de 54 cartas y ninguna tomada por otra; reversos, 23 de 26. De 1.5 a 3 s.
- [x] No cambia nada nativo, pero sale con lo demás en el APK 8.
- [ ] **(Pablo)** Probar con cartas y tarjetas reales, sobre todo con brillo y fundas.

### Fase 4: inventario, Mis ventas, regla de precio, actualización nocturna y respaldo (2026-12-30)

Hecha y probada en la computadora el 2026-12-30; en producción desde el 2026-12-31. **Falta probarla en un celular.** No necesita APK
nuevo: llega al APK 6 como actualización (al APK 5 ya no). Primero se publicó el servidor (la migración `0007_inventario.sql` solo agrega) y
después la app.

- [x] **Estados**: por publicar, publicado, apartado y vendido, y "Descartado" solo para Pablo (Muse no lo verá). Solo entra al inventario lo
      verificado. La lista se filtra por estado y busca por nombre, modelo o código; dice lo que costó, lo que vale hoy y de dónde sale.
- [x] **Código único** (R-0042): se ve en la ficha, va al final de la descripción del anuncio y en el respaldo. Es el `id` de la operación.
- [x] **Historial de cambios** de cada artículo: qué cambió, cuándo y quién (Pablo o Muse). Tabla `cambios`.
- [x] **Precio publicado y precio real por separado.** El real lo confirma Pablo: el publicado nunca se toma como el real.
- [x] **Corregir datos**: nombre, modelo, marca y categoría de un artículo ya guardado.
- [x] **Mis ventas** (pestaña "Ventas", en lugar de "Historial"): lo vendido por mes con ganancia y días que tardó, y las compras. Al marcar
      vendido pasa solo. Captura manual con 1 a 3 fotos; si es uno de los que tiene, pregunta y marca ese como vendido.
- [x] **Importar una lista** (`/importar`, `worker/lista.js`): archivo CSV o tabla pegada, de Excel, de Muse o el respaldo de la app. Primero
      enseña qué haría con cada renglón y solo guarda lo que quedó claro. Pregunta si se parece a algo guardado, si puede ser algo del
      inventario, si el código no concuerda con el nombre o si no dice en cuánto se vendió. Repetir la lista no duplica.
- [x] **Copia en el celular** (`movil/src/datos/sincronia.ts`): el inventario y las ventas se ven sin señal; solo se baja lo que cambió. Cada
      artículo dice a qué hora se sincronizó. Guardar sin señal (en cola) es de la Fase 5.
- [x] **Envíos repetidos**: cada registro nuevo lleva una clave única (`clave_unica`); si el celular lo manda dos veces, queda uno.
- [x] **Regla de precio**: al publicar, el precio sale del precio medio de usados, la regla de Pablo (−5 % de fábrica, en Ajustes) y el estado del
      artículo, y dice de dónde sale. Pablo lo aprueba o lo cambia. Sin precio medio no propone nada.
- [x] **Cada noche, a las 3 a.m.** (`worker/trabajos.js`, Durable Object `Trabajos`): actualiza el precio medio de lo que no se ha vendido, con eBay
      (gratis; máximo 400 nombres por noche de 5,000 consultas al día). No usa las búsquedas de Google.
- [x] **Respaldo automático**, también cada noche y sin costo (`worker/respaldo.js`): copia de toda la base en R2, aparte de D1. Se quedan los
      últimos 30 días y el primero de cada mes. `scripts/recuperar.mjs` la convierte en SQL que solo agrega lo que falta. Desde la app se puede
      compartir o guardar la lista en CSV, y ese CSV se puede volver a importar sin que cambie ningún nombre.
- [x] La pantalla de estado dice si falló el respaldo o la actualización de la noche, y cuándo, aunque simplemente no hayan corrido.
- [x] **Dos nombres son el mismo artículo solo si son la misma cosa** (`cosasDe` en `worker/coincide.js`, igual en `movil/src/datos/ventas.ts`).
      Antes "PS4" y "Control PS4", "iPhone 13" y "Cargador iPhone 13", o "Nintendo Switch" y un juego de Switch se tomaban por el mismo, y la
      venta de uno salía como referencia del otro. La PlayStation 5, la Xbox One S y la Series X digitales ya son otra versión (se ofrecen para
      elegir), y los controles sueltos ya no cuentan en el precio de su consola.
- [x] **Lo dañado no se confunde con lo bueno** (`DANADO` en `worker/coincide.js`): al importar, "iPhone 11 negro, no prende" se guarda como "iPhone
      11 no prende" y no sirve de referencia del que sí funciona; y en eBay, un anuncio que dice en el título "para reparar", "defectuoso" o
      "pantalla rota" se marca y no cuenta, aunque el vendedor lo haya puesto como usado (eran 16 de 1,760; en iPad Air 2 cambiaban la mediana de $1,312
      a $935).
- [x] Pruebas: 428 automáticas. Con lo guardado de eBay, ninguno de 389 códigos de barras cambió de nombre, y de 4,154 anuncios cambiaron 49, todos
      controles, ediciones digitales o dañados. Servidor local de punta a punta, tarea nocturna y web anterior. La app
      ya instalada recibe lo mismo del servidor nuevo que del publicado (41 acciones comparadas). Vista previa en 360x740, claro y oscuro.
- [x] **(Pablo)** Autorizar que se publique (2026-12-31).
- [ ] **(Pablo)** Probar en el celular lo que no se puede en la computadora: el teclado al escribir, elegir un archivo, compartir la lista y
      guardarla en el celular. Poner la regla y los porcentajes en Ajustes.
- [ ] **(Pablo)** Traer una lista real de Muse (la pantalla de importar trae el texto para pedírsela).
- Límites: los artículos guardados antes con un nombre equivocado no se corrigen solos ("Corregir datos"). Máximo 2,000 renglones por lista. Muse
  todavía no cambia nada: eso llega en las Fases 6 y 7.

### Fases 5 a 8 y diseño (2027-01-01)

Pedido de Pablo: terminar todo lo que falta y probarlo al final; que la app no se sienta saturada, sea práctica, atractiva y rápida, sin cosas
repetidas. Hecho y probado en la computadora. Servidor en producción desde el 2027-01-01. La app necesita el APK 8, por las notificaciones y el
menú de compartir: las actualizaciones nuevas ya no llegan al 7. Armado el 2027-01-01 (versión 8, 56 MB). **Falta probarla en el celular.**

#### Diseño y rapidez

- [x] **Dos pestañas** (Inventario y Ventas) y un solo botón "Escanear". Un solo buscador para lo tuyo, lo ya buscado, Pokémon y deportivas
      (`app/buscar.tsx`). "Estadísticas" ahora es el reporte de cada mes, que se abre desde el mes en Ventas.
- [x] **Resultado en una pantalla**: la cuenta arriba y una fila por fuente; el detalle se abre al tocarla.
- [x] **Tus ventas salen al instante**, desde el celular (`resumenDeVentas` en `datos/ventas.ts`), sin esperar al servidor. Antes, si había otro
      producto parecido con código de barras, se elegía ese y decía "sin ventas tuyas"; también se corrigió en `/api/referencias`.
- [x] Paquete de la app de 6.08 a 4.7 MB: íconos y tipos de letra uno por uno.

#### Fase 5: sin señal

- [x] **Guardar sin señal** (`datos/cola.ts`): compras, ventas, cambios y fotos esperan en el celular y se mandan solos, en orden y una vez. Mientras
      tanto ya se ven. Lo que el servidor no acepta sale en el inventario para intentarlo otra vez o descartarlo.
- [x] Precios guardados y fotos en espera (ya estaba): lo buscado se abre sin señal con su fecha.
- [x] **Reconocer sin señal por lo que se lee**: si el código de barras o la etiqueta de la foto (marca y modelo) son de algo que ya se buscó, salen
      sus precios guardados con su fecha. El código lo da por verificado; con la etiqueta, Pablo confirma. Ante la duda, la foto se queda en espera.
- [x] **Reconocer por apariencia: medido y descartado** (2027-01-01, con permiso de Pablo para descargar el modelo). `mobilenet_v3_small` de MediaPipe con
      107 fotos de 37 artículos (92 de anuncios de eBay y 15 de Pablo). Con una foto guardada por artículo, el primero es el correcto entre 41 y 55 %
      de las veces; con un límite que casi no se equivoque (1 a 2 %), contesta bien solo de 10 a 18 %. Confunde los mouse Logitech y los routers con la
      misma carcasa. Las fotos de un mismo anuncio comparten fondo, así que en la vida real sería peor. No se agregó nada a la app.

#### Fases 6 y 7: Muse

- [x] **Publicar con Muse**: el precio aprobado, las fotos y el texto van por el menú de compartir de Android (módulo propio `modules/compartir`).
- [x] **Conector** (`worker/conector.js` y `worker/muse.js`): servidor MCP con permiso OAuth. Pablo da la dirección y un código de 8 cifras que dura
      minutos. Muse ve el inventario, guarda el enlace del anuncio, el precio de Marketplace y manda ventas viejas; lo demás (vendido, apartado,
      otro modelo, otro precio) solo lo propone. No puede borrar. Todo queda en el historial como "Muse".
- [x] **Precio de Marketplace** aparte, con cuántos anuncios y cuándo; no cuenta para la calculadora.
- [x] La app da el texto de la tarea diaria para Muse (una vez al día, hasta 5 modelos).
- [ ] **(Pablo)** Ver si Muse deja agregar un conector con dirección propia en México. Si no, queda compartir y pegar listas, que ya funciona.

#### Fase 8: avisos y reporte

- [x] **Avisos** (`worker/avisos.js`): lleva muchos días publicado o cambió su precio medio. Días y porcentaje en Ajustes (de fábrica, 21 y 15 %).
      Salen en el inventario y en la ficha y, si Pablo los prende, como notificación sin servicios de terceros (`datos/tarea-avisos.ts`).
- [x] **Reporte del mes**: ganancia sin gastos, comparación con el mes anterior, lo que se vendió más rápido y ganancia por categoría.
- [ ] **(Pablo)** En el celular: prender los avisos y ver que llegue uno. Android decide la hora exacta.

#### Retirar la web vieja

- [x] Todas las rutas piden el código del dispositivo; quedan sin él solo la foto de Google Lens y las fotos firmadas para Muse, que duran poco.
- [x] Se quitó la web (Next.js) y sus librerías. La dirección contesta que Revende es una app, y quita la copia que guardaba el navegador.

- [x] Pruebas: 561 automáticas, 57 del conector de punta a punta y las pantallas en claro y oscuro.
