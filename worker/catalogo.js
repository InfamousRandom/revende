// Revende 2.0, Fase V3: catálogo de Mercado Libre (nombre oficial, marca, modelo, año y precios de
// nuevo cuando hay) y código de barras → nombre (Mercado Libre, UPCitemdb o eBay). Nada de esto gasta SerpApi.
// Mercado Libre: solo el catálogo funciona con token de app; la búsqueda de publicaciones da 403.
import { anotar, motivo } from './anotar.js';
import { busquedaCorta, comparador, sinNumeroDeParte, traeNumero } from './coincide.js';
import { articuloDeCodigo, CACHE_SEGUNDOS as EBAY_SEGUNDOS, consultar } from './ebay.js';
import { nombreCompleto } from './reconocer.js';
import { json, normalizar } from './util.js';

const ML = 'https://api.mercadolibre.com';
const CACHE_SEGUNDOS = 24 * 60 * 60;
const CODIGO_SEGUNDOS = 30 * 24 * 60 * 60;
const VERSION = 'v8';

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

// Con qué buscar precios de lo que dice un catálogo ("Audífonos Inalámbricos Sony WH-1000XM4…" → "Sony WH-1000XM4"): la forma
// corta con la que sí hay anuncios. eBay es gratis y lo que contesta queda guardado para la pantalla de precios.
async function busquedaDe(env, nombre, marca, modelo) {
  const corta = busquedaCorta(nombre, marca);
  // "R7000P-100NAS" → "R7000P". Un modelo de puros números es el del catálogo, no el que escribe la gente.
  const clave = /[a-z]/i.test(modelo ?? '') && /\d/.test(modelo) ? modelo.replace(/-\d{2,3}[A-Z]{2,4}$/, '') : null;
  const conModelo = marca && clave ? nombreCompleto(marca, clave) : null;
  // Primero la que distingue el modelo: "NETGEAR R7000P" y no "NETGEAR Nighthawk AC2300".
  const opciones = (corta && traeNumero(corta) ? [corta, sinNumeroDeParte(corta), conModelo] : [conModelo, corta]).filter(Boolean);
  let contesto = true;
  for (const q of new Set(opciones)) {
    const r = await consultar(env, q);
    if (r?.rango) return { busqueda: q, segura: true };
    contesto &&= Boolean(r);
  }
  return { busqueda: opciones[0] ?? nombre.slice(0, 120), segura: contesto };
}

/** El producto del catálogo de Mercado Libre con ese código; null si no lo conoce o no contestó. */
async function deMercadoLibre(env, c) {
  if (!env.ML_CLIENT_ID || !env.ML_CLIENT_SECRET) return null;
  const lista = await ml(env, `/products/search?status=active&site_id=MLM&product_identifier=${c}`);
  const p = lista?.results?.[0];
  const detalle = p && (await ml(env, `/products/${p.id}`));
  if (!detalle) return null;
  const { nombre, marca, modelo } = aProducto(detalle);
  return { nombre, marca, modelo, fuente: 'Mercado Libre' };
}

/** Lo que dice UPCitemdb de ese código, o null si no lo conoce. Lanza el error si no pudo contestar. */
async function deUpcitemdb(env, c, otraVez = true) {
  try {
    const r = await fetch(`https://api.upcitemdb.com/prod/trial/lookup?upc=${c}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(6_000) });
    const d = await r.json().catch(() => ({}));
    if (r.status === 429 && d.code === 'TOO_FAST') {
      otraVez = false;
      throw new Error('Muchos códigos seguidos. Espera un minuto');
    }
    if (r.status === 429) throw new Error('Se acabaron las consultas de códigos de hoy');
    if (r.status >= 500) throw new Error(`Respondió con error (${r.status})`);
    anotar(env, 'upcitemdb');
    const item = d.items?.[0];
    return item?.title ? { nombre: item.title.slice(0, 120), marca: item.brand || null, modelo: item.model || null, fuente: 'UPCitemdb' } : null;
  } catch (e) {
    // Sus 100 consultas al día se cuentan por conexión y el servidor comparte la suya con otros: a la segunda suele tocar otra.
    if (otraVez && e.name !== 'TimeoutError') {
      await new Promise((listo) => setTimeout(listo, 400));
      return deUpcitemdb(env, c, false);
    }
    anotar(env, 'upcitemdb', e);
    throw e;
  }
}

// GET /api/codigo?c=EAN/UPC → nombre, marca y con qué buscar sus precios. Primero el catálogo de Mercado Libre (productos de
// México), luego UPCitemdb (gratis, sin registro) y, si no contesta o no lo conoce, lo que dicen quienes lo venden en eBay.
export async function codigoDeBarras(env, url) {
  const c = (url.searchParams.get('c') || '').replace(/\D/g, '');
  if (c.length < 8 || c.length > 14) return json({ ok: false, error: 'El código debe tener entre 8 y 14 dígitos' }, 400);

  const clave = `codigo:${VERSION}:${c}`;
  const guardado = await env.CACHE?.get(clave, 'json');
  if (guardado) return json({ ...guardado, cache: true });

  let articulo = await deMercadoLibre(env, c);
  let falla = null;
  if (!articulo) articulo = await deUpcitemdb(env, c).catch((e) => ((falla = e), null));
  if (!articulo) {
    const visto = await articuloDeCodigo(env, c);
    if (visto) articulo = { ...visto, modelo: null, fuente: 'eBay' };
  }
  if (!articulo && falla) return json({ ok: false, error: `No se pudo buscar el código: ${motivo(falla).toLowerCase()}. Escribe el nombre.` }, 502);
  if (!articulo) return json({ ok: false, vacio: true, error: 'No encontramos ese código. Escribe el nombre o toma una foto.' }, 404);

  // El nombre que sale de eBay ya es corto y cada palabra dice qué versión es ("Galaxy Tab S9 FE Plus 128GB"): no se recorta. Solo
  // "Body" (la cámara sin lente), porque casi nadie lo pone en los usados.
  const deEbay = articulo.fuente === 'eBay';
  const { busqueda, segura } = deEbay
    ? { busqueda: articulo.nombre.replace(/ Body\b/, ''), segura: true }
    : await busquedaDe(env, articulo.nombre, articulo.marca, articulo.modelo);
  const respuesta = { ok: true, codigo: c, ...articulo, busqueda };
  // Si eBay no contestó no se sabe si esa búsqueda sirve: se recuerda poco. Lo que sale de sus anuncios, 6 horas como mucho.
  const dura = deEbay ? EBAY_SEGUNDOS : CODIGO_SEGUNDOS;
  await env.CACHE?.put(clave, JSON.stringify(respuesta), { expirationTtl: segura ? dura : 3600 });
  return json({ ...respuesta, cache: false });
}
