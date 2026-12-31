// Respaldo diario de toda la base en R2 (`respaldos/AAAA-MM-DD.json`), aparte de D1 y sin costo. Se quedan los últimos 30 días y
// el primero de cada mes. Para recuperar lo que falte: scripts/recuperar.mjs (docs/PLAN-v2.md, Fase 4).
import { hoyMexico } from './operaciones.js';

const CARPETA = 'respaldos/';
const DIARIOS = 30;

/** Copia de todas las tablas: { version, fecha, tablas: { nombre: { columnas, filas } } }. */
export async function copiaDeLaBase(env) {
  const { results: tablas } = await env.DB.prepare(
    `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_cf%' ESCAPE '\\' ORDER BY name`,
  ).all();
  // Todas en una sola lectura, para que la copia sea de un mismo momento.
  const leidas = await env.DB.batch(tablas.map(({ name }) => env.DB.prepare(`SELECT * FROM "${name}"`)));
  const copia = {};
  tablas.forEach(({ name }, i) => {
    const filas = leidas[i].results;
    const columnas = Object.keys(filas[0] ?? {});
    copia[name] = { columnas, filas: filas.map((f) => columnas.map((c) => f[c])) };
  });
  return { version: 1, fecha: new Date().toISOString(), tablas: copia };
}

/** Guarda la copia de hoy y quita las que ya no hacen falta. */
export async function respaldar(env) {
  if (!env.FOTOS_ARTICULOS) throw new Error('Falta configurar R2');
  const copia = await copiaDeLaBase(env);
  await env.FOTOS_ARTICULOS.put(`${CARPETA}${hoyMexico()}.json`, JSON.stringify(copia), { httpMetadata: { contentType: 'application/json' } });
  const { objects } = await env.FOTOS_ARTICULOS.list({ prefix: CARPETA });
  const sobran = respaldosQueSobran(objects.map((o) => o.key));
  if (sobran.length) await env.FOTOS_ARTICULOS.delete(sobran);
}

export function respaldosQueSobran(claves) {
  const orden = [...claves].sort();
  const mes = (clave) => clave.slice(CARPETA.length, CARPETA.length + 7);
  return orden.slice(0, -DIARIOS).filter((clave, i) => i > 0 && mes(clave) === mes(orden[i - 1]));
}
