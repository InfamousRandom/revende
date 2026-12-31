// Referencia internacional: publicaciones activas de USADOS en eBay que se envían a México.
// Con el contexto de comprador en México, eBay convierte el precio a pesos (y conserva el original
// en dólares) y traduce los títulos. Son precios que piden, no ventas cerradas. No gasta SerpApi.
// La licencia de eBay pide que lo que se muestra no tenga más de 6 horas y que, si es más viejo, se diga
// cuánto: los anuncios se guardan 6 horas y el precio medio aparte (tabla `precios_medios`), con su fecha.
// También da los anuncios de un código de barras, para saber qué artículo es (anunciosDeCodigo).
import { leerAjustes } from './ajustes.js';
import { anotar } from './anotar.js';
import { comparador, DANADO, esConsola, modelosEn, OTRA_VERSION, sinIncluidos, versionesDe } from './coincide.js';
import { leerVotantes, tipicos, votantesDe } from './nombre-comun.js';
import { json, normalizar, sinEsperar } from './util.js';

const API = 'https://api.ebay.com';
export const CACHE_SEGUNDOS = 6 * 60 * 60;
const DIA = 24 * 60 * 60 * 1000;
const VERSION = 'v10';
const ANUNCIOS = 100; // con 40 la mediana cambiaba demasiado de una búsqueda a otra
const PARA_PIEZAS = '7000'; // condición "para piezas o no funciona"; eBay la cuenta como usado
const CATEGORIA_LIBROS = '267';
const CATEGORIA_CONSOLAS = '139971'; // sin ella, "Nintendo Switch" trae más juegos que consolas
const MINIMO = 3; // con menos anuncios del modelo no se da un precio típico
const MINIMO_CODIGO = 5; // por código hay pocos; con menos de estos vale más buscar por nombre
// Títulos en español (traducidos por eBay) y en inglés. "Juego" o "control" no: muchas consolas los
// incluyen; los juegos sueltos baratos los marca la regla de precio muy bajo.
const ACCESORIOS = [
  'estuche', 'funda', 'carcasa', 'pantalla', 'lcd', 'repuesto', 'refaccion', 'cargador', 'cable', 'adaptador',
  'protector', 'mica', 'skin', 'cartucho', 'botones', 'bateria', 'antena', 'antenas',
  'case', 'cover', 'shell', 'screen', 'replacement', 'parts', 'charger', 'cartridge', 'antenna', 'antennas',
];
// Categorías de eBay de lo que se le pone a un aparato, en los idiomas en que las manda.
const CATEGORIA_ACCESORIO =
  /\b(parts?|repuestos?|refacciones|pieces|ersatzteile|czesci|ricambi|cases?|covers?|fundas?|estuches?|bolsos?|bags?|taschen|cables?|cables, adaptateurs|chargers?|cargador(es)?|chargeurs|adaptador(es)?|adapters?|ladegerate|netzteile|power suppl(y|ies)|alimentacion|alimentation|accesorios|accessor(y|ies)|zubehor\w*|manual(es|s)?|correas?|straps?|bandas?|bands?|armbander)\b/;

async function tokenEbay(env) {
  const guardado = await env.CACHE?.get('ebay-token');
  if (guardado) return guardado;
  const r = await fetch(`${API}/identity/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${btoa(`${env.EBAY_CLIENT_ID}:${env.EBAY_CLIENT_SECRET}`)}`,
    },
    body: new URLSearchParams({ grant_type: 'client_credentials', scope: 'https://api.ebay.com/oauth/api_scope' }),
  });
  const t = await r.json().catch(() => ({}));
  if (!t.access_token) throw new Error(`No aceptó la llave (${r.status})`);
  // Dura 2 h; se guarda un poco menos para no usarlo vencido.
  await env.CACHE?.put('ebay-token', t.access_token, { expirationTtl: Math.max(300, (t.expires_in || 7200) - 600) });
  return t.access_token;
}

export function mediana(numeros) {
  const orden = [...numeros].sort((a, b) => a - b);
  const mitad = Math.floor(orden.length / 2);
  return orden.length % 2 ? orden[mitad] : (orden[mitad - 1] + orden[mitad]) / 2;
}

const LLAVES = (env) => env.EBAY_CLIENT_ID && env.EBAY_CLIENT_SECRET;
export const FALTAN_LLAVES = { ok: false, error: 'Falta configurar EBAY_CLIENT_ID y EBAY_CLIENT_SECRET en Cloudflare' };

// Dónde está quien compra. En México eBay convierte a pesos y solo da lo que se envía aquí.
const MEXICO = 'country=MX,zip=06700';
const ESTADOS_UNIDOS = 'country=US,zip=10001';

/** Anuncios de eBay para un comprador en México; null si no contestó (queda apuntado en el estado). */
export const buscarEnEbay = (env, params, idioma = 'es-MX', donde = MEXICO, permiso = undefined) =>
  pedir(env, `item_summary/search?${new URLSearchParams(params)}`, idioma, donde, permiso);

async function pedir(env, ruta, idioma, donde, permiso = tokenEbay(env)) {
  try {
    const token = await permiso;
    const r = await fetch(`${API}/buy/browse/v1/${ruta}`, {
      signal: AbortSignal.timeout(15_000),
      headers: {
        Authorization: `Bearer ${token}`,
        'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US',
        'X-EBAY-C-ENDUSERCTX': `contextualLocation=${donde}`,
        'Accept-Language': idioma,
      },
    });
    if (r.status === 404) return null; // ese anuncio ya se quitó
    if (r.status === 429) throw new Error('Se acabaron las consultas de hoy');
    if (!r.ok) throw new Error(`Respondió con error (${r.status})`);
    const d = await r.json();
    anotar(env, 'ebay');
    return d;
  } catch (e) {
    anotar(env, 'ebay', e);
    return null;
  }
}

/** eBay solo busca por código los UPC (12 dígitos; un EAN que empieza con 0 es un UPC). */
export const upcDe = (codigo) => /^0?(\d{12})$/.exec(String(codigo ?? '').replace(/\D/g, ''))?.[1] ?? null;

/**
 * Los anuncios que traen ese código de barras, para saber qué artículo es: { votantes, leido, fichas }, sin votantes si nadie lo
 * vende; null si eBay no contestó. Con un comprador en Estados Unidos salen muchos más anuncios del mismo código.
 */
export async function anunciosDeCodigo(env, codigo) {
  if (!LLAVES(env)) return null;
  const buscar = (params) => buscarEnEbay(env, { ...params, limit: '50', filter: 'buyingOptions:{FIXED_PRICE|AUCTION}' }, 'en-US', ESTADOS_UNIDOS);
  const upc = upcDe(codigo);
  let d = upc ? await buscar({ gtin: upc }) : null;
  // Los que no son UPC solo se encuentran si el vendedor escribió el código en el anuncio.
  if (!upc || d?.total === 0) d = await buscar({ q: codigo });
  if (!d) return null;

  const votantes = votantesDe(
    (d.itemSummaries ?? []).map((i) => ({
      id: i.itemId,
      titulo: i.title ?? '',
      vendedor: i.seller?.username,
      categoria: i.categories?.[0]?.categoryName,
      nuevo: Number(i.conditionId) < 2000, // nuevo o de caja abierta
    })),
  );
  const leido = leerVotantes(votantes);
  const fichas = leido.alcanzan
    ? await Promise.all(tipicos(votantes, leido).map((a) => pedir(env, `item/${encodeURIComponent(a.id)}`, 'en-US', ESTADOS_UNIDOS)))
    : [];
  return {
    votantes,
    leido,
    fichas: fichas.filter(Boolean).map((f) => {
      const dato = (nombre) => f.localizedAspects?.find((a) => a.name === nombre)?.value ?? null;
      return { marca: f.brand ?? null, modelo: dato('Model'), juego: dato('Game Name'), plataforma: dato('Platform') };
    }),
  };
}

// GET /api/ebay?q=nombre o modelo&c=código de barras (opcional)
export async function ebay(env, url) {
  if (!LLAVES(env)) return json(FALTAN_LLAVES, 500);
  const q = (url.searchParams.get('q') || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (q.length < 2) return json({ ok: false, error: 'Escribe el artículo' }, 400);

  // Por código es exacto, pero casi ningún vendedor lo pone: si no alcanza para un precio medio, por nombre.
  const upc = upcDe(url.searchParams.get('c'));
  const porCodigo = upc ? await consultar(env, q, upc) : null;
  if (porCodigo?.cuentan >= MINIMO_CODIGO) return json(porCodigo);
  const respuesta = await consultar(env, q);
  if (respuesta) return json(respuesta);

  // eBay no contestó: sirve el precio medio guardado, si no es más viejo de lo que Pablo eligió.
  const medio = (await mediosGuardados(env, [q])).get(normalizar(q));
  if (medio) return json({ ok: true, consulta: q, ...medio, ofertas: [], guardado: true });
  return json({ ok: false, error: 'eBay no respondió. Intenta de nuevo.' }, 502);
}

/** Los precios medios guardados de esos nombres que no son más viejos de lo que Pablo eligió: nombre normalizado → medio con su fecha. */
export async function mediosGuardados(env, nombres) {
  if (!env.DB || !nombres.length) return new Map();
  const { dias_cache } = await leerAjustes(env);
  const { results } = await env.DB.prepare('SELECT consulta, fecha, datos FROM precios_medios WHERE fecha >= ? AND consulta IN (SELECT value FROM json_each(?))')
    .bind(new Date(Date.now() - dias_cache * DIA).toISOString(), JSON.stringify(nombres.map(normalizar)))
    .all();
  return new Map(results.map((r) => [r.consulta, { ...JSON.parse(r.datos), fecha: r.fecha }]));
}

const guardarMedio = (env, q, { fecha, ...datos }) =>
  env.DB?.prepare('INSERT INTO precios_medios (consulta, fecha, datos) VALUES (?, ?, ?) ON CONFLICT (consulta) DO UPDATE SET fecha = excluded.fecha, datos = excluded.datos')
    .bind(normalizar(q), fecha, JSON.stringify(datos))
    .run();

/** Para la tarea nocturna: pregunta el precio medio de un artículo y lo guarda. false si eBay no contestó. */
export async function actualizarMedio(env, q, codigo) {
  const upc = upcDe(codigo);
  const porCodigo = upc ? await preguntar(env, q, upc) : null;
  const r = porCodigo?.medio.cuentan >= MINIMO_CODIGO ? porCodigo : await preguntar(env, q);
  if (r?.medio.rango) await guardarMedio(env, q, r.medio);
  return Boolean(r);
}

/**
 * Con qué nombres se vende lo que trae ese número en la etiqueta ("M-U0026" → B100, M100): los modelos
 * que se repiten en los títulos de eBay, el más común primero. Vacío si no hay datos.
 */
export async function modelosDelNumero(env, marca, numero) {
  if (!LLAVES(env)) return [];
  const r = await consultar(env, `${marca ?? ''} ${numero}`.trim());
  const propios = modelosEn(numero);
  const veces = new Map();
  for (const o of r?.ofertas ?? []) {
    if (o.aviso && !o.aviso.startsWith('Precio')) continue;
    for (const m of modelosEn(o.titulo)) if (!propios.some((p) => m.includes(p) || p.includes(m))) veces.set(m, (veces.get(m) ?? 0) + 1);
  }
  return [...veces].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([m]) => m.toUpperCase());
}

/** Publicaciones de usados para esa búsqueda (o ese UPC), con memoria de 6 h; null si eBay no respondió. */
export async function consultar(env, q, upc = null) {
  const clave = `ebay:${VERSION}:${upc ? `upc${upc}:` : ''}${normalizar(q)}`;
  // El permiso de eBay se va leyendo a la vez, porque casi siempre hace falta. Si falla, se apunta al usarlo.
  const permiso = tokenEbay(env);
  permiso.catch(() => {});
  const guardado = await env.CACHE?.get(clave, 'json');
  if (guardado) return { ...guardado, cache: true };

  const r = await preguntar(env, q, upc, permiso);
  if (!r) return null;
  const respuesta = { ok: true, consulta: q, ...r.medio, porCodigo: Boolean(upc), ofertas: r.ofertas };
  if (r.ofertas.length) sinEsperar(env, () => env.CACHE?.put(clave, JSON.stringify(respuesta), { expirationTtl: CACHE_SEGUNDOS }));
  if (r.medio.rango) sinEsperar(env, () => guardarMedio(env, q, r.medio));
  return { ...respuesta, cache: false };
}

async function preguntar(env, q, upc = null, permiso = undefined) {
  const params = {
    ...(upc ? { gtin: upc } : { q }),
    ...(!upc && esConsola(q) ? { category_ids: CATEGORIA_CONSOLAS } : {}),
    limit: String(ANUNCIOS),
    filter: 'conditions:{USED},buyingOptions:{FIXED_PRICE}',
  };
  const d = await buscarEnEbay(env, params, 'es-MX', MEXICO, permiso);
  if (!d) return null;

  const { ofertas, rango, cuentan, versiones } = evaluar(d.itemSummaries || [], q);
  const conDolares = ofertas.find((o) => o.dolares > 0);
  const medio = {
    rango,
    cuentan,
    versiones,
    // Tipo de cambio que usó eBay (pesos ÷ dólares), para mostrarlo con la fuente.
    tipoCambio: conDolares ? Math.round((conDolares.precio / conDolares.dolares) * 100) / 100 : null,
    total: d.total ?? ofertas.length,
    fuente: 'eBay: publicaciones activas de usados con envío a México (precio que piden, convertido por eBay)',
    fecha: new Date().toISOString(),
  };
  return { medio, ofertas };
}

/** Ordena los anuncios, marca (no quita) los que no son el artículo o traen un precio raro y saca la mediana de los demás. */
export function evaluar(anuncios, q) {
  const comparar = comparador(q);
  const consulta = ` ${normalizar(q)} `;
  const buscaDanado = DANADO.test(q);
  const accesorios = ACCESORIOS.map((a) => ` ${a} `).filter((a) => !consulta.includes(a));
  const ofertas = [];
  for (const i of anuncios) {
    const p = i.price || {};
    const precio = Number(p.value);
    if (!(precio > 0) || p.currency !== 'MXN' || !i.itemWebUrl) continue;
    const titulo = String(i.title || '').trim();
    const categorias = i.categories || [];
    let aviso;
    if (i.conditionId === PARA_PIEZAS) aviso = 'Para piezas o no funciona';
    else if (!buscaDanado && DANADO.test(titulo)) aviso = 'Está dañado o es para piezas';
    else if (categorias.some((c) => c.categoryId === CATEGORIA_LIBROS)) aviso = 'Es un libro';
    else aviso = comparar(titulo) ?? undefined;
    if (!aviso) {
      const t = sinIncluidos(titulo);
      if (accesorios.some((a) => t.includes(a))) aviso = 'Parece accesorio o refacción';
    }
    ofertas.push({
      titulo,
      precio: Math.round(precio),
      dolares: p.convertedFromCurrency === 'USD' ? Number(p.convertedFromValue) : null,
      condicion: i.condition || 'Usado',
      pais: i.itemLocation?.country || null,
      link: i.itemWebUrl,
      imagen: i.image?.imageUrl?.replace(/^http:/, 'https:') || null,
      aviso,
      categoria: categorias[0],
    });
  }
  marcarRefacciones(ofertas);

  const normales = ofertas.filter((o) => !o.aviso);
  if (normales.length >= MINIMO) {
    const m = mediana(normales.map((o) => o.precio));
    for (const o of normales) {
      if (o.precio < m * 0.35) o.aviso = 'Precio muy bajo';
      else if (o.precio > m * 2) o.aviso = 'Precio muy alto';
    }
  }
  const precios = ofertas.filter((o) => !o.aviso).map((o) => o.precio);
  for (const o of ofertas) delete o.categoria;
  ofertas.sort((a, b) => Boolean(a.aviso) - Boolean(b.aviso) || a.precio - b.precio);
  return {
    ofertas,
    cuentan: precios.length,
    // "Echo Dot" se vende como 2ª, 3ª, 5ª generación…: se ofrecen para que Pablo diga cuál es.
    versiones: versionesDe(q, ofertas.filter((o) => o.aviso === OTRA_VERSION).map((o) => o.titulo)),
    rango: precios.length >= MINIMO ? { min: Math.min(...precios), mediana: Math.round(mediana(precios)), max: Math.max(...precios) } : null,
  };
}

// "Motor Dyson V10" dice el modelo, pero está en la categoría de refacciones. Solo se marca si también hay
// anuncios en otra categoría: si todos están ahí, lo que se busca es eso ("Cargador Anker 737").
function marcarRefacciones(ofertas) {
  const grupos = new Map();
  for (const o of ofertas) {
    if (o.aviso || !o.categoria) continue;
    const g = grupos.get(o.categoria.categoryId) ?? { ofertas: [], esAccesorio: false };
    g.ofertas.push(o);
    g.esAccesorio ||= CATEGORIA_ACCESORIO.test(normalizar(o.categoria.categoryName));
    grupos.set(o.categoria.categoryId, g);
  }
  const lista = [...grupos.values()];
  if (!lista.some((g) => !g.esAccesorio && g.ofertas.length >= MINIMO)) return;
  for (const g of lista) if (g.esAccesorio) for (const o of g.ofertas) o.aviso = 'Parece accesorio o refacción';
}
