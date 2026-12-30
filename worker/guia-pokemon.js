// Guía de precios Pokémon para verla sin conexión: todas las cartas en inglés con el precio de mercado
// de TCGplayer, en un solo archivo compacto que el celular baja una vez al día.
//
// La fuente (tcgcsv.com, gratis y sin llave) se actualiza a diario hacia las 20:00 UTC. Pide bajarla desde un
// servidor, una vez al día, con pausas y con un User-Agent propio. Son 2 consultas por expansión y el plan
// gratuito de Cloudflare permite 50 por ejecución: un Durable Object la arma por tandas con su alarma.
import { DurableObject } from 'cloudflare:workers';
import { anotar } from './anotar.js';
import { tipoDeCambio } from './cartas.js';
import { json } from './util.js';

const ORIGEN = 'https://tcgcsv.com';
const POKEMON = 3; // categoría de TCGplayer
const POR_TANDA = 20;
const PAUSA_MS = 100;
const HORA = 60 * 60 * 1000;
const CLAVE = 'guia-pokemon-1';
// Si nadie abrió la guía en dos semanas, no tiene caso seguir bajándola.
const CLAVE_USO = 'guia-pokemon-uso';
const USO_SEGUNDOS = 14 * 24 * 60 * 60;

const VARIANTES = {
  Normal: 'N',
  Holofoil: 'H',
  'Reverse Holofoil': 'R',
  '1st Edition': '1',
  '1st Edition Holofoil': '1H',
  Unlimited: 'U',
  'Unlimited Holofoil': 'UH',
};

// Réplicas, gigantes y reimpresiones con sello: repiten el nombre y el número de la carta normal, así que van al final.
const REPLICA = /Championship|Jumbo|Trick or Trade|Prize Pack|Exclusives|Alternate Art Promos|Classic/i;

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/** "Charizard ex - 199/165" → "Charizard ex": el número ya va aparte. */
export const nombreLimpio = (nombre) =>
  nombre
    .replace(/\s+/g, ' ')
    .replace(/ - (?:[A-Z]{1,5} ?)?\d+[a-z]?(?:\/(?:[A-Z]{1,3}|[A-Z]{0,3}\d+|[A-Z]-[A-Z]))?(?= |$)/, '')
    .trim();

/**
 * Una expansión: [id, nombre, año, vaAlFinal, cartas] y cada carta
 * [id, nombre, número, rareza, [variante, mercado, más bajo, variante, ...]]. Precios en dólares.
 * Lo que no trae número (sobres, cajas, códigos) no es una carta.
 */
export function compactar(grupo, productos, precios) {
  const porProducto = new Map();
  for (const p of precios) {
    if (p.marketPrice == null && p.lowPrice == null) continue;
    if (!porProducto.has(p.productId)) porProducto.set(p.productId, []);
    porProducto.get(p.productId).push(VARIANTES[p.subTypeName] ?? p.subTypeName, p.marketPrice ?? null, p.lowPrice ?? null);
  }
  const cartas = [];
  for (const p of productos) {
    const dato = (n) => p.extendedData?.find((e) => e.name === n)?.value;
    const numero = dato('Number');
    if (!numero) continue;
    const rareza = dato('Rarity');
    cartas.push([p.productId, nombreLimpio(p.name), numero, rareza && rareza !== 'None' ? rareza : null, porProducto.get(p.productId) ?? []]);
  }
  return [grupo.groupId, grupo.name, String(grupo.publishedOn ?? '').slice(0, 4), grupo.isSupplemental || REPLICA.test(grupo.name) ? 1 : 0, cartas];
}

async function pedir(env, ruta) {
  const r = await fetch(`${env.TCGCSV_URL || ORIGEN}${ruta}`, {
    headers: { 'User-Agent': 'GuiaPrecios/1.0.0' },
    signal: AbortSignal.timeout(20_000),
  });
  // Una expansión recién anunciada puede no tener todavía sus archivos.
  if (r.status === 403 || r.status === 404) return null;
  if (!r.ok) throw new Error(`La fuente respondió con error (${r.status})`);
  return r;
}
const resultados = async (env, ruta) => (await (await pedir(env, ruta))?.json())?.results ?? [];

export class GuiaPokemon extends DurableObject {
  /** Empieza a armar la guía si la fuente ya publicó una más nueva. Dos avisos a la vez cuentan como uno. */
  revisar() {
    this.revisando ??= this.empezar()
      .then(async (como) => {
        // Si apenas empieza, se sabrá si salió bien al terminar.
        if (como === 'al día') await anotar(this.env, 'guia-pokemon');
        return como;
      })
      .catch(async (e) => {
        await anotar(this.env, 'guia-pokemon', e);
        throw e;
      })
      .finally(() => {
        this.revisando = null;
      });
    return this.revisando;
  }

  async empezar() {
    const s = this.ctx.storage;
    const tarea = await s.get('tarea');
    if (tarea && Date.now() - tarea.inicio < 2 * HORA) return 'en curso';

    const texto = (await (await pedir(this.env, '/last-updated.txt'))?.text())?.trim();
    const fecha = new Date(texto ?? '');
    if (Number.isNaN(fecha.getTime())) throw new Error('La fuente no dice su fecha');
    const guardada = await this.env.CACHE.getWithMetadata(CLAVE, 'stream');
    await guardada.value?.cancel();
    if (guardada.metadata?.fecha === fecha.toISOString()) return 'al día';

    const grupos = (await resultados(this.env, `/tcgplayer/${POKEMON}/groups`)).map(({ groupId, name, publishedOn, isSupplemental }) => ({
      groupId,
      name,
      publishedOn,
      isSupplemental,
    }));
    if (!grupos.length) throw new Error('La fuente no trae expansiones');
    await s.deleteAll();
    await s.put('tarea', { fecha: fecha.toISOString(), inicio: Date.now(), antes: guardada.metadata?.cartas ?? 0, cartas: 0, i: 0, grupos });
    await s.setAlarm(Date.now());
    return 'empezó';
  }

  // Si algo falla, Cloudflare repite la alarma sola; la tanda solo avanza cuando quedó guardada.
  async alarm() {
    try {
      await this.avanzar();
    } catch (e) {
      await anotar(this.env, 'guia-pokemon', e);
      throw e;
    }
  }

  async avanzar() {
    const s = this.ctx.storage;
    const tarea = await s.get('tarea');
    if (!tarea) return;
    const partes = [];
    for (const g of tarea.grupos.slice(tarea.i, tarea.i + POR_TANDA)) {
      const productos = await resultados(this.env, `/tcgplayer/${POKEMON}/${g.groupId}/products`);
      await espera(PAUSA_MS);
      const precios = productos.length ? await resultados(this.env, `/tcgplayer/${POKEMON}/${g.groupId}/prices`) : [];
      await espera(PAUSA_MS);
      const grupo = compactar(g, productos, precios);
      if (!grupo[4].length) continue;
      tarea.cartas += grupo[4].length;
      partes.push(JSON.stringify(grupo));
    }
    if (partes.length) await s.put(`parte-${String(tarea.i).padStart(4, '0')}`, partes.join(','));
    tarea.i += POR_TANDA;
    await s.put('tarea', tarea);
    if (tarea.i < tarea.grupos.length) return s.setAlarm(Date.now());

    // Una guía muy recortada es una falla de la fuente: se queda la anterior.
    if (tarea.cartas < tarea.antes * 0.8) {
      await anotar(this.env, 'guia-pokemon', `Llegó incompleta (${tarea.cartas} de ${tarea.antes} cartas) y se dejó la anterior`);
    } else {
      const cambio = await tipoDeCambio(this.env).catch(() => null);
      const encabezado = JSON.stringify({ ok: true, fecha: tarea.fecha, cartas: tarea.cartas, cambio });
      const grupos = [...(await s.list({ prefix: 'parte-' })).values()].join(',');
      await this.env.CACHE.put(CLAVE, `${encabezado.slice(0, -1)},"grupos":[${grupos}]}`, {
        metadata: { fecha: tarea.fecha, cartas: tarea.cartas },
      });
      await anotar(this.env, 'guia-pokemon');
    }
    await s.deleteAll();
  }
}

const armador = (env) => env.GUIA.get(env.GUIA.idFromName('pokemon'));

/** De qué día es la guía guardada y cuántas cartas trae; null si todavía no hay. */
export async function fechaDeGuia(env) {
  const { value, metadata } = await env.CACHE.getWithMetadata(CLAVE, 'stream');
  await value?.cancel();
  return metadata ?? null;
}

/** Cada día, después de que la fuente se actualiza. */
export async function prepararGuia(env) {
  if (await env.CACHE.get(CLAVE_USO)) await armador(env).revisar();
}

// GET /api/cartas/guia?tengo=<fecha de la guía que ya está en el celular>
export async function guiaPokemon(env, url) {
  const { value, metadata } = await env.CACHE.getWithMetadata(CLAVE, 'stream');
  if (!metadata || Date.now() - Date.parse(metadata.fecha) > 26 * HORA) {
    await armador(env)
      .revisar()
      .catch((e) => console.error('guía', String(e)));
  }
  if (!value) return json({ ok: false, preparando: true, error: 'Se está preparando la guía de precios. Tarda unos minutos.' }, 503);
  if (metadata.fecha === url.searchParams.get('tengo')) {
    await value.cancel();
    return json({ ok: true, igual: true, fecha: metadata.fecha });
  }
  await env.CACHE.put(CLAVE_USO, '1', { expirationTtl: USO_SEGUNDOS });
  return new Response(value, { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
