// Revende 3, Fase 1: reconocer los aparatos de una foto con IA gratuita.
// Lo que sale de aquí siempre es "aproximado": la app lo verifica con etiqueta, código o Pablo.
// Para cambiar de proveedor o de orden basta con tocar PROVEEDORES.
import { esGenerico } from './coincide.js';
import { modelosDelNumero } from './ebay.js';
import { ENCABEZADO_DISPOSITIVO, json, normalizar, verificarAcceso } from './util.js';

const MODELO_GEMINI = 'gemini-3.1-flash-lite';
const MODELO_GEMINI_DOS = 'gemini-3.5-flash-lite';
const MODELO_RESPALDO = '@cf/google/gemma-4-26b-a4b-it';
const MAX_BYTES = 1.5 * 1024 * 1024; // por foto; la app las manda reducidas (~150-300 KB)
const MAX_FOTOS = 5;
const TIPOS = ['image/jpeg', 'image/png', 'image/webp'];
const VERSION = 'reconocer6'; // cambia si cambia la pregunta o la forma de la respuesta
const DIA = 24 * 60 * 60;
// Workers AI regala 10,000 neuronas al día. La app se detiene antes, para que nunca haya cobro.
const TOPE_NEURONAS = 9000;
const ESPERA_SEGUNDO = 5_000;
class RespuestaIlegible extends Error {}
const NEURONAS_DE_MAS = 45; // por foto, si no se sabe cuántas gastó

const PREGUNTA = `Identifica los aparatos electronicos de la foto. Para cada uno responde marca, modelo, candidatos, confianza (0 a 1) y recuadro [ymin,xmin,ymax,xmax] de 0 a 1000. Si la apariencia no permite distinguir la version exacta, pon en modelo la familia general y en candidatos los modelos posibles; si estas seguro, deja candidatos vacio. No adivines. Si no hay aparatos, responde la lista vacia. Responde SOLO JSON: {"objetos":[{"marca":"","modelo":"","candidatos":[],"confianza":0,"recuadro":[0,0,0,0]}]}`;

// Varias fotos del mismo artículo: juntas aciertan mucho más que la primera sola (el modelo suele venir
// abajo o atrás). Se pide el número impreso aparte del nombre comercial: muchas etiquetas solo dicen
// "Cordless Mouse" y un número, y es el número el que lo identifica.
const PREGUNTA_VARIAS = (n) => `Las ${n} fotos son del MISMO articulo electronico, visto por distintos lados. Identifica solo ese articulo (el que se repite), no lo que haya alrededor.
Primero lee el texto impreso en el, sobre todo la etiqueta de abajo o de atras. Responde:
- leido: los numeros que identifican el modelo, tal como se leen (M/N, Model, Modelo, P/N, FCC ID), el mas util primero. Nunca numeros de serie (S/N), MAC, PIN, redes ni contrasenas. Solo lo que de verdad se ve escrito en alguna foto: si ninguna muestra la etiqueta, lista vacia.
- marca.
- tipo: que es, en espanol y en pocas palabras ("Mouse inalambrico").
- modelo: el nombre comercial con el que se vende, deducido del numero leido o de la apariencia (por ejemplo "MX Revolution", "K360", "R8000"). Una descripcion como "Cordless Mouse", "Wireless Keyboard" o "Router" NO es un modelo, aunque venga impresa. Si no sabes el nombre comercial, deja modelo vacio.
- candidatos: si ni la etiqueta ni la apariencia distinguen la version exacta, los modelos posibles; si estas seguro, lista vacia. Algunos numeros de modelo los comparten varios productos.
- confianza (0 a 1) en el modelo.
No adivines ni inventes texto que no se lee. Responde SOLO JSON, sin explicaciones: {"objetos":[{"leido":[],"marca":"","tipo":"","modelo":"","candidatos":[],"confianza":0}]}`;
const preguntaPara = (fotos) => (fotos.length > 1 ? PREGUNTA_VARIAS(fotos.length) : PREGUNTA);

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

const ESQUEMA_VARIAS = structuredClone(ESQUEMA);
{
  const articulo = ESQUEMA_VARIAS.properties.objetos.items;
  delete articulo.properties.recuadro; // es un solo artículo: no hace falta ubicarlo
  articulo.properties = { leido: { type: 'ARRAY', items: TEXTO }, tipo: TEXTO, ...articulo.properties };
  articulo.required = Object.keys(articulo.properties);
}

// ---------- Proveedores: reciben las fotos en base64 y regresan { texto, neuronas? } o lanzan un error ----------

const fechaEn = (zona) => new Intl.DateTimeFormat('en-CA', { timeZone: zona }).format(new Date());

// Cada modelo de Gemini tiene su propia cuota gratis; si uno está saturado se prueba el otro.
const deGemini = (id, modelo, limite) => ({
  id,
  esGemini: true,
  hoy: () => fechaEn('America/Los_Angeles'), // la cuota gratis se reinicia a medianoche del Pacífico
  async disponible(env) {
    return Boolean(env.GEMINI_API_KEY) && !(await env.CACHE?.get(`pausa-${id}`));
  },
  async preguntar(env, fotos, tipo) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo(env)}:generateContent`, {
      method: 'POST',
      signal: AbortSignal.timeout(limite),
      headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [...fotos.map((data) => ({ inlineData: { mimeType: tipo, data } })), { text: preguntaPara(fotos) }] }],
        generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: fotos.length > 1 ? ESQUEMA_VARIAS : ESQUEMA },
      }),
    });
    if (!r.ok) {
      const detalle = await r.text();
      // Sin cuota: no insistir. Si se acabó la del día se vuelve a probar cada hora; si es la del minuto, en 60 s.
      if (r.status === 429) await env.CACHE?.put(`pausa-${id}`, '1', { expirationTtl: /PerDay/i.test(detalle) ? 3600 : 60 });
      throw new Error(`${id} respondió ${r.status}`);
    }
    const datos = await r.json();
    return { texto: (datos.candidates?.[0]?.content?.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join('') };
  },
});

const gemini = deGemini('gemini', (env) => env.IA_MODELO_GEMINI || MODELO_GEMINI, 9_000);
const geminiDos = deGemini('gemini-dos', () => MODELO_GEMINI_DOS, 10_000);

const workersAi = {
  id: 'respaldo',
  hoy: () => fechaEn('UTC'),
  async disponible(env) {
    if (!env.AI || !env.DB) return false; // sin contador no se usa: es lo que evita un cobro
    const fila = await env.DB.prepare('SELECT neuronas FROM uso_ia WHERE fecha = ? AND proveedor = ?').bind(this.hoy(), this.id).first();
    return (fila?.neuronas ?? 0) < TOPE_NEURONAS;
  },
  async preguntar(env, fotos, tipo) {
    const consulta = env.AI.run(MODELO_RESPALDO, {
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: preguntaPara(fotos) },
            ...fotos.map((f) => ({ type: 'image_url', image_url: { url: `data:${tipo};base64,${f}` } })),
          ],
        },
      ],
      temperature: 0,
      max_tokens: 1200,
      chat_template_kwargs: { enable_thinking: false },
    });
    let reloj;
    const limite = new Promise((_, no) => (reloj = setTimeout(() => no(new Error('El respaldo tardó demasiado')), 20_000)));
    const r = await Promise.race([consulta, limite]).finally(() => clearTimeout(reloj));
    // Si no reporta su consumo se cuenta de más (lo normal son 4 a 11), para no pasarse.
    return { texto: r?.response ?? r?.choices?.[0]?.message?.content ?? '', neuronas: r?.usage?.neurons ?? NEURONAS_DE_MAS * fotos.length };
  },
};

const PROVEEDORES = [gemini, geminiDos, workersAi];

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

// De lo leído en la etiqueta solo sirve lo que identifica el modelo; series, redes y claves nunca salen de aquí.
const DATO_PRIVADO = /\b(s\/?n|serial|serie|mac|pin|ssid|wpa2?|wep|key|clave|contrase\w*|password|imei|meid)\b/i;
const NO_ES_MODELO = /^(fcc( id)?|ic|pid|upc|ean|cmiit( id)?|can ices\S*)\b/i;
/** ["M/N: M-RBB93", "P/N: 852555-0000", "S/N: LZ1"] → ["M-RBB93"]; el número de parte solo si no hay otro. */
export function numerosLeidos(leido) {
  const modelos = [];
  const partes = [];
  for (const crudo of Array.isArray(leido) ? leido : [leido]) {
    const t = limpio(crudo);
    if (!t || DATO_PRIVADO.test(t) || NO_ES_MODELO.test(t)) continue;
    const m = /^(m\/n|model(?:o)?(?: ?(?:no|number|num)\.?)?|p\/n|part(?: ?(?:no|number)\.?)?)?\s*[:.#]?\s*(.+)$/i.exec(t);
    const valor = m[2].split(/[\s,;]+/)[0].replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
    if (valor.length < 3 || valor.length > 20 || !/\d/.test(valor)) continue;
    const deParte = /^p/i.test(m[1] ?? '');
    if (deParte) partes.push(valor);
    else if (/[a-z]/i.test(valor) || m[1]) modelos.push(valor);
  }
  return [...new Set(modelos.length ? modelos : partes)].slice(0, 3);
}

/** Valida lo que contestó la IA; lo que no cumple se descarta. null si no se pudo leer. */
export function leerObjetos(texto) {
  // El respaldo a veces agrega explicaciones o repite la respuesta: vale el primer bloque.
  const t = (/```(?:json)?\s*([\s\S]+?)```/.exec(String(texto))?.[1] ?? String(texto)).replace(/```json|```/g, '').trim();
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
      const marca = SIN_MARCA.test(normalizar(o?.marca)) ? null : limpio(o.marca);
      const numeros = numerosLeidos(o?.leido);
      let modelo = SIN_MARCA.test(normalizar(o?.modelo)) ? '' : limpio(o.modelo);
      // "Cordless Mouse" no es un modelo aunque venga impreso: vale más el número de la etiqueta.
      let deNumero = false;
      let sinModelo = !modelo || esGenerico(nombreCompleto(marca ?? '', modelo));
      if (sinModelo && numeros.length) {
        modelo = numeros[0];
        sinModelo = false;
        deNumero = true;
      }
      modelo ||= limpio(o?.tipo);
      if (!modelo) return null;
      let nombre = nombreCompleto(marca ?? '', modelo);
      const vistos = new Set();
      const opciones = (Array.isArray(o.candidatos) ? o.candidatos : [])
        .map((c) => limpio(c))
        .filter(Boolean)
        .map((c) => nombreCompleto(marca ?? '', c))
        .filter((c) => !esGenerico(c) && !vistos.has(normalizar(c)) && vistos.add(normalizar(c)))
        .slice(0, 6);
      // "N600" con WNDR3400 en la etiqueta y opciones WNDR3400v1, v2…: el número dice más que la familia.
      // Uno que ninguna opción trae (M-U0026) lo comparten varios modelos y no decide.
      const decide = numeros.find((n) => opciones.some((c) => normalizar(c).includes(normalizar(n))) && !normalizar(modelo).includes(normalizar(n)));
      if (decide) nombre = nombreCompleto(marca ?? '', decide);
      // Familia: hay varias versiones posibles y el nombre dado no es una de ellas ("Nighthawk").
      const familia = !decide && opciones.length > 0 && !opciones.some((c) => normalizar(c) === normalizar(nombre));
      const r = (Array.isArray(o.recuadro?.[0]) ? o.recuadro[0] : o.recuadro)?.map?.(Number);
      const recuadro =
        r?.length === 4 && r.every((n) => n >= 0 && n <= 1000) && r[2] > r[0] && r[3] > r[1] ? r : null;
      const confianza = Math.min(1, Math.max(0, Number(o.confianza) || 0));
      return { nombre, marca, familia, sinModelo, numeros, deNumero, opciones: opciones.filter((c) => normalizar(c) !== normalizar(nombre)), confianza, recuadro };
    })
    .filter(Boolean)
    // Primero el que ocupa más espacio en la foto.
    .sort((a, b) => area(b.recuadro) - area(a.recuadro))
    .slice(0, 12);
}

// El número de la etiqueta casi nunca es el nombre con el que se vende. Los anuncios que lo traen dicen
// cuáles son: corrige a la IA si dijo otro, y si lo comparten varios modelos, quedan como opciones.
async function conSuNumero(env, objeto) {
  const numero = objeto.numeros[0];
  // Si la IA ya dio ese número como modelo (M185, R8000) no hay nada que averiguar.
  if (!numero || (!objeto.deNumero && normalizar(objeto.nombre).includes(normalizar(numero)))) return objeto;
  const modelos = await modelosDelNumero(env, objeto.marca, numero).catch(() => []);
  if (!modelos.length) return objeto;
  const nombres = modelos.map((m) => nombreCompleto(objeto.marca ?? '', m));
  const junto = (t) => normalizar(t).replace(/[^a-z0-9]/g, '');
  const esUno = nombres.some((n) => junto(objeto.nombre).includes(junto(n)) || junto(n).includes(junto(objeto.nombre)));
  // Si la etiqueta trae el nombre comercial tal cual ("B100" además de "M-U0026"), ese manda.
  const impreso = objeto.numeros.some((n) => junto(objeto.nombre).endsWith(junto(n)));
  const nombre = esUno || (impreso && objeto.numeros.length > 1) ? objeto.nombre : nombres[0];
  const vistos = new Set([junto(nombre)]);
  const opciones = [...nombres, ...(nombre === objeto.nombre ? [] : [objeto.nombre]), ...objeto.opciones].filter((o) => !vistos.has(junto(o)) && vistos.add(junto(o)));
  return { ...objeto, nombre, familia: false, opciones: opciones.slice(0, 6) };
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

/** Corta el cuerpo en fotos según `?tamanos=` (bytes de cada una). null si no cuadra. */
export function separarFotos(bytes, tamanos) {
  if (!tamanos) return [bytes];
  const partes = tamanos.split(',').map(Number);
  if (partes.length > MAX_FOTOS || partes.some((n) => !Number.isInteger(n) || n <= 0)) return null;
  if (partes.reduce((a, b) => a + b, 0) !== bytes.length) return null;
  let desde = 0;
  return partes.map((n) => bytes.subarray(desde, (desde += n)));
}

/**
 * POST /api/reconocer → { objetos, proveedor, cache, uso }. El cuerpo es una foto, o varias del mismo
 * artículo pegadas una tras otra con `?tamanos=12345,23456`. Siempre es una sola consulta a la IA.
 */
export async function reconocer(request, env) {
  if (request.method !== 'POST') return json({ ok: false, error: 'Usa POST' }, 405);
  const sinPermiso = await soloDispositivo(request, env);
  if (sinPermiso) return sinPermiso;

  const tipo = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!TIPOS.includes(tipo)) return json({ ok: false, error: 'Manda una foto (JPG, PNG o WebP)' }, 415);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length) return json({ ok: false, error: 'La foto llegó vacía. Intenta de nuevo.' }, 400);
  const tamanos = new URL(request.url).searchParams.get('tamanos') || '';
  const fotos = separarFotos(bytes, tamanos);
  if (!fotos) return json({ ok: false, error: 'Las fotos llegaron incompletas. Intenta de nuevo.' }, 400);
  if (fotos.some((f) => f.length > MAX_BYTES)) return json({ ok: false, error: 'La foto es demasiado grande' }, 413);

  const responder = async ({ objetos, proveedor }, cache) =>
    json({ ok: true, objetos: await conCorrecciones(env, objetos), proveedor, cache, uso: await usoDeHoy(env) });

  const clave = `${VERSION}:${fotos.length > 1 ? `${tamanos}:` : ''}${await huella(bytes)}`;
  const guardado = await env.CACHE?.get(clave, 'json');
  if (guardado) return responder(guardado, true);

  const enBase64 = fotos.map(aBase64);
  const intentar = async (p) => {
    if (!(await p.disponible(env))) throw new Error(`${p.id} no está disponible`);
    try {
      const { texto, neuronas } = await p.preguntar(env, enBase64, tipo);
      const objetos = leerObjetos(texto);
      await contar(env, p, { fallo: !objetos, neuronas });
      if (!objetos) throw new RespuestaIlegible(`${p.id} contestó algo ilegible`);
      return { objetos, p };
    } catch (e) {
      console.error('reconocer', String(e).slice(0, 200));
      if (!(e instanceof RespuestaIlegible)) await contar(env, p, { fallo: true, neuronas: p === workersAi ? NEURONAS_DE_MAS * fotos.length : 0 });
      throw e;
    }
  };
  // Si el primer Gemini falla o no contesta en 5 s se pregunta también al segundo; vale el que conteste
  // antes. El respaldo, que se equivoca más, solo si ninguno pudo.
  const primero = intentar(gemini);
  const segundo = Promise.race([primero.then(() => true, () => false), new Promise((r) => setTimeout(() => r(false), ESPERA_SEGUNDO))]).then((listo) =>
    listo ? primero : intentar(geminiDos),
  );
  const visto = await Promise.any([primero, segundo])
    .catch(() => intentar(workersAi))
    .catch(() => null);
  if (visto) {
    const { objetos, p } = visto;
    if (objetos[0]) objetos[0] = await conSuNumero(env, objetos[0]);
    const resultado = { objetos: objetos.map(({ deNumero, ...o }) => o), proveedor: p.esGemini ? 'gemini' : p.id };
    // Lo del respaldo se recuerda poco, para volver a preguntarle a Gemini cuando se pueda.
    await env.CACHE?.put(clave, JSON.stringify(resultado), { expirationTtl: p.esGemini ? 7 * DIA : 3600 });
    return responder(resultado, false);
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
