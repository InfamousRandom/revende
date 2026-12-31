// Revende 3, Fase 2: pantalla de estado. Dice qué fuente, IA o tarea falló y cuándo, y cuánto queda de lo
// que tiene límite. Solo lee lo que apuntó anotar.js: abrirla no gasta consultas de precios ni de IA.
import { anotar } from './anotar.js';
import { fechaDeGuia } from './guia-pokemon.js';
import { usoDeIa } from './reconocer.js';
import { json } from './util.js';

const con = (...llaves) => (env) => llaves.every((k) => Boolean(env[k]));
const HORA = 60 * 60 * 1000;
// `horas`: si una tarea lleva más que eso sin terminar bien, falló aunque nadie lo haya apuntado.
const FUENTES = [
  { id: 'gemini', nombre: 'Gemini', uso: 'Identificar por foto', lista: con('GEMINI_API_KEY') },
  { id: 'gemini-dos', nombre: 'Gemini (segundo modelo)', uso: 'Identificar por foto si el primero falla', lista: con('GEMINI_API_KEY') },
  { id: 'respaldo', nombre: 'IA de respaldo', uso: 'Identificar por foto si Gemini no puede', lista: con('AI', 'DB') },
  { id: 'google', nombre: 'Google Shopping y Lens', uso: 'Precios en tiendas de México', lista: con('SERPAPI_KEY') },
  { id: 'ebay', nombre: 'eBay', uso: 'Precio medio de usados, tarjetas deportivas y confirmar códigos de barras', lista: con('EBAY_CLIENT_ID', 'EBAY_CLIENT_SECRET') },
  { id: 'mercado-libre', nombre: 'Mercado Libre', uso: 'Nombre y marca del catálogo, códigos de barras', lista: con('ML_CLIENT_ID', 'ML_CLIENT_SECRET') },
  { id: 'upcitemdb', nombre: 'UPCitemdb', uso: 'Códigos de barras que no están en Mercado Libre ni en eBay' },
  { id: 'guia-pokemon', nombre: 'Guía de precios Pokémon', uso: 'Tarea diaria', lista: con('GUIA') },
  { id: 'precios-inventario', nombre: 'Precios del inventario', uso: 'Precio medio de lo que tienes sin vender, cada noche', lista: con('TRABAJOS'), horas: 36 },
  { id: 'respaldo-inventario', nombre: 'Respaldo', uso: 'Copia de todos tus datos, cada noche', lista: con('TRABAJOS', 'FOTOS_ARTICULOS'), horas: 36 },
  { id: 'tcgdex', nombre: 'TCGdex', uso: 'Cartas Pokémon mientras no hay guía' },
  { id: 'cambio', nombre: 'Tipo de cambio', uso: 'Pasar a pesos las cartas Pokémon' },
];

/** Búsquedas que quedan en SerpApi (consultar la cuenta no gasta); null si no contestó. */
export async function leerCuota(env) {
  try {
    const r = await fetch(`https://serpapi.com/account.json?api_key=${encodeURIComponent(env.SERPAPI_KEY)}`, { signal: AbortSignal.timeout(8_000) });
    const d = await r.json();
    if (!r.ok || typeof d.total_searches_left !== 'number') throw new Error(r.status === 401 ? 'No aceptó la llave' : `No dijo cuántas búsquedas quedan (${r.status})`);
    // Solo números: la respuesta de SerpApi trae la llave y el correo de la cuenta.
    return {
      restantes: d.total_searches_left,
      mensuales: d.searches_per_month,
      usadas: d.this_month_usage,
      renovacion: d.plan_renewal_date || null,
      porHora: d.account_rate_limit_per_hour,
      estaHora: d.this_hour_searches,
    };
  } catch (e) {
    anotar(env, 'google', e);
    return null;
  }
}

/** GET /api/estado */
export async function estado(env) {
  if (!env.DB) return json({ ok: false, error: 'Falta configurar la base de datos (D1)' }, 500);
  const [{ results }, busquedas, ia, guia] = await Promise.all([
    env.DB.prepare('SELECT fuente, bien, falla, error FROM estado_fuentes').all(),
    env.SERPAPI_KEY ? leerCuota(env) : null,
    usoDeIa(env),
    fechaDeGuia(env).catch(() => null),
  ]);
  const apuntes = new Map(results.map((r) => [r.fuente, r]));
  const fuentes = FUENTES.map(({ id, nombre, uso, lista, horas }) => {
    let { bien = null, falla = null, error = null } = apuntes.get(id) ?? {};
    if (horas && bien && !(falla > bien) && Date.now() - Date.parse(bien) > horas * HORA) {
      falla = new Date(Date.parse(bien) + 24 * HORA).toISOString();
      error = 'No corrió cuando debía';
    }
    const situacion = lista && !lista(env) ? 'sin-llave' : falla && (!bien || falla > bien) ? 'falla' : bien ? 'bien' : 'sin-uso';
    return { id, nombre, uso, situacion, bien, falla, error };
  });
  return json({ ok: true, fuentes, busquedas, ia, guia });
}
