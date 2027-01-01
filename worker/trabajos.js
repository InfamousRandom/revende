// Lo que no cabe en una llamada normal del plan gratuito (10 ms de cálculo y 50 consultas externas): importar listas, y cada noche
// el respaldo, los precios del inventario y los avisos. En un Durable Object hay 30 segundos de cálculo, y los precios van por tandas.
// También guarda el código para conectar Muse: solo aquí se puede asegurar que se use una vez.
import { DurableObject } from 'cloudflare:workers';
import { DIAS_MAXIMO } from './ajustes.js';
import { anotar } from './anotar.js';
import { crearAvisos } from './avisos.js';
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
const DURA_CODIGO = 15 * 60 * 1000;
const INTENTOS = 5;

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
      if (!lista.length) return await this.terminar(null);
      await s.put('tarea', { inicio: Date.now(), lista, i: 0, bien: 0, seguidas: 0 });
      await s.setAlarm(Date.now());
    } catch (e) {
      await this.terminar(e);
    }
  }

  /** Con los precios de hoy, o con los que haya si eBay no contestó, se ve de qué avisar. */
  async terminar(error) {
    await anotar(this.env, PRECIOS, error);
    await crearAvisos(this.env).catch((e) => anotar(this.env, PRECIOS, `No se pudieron crear los avisos: ${e.message}`));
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
    await this.terminar(tarea.bien === total ? null : `eBay no contestó: se actualizaron ${tarea.bien} de ${total}`);
  }

  // ---------- Código para conectar Muse ----------

  async nuevoCodigo() {
    const numero = crypto.getRandomValues(new Uint32Array(1))[0] % 100_000_000;
    const codigo = { codigo: String(numero).padStart(8, '0'), vence: new Date(Date.now() + DURA_CODIGO).toISOString() };
    await this.ctx.storage.put('codigo', { ...codigo, intentos: 0 });
    return codigo;
  }

  async hayCodigo() {
    const c = await this.ctx.storage.get('codigo');
    return Boolean(c) && Date.parse(c.vence) > Date.now();
  }

  /** Sirve una sola vez y aguanta pocos errores. */
  async usarCodigo(dicho) {
    const c = await this.ctx.storage.get('codigo');
    if (!c || Date.parse(c.vence) <= Date.now()) return false;
    const bien = dicho.replace(/\D/g, '') === c.codigo;
    if (bien || c.intentos + 1 >= INTENTOS) await this.ctx.storage.delete('codigo');
    else await this.ctx.storage.put('codigo', { ...c, intentos: c.intentos + 1 });
    return bien;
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

export const trabajo = (env, cual) => env.TRABAJOS.get(env.TRABAJOS.idFromName(cual));
export const importarEnTurno = (env, datos) => trabajo(env, 'lista').importar(datos);
export const trabajarDeNoche = (env) => trabajo(env, 'noche').noche();
