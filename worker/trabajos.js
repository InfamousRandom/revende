// Lo que no cabe en una llamada normal del plan gratuito (10 ms de cálculo y 50 consultas externas): importar listas, y cada noche
// el respaldo y los precios del inventario. En un Durable Object hay 30 segundos de cálculo, y los precios van por tandas.
import { DurableObject } from 'cloudflare:workers';
import { DIAS_MAXIMO } from './ajustes.js';
import { anotar } from './anotar.js';
import { esGenerico } from './coincide.js';
import { actualizarMedio } from './ebay.js';
import { importarLista } from './lista.js';
import { ErrorDatos } from './operaciones.js';
import { respaldar } from './respaldo.js';
import { normalizar } from './util.js';

const POR_TANDA = 10; // hasta 2 consultas a eBay por artículo
const POR_NOCHE = 400; // de las 5,000 diarias de eBay, para que no falten en el día
const PAUSA_MS = 200;
const FALLAS_SEGUIDAS = 3;
const HORA = 60 * 60 * 1000;
const PRECIOS = 'precios-inventario';
const RESPALDO = 'respaldo-inventario';

export class Trabajos extends DurableObject {
  /** Una lista a la vez: si el mismo envío llega dos veces, el segundo ya encuentra todo guardado. */
  importar(datos) {
    const turno = (this.turno ?? Promise.resolve()).then(() => importarLista(this.env, datos));
    this.turno = turno.catch(() => {});
    return turno.catch((e) => {
      if (e instanceof ErrorDatos) return { ok: false, error: e.message };
      throw e;
    });
  }

  /** Cada noche. Si una parte falla, la otra se hace igual y lo que falló queda apuntado en el estado. */
  async noche() {
    await respaldar(this.env).then(
      () => anotar(this.env, RESPALDO),
      (e) => anotar(this.env, RESPALDO, e),
    );
    const s = this.ctx.storage;
    const tarea = await s.get('tarea');
    if (tarea && Date.now() - tarea.inicio < 2 * HORA) return;
    try {
      const lista = await porActualizar(this.env);
      if (!lista.length) return await anotar(this.env, PRECIOS);
      await s.put('tarea', { inicio: Date.now(), lista, i: 0, bien: 0, seguidas: 0 });
      await s.setAlarm(Date.now());
    } catch (e) {
      await anotar(this.env, PRECIOS, e);
    }
  }

  async alarm() {
    const s = this.ctx.storage;
    const tarea = await s.get('tarea');
    if (!tarea) return;
    for (const { nombre, codigo } of tarea.lista.slice(tarea.i, tarea.i + POR_TANDA)) {
      // `actualizarMedio` ya apunta por qué falló eBay; aquí solo se cuenta.
      const listo = await actualizarMedio(this.env, nombre, codigo).catch(() => false);
      tarea.seguidas = listo ? 0 : tarea.seguidas + 1;
      if (listo) tarea.bien++;
      if (tarea.seguidas >= FALLAS_SEGUIDAS) break;
      await new Promise((r) => setTimeout(r, PAUSA_MS));
    }
    tarea.i += POR_TANDA;
    if (tarea.i < tarea.lista.length && tarea.seguidas < FALLAS_SEGUIDAS) {
      await s.put('tarea', tarea);
      return s.setAlarm(Date.now());
    }
    await s.delete('tarea');
    const total = tarea.lista.length;
    await anotar(this.env, PRECIOS, tarea.bien === total ? null : `eBay no contestó: se actualizaron ${tarea.bien} de ${total}`);
  }
}

/** Los artículos sin vender, cada nombre una vez, empezando por los que llevan más tiempo sin precio nuevo. */
async function porActualizar(env) {
  if (!env.EBAY_CLIENT_ID || !env.EBAY_CLIENT_SECRET) throw new Error('Faltan las llaves de eBay');
  const [, { results: sinVender }, { results: medios }] = await env.DB.batch([
    env.DB.prepare(`DELETE FROM precios_medios WHERE fecha < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${DIAS_MAXIMO} days')`),
    env.DB.prepare(
      `SELECT p.nombre, max(p.codigo_barras) AS codigo FROM operaciones o JOIN productos p ON p.id = o.producto_id
       WHERE o.fecha_venta IS NULL AND o.fecha_descartado IS NULL GROUP BY p.nombre`,
    ),
    env.DB.prepare('SELECT consulta, fecha FROM precios_medios'),
  ]);
  const fechas = new Map(medios.map((m) => [m.consulta, m.fecha]));
  const porNombre = new Map(sinVender.map((a) => [normalizar(a.nombre), a]));
  return [...porNombre]
    // «Bocina» no dice cuál: cualquier precio sería de otra.
    .filter(([, a]) => !esGenerico(a.nombre))
    .sort(([a], [b]) => (fechas.get(a) ?? '').localeCompare(fechas.get(b) ?? ''))
    .slice(0, POR_NOCHE)
    .map(([, a]) => a);
}

const trabajo = (env, cual) => env.TRABAJOS.get(env.TRABAJOS.idFromName(cual));
export const importarEnTurno = (env, datos) => trabajo(env, 'lista').importar(datos);
export const trabajarDeNoche = (env) => trabajo(env, 'noche').noche();
