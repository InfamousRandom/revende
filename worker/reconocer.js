// Revende 3, Fase 1: reconocer los aparatos de una foto con IA gratuita.
// Lo que sale de aquí siempre es "aproximado": la app lo verifica con etiqueta, código o Pablo.
// Para cambiar de proveedor o de orden basta con tocar PROVEEDORES.
import { ENCABEZADO_DISPOSITIVO, json, normalizar, verificarAcceso } from './util.js';

const MODELO_GEMINI = 'gemini-3.1-flash-lite';
const MODELO_RESPALDO = '@cf/google/gemma-4-26b-a4b-it';
const MAX_BYTES = 1.5 * 1024 * 1024; // la app la manda reducida (~150-300 KB)
const TIPOS = ['image/jpeg', 'image/png', 'image/webp'];
const VERSION = 'reconocer2'; // cambia si cambia la pregunta o la forma de la respuesta
const DIA = 24 * 60 * 60;
// Workers AI regala 10,000 neuronas al día. La app se detiene antes, para que nunca haya cobro.
const TOPE_NEURONAS = 9000;
const PAUSA_GEMINI = 'gemini-pausa';

const PREGUNTA = `Identifica los aparatos electronicos de la foto. Para cada uno responde marca, modelo, candidatos, confianza (0 a 1) y recuadro [ymin,xmin,ymax,xmax] de 0 a 1000. Si la apariencia no permite distinguir la version exacta, pon en modelo la familia general y en candidatos los modelos posibles; si estas seguro, deja candidatos vacio. No adivines. Si no hay aparatos, responde la lista vacia. Responde SOLO JSON: {"objetos":[{"marca":"","modelo":"","candidatos":[],"confianza":0,"recuadro":[0,0,0,0]}]}`;

const TEXTO = { type: 'STRING' };
const ESQUEMA = {
  type: 'OBJECT',
  required: ['objetos'],
  properties: {
    objetos: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        required: ['marca', 'modelo', 'candidatos', 'confianza', 'recuadro'],
        properties: {
          marca: TEXTO,
          modelo: TEXTO,
          candidatos: { type: 'ARRAY', items: TEXTO },
          confianza: { type: 'NUMBER' },
          recuadro: { type: 'ARRAY', items: { type: 'INTEGER' }, minItems: 4, maxItems: 4 },
        },
      },
    },
  },
};

// ---------- Proveedores: reciben la foto en base64 y regresan { texto, neuronas? } o lanzan un error ----------

const fechaEn = (zona) => new Intl.DateTimeFormat('en-CA', { timeZone: zona }).format(new Date());

const gemini = {
  id: 'gemini',
  hoy: () => fechaEn('America/Los_Angeles'), // la cuota gratis se reinicia a medianoche del Pacífico
  async disponible(env) {
    return Boolean(env.GEMINI_API_KEY) && !(await env.CACHE?.get(PAUSA_GEMINI));
  },
  async preguntar(env, base64, tipo) {
    const pedir = () =>
      fetch(`https://generativelanguage.googleapis.com/v1beta/models/${env.IA_MODELO_GEMINI || MODELO_GEMINI}:generateContent`, {
        method: 'POST',
        signal: AbortSignal.timeout(12_000),
        headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ inlineData: { mimeType: tipo, data: base64 } }, { text: PREGUNTA }] }],
          generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: ESQUEMA },
        }),
      });
    let r = await pedir();
    if (r.status === 503) {
      await new Promise((listo) => setTimeout(listo, 1000));
      r = await pedir();
    }
    if (!r.ok) {
      const detalle = await r.text();
      // Sin cuota: no insistir. Si se acabó la del día se vuelve a probar cada hora; si es la del minuto, en 60 s.
      if (r.status === 429) await env.CACHE?.put(PAUSA_GEMINI, '1', { expirationTtl: /PerDay/i.test(detalle) ? 3600 : 60 });
      throw new Error(`Gemini respondió ${r.status}`);
    }
    const datos = await r.json();
    return { texto: (datos.candidates?.[0]?.content?.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join('') };
  },
};

const workersAi = {
  id: 'respaldo',
  hoy: () => fechaEn('UTC'),
  async disponible(env) {
    if (!env.AI || !env.DB) return false; // sin contador no se usa: es lo que evita un cobro
    const fila = await env.DB.prepare('SELECT neuronas FROM uso_ia WHERE fecha = ? AND proveedor = ?').bind(this.hoy(), this.id).first();
    return (fila?.neuronas ?? 0) < TOPE_NEURONAS;
  },
  async preguntar(env, base64, tipo) {
    const r = await env.AI.run(MODELO_RESPALDO, {
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: PREGUNTA },
            { type: 'image_url', image_url: { url: `data:${tipo};base64,${base64}` } },
          ],
        },
      ],
      temperature: 0,
      max_tokens: 1200,
      chat_template_kwargs: { enable_thinking: false },
    });
    // Si no reporta su consumo se cuenta de más (lo normal son 4 a 11), para no pasarse.
    return { texto: r?.response ?? r?.choices?.[0]?.message?.content ?? '', neuronas: r?.usage?.neurons ?? 45 };
  },
};

const PROVEEDORES = [gemini, workersAi];

async function contar(env, proveedor, { fallo = false, neuronas = 0 } = {}) {
  if (!env.DB) return;
  await env.DB.prepare(
    `INSERT INTO uso_ia (fecha, proveedor, usos, fallos, neuronas) VALUES (?1, ?2, 1, ?3, ?4)
     ON CONFLICT (fecha, proveedor) DO UPDATE SET usos = usos + 1, fallos = fallos + ?3, neuronas = neuronas + ?4`,
  )
    .bind(proveedor.hoy(), proveedor.id, fallo ? 1 : 0, neuronas)
    .run();
}

// ---------- Limpieza de la respuesta ----------

const limpio = (t) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
const SIN_MARCA = /^(desconocid[ao]|unknown|generic[ao]?|sin marca|n\/?a|no identificad[ao]|-)?$/;

/** "Google" + "Google Home" → "Google Home"; "Blue Microphones" + "Yeti" → "Blue Microphones Yeti". */
export function nombreCompleto(marca, modelo) {
  const primera = normalizar(marca).split(' ')[0];
  return !primera || normalizar(modelo).split(' ').includes(primera) ? modelo : `${marca} ${modelo}`;
}

/** Valida lo que contestó la IA; lo que no cumple se descarta. null si no se pudo leer. */
export function leerObjetos(texto) {
  const t = String(texto).replace(/```json|```/g, '').trim();
  let datos;
  try {
    datos = JSON.parse(t);
  } catch {
    return null;
  }
  const lista = Array.isArray(datos) ? datos : datos?.objetos;
  if (!Array.isArray(lista)) return null;

  return lista
    .map((o) => {
      const modelo = limpio(o?.modelo);
      if (!modelo) return null;
      const marca = SIN_MARCA.test(normalizar(o.marca)) ? null : limpio(o.marca);
      const nombre = nombreCompleto(marca ?? '', modelo);
      const vistos = new Set();
      const opciones = (Array.isArray(o.candidatos) ? o.candidatos : [])
        .map((c) => limpio(c))
        .filter(Boolean)
        .map((c) => nombreCompleto(marca ?? '', c))
        .filter((c) => !vistos.has(normalizar(c)) && vistos.add(normalizar(c)))
        .slice(0, 6);
      // Familia: hay varias versiones posibles y el nombre dado no es una de ellas ("Nighthawk").
      const familia = opciones.length > 0 && !opciones.some((c) => normalizar(c) === normalizar(nombre));
      const r = (Array.isArray(o.recuadro?.[0]) ? o.recuadro[0] : o.recuadro)?.map?.(Number);
      const recuadro =
        r?.length === 4 && r.every((n) => n >= 0 && n <= 1000) && r[2] > r[0] && r[3] > r[1] ? r : null;
      const confianza = Math.min(1, Math.max(0, Number(o.confianza) || 0));
      return { nombre, marca, familia, opciones: opciones.filter((c) => normalizar(c) !== normalizar(nombre)), confianza, recuadro };
    })
    .filter(Boolean)
    // Primero el que ocupa más espacio en la foto.
    .sort((a, b) => area(b.recuadro) - area(a.recuadro))
    .slice(0, 12);
}

const area = (r) => (r ? (r[2] - r[0]) * (r[3] - r[1]) : 0);

function aBase64(bytes) {
  let binario = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binario);
}

const huella = async (bytes) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');

// Lo que Pablo ya corrigió cuando la IA dijo este mismo nombre.
async function conCorrecciones(env, objetos) {
  if (!env.DB) return objetos.map((o) => ({ ...o, corregidos: [] }));
  return Promise.all(
    objetos.map(async (o) => {
      const { results } = await env.DB.prepare('SELECT correcto FROM correcciones WHERE ia_clave = ? ORDER BY veces DESC, actualizado_en DESC LIMIT 3')
        .bind(normalizar(o.nombre))
        .all();
      return { ...o, corregidos: results.map((r) => r.correcto) };
    }),
  );
}

async function usoDeHoy(env) {
  if (!env.DB) return null;
  const filas = await env.DB.batch(
    PROVEEDORES.map((p) => env.DB.prepare('SELECT usos FROM uso_ia WHERE fecha = ? AND proveedor = ?').bind(p.hoy(), p.id)),
  );
  return Object.fromEntries(PROVEEDORES.map((p, i) => [p.id, filas[i].results[0]?.usos ?? 0]));
}

// ---------- Rutas ----------

// Rutas nuevas: exigen siempre el código del dispositivo (no basta con venir de la web vieja).
async function soloDispositivo(request, env) {
  if (!request.headers.has(ENCABEZADO_DISPOSITIVO)) return json({ ok: false, error: 'Falta el código del dispositivo.' }, 401);
  return verificarAcceso(request, env);
}

/** POST /api/reconocer (foto) → { objetos, proveedor, cache, uso } */
export async function reconocer(request, env) {
  if (request.method !== 'POST') return json({ ok: false, error: 'Usa POST' }, 405);
  const sinPermiso = await soloDispositivo(request, env);
  if (sinPermiso) return sinPermiso;

  const tipo = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!TIPOS.includes(tipo)) return json({ ok: false, error: 'Manda una foto (JPG, PNG o WebP)' }, 415);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length) return json({ ok: false, error: 'La foto llegó vacía. Intenta de nuevo.' }, 400);
  if (bytes.length > MAX_BYTES) return json({ ok: false, error: 'La foto es demasiado grande' }, 413);

  const responder = async ({ objetos, proveedor }, cache) =>
    json({ ok: true, objetos: await conCorrecciones(env, objetos), proveedor, cache, uso: await usoDeHoy(env) });

  const clave = `${VERSION}:${await huella(bytes)}`;
  const guardado = await env.CACHE?.get(clave, 'json');
  if (guardado) return responder(guardado, true);

  const base64 = aBase64(bytes);
  for (const p of PROVEEDORES) {
    if (!(await p.disponible(env))) continue;
    try {
      const { texto, neuronas } = await p.preguntar(env, base64, tipo);
      const objetos = leerObjetos(texto);
      await contar(env, p, { fallo: !objetos, neuronas });
      if (!objetos) continue;
      const resultado = { objetos, proveedor: p.id };
      // Lo del respaldo se recuerda poco, para volver a preguntarle a Gemini cuando se pueda.
      await env.CACHE?.put(clave, JSON.stringify(resultado), { expirationTtl: p === gemini ? 7 * DIA : 3600 });
      return responder(resultado, false);
    } catch (e) {
      console.error('reconocer', p.id, String(e).slice(0, 200));
      await contar(env, p, { fallo: true });
    }
  }
  return json({ ok: false, error: 'La IA gratuita no está disponible en este momento.' }, 503);
}

/** POST /api/correcciones { ia, correcto }: la IA dijo una cosa y era otra. */
export async function corregir(request, env) {
  if (request.method !== 'POST') return json({ ok: false, error: 'Usa POST' }, 405);
  const sinPermiso = await soloDispositivo(request, env);
  if (sinPermiso) return sinPermiso;
  if (!env.DB) return json({ ok: false, error: 'Falta configurar la base de datos (D1)' }, 500);
  const c = await request.json().catch(() => null);
  const ia = normalizar(c?.ia).slice(0, 120);
  const correcto = String(c?.correcto ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!ia || correcto.length < 2) return json({ ok: false, error: 'Falta el modelo correcto' }, 400);
  if (normalizar(correcto) === ia) return json({ ok: true, guardada: false });
  await env.DB.prepare(
    `INSERT INTO correcciones (ia_clave, correcto) VALUES (?, ?)
     ON CONFLICT (ia_clave, correcto) DO UPDATE SET veces = veces + 1, actualizado_en = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
  )
    .bind(ia, correcto)
    .run();
  return json({ ok: true, guardada: true });
}
