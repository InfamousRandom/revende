// Revende 2.0, Fase V3: catálogo de Mercado Libre (nombre oficial, marca, modelo, año y precios de
// nuevo cuando hay) y código de barras → nombre (Mercado Libre y eBay, o UPCitemdb). Nada de esto gasta SerpApi.
// Mercado Libre: solo el catálogo funciona con token de app; la búsqueda de publicaciones da 403.
import { anotar, motivo } from './anotar.js';
import { comparador } from './coincide.js';
import { anunciosDeCodigo, CACHE_SEGUNDOS as EBAY_SEGUNDOS, consultar } from './ebay.js';
import { conPiezas, esEse, opcionesDe, piezasDelCatalogo, segunVendedores } from './nombre-catalogo.js';
import { articuloEnComun, tipicos } from './nombre-comun.js';
import { json, normalizar } from './util.js';

const ML = 'https://api.mercadolibre.com';
const CACHE_SEGUNDOS = 24 * 60 * 60;
const CODIGO_SEGUNDOS = 30 * 24 * 60 * 60;
const VERSION = 'v9';

// El catálogo mezcla accesorios con el producto; se quitan salvo que se hayan buscado.
const ACCESORIOS = ['funda', 'fundas', 'cargador', 'soporte', 'cable', 'estuche', 'mica', 'protector', 'skin', 'case', 'adaptador', 'repuesto', 'refaccion', 'calcomania', 'sticker', 'correa', 'lector', 'organizador', 'revista'];

async function tokenMercadoLibre(env) {
  const guardado = await env.CACHE?.get('ml-token');
  if (guardado) return guardado;
  const r = await fetch(`${ML}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: env.ML_CLIENT_ID, client_secret: env.ML_CLIENT_SECRET }),
  });
  const t = await r.json().catch(() => ({}));
  if (!t.access_token) throw new Error(`No aceptó la llave (${r.status})`);
  // Dura 6 h; se guarda un poco menos para no usarlo vencido.
  await env.CACHE?.put('ml-token', t.access_token, { expirationTtl: Math.max(300, (t.expires_in || 21600) - 600) });
  return t.access_token;
}

async function ml(env, ruta) {
  try {
    const token = await tokenMercadoLibre(env);
    const r = await fetch(`${ML}${ruta}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(12_000) });
    // 404: el producto no tiene ese dato (por ejemplo, publicaciones).
    if (!r.ok && r.status !== 404) throw new Error(`Respondió con error (${r.status})`);
    anotar(env, 'mercado-libre');
    return r.ok ? await r.json() : null;
  } catch (e) {
    anotar(env, 'mercado-libre', e);
    return null;
  }
}

const atributo = (p, id) => (p?.attributes || []).find((a) => a.id === id)?.value_name || null;

function aProducto(detalle) {
  const anio = Number(atributo(detalle, 'RELEASE_YEAR'));
  return {
    id: detalle.id,
    nombre: detalle.name,
    marca: atributo(detalle, 'BRAND'),
    modelo: atributo(detalle, 'MODEL'),
    linea: atributo(detalle, 'LINE'),
    color: atributo(detalle, 'COLOR'),
    lanzamiento: Number.isInteger(anio) && anio > 1950 && anio <= new Date().getFullYear() + 1 ? anio : null,
    imagen: detalle.pictures?.[0]?.url?.replace(/^http:/, 'https:') || null,
    link: detalle.permalink || `https://www.mercadolibre.com.mx/p/${detalle.id}`,
  };
}

// Precios de nuevo de las publicaciones ligadas al producto del catálogo (cuando hay).
async function preciosDelCatalogo(env, producto) {
  const items = await ml(env, `/products/${producto.id}/items?limit=20`);
  const precios = (items?.results || [])
    .filter((i) => i.price > 0 && i.currency_id === 'MXN')
    .map((i) => ({ precio: Math.round(i.price), condicion: i.condition === 'used' ? 'Usado' : 'Nuevo', usado: i.condition === 'used' }))
    .sort((a, b) => a.precio - b.precio);
  if (!precios.length) return null;
  return { fuente: 'Mercado Libre', link: producto.link, total: precios.length, precios };
}

// GET /api/catalogo?q=nombre o modelo  |  ?codigo=EAN/UPC
export async function catalogo(env, url) {
  if (!env.ML_CLIENT_ID || !env.ML_CLIENT_SECRET) {
    return json({ ok: false, error: 'Falta configurar ML_CLIENT_ID y ML_CLIENT_SECRET en Cloudflare' }, 500);
  }
  const q = (url.searchParams.get('q') || '').trim().slice(0, 120);
  const codigo = (url.searchParams.get('codigo') || '').replace(/\D/g, '').slice(0, 14);
  if (!codigo && q.length < 2) return json({ ok: false, error: 'Escribe el artículo o manda el código' }, 400);

  const clave = `catalogo:${VERSION}:${codigo ? `c${codigo}` : normalizar(q)}`;
  const guardado = await env.CACHE?.get(clave, 'json');
  if (guardado) return json({ ...guardado, cache: true });

  // Sin categoría, "iPhone 13" trae fundas y "PlayStation 5" trae juegos. Mercado Libre adivina la
  // categoría del texto (domain_discovery) y se busca solo dentro de ella; si no hay nada, sin filtro.
  let dominio = null;
  if (!codigo) {
    const d = await ml(env, `/sites/MLM/domain_discovery/search?limit=1&q=${encodeURIComponent(q)}`);
    if (Array.isArray(d) && d[0]?.domain_id) dominio = { id: d[0].domain_id, nombre: d[0].domain_name || null };
  }
  const busqueda = codigo ? `product_identifier=${codigo}` : `q=${encodeURIComponent(q)}`;
  let lista = dominio ? await ml(env, `/products/search?status=active&site_id=MLM&limit=20&${busqueda}&domain_id=${dominio.id}`) : null;
  if (!lista?.results?.length) lista = await ml(env, `/products/search?status=active&site_id=MLM&limit=20&${busqueda}`);
  const consulta = normalizar(q);
  const palabras = consulta.split(' ').filter((p) => p.length > 1);
  // El orden del catálogo no es bueno: primero los que traen más palabras buscadas y luego los
  // nombres más cortos (los largos suelen ser paquetes o accesorios).
  const puntaje = (nombre) => {
    const n = normalizar(nombre);
    return palabras.filter((p) => n.includes(p)).length;
  };
  const candidatos = (lista?.results || [])
    .filter((p) => codigo || !ACCESORIOS.some((a) => normalizar(p.name).split(/\W+/).includes(a) && !consulta.includes(a)))
    .map((p, i) => ({ p, puntos: codigo ? 0 : puntaje(p.name), i }))
    .sort((a, b) => b.puntos - a.puntos || a.p.name.length - b.p.name.length || a.i - b.i)
    .slice(0, 4)
    .map((x) => x.p);
  const detalles = (await Promise.all(candidatos.map((p) => ml(env, `/products/${p.id}`)))).filter(Boolean);
  // `completo`: el nombre trae todas las palabras buscadas (o vino por código). Solo así la app
  // confía en su marca y año.
  const comparar = comparador(q);
  const productos = detalles
    .map((d) => ({ ...aProducto(d), completo: Boolean(codigo) || (puntaje(d.name) === palabras.length && !comparar(d.name)) }))
    .sort((a, b) => b.completo - a.completo);
  const precios = productos[0]?.completo ? await preciosDelCatalogo(env, productos[0]) : null;

  // Categoría en palabras ("consolas de videojuegos"), para sugerirla al registrar la compra.
  const categoria = dominio?.nombre ? normalizar(dominio.nombre) : null;
  const respuesta = { ok: true, productos, precios, categoria, fecha: new Date().toISOString() };
  if (productos.length) await env.CACHE?.put(clave, JSON.stringify(respuesta), { expirationTtl: CACHE_SEGUNDOS });
  return json({ ...respuesta, cache: false });
}

/**
 * Con qué nombre corto buscar precios de lo que dice un catálogo cuando nadie vende ese código en eBay ("Audífonos Inalámbricos
 * Sony WH-1000XM4…" → "Audífonos Sony WH-1000XM4"): el primero con el que sí hay usados. Lo que eBay contesta queda guardado
 * para la pantalla de precios.
 */
async function busquedaDe(env, articulo) {
  const opciones = opcionesDe(articulo).map((q) => conPiezas(q, piezasDelCatalogo(articulo)));
  let contesto = true;
  for (const q of opciones.slice(0, 2)) {
    const r = await consultar(env, q);
    if (r?.rango) return { busqueda: q, segura: true };
    contesto &&= Boolean(r);
  }
  return { busqueda: opciones[0] ?? articulo.nombre.slice(0, 120), segura: contesto };
}

/** El producto del catálogo de Mercado Libre con ese código; null si no lo conoce o no contestó. */
async function deMercadoLibre(env, c) {
  if (!env.ML_CLIENT_ID || !env.ML_CLIENT_SECRET) return null;
  const lista = await ml(env, `/products/search?status=active&site_id=MLM&product_identifier=${c}`);
  const p = lista?.results?.[0];
  const detalle = p && (await ml(env, `/products/${p.id}`));
  if (!detalle?.name) return null;
  const { nombre, marca, modelo, linea } = aProducto(detalle);
  // En un videojuego el catálogo dice aparte cómo se llama y para qué consola es.
  const juego = /VIDEO_GAMES$/.test(detalle.domain_id ?? '')
    ? { juego: atributo(detalle, 'VIDEO_GAME_TITLE'), consola: atributo(detalle, 'CONSOLE_VERSION') ?? atributo(detalle, 'GAME_CONSOLE_VERSIONS') }
    : {};
  return { nombre, marca, modelo, linea, fuente: 'Mercado Libre', ...juego };
}

/** Llegó a su límite gratis. No es que falle: la pantalla de estado (estado.js) lo dice aparte. */
export const SIN_CONSULTAS = 'Se acabaron las consultas de códigos de hoy';

/** Lo que dice UPCitemdb de ese código, o null si no lo conoce. Lanza el error si no pudo contestar. */
async function deUpcitemdb(env, c, otraVez = true) {
  let seguidos = false; // pide esperar un minuto: tampoco es una falla
  try {
    const r = await fetch(`https://api.upcitemdb.com/prod/trial/lookup?upc=${c}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(6_000) });
    const d = await r.json().catch(() => ({}));
    seguidos = r.status === 429 && d.code === 'TOO_FAST';
    if (seguidos) throw new Error('Muchos códigos seguidos. Espera un minuto');
    if (r.status === 429) throw new Error(SIN_CONSULTAS);
    if (r.status >= 500) throw new Error(`Respondió con error (${r.status})`);
    anotar(env, 'upcitemdb');
    const item = d.items?.[0];
    return item?.title ? { nombre: item.title.slice(0, 120), marca: item.brand || null, modelo: item.model || null, fuente: 'UPCitemdb' } : null;
  } catch (e) {
    // Sus 100 consultas al día se cuentan por conexión y el servidor comparte la suya con otros: a la segunda suele tocar otra.
    if (otraVez && !seguidos && e.name !== 'TimeoutError') {
      await new Promise((listo) => setTimeout(listo, 400));
      return deUpcitemdb(env, c, false);
    }
    if (!seguidos) anotar(env, 'upcitemdb', e);
    throw e;
  }
}

/**
 * GET /api/codigo?c=EAN/UPC → nombre, marca y con qué buscar sus precios. Un código da el artículo por verificado y el catálogo de
 * Mercado Libre a veces trae otro: por eso se compara con lo que dicen quienes venden ese código en eBay. UPCitemdb (gratis, con
 * pocas consultas) solo se pregunta si los otros dos no alcanzan. Si no coinciden, no se adivina: 409.
 */
export async function codigoDeBarras(env, url) {
  const c = (url.searchParams.get('c') || '').replace(/\D/g, '');
  if (c.length < 8 || c.length > 14) return json({ ok: false, error: 'El código debe tener entre 8 y 14 dígitos' }, 400);

  const clave = `codigo:${VERSION}:${c}`;
  const guardado = await env.CACHE?.get(clave, 'json');
  if (guardado) return json({ ...guardado, cache: true });

  const [deMl, vistos] = await Promise.all([deMercadoLibre(env, c), anunciosDeCodigo(env, c)]);
  const { votantes = [], leido, fichas } = vistos ?? {};
  const deEbay = leido?.alcanzan ? articuloEnComun(leido, fichas) : null;
  let catalogo = deMl;
  let falla = null;
  if (!catalogo && !deEbay) catalogo = await deUpcitemdb(env, c).catch((e) => ((falla = e), null));
  if (!catalogo && !deEbay && falla) return json({ ok: false, error: `No se pudo buscar el código: ${motivo(falla).toLowerCase()}. Escribe el nombre.` }, 502);
  if (!catalogo && !deEbay) return json({ ok: false, vacio: true, error: 'No encontramos ese código. Escribe el nombre o toma una foto.' }, 404);

  const visto = deEbay ?? (votantes.length ? segunVendedores(catalogo, votantes, leido, fichas) : null);
  if (!visto && votantes.length) {
    const [dice, dicen] = [catalogo.nombre, tipicos(votantes, leido)[0].titulo].map((t) => (t.length > 70 ? `${t.slice(0, 70).trim()}…` : t));
    return json({ ok: false, dudoso: true, error: `No es seguro cuál es: el catálogo dice "${dice}" y en eBay lo venden como "${dicen}". Escribe el nombre o toma una foto.` }, 409);
  }

  const delCatalogo = catalogo && (!visto || esEse(catalogo, visto.nombre)) ? catalogo : null;
  // El nombre que confirman los anuncios ya es corto y cada palabra dice qué versión es ("Galaxy Tab S9 FE Plus 128GB"). Solo se le
  // quita "Body" (la cámara sin lente), porque casi nadie lo pone en los usados.
  const { busqueda, segura } = visto ? { busqueda: visto.nombre.replace(/ Body\b/, ''), segura: true } : await busquedaDe(env, catalogo);
  const respuesta = {
    ok: true,
    codigo: c,
    nombre: delCatalogo?.nombre ?? visto.completo ?? visto.nombre,
    marca: visto?.marca ?? delCatalogo?.marca ?? null,
    modelo: delCatalogo?.modelo ?? null,
    fuente: [delCatalogo?.fuente, visto && 'eBay'].filter(Boolean).join(' y '),
    busqueda,
  };
  // Lo que sale de los anuncios se guarda 6 horas como mucho. Si eBay no contestó, poco: falta compararlo.
  const dura = visto ? EBAY_SEGUNDOS : vistos && segura ? CODIGO_SEGUNDOS : 3600;
  await env.CACHE?.put(clave, JSON.stringify(respuesta), { expirationTtl: dura });
  return json({ ...respuesta, cache: false });
}
