// Lo que Muse puede hacer con el inventario (herramientas del conector, conector.js). Muse lee y apunta; no puede borrar, ni cambiar el
// modelo o el precio que puso Pablo. Si cree que algo se vendió, se apartó o es otro modelo, lo propone y Pablo decide en la app.
import { leerAjustes } from './ajustes.js';
import { proponer } from './avisos.js';
import { escribirCsv } from './csv.js';
import { enlacesDeFotos, fotoParaMuse } from './fotos.js';
import { cambiarArticulo, preciosMarketplace } from './historial.js';
import {
  codigoDe, enlace, ErrorDatos, fallar, fecha, hoyMexico, leerOperacion, opcion, pesos, SELECT_OPERACION, texto,
} from './operaciones.js';
import { normalizar } from './util.js';

const DIA = 24 * 60 * 60 * 1000;
const POR_PAGINA = 50;
const MAX_VENTAS = 200;
const MINIMO_ANUNCIOS = 3; // con menos no se da un precio típico, igual que en eBay

const ESTADOS = { inventario: 'por publicar', publicado: 'publicado', apartado: 'apartado', vendido: 'vendido' };
const CONDICIONES = { sellado: 'nuevo, sellado', como_nuevo: 'como nuevo', usado_bueno: 'usado, buen estado', con_detalles: 'usado, con detalles' };
const POR_ESTADO = {
  todos: '',
  por_publicar: 'AND o.fecha_publicado IS NULL AND o.fecha_apartado IS NULL',
  publicado: 'AND o.fecha_publicado IS NOT NULL AND o.fecha_apartado IS NULL',
  apartado: 'AND o.fecha_apartado IS NOT NULL',
  falta_precio_marketplace: '',
};

/** El artículo de un código como R-0042. Lo descartado es solo de Pablo: para Muse no existe. */
async function articuloDe(env, codigo) {
  const id = Number(/^\s*r?[\s-]*0*(\d{1,9})\s*$/i.exec(String(codigo ?? ''))?.[1] ?? 0);
  const op = id ? await leerOperacion(env, id) : null;
  return op && op.situacion !== 'descartado' ? op : fallar(`No hay ningún artículo con el código «${String(codigo ?? '').slice(0, 20)}». Usa listar_articulos para ver los códigos.`);
}

const miPrecio = (op) => op.precio_publicado ?? op.precio_aprobado;

/** Lo que ve Muse. Lo que costó y las notas son solo de Pablo. */
const resumen = (op, { marketplace = null, propuesta } = {}) => ({
  codigo: codigoDe(op.id),
  articulo: op.producto,
  marca: op.marca ?? undefined,
  modelo: op.modelo ?? undefined,
  estado: ESTADOS[op.situacion],
  condicion: CONDICIONES[op.condicion],
  incluye: [op.trae_cargador && 'cargador', op.trae_caja && 'caja'].filter(Boolean).join(' y ') || undefined,
  precio_de_venta: miPrecio(op) ?? 'Pablo todavía no lo decide',
  publicado_el: op.fecha_publicado ?? undefined,
  enlace_anuncio: op.enlace_anuncio ?? undefined,
  vendido_el: op.fecha_venta ?? undefined,
  vendido_en: op.precio_venta ?? undefined,
  fotos: op.fotos,
  precio_marketplace: marketplace,
  esperando_a_pablo: propuesta,
});

const propuestasDe = async (env) =>
  new Map(
    (
      await env.DB.prepare(
        `SELECT operacion_id AS id, group_concat(datos ->> 'que', ', ') AS que FROM avisos WHERE tipo = 'propuesta' AND cerrado_en IS NULL GROUP BY operacion_id`,
      ).all()
    ).results.map((r) => [r.id, r.que]),
  );

async function listar(env, { estado, pagina }) {
  const cual = opcion(estado, 'estado', Object.keys(POR_ESTADO)) ?? 'todos';
  const [{ results }, propuestas, { dias_cache }] = await Promise.all([
    env.DB.prepare(`${SELECT_OPERACION} WHERE o.fecha_venta IS NULL AND o.fecha_descartado IS NULL ${POR_ESTADO[cual]} ORDER BY o.id`).bind(hoyMexico()).all(),
    propuestasDe(env),
    leerAjustes(env),
  ]);
  const precios = await preciosMarketplace(env, results.map((o) => o.producto));
  let lista = results;
  if (cual === 'falta_precio_marketplace') {
    const viejo = new Date(Date.now() - dias_cache * DIA).toISOString();
    const vistos = new Set();
    lista = results.filter((o) => {
      const nombre = normalizar(o.producto);
      if (vistos.has(nombre) || precios.get(nombre)?.fecha >= viejo) return false;
      return vistos.add(nombre);
    });
  }
  const n = Math.max(1, Math.trunc(Number(pagina)) || 1);
  return {
    total: lista.length,
    siguiente_pagina: n * POR_PAGINA < lista.length ? n + 1 : undefined,
    articulos: lista.slice((n - 1) * POR_PAGINA, n * POR_PAGINA).map((o) => resumen(o, { marketplace: precios.get(normalizar(o.producto)), propuesta: propuestas.get(o.id) })),
  };
}

async function ver(env, { codigo }, origen) {
  const op = await articuloDe(env, codigo);
  const [precios, propuestas, fotos] = await Promise.all([preciosMarketplace(env, [op.producto]), propuestasDe(env), enlacesDeFotos(env, op.id, origen)]);
  return { ...resumen(op, { marketplace: precios.get(normalizar(op.producto)), propuesta: propuestas.get(op.id) }), fotos };
}

async function verFoto(env, { codigo, numero }) {
  const op = await articuloDe(env, codigo);
  const foto = await fotoParaMuse(env, op.id, Math.max(1, Math.trunc(Number(numero)) || 1));
  return foto ?? fallar(op.fotos ? `${codigoDe(op.id)} tiene ${op.fotos} ${op.fotos === 1 ? 'foto' : 'fotos'}.` : `${codigoDe(op.id)} no tiene fotos.`);
}

const noDelFuturo = (f) => (f && f > hoyMexico() ? fallar('Esa fecha todavía no llega') : f);
const yaContesto = { si: 'Pablo ya lo aceptó.', no: 'Pablo ya dijo que no. No lo vuelvas a proponer.' };
const esperando = (r) => (r.nueva ? 'Quedó propuesto. No cambia nada hasta que Pablo lo confirme en la app.' : (yaContesto[r.respuesta] ?? 'Ya estaba propuesto y Pablo no ha contestado.'));

async function marcarPublicado(env, { codigo, enlace_anuncio, precio, fecha: dia }) {
  const op = await articuloDe(env, codigo);
  if (op.fecha_venta) fallar(`${codigoDe(op.id)} ya está vendido.`);
  const dicho = pesos(precio, 'precio');
  const mio = miPrecio(op);
  const cambios = {};
  if (enlace_anuncio) cambios.enlace_anuncio = enlace(enlace_anuncio);
  if (!op.fecha_publicado) {
    if (!mio && !dicho) fallar('Falta el precio con el que quedó publicado.');
    Object.assign(cambios, { fecha_publicado: noDelFuturo(fecha(dia, 'fecha')) ?? hoyMexico(), precio_publicado: mio ?? dicho });
  }
  if (!Object.keys(cambios).length && !dicho) fallar('Ya estaba publicado. Manda el enlace del anuncio o el precio.');
  const quedo = Object.keys(cambios).length ? await cambiarArticulo(env, op.id, cambios, 'muse') : op;
  // El precio es de Pablo: si el anuncio dice otro, lo decide Pablo.
  const otro = dicho && mio && dicho !== mio ? await proponer(env, { id: op.id, que: 'precio', cambios: { precio_publicado: dicho } }) : null;
  return {
    ...resumen(quedo),
    aviso: otro ? `Pablo puso $${mio} y el anuncio dice $${dicho}. ${otro.respuesta === 'si' ? yaContesto.si : `Corrige el anuncio a $${mio}, salvo que Pablo te diga otra cosa.`}` : undefined,
  };
}

async function proponerEstado(env, { codigo, estado, precio, fecha: dia, nota }) {
  const op = await articuloDe(env, codigo);
  const que = opcion(estado, 'estado', ['apartado', 'vendido']) ?? fallar('Falta el estado: apartado o vendido');
  const cuando = noDelFuturo(fecha(dia, 'fecha'));
  const monto = pesos(precio, 'precio') || null;
  if (que === 'apartado') {
    if (op.fecha_venta) fallar(`${codigoDe(op.id)} ya está vendido.`);
    if (op.fecha_apartado) return 'Ya está apartado.';
  }
  if (que === 'vendido' && op.fecha_venta && (!monto || monto === op.precio_venta)) return `Ya está vendido, en $${op.precio_venta}.`;
  // El día va solo si Muse lo dijo: así la misma propuesta de mañana no parece otra.
  const cambios =
    que === 'apartado' ? { ...(cuando && { fecha_apartado: cuando }) } : { ...(monto && { precio_venta: monto }), ...(cuando && { fecha_venta: cuando }), canal: 'marketplace' };
  return esperando(await proponer(env, { id: op.id, que, cambios, nota: texto(nota, 'nota', 300) ?? undefined }));
}

async function proponerModelo(env, { codigo, modelo, motivo }) {
  const op = await articuloDe(env, codigo);
  const nombre = texto(modelo, 'modelo') ?? fallar('Falta el modelo');
  if (normalizar(nombre) === normalizar(op.producto)) return 'Es el mismo que ya tiene.';
  return esperando(await proponer(env, { id: op.id, que: 'modelo', cambios: { producto: { nombre }, verificado_por: 'confirmado' }, nota: texto(motivo, 'motivo', 300) ?? undefined }));
}

async function guardarPrecio(env, { codigo, precio, minimo, maximo, cuantos }) {
  const op = await articuloDe(env, codigo);
  const [medio, min, max] = [pesos(precio, 'precio'), pesos(minimo, 'minimo'), pesos(maximo, 'maximo')];
  const n = Math.trunc(Number(cuantos));
  if (!medio || !min || !max || !(n > 0)) fallar('Faltan datos: precio, minimo, maximo y cuantos');
  if (min > medio || medio > max) fallar('El precio debe estar entre el mínimo y el máximo');
  if (n < MINIMO_ANUNCIOS) fallar(`Con menos de ${MINIMO_ANUNCIOS} anuncios del mismo modelo no se guarda: no hay datos suficientes. No lo completes con modelos parecidos.`);
  await env.DB.prepare(
    `INSERT INTO precios_marketplace (consulta, precio, minimo, maximo, cuantos, fecha) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (consulta) DO UPDATE SET precio = excluded.precio, minimo = excluded.minimo, maximo = excluded.maximo, cuantos = excluded.cuantos, fecha = excluded.fecha`,
  )
    .bind(normalizar(op.producto), medio, min, max, n, new Date().toISOString())
    .run();
  return `Guardado para ${op.producto}: $${medio}, de ${n} anuncios.`;
}

const COLUMNAS_VENTAS = ['producto', 'modelo', 'marca', 'precio_publicado', 'precio_venta', 'fecha_venta', 'codigo_articulo', 'enlace_anuncio'];

/** Pasan por la misma revisión que una lista: Pablo resuelve lo repetido, lo que se contradice y los precios que faltan. */
async function registrarVentas(env, { ventas }) {
  if (!Array.isArray(ventas) || !ventas.length) fallar('Manda la lista de ventas');
  if (ventas.length > MAX_VENTAS) fallar(`Máximo ${MAX_VENTAS} ventas por envío; manda el resto en otro`);
  const csv = escribirCsv(
    COLUMNAS_VENTAS,
    ventas.map((v) => COLUMNAS_VENTAS.map((c) => texto(v?.[{ producto: 'articulo', codigo_articulo: 'codigo' }[c] ?? c], c, 500))),
  );
  const { meta } = await env.DB.prepare(`INSERT OR IGNORE INTO avisos (tipo, clave, datos) VALUES ('ventas', ?, ?)`)
    .bind(`ventas:${csv.length}:${await huella(csv)}`, JSON.stringify({ cuantas: ventas.length, texto: csv }))
    .run();
  return meta.changes ? `Llegaron ${ventas.length}. Entran a su historial cuando Pablo las revise en la app.` : 'Esa misma lista ya la habías mandado.';
}
const huella = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))).slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');

// ---------- Lo que se le explica a Muse ----------

const CODIGO = { type: 'string', description: 'Código del artículo, como R-0042. Está al final de la descripción de cada anuncio.' };
const PESOS = (description) => ({ type: 'integer', minimum: 0, description: `${description}, en pesos mexicanos.` });
const DIA_TEXTO = (description) => ({ type: 'string', description: `${description}, como 2026-12-31.` });
const objeto = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const LEE = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const ESCRIBE = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const HERRAMIENTAS = [
  {
    name: 'listar_articulos',
    title: 'Ver el inventario',
    description:
      'Los artículos que Pablo tiene sin vender, con su código, modelo ya verificado, estado y precio de venta. Usa estado=falta_precio_marketplace para saber de qué modelos hay que buscar precio en Marketplace.',
    inputSchema: objeto({ estado: { type: 'string', enum: Object.keys(POR_ESTADO), description: 'Cuáles ver. Si no lo pones, todos.' }, pagina: { type: 'integer', minimum: 1 } }),
    annotations: LEE,
    hacer: listar,
  },
  {
    name: 'ver_articulo',
    title: 'Ver un artículo',
    description: 'Los datos de un artículo para su anuncio y la dirección de sus fotos, que sirve dos horas. El modelo y el precio se usan tal cual.',
    inputSchema: objeto({ codigo: CODIGO }, ['codigo']),
    annotations: LEE,
    hacer: ver,
  },
  {
    name: 'ver_foto',
    title: 'Ver una foto',
    description: 'Una foto del artículo como imagen, por si no puedes abrir su dirección.',
    inputSchema: objeto({ codigo: CODIGO, numero: { type: 'integer', minimum: 1, description: 'Cuál foto. La 1 es la principal.' } }, ['codigo']),
    annotations: LEE,
    hacer: verFoto,
  },
  {
    name: 'marcar_publicado',
    title: 'Guardar el anuncio',
    description:
      'Cuando el anuncio ya está en Marketplace: guarda su enlace y marca el artículo como publicado. También sirve para agregar o corregir el enlace después. No publiques lo que no tenga precio de venta.',
    inputSchema: objeto(
      { codigo: CODIGO, enlace_anuncio: { type: 'string', description: 'Dirección completa del anuncio.' }, precio: PESOS('Precio que dice el anuncio'), fecha: DIA_TEXTO('Día en que se publicó; si no lo pones, hoy') },
      ['codigo'],
    ),
    annotations: ESCRIBE,
    hacer: marcarPublicado,
  },
  {
    name: 'proponer_estado',
    title: 'Proponer apartado o vendido',
    description:
      'Cuando en los chats de Marketplace veas que lo apartaron o que ya se vendió. Solo lo propone: Pablo confirma el estado y el monto. Pon el precio solo si en el chat quedó claro en cuánto se cerró; nunca pongas el publicado.',
    inputSchema: objeto(
      {
        codigo: CODIGO,
        estado: { type: 'string', enum: ['apartado', 'vendido'] },
        precio: PESOS('En cuánto se cerró la venta'),
        fecha: DIA_TEXTO('Día en que pasó'),
        nota: { type: 'string', maxLength: 300, description: 'Qué viste en el chat, en una frase y sin datos personales del comprador.' },
      },
      ['codigo', 'estado'],
    ),
    annotations: ESCRIBE,
    hacer: proponerEstado,
  },
  {
    name: 'proponer_modelo',
    title: 'Proponer otro modelo',
    description: 'Si por las fotos crees que el modelo está mal. No cambia nada: Pablo decide. Mientras, usa el modelo que ya tiene.',
    inputSchema: objeto(
      { codigo: CODIGO, modelo: { type: 'string', maxLength: 120, description: 'Nombre completo con marca y modelo.' }, motivo: { type: 'string', maxLength: 300, description: 'Qué viste en la foto.' } },
      ['codigo', 'modelo', 'motivo'],
    ),
    annotations: ESCRIBE,
    hacer: proponerModelo,
  },
  {
    name: 'guardar_precio_marketplace',
    title: 'Guardar precio de Marketplace',
    description:
      'Guarda en cuánto se anuncia usado ese modelo exacto en Marketplace, cerca de Pablo. Cuenta solo anuncios del mismo modelo, versión y capacidad, que funcionen y sin repetir; no los del propio Pablo. El precio es el de en medio (mediana), no el promedio. Con menos de 3 anuncios no lo guardes.',
    inputSchema: objeto(
      { codigo: CODIGO, precio: PESOS('Precio de en medio'), minimo: PESOS('El más barato que cuenta'), maximo: PESOS('El más caro que cuenta'), cuantos: { type: 'integer', minimum: 1, description: 'Cuántos anuncios contaste.' } },
      ['codigo', 'precio', 'minimo', 'maximo', 'cuantos'],
    ),
    annotations: ESCRIBE,
    hacer: guardarPrecio,
  },
  {
    name: 'registrar_ventas_anteriores',
    title: 'Registrar ventas anteriores',
    description:
      'Manda ventas que Pablo ya hizo en Marketplace y que no están en su historial. Pablo las revisa antes de que se guarden. En precio_venta pon en cuánto se vendió de verdad; si no lo sabes, no lo pongas y no repitas ahí el publicado.',
    inputSchema: objeto(
      {
        ventas: {
          type: 'array',
          minItems: 1,
          maxItems: MAX_VENTAS,
          items: objeto(
            {
              articulo: { type: 'string', description: 'Nombre del artículo.' },
              modelo: { type: 'string' },
              marca: { type: 'string' },
              precio_publicado: PESOS('Precio del anuncio'),
              precio_venta: PESOS('Precio real de la venta'),
              fecha_venta: DIA_TEXTO('Día de la venta'),
              codigo: { type: 'string', description: 'El código del anuncio, como R-0042, si lo tiene.' },
              enlace_anuncio: { type: 'string' },
            },
            ['articulo', 'fecha_venta'],
          ),
        },
      },
      ['ventas'],
    ),
    annotations: ESCRIBE,
    hacer: registrarVentas,
  },
];

export const INSTRUCCIONES = `Este es el inventario de Pablo, que compra y revende artículos usados en México. Es la única fuente de verdad: si algo no coincide con lo que ves en Marketplace, no lo corrijas por tu cuenta, propónlo.
- El modelo ya está verificado y el precio lo puso Pablo: úsalos tal cual en el anuncio.
- Al final de cada descripción va el código del artículo, como R-0042. Con él se relaciona el anuncio con el inventario.
- No inventes precios, fechas ni modelos. Si no sabes un dato, no lo mandes.
- No se puede borrar nada.`;

export const listaDeHerramientas = HERRAMIENTAS.map(({ hacer, ...h }) => h);

/** Hace lo que pidió Muse. Regresa el resultado como lo pide el protocolo; un dato mal puesto es un resultado con `isError`. */
export async function usarHerramienta(env, nombre, datos, origen) {
  const h = HERRAMIENTAS.find((x) => x.name === nombre);
  if (!h) return null;
  try {
    const r = await h.hacer(env, datos && typeof datos === 'object' ? datos : {}, origen);
    if (r?.type === 'image') return { content: [r] };
    return { content: [{ type: 'text', text: typeof r === 'string' ? r : JSON.stringify(r) }] };
  } catch (e) {
    if (!(e instanceof ErrorDatos)) throw e;
    return { content: [{ type: 'text', text: e.message }], isError: true };
  }
}
