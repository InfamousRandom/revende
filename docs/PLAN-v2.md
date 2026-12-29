# Plan de Revende 2.0 (app nativa)

Revende 2.0 es una actualización de Revende: app nativa de Android con más funciones y una interfaz
nueva inspirada en SellRaze (ver `docs/analisis-sellraze.md`). Sigue siendo personal (solo Pablo),
en español de México y con precios en MXN. Marca cada tarea con [x] al terminarla. Las tareas
marcadas **(Pablo)** las hace el usuario; Claude Code no las puede hacer.

La app web actual (Next.js, `docs/PLAN.md`) sigue en producción hasta que la versión web de 2.0 la
reemplace (Fase V9).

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
| Cartas | Solo Pokémon. |
| Inventario | Estados: En inventario, Publicado, Vendido, Descartado. |
| Fuera | Marketplace propio, Racks, Chat, publicar en marketplaces (incluido eBay), retiro automático, peso y medidas, IA de moda. |
| Ocultas | Autenticidad e Insight con IA: se construyen, pero no aparecen hasta activar un interruptor en el código. |

Reglas de `CLAUDE.md` que siguen vigentes: nunca un precio sin su fuente, no inventar precios,
sin comisiones, cuidar la cuota de SerpApi (cache 24 h, nada de búsquedas al escribir), registrar
en menos de 30 segundos, móvil primero, textos sin tecnicismos y preguntar antes de cada `git push`.
Al empezar la Fase V1 hay que actualizar `CLAUDE.md` (stack nativo, acceso por código).

## Navegación propuesta

Barra inferior de 5: **Inventario** (inicio), **Buscar**, **＋** (cámara), **Historial**, **Estadísticas**.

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
- [x] Código de barras desde la misma cámara (`GET /api/codigo`: Mercado Libre o UPCitemdb, gratis).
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

- [ ] Esperar a que la app nativa esté estable (acordado con Pablo).
- [ ] Exportar Expo web a `out/` desde el `npm run build` de la raíz para reemplazar la web de Next.js,
      y retirar la verificación por mismo origen.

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
- [ ] Corrección tras la primera prueba de Pablo (2026-12-28): la app mandaba a la IA solo la
      primera foto. Ahora manda todas las del artículo (hasta 5) en una sola consulta (`?tamanos=`). Medido con 10 mouse
      Logitech de anuncios de eBay: nombre principal correcto en 3 de 10 con una foto y en 8 de 10 con todas.
      La etiqueta solo verifica si la marca del catálogo coincide ("M110" también es una bomba de aceite).
- [ ] Segunda corrección (2026-12-29). A Pablo le salió "Logitech Cordless Mouse", que es una
      descripción, y con eso las referencias mezclaban cualquier mouse ($2,194 típico):
      - Una descripción ya no cuenta como modelo. Se usa el número de la etiqueta (M/N) y se busca en los títulos de eBay con
        qué nombres se vende (M-U0026 → B100, M100, M90). Sin modelo o con solo la familia no se buscan precios.
      - `worker/coincide.js`: Google, eBay y Mercado Libre solo cuentan anuncios cuyo título dice el modelo; otro modelo, otra
        versión, refacciones, lotes y libros se marcan y quedan detrás de un botón. Usados y eBay: mínimo 3 para dar precio típico.
      - Segundo Gemini gratis (`gemini-3.5-flash-lite`) si el primero falla o tarda más de 5 s; Gemma queda al final.
