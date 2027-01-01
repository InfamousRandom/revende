// Utilidades compartidas por las rutas del Worker.

export const json = (datos, status = 200) => Response.json(datos, { status });

// Minúsculas, sin acentos y con espacios simples: para comparar y buscar texto escrito distinto.
export const normalizar = (texto) =>
  String(texto ?? '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim();

/** Objeto JSON que contestó una IA, aunque venga dentro de ``` o de una lista. null si no se entiende. */
export function objetoDe(respuesta) {
  const t = (/```(?:json)?\s*([\s\S]+?)```/.exec(String(respuesta))?.[1] ?? String(respuesta)).trim();
  try {
    let o = JSON.parse(t);
    if (Array.isArray(o)) o = o[0];
    return o && typeof o === 'object' ? o : null;
  } catch {
    return null;
  }
}

/** Igual, pero para una lista: sola o dentro de un objeto ({"cartas":[…]}). null si no se entiende. */
export function listaDe(respuesta) {
  const t = (/```(?:json)?\s*([\s\S]+?)```/.exec(String(respuesta))?.[1] ?? String(respuesta)).replace(/```json|```/g, '').trim();
  try {
    const datos = JSON.parse(t);
    const lista = Array.isArray(datos) ? datos : Object.values(datos ?? {}).find(Array.isArray);
    return lista?.filter((o) => o && typeof o === 'object') ?? null;
  } catch {
    return null;
  }
}

/** Recuadro que dio la IA: [arriba, izquierda, abajo, derecha] de 0 a 1000. null si no tiene sentido. */
export function recuadroDe(recuadro) {
  const r = (Array.isArray(recuadro?.[0]) ? recuadro[0] : recuadro)?.map?.(Number);
  return r?.length === 4 && r.every((n) => n >= 0 && n <= 1000) && r[2] > r[0] && r[3] > r[1] ? r : null;
}

/** Lo que no hace falta para contestarle al celular: termina después, y si falla solo se pierde eso. */
export function sinEsperar(env, tarea) {
  const listo = (async () => tarea())().catch((e) => console.error('sinEsperar', String(e).slice(0, 200)));
  env.esperar?.(listo);
}

// El celular se empareja una vez con el código del Secret
// REVENDE_DISPOSITIVO y lo manda en este encabezado en cada llamada.
export const ENCABEZADO_DISPOSITIVO = 'x-revende-dispositivo';
const MAX_FALLOS = 5;
const BLOQUEO_SEGUNDOS = 15 * 60;

// Desde dónde acaba de entrar un código correcto: las llamadas seguidas no vuelven a leer los fallos. Un solo fallo lo quita.
const recientes = new Map();
const RECIENTE_MS = 60_000;

/** Exige el código del dispositivo. Tras varios fallos seguidos desde la misma dirección se bloquea un rato. null si puede pasar. */
export async function verificarAcceso(request, env) {
  const codigo = request.headers.get(ENCABEZADO_DISPOSITIVO);
  if (codigo == null) return json({ ok: false, error: 'Falta el código del dispositivo.' }, 401);
  if (!env.REVENDE_DISPOSITIVO) return json({ ok: false, error: 'Falta configurar REVENDE_DISPOSITIVO en Cloudflare' }, 500);

  // Sin ":" en la clave (las IPv6 los traen): el KV local de Windows no los acepta.
  const ip = (request.headers.get('cf-connecting-ip') || 'desconocida').replace(/[^0-9a-zA-Z.]/g, '_');
  const clave = `fallos-dispositivo_${ip}`;
  const correcto = await mismoTexto(codigo, env.REVENDE_DISPOSITIVO);
  if (correcto && Date.now() - (recientes.get(ip) ?? 0) < RECIENTE_MS) return null;
  recientes.delete(ip);
  const fallos = Number((await env.CACHE?.get(clave)) || 0);
  if (fallos >= MAX_FALLOS) {
    return json({ ok: false, error: 'Demasiados intentos con un código incorrecto. Espera 15 minutos.' }, 429);
  }
  if (correcto) {
    if (recientes.size > 100) recientes.clear();
    recientes.set(ip, Date.now());
    return null;
  }

  await env.CACHE?.put(clave, String(fallos + 1), { expirationTtl: BLOQUEO_SEGUNDOS });
  return json({ ok: false, error: 'El código del dispositivo no es correcto.' }, 401);
}

// Comparación en tiempo constante, para no revelar el código por cuánto tarda la respuesta.
async function mismoTexto(a, b) {
  const [ha, hb] = await Promise.all(
    [a, b].map((t) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(t)))),
  );
  return crypto.subtle.timingSafeEqual(ha, hb);
}
