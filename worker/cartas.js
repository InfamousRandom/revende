// Revende 2.0, Fase V6: cartas Pokémon. Precios de TCGplayer (dólares, EE. UU.) vía TCGdex (gratis, sin
// llave) y tipo de cambio del día (Banco Central Europeo vía Frankfurter) para mostrar el equivalente en
// pesos con su fuente. No gasta SerpApi. La app busca primero en su guía guardada (guia-pokemon.js); esto
// es el respaldo mientras no la tiene.
import { anotar } from './anotar.js';
import { sumarUso, usoDeHoy, verFotos } from './reconocer.js';
import { json, listaDe, normalizar, objetoDe, recuadroDe } from './util.js';

const API = 'https://api.tcgdex.net/v2/en/cards';
const MAXIMO = 12;
// Cartas del juego de celular (TCG Pocket): no existen en papel.
const DIGITAL = /^(?:[AB]\d|P-)/;
const CACHE_SEGUNDOS = 12 * 60 * 60;
const CAMBIO_SEGUNDOS = 6 * 60 * 60;

export async function tipoDeCambio(env) {
  const guardado = await env.CACHE?.get('cambio-usd-mxn', 'json');
  if (guardado) return guardado;
  let d;
  try {
    const r = await fetch('https://api.frankfurter.dev/v1/latest?base=USD&symbols=MXN', { signal: AbortSignal.timeout(8_000) });
    d = await r.json().catch(() => ({}));
    if (!d?.rates?.MXN) throw new Error(`No dio el tipo de cambio (${r.status})`);
    anotar(env, 'cambio');
  } catch (e) {
    anotar(env, 'cambio', e);
    return null;
  }
  const cambio = { usd_mxn: d.rates.MXN, fecha: d.date, fuente: 'Banco Central Europeo (Frankfurter)' };
  await env.CACHE?.put('cambio-usd-mxn', JSON.stringify(cambio), { expirationTtl: CAMBIO_SEGUNDOS });
  return cambio;
}

// Comillas y caracteres que rompen la consulta de la API.
const limpio = (t) => String(t || '').replace(/["\\*]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);

// "004" y "4" son el mismo número; "TG03" y "TG3" también.
const sinCeros = (n) => String(n).toLowerCase().replace(/^([a-z]*)0+(?=\d)/, '$1');

function leerCarta(c) {
  const { updated, unit, ...variantes } = c.pricing?.tcgplayer ?? {};
  const precios = Object.entries(variantes)
    .filter(([, p]) => p && typeof p === 'object' && (p.marketPrice || p.lowPrice))
    // Un precio por variante (normal, holofoil, reverseHolofoil...): mercado = precio de mercado.
    .map(([v, p]) => ({
      variante: v.replace(/-([a-z])/g, (_, l) => l.toUpperCase()),
      mercado: p.marketPrice ?? null,
      bajo: p.lowPrice ?? null,
      alto: p.highPrice ?? null,
      producto: p.productId,
    }));
  const producto = precios.find((p) => p.producto)?.producto;
  return {
    id: c.id,
    nombre: c.name,
    numero: c.localId,
    total: c.set?.cardCount?.official ?? null,
    expansion: c.set?.name ?? null,
    lanzamiento: null,
    rareza: c.rarity ?? null,
    imagen: c.image ? `${c.image}/low.webp` : null,
    link: producto ? `https://www.tcgplayer.com/product/${producto}` : null,
    actualizado: updated?.slice(0, 10) ?? null,
    precios: precios.map(({ producto: _, ...p }) => p),
  };
}

// GET /api/cartas?nombre=Charizard ex&numero=199
export async function cartas(env, url) {
  const nombre = limpio(url.searchParams.get('nombre'));
  const numero = (url.searchParams.get('numero') || '').replace(/[^0-9a-zA-Z]/g, '').slice(0, 8);
  if (nombre.length < 2 && !numero) return json({ ok: false, error: 'Escribe el nombre de la carta o su número' }, 400);

  const clave = `cartas:v2:${normalizar(nombre)}:${numero.toLowerCase()}`;
  let tarjetas = await env.CACHE?.get(clave, 'json');
  if (!tarjetas) {
    // La búsqueda no trae precios y "4" también encuentra 14 y 054: se filtra aquí y se pide cada carta.
    const params = new URLSearchParams();
    if (nombre.length >= 2) params.set('name', nombre);
    if (numero) params.set('localId', /[1-9]\d*/.exec(numero)?.[0] ?? numero); // "TG03" → "3"
    const r = await fetch(`${API}?${params}`, { signal: AbortSignal.timeout(12_000) }).catch((e) => e);
    if (!r.ok) {
      anotar(env, 'tcgdex', r.status ? `Respondió con error (${r.status})` : r);
      return json({ ok: false, error: 'El servicio de cartas no respondió. Intenta de nuevo.' }, 502);
    }
    anotar(env, 'tcgdex');
    const exacta = (c) => (normalizar(c.name) === normalizar(nombre) ? 0 : 1);
    const encontradas = (await r.json())
      .filter((c) => !DIGITAL.test(c.id) && (!numero || sinCeros(c.localId) === sinCeros(numero)))
      .sort((a, b) => exacta(a) - exacta(b))
      .slice(0, MAXIMO);
    const detalles = await Promise.all(
      encontradas.map((c) =>
        fetch(`${API}/${encodeURIComponent(c.id)}`)
          .then((x) => (x.ok ? x.json() : null))
          .catch(() => null),
      ),
    );
    tarjetas = detalles.filter(Boolean).map(leerCarta);
    if (encontradas.length && !tarjetas.length) return json({ ok: false, error: 'El servicio de cartas no respondió. Intenta de nuevo.' }, 502);
    await env.CACHE?.put(clave, JSON.stringify(tarjetas), { expirationTtl: CACHE_SEGUNDOS });
  }
  const cambio = await tipoDeCambio(env).catch(() => null);
  return json({ ok: true, cartas: tarjetas, cambio, fuente: 'TCGplayer (EE. UU.) vía TCGdex' });
}

// ---------- Leer la carta de una foto (cuando el celular no alcanza a leerla solo) ----------

const texto = { type: 'STRING' };
const CAMPOS = { nombre: texto, numero: texto, total: texto, expansion: texto };
const PREGUNTA = `La foto es de una carta coleccionable de Pokemon. Lee lo que trae impreso.
- nombre: el nombre de la carta en INGLES, con su terminacion si la tiene (ex, EX, GX, V, VMAX, VSTAR). Si esta en otro idioma, da el nombre oficial en ingles.
- numero: el numero de coleccion, abajo en una esquina. De "199/165" es "199"; de "TG03/TG30" es "TG03"; de una promocional es el codigo completo, como "SWSH149".
- total: lo que va despues de la diagonal ("165"), o "" si no hay.
- expansion: nombre de la expansion en ingles si estas seguro, o "".
No adivines el numero: si no se lee, deja "". Si no es una carta de Pokemon, deja todo en "".
Responde SOLO JSON: {"nombre":"","numero":"","total":"","expansion":""}`;

export function leerPokemon(respuesta) {
  const o = objetoDe(respuesta);
  return o && { carta: aCarta(o) };
}

function aCarta(o) {
  const nombre = limpio(o.nombre);
  // A veces manda "199/165" completo en el número.
  const [numero, total = ''] = String(o.numero ?? '').split('/').map((x) => x.replace(/[^0-9a-zA-Z?!]/g, '').slice(0, 10));
  if (!nombre) return null;
  return { nombre, numero, total: total || String(o.total ?? '').replace(/[^0-9a-zA-Z]/g, '').slice(0, 6), expansion: limpio(o.expansion) || null };
}

const CARTA = {
  version: 'pokemon1', // cambia si cambia la pregunta o la forma de la respuesta
  pregunta: () => PREGUNTA,
  esquema: () => ({ type: 'OBJECT', required: Object.keys(CAMPOS), properties: CAMPOS }),
  leer: leerPokemon,
};

// Cámara en vivo: varias cartas en una sola foto, cada una con su lugar.
const CAMPOS_VARIAS = { nombre: texto, numero: texto, total: texto, recuadro: { type: 'ARRAY', items: { type: 'INTEGER' }, minItems: 4, maxItems: 4 } };
const PREGUNTA_VARIAS = `La foto muestra una o varias cartas coleccionables de Pokemon. Para CADA carta lee lo que trae impreso:
- nombre: el nombre de la carta en INGLES, con su terminacion si la tiene (ex, EX, GX, V, VMAX, VSTAR). Si esta en otro idioma, da el nombre oficial en ingles.
- numero: el numero de coleccion, abajo en una esquina. De "199/165" es "199"; de "TG03/TG30" es "TG03"; de una promocional es el codigo completo, como "SWSH149".
- total: lo que va despues de la diagonal ("165"), o "" si no hay.
- recuadro: [ymin,xmin,ymax,xmax] de la carta completa, de 0 a 1000.
No adivines el numero: si no se lee, deja "". Si no hay cartas de Pokemon, responde la lista vacia.
Responde SOLO JSON: {"cartas":[{"nombre":"","numero":"","total":"","recuadro":[0,0,0,0]}]}`;

export const leerVariasPokemon = (respuesta) =>
  listaDe(respuesta)
    ?.map((o) => {
      const carta = aCarta(o);
      return carta && { nombre: carta.nombre, numero: carta.numero, total: carta.total, recuadro: recuadroDe(o.recuadro) };
    })
    .filter(Boolean)
    .slice(0, 12) ?? null;

const CARTAS = {
  version: 'pokemon-varias1',
  pregunta: () => PREGUNTA_VARIAS,
  esquema: () => ({ type: 'OBJECT', required: ['cartas'], properties: { cartas: { type: 'ARRAY', items: { type: 'OBJECT', required: Object.keys(CAMPOS_VARIAS), properties: CAMPOS_VARIAS } } } }),
  leer: leerVariasPokemon,
  mientras: (env) => usoDeHoy(env).catch(() => null),
};

/**
 * POST /api/cartas/foto → { carta: { nombre, numero, total, expansion } | null }. El precio se busca en la guía.
 * Con `?varias=1` (cámara en vivo) → { cartas: [{ nombre, numero, total, recuadro }], uso }.
 */
export async function leerFotoPokemon(request, env) {
  if (new URL(request.url).searchParams.has('varias')) {
    const r = await verFotos(request, env, CARTAS);
    return r.error ?? json({ ok: true, cartas: r.valor, proveedor: r.proveedor, cache: r.cache, uso: sumarUso(await r.mientras, r.usos) });
  }
  const r = await verFotos(request, env, CARTA);
  return r.error ?? json({ ok: true, carta: r.valor.carta, proveedor: r.proveedor, cache: r.cache });
}
