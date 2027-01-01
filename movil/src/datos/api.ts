/**
 * Llamadas al Worker de Revende. Toda llamada lleva el código del dispositivo en un encabezado;
 * ninguna llave de servicios externos vive en la app.
 */
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { leerCodigo } from './dispositivo';
import type { GuiaCruda } from './pokemon';
import type { Estado, Foto, OperacionApi, Producto, VerificadoPor } from './tipos';

/** Se puede cambiar con EXPO_PUBLIC_API_URL (por ejemplo http://127.0.0.1:8787 para probar en local). */
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'https://revende.molinapablo990.workers.dev';
export const ENCABEZADO_DISPOSITIVO = 'x-revende-dispositivo';

export type Respuesta<T> = { ok: true; datos: T } | { ok: false; error: string; status: number };

/** Lo registra EmparejadoProvider: si el Worker ya no acepta el código guardado, se vuelve a emparejar. */
let alRechazarCodigo: (() => void) | null = null;
export function cuandoSeRechaceElCodigo(fn: (() => void) | null) {
  alRechazarCodigo = fn;
}

/** `espera`: milisegundos antes de darlo por perdido, como si no hubiera señal. */
type Opciones = RequestInit & { espera?: number };

export async function llamar<T>(ruta: string, { espera = 90_000, ...opciones }: Opciones = {}, codigo?: string): Promise<Respuesta<T>> {
  const clave = codigo ?? (await leerCodigo());
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), espera);
  try {
    const r = await fetch(`${API_URL}${ruta}`, {
      ...opciones,
      signal: corte.signal,
      headers: { ...(opciones.headers ?? {}), ...(clave ? { [ENCABEZADO_DISPOSITIVO]: clave } : {}) },
    });
    const cuerpo = await r.json().catch(() => null);
    if (r.status === 401 && codigo === undefined) alRechazarCodigo?.();
    if (!r.ok || cuerpo?.ok === false) {
      return { ok: false, status: r.status, error: cuerpo?.error ?? `El servidor respondió ${r.status}.` };
    }
    return { ok: true, datos: cuerpo as T };
  } catch {
    return { ok: false, status: 0, error: 'No hay conexión con el servidor. Revisa tu internet.' };
  } finally {
    clearTimeout(reloj);
  }
}

/**
 * Bytes de una foto local para mandarla tal cual. En Android un Blob de `fetch(uri)` sale sin tipo y
 * el Worker la rechaza ("Manda una foto"); por eso se leen los bytes del archivo.
 */
async function bytesDeFoto(uri: string): Promise<ArrayBuffer> {
  if (Platform.OS === 'web') return (await fetch(uri)).arrayBuffer();
  return new File(uri).arrayBuffer();
}

/** Tipo de imagen según la extensión del archivo (por defecto JPEG). */
export function tipoDeFoto(uri: string): string {
  const u = uri.toLowerCase();
  if (u.endsWith('.png')) return 'image/png';
  if (u.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

const conJson = (metodo: string, cuerpo: unknown): RequestInit => ({
  method: metodo,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(cuerpo),
});

/** Confirma con el Worker que el código es correcto, sin guardarlo. */
export function probarCodigo(codigo: string) {
  return llamar<{ ok: true }>('/api/emparejar', {}, codigo);
}

// ---------- Historial ----------

/** Lo que cambió desde la última vez (`desde` es el cursor que dio el servidor); vacío = todo. `ids`, solo en la última página. */
export function sincronizarInventario(desde: string) {
  return llamar<{ articulos: OperacionApi[]; cursor: string; sigue: boolean; ids?: number[] }>(`/api/inventario?desde=${encodeURIComponent(desde)}`);
}

export function leerOperacion(id: number) {
  return llamar<{ operacion: OperacionApi }>(`/api/operaciones/${id}`);
}

/** Campos en el formato del Worker (snake_case). Solo se mandan los que cambian. */
export type CambiosOperacion = Partial<{
  enlace_anuncio: string | null;
  /** En cuánto decidió venderlo, antes de publicarlo: es el precio que ve Muse. */
  precio_aprobado: number | null;
  producto_id: number;
  condicion: string | null;
  precio_compra: number | null;
  fecha_compra: string | null;
  lugar_compra: string | null;
  envio_mxn: number;
  otros_gastos_mxn: number;
  precio_publicado: number | null;
  fecha_publicado: string | null;
  fecha_apartado: string | null;
  precio_venta: number | null;
  fecha_venta: string | null;
  canal: string | null;
  fecha_descartado: string | null;
  notas: string | null;
  verificado_por: VerificadoPor;
  /** null = no se sabe. */
  trae_cargador: boolean | null;
  trae_caja: boolean | null;
}>;

/** Con la misma `clave_unica` se guarda una sola vez, aunque el envío se repita. */
export function crearOperacion(datos: CambiosOperacion & { producto_id: number; clave_unica: string }, espera?: number) {
  return llamar<{ operacion: OperacionApi }>('/api/operaciones', { ...conJson('POST', datos), espera });
}

export type DatosProducto = {
  nombre: string;
  marca?: string | null;
  modelo?: string | null;
  categoria?: string | null;
  codigo_barras?: string | null;
};

/** `producto`: con el mismo nombre corrige ese producto en todos tus artículos; con otro, solo cambia este artículo. */
export function actualizarOperacion(id: number, cambios: CambiosOperacion & { producto?: DatosProducto }, espera?: number) {
  return llamar<{ operacion: OperacionApi }>(`/api/operaciones/${id}`, { ...conJson('PATCH', cambios), espera });
}

export function borrarOperacion(id: number) {
  return llamar<{ borrada: number }>(`/api/operaciones/${id}`, { method: 'DELETE' });
}

/** Si ya hay uno con ese nombre o ese código de barras, regresa ese. */
export function crearProducto(datos: DatosProducto, espera?: number) {
  return llamar<{ producto: Producto }>('/api/productos', { ...conJson('POST', datos), espera });
}

/** Qué cambió de un artículo, cuándo y quién lo cambió: { precio_publicado: [900, 850] } es antes y después. */
export type CambioArticulo = { id: number; fecha: string; origen: 'yo' | 'muse'; datos: Record<string, [string | number | null, string | number | null]> };

export function leerCambios(id: number) {
  return llamar<{ cambios: CambioArticulo[] }>(`/api/inventario/${id}/cambios`);
}

// ---------- Importar una lista de ventas ----------

export type RenglonLista = {
  linea: number;
  /** Qué pasa con él; 'decidir' = lo resuelve Pablo. */
  que: 'nueva' | 'vende' | 'cambia' | 'repetida' | 'omitida' | 'sin-vender' | 'error' | 'falta-precio' | 'decidir';
  tipo?: 'venta' | 'compra';
  /** Como venía escrito, y como se va a guardar. */
  titulo: string;
  nombre?: string;
  precio?: number;
  fecha?: string;
  /** Con 'falta-precio': en cuánto estaba publicado. El real lo confirma Pablo. */
  publicado?: number | null;
  error?: string;
  aviso?: string;
  motivo?: 'parecida' | 'repetida-en-lista' | 'sin-vender' | 'otro-nombre' | 'descartado' | 'otros-datos';
  /** El otro renglón igual. */
  repetido?: number;
  /** Lo guardado con lo que choca. */
  articulos?: {
    id: number;
    nombre: string;
    situacion: Estado;
    precio_compra: number | null;
    fecha_compra: string | null;
    precio_venta: number | null;
    fecha_venta: string | null;
  }[];
};
export type ListaApi = {
  guardada: boolean;
  /** Cómo se leyeron las fechas con números; null si no había. */
  orden: 'día/mes' | 'mes/día' | null;
  /** La columna que solo dice «Precio»: no se sabe si es el real o el publicado. */
  precioDudoso: string | null;
  columnas: { dato: string; columna: string }[];
  ignoradas: string[];
  renglones: RenglonLista[];
};
/** Lo que contestó Pablo sobre la lista. */
export type Respuestas = {
  /** Por renglón: guardarlo aparte, no guardarlo, o el artículo que es. */
  decisiones: Record<number, 'nueva' | 'omitir' | number>;
  /** Por renglón: en cuánto se vendió, si la lista no lo decía. */
  precios: Record<number, number>;
  /** Qué es la columna que solo dice «Precio». */
  precioEs?: 'venta' | 'publicado';
};

/** Sin `guarda` solo dice qué pasaría con cada renglón. */
export function importarLista(texto: string, respuestas: Respuestas, guarda: boolean) {
  return llamar<ListaApi>('/api/inventario/importar', conJson('POST', { texto, ...respuestas, guarda }));
}

// ---------- Fotos ----------

export function listarFotos(operacionId: number) {
  return llamar<{ fotos: Foto[] }>(`/api/operaciones/${operacionId}/fotos`);
}

/** Con la misma `clave` se guarda una sola vez. */
export async function subirFoto(operacionId: number, uri: string, tipo?: string, clave?: string) {
  return llamar<{ foto: Foto }>(`/api/operaciones/${operacionId}/fotos${clave ? `?clave=${clave}` : ''}`, {
    method: 'POST',
    headers: { 'Content-Type': tipo ?? tipoDeFoto(uri) },
    body: await bytesDeFoto(uri),
  });
}

/** Nuevo orden de las fotos de un artículo (la primera es la portada). */
export function ordenarFotos(operacionId: number, ids: number[]) {
  return llamar<{ fotos: Foto[] }>(`/api/operaciones/${operacionId}/fotos/orden`, conJson('POST', { ids }));
}

export function hacerPortada(fotoId: number) {
  return llamar<{ fotos: Foto[] }>(`/api/fotos/${fotoId}/portada`, { method: 'POST' });
}

export function borrarFoto(fotoId: number) {
  return llamar<{ fotos: Foto[] }>(`/api/fotos/${fotoId}`, { method: 'DELETE' });
}

/** Copia temporal en el celular de algo que está en el servidor (una foto, el respaldo), para compartirla. */
export async function descargar(ruta: string, nombre: string): Promise<string> {
  const clave = await leerCodigo();
  const headers: Record<string, string> = clave ? { [ENCABEZADO_DISPOSITIVO]: clave } : {};
  if (Platform.OS === 'web') {
    const r = await fetch(`${API_URL}${ruta}`, { headers });
    if (!r.ok) throw new Error('No se pudo descargar.');
    return URL.createObjectURL(await r.blob());
  }
  const archivo = await File.downloadFileAsync(`${API_URL}${ruta}`, new File(Paths.cache, nombre), { headers, idempotent: true });
  return archivo.uri;
}

/** Fuente para expo-image: la foto requiere el código del dispositivo en el encabezado. */
export function fuenteFoto(fotoId: number, codigo: string | null) {
  return { uri: `${API_URL}/api/fotos/${fotoId}`, headers: codigo ? { [ENCABEZADO_DISPOSITIVO]: codigo } : undefined };
}

// ---------- Búsqueda e identificación ----------

/** Oferta tal como la devuelve /api/precios. */
export type OfertaApi = {
  titulo: string;
  tienda: string;
  precio: number;
  link: string;
  usado: boolean;
  condicion: string;
  miniatura: string | null;
  aviso?: string;
};
type Resumen = { rango: { min: number; mediana: number; max: number } | null; ofertas: OfertaApi[] };
/** Mediana de nuevos y usados de búsquedas anteriores de la misma consulta (una por día, la más reciente primero). */
export type PrecioVisto = { fecha: string; nuevo: number | null; usado: number | null };
export type PreciosApi = {
  consulta: string;
  producto: string;
  imagen: string | null;
  nuevos: Resumen;
  usados: Resumen;
  total: number;
  cache: boolean;
  historial?: PrecioVisto[];
};

/** Google Shopping vía SerpApi: gasta 1 búsqueda si no está en la memoria de 24 h. */
export function buscarPrecios(consulta: string) {
  return llamar<PreciosApi>('/api/precios', conJson('POST', { consulta }));
}

export type ProductoCatalogo = {
  id: string;
  nombre: string;
  marca: string | null;
  modelo: string | null;
  color: string | null;
  lanzamiento: number | null;
  imagen: string | null;
  link: string;
  completo: boolean;
};
export type CatalogoApi = {
  productos: ProductoCatalogo[];
  precios: { fuente: string; link: string; total: number; precios: { precio: number; condicion: string; usado: boolean }[] } | null;
  /** Categoría que adivina Mercado Libre ("consolas de videojuegos"). */
  categoria?: string | null;
};

/** Catálogo de Mercado Libre (gratis). */
export function buscarCatalogo(q: string) {
  return llamar<CatalogoApi>(`/api/catalogo?q=${encodeURIComponent(q)}`);
}

export function buscarCodigo(codigo: string) {
  return llamar<{
    /** Como viene en el catálogo, casi siempre muy largo. */
    nombre: string;
    marca: string | null;
    modelo: string | null;
    /** Nombre corto con el que sí se encuentran precios ("JBL Flip 6"). */
    busqueda: string;
    fuente: string;
  }>(`/api/codigo?c=${encodeURIComponent(codigo)}`);
}

export type IdentificacionApi = {
  sugerido: string;
  candidatos: string[];
  catalogo: { id: number; nombre: string }[];
  precios: { titulo: string; tienda: string; precio: number; link: string }[];
};

export type ObjetoReconocido = {
  nombre: string;
  marca: string | null;
  /** El nombre es de una familia: la foto no alcanza para saber la versión. */
  familia: boolean;
  /** Solo se sabe qué es ("Logitech Mouse inalámbrico"), no cuál. */
  sinModelo: boolean;
  /** Números de modelo leídos en la etiqueta. */
  numeros: string[];
  /** Otros modelos posibles según la IA. */
  opciones: string[];
  /** Lo que ya corregiste cuando la IA dijo este mismo nombre. */
  corregidos: string[];
  confianza: number;
  /** [arriba, izquierda, abajo, derecha] de 0 a 1000. */
  recuadro: [number, number, number, number] | null;
};
export type ReconocimientoApi = {
  objetos: ObjetoReconocido[];
  proveedor: 'gemini' | 'respaldo';
  cache: boolean;
  /** Fotos consultadas hoy por proveedor. */
  uso: { gemini: number; 'gemini-dos': number; respaldo: number } | null;
};

/**
 * IA gratuita: aparatos que se ven en la foto. Varias fotos del mismo artículo van en una sola consulta.
 * `nueva` = se acaba de tomar: el servidor no la busca entre las que ya vio, y contesta antes.
 */
export async function reconocerFotos(uris: string[], nueva = false) {
  return mandarFotos<ReconocimientoApi>('/api/reconocer', uris, nueva ? ['nueva=1'] : []);
}

// Las fotos van pegadas una tras otra en una sola llamada; `tamanos` dice dónde corta cada una.
async function mandarFotos<T>(ruta: string, uris: string[], datos: string[] = []) {
  const fotos = await Promise.all(uris.map(async (u) => new Uint8Array(await bytesDeFoto(u))));
  const todas = new Uint8Array(fotos.reduce((n, f) => n + f.length, 0));
  let desde = 0;
  for (const f of fotos) {
    todas.set(f, desde);
    desde += f.length;
  }
  if (fotos.length > 1) datos = [...datos, `tamanos=${fotos.map((f) => f.length).join(',')}`];
  return llamar<T>(datos.length ? `${ruta}?${datos.join('&')}` : ruta, {
    method: 'POST',
    headers: { 'Content-Type': 'image/jpeg' },
    body: todas.buffer,
  });
}

/** Recuerda qué era en realidad, para ofrecerlo primero la próxima vez. */
export function guardarCorreccion(ia: string, correcto: string) {
  return llamar<{ guardada: boolean }>('/api/correcciones', conJson('POST', { ia, correcto }));
}

/** Google Lens vía SerpApi (1 búsqueda). La foto se manda reducida (JPEG). */
export async function identificarFoto(uri: string) {
  return llamar<IdentificacionApi>('/api/identificar', {
    method: 'POST',
    headers: { 'Content-Type': 'image/jpeg' },
    body: await bytesDeFoto(uri),
  });
}

export type CapturaApi = {
  id: number;
  precio: number;
  fecha: string;
  fuente: 'marketplace' | 'ml_usado' | 'otro';
  condicion: string | null;
  url: string | null;
};

export type ReferenciasApi = {
  producto: { id: number; nombre: string } | null;
  capturas?: CapturaApi[];
  resumen?: {
    ventas: { n: number; mediana: number; min: number; max: number } | null;
    capturas: { n: number; mediana: number; min: number; max: number } | null;
    todo: { n: number; mediana: number; min: number; max: number } | null;
    dias_mediana: number | null;
  };
  marketplace?: MarketplaceApi | null;
};

/** Lo que ya vendiste de este artículo (tu historial en D1, gratis). */
export function buscarReferencias(q: string, precioNuevo?: number) {
  const extra = precioNuevo ? `&precio_nuevo=${precioNuevo}` : '';
  return llamar<ReferenciasApi>(`/api/referencias?q=${encodeURIComponent(q)}${extra}`);
}

/** Precio de usado que viste publicado (Marketplace, Mercado Libre, etc.). */
export function crearCaptura(datos: { producto_id: number; precio: number; fuente: CapturaApi['fuente']; condicion?: string | null }) {
  return llamar<{ captura: CapturaApi }>('/api/capturas', conJson('POST', datos));
}

export type MedioApi = { precio: number; min: number; max: number; cuentan: number; fecha: string };
export type ValorArticuloApi = {
  id: number;
  precio: number | null;
  fuente: 'publicado' | 'google' | null;
  fecha: string | null;
  /** Último precio medio de usados en eBay; se actualiza cada noche. */
  medio: MedioApi | null;
  marketplace?: MarketplaceApi | null;
};
/** En cuánto se anuncia ese modelo en Marketplace, según lo que encontró Muse. */
export type MarketplaceApi = { precio: number; minimo: number; maximo: number; cuantos: number; fecha: string };

/** Lo que vale hoy cada artículo sin vender: precio publicado, precio medio y última mediana de usados en Google. No gasta búsquedas. */
export function valorInventario() {
  return llamar<{ articulos: ValorArticuloApi[] }>('/api/valor-inventario');
}

// ---------- Avisos y Muse ----------

export type PropuestaDeMuse = {
  que: 'vendido' | 'apartado' | 'modelo' | 'precio';
  cambios: CambiosOperacion & { producto?: DatosProducto };
  /** Lo que escribió Muse: por qué lo propone. */
  nota?: string;
};
type DeAviso = { id: number; creado_en: string; operacion_id: number | null; nombre: string | null };
export type AvisoApi = DeAviso &
  (
    | { tipo: 'dias'; dias: number; datos: object }
    | { tipo: 'precio'; datos: { antes: number; ahora: number } }
    | { tipo: 'propuesta'; datos: PropuestaDeMuse }
    | { tipo: 'ventas'; datos: { cuantas: number } }
  );

export function leerAvisos() {
  return llamar<{ avisos: AvisoApi[] }>('/api/avisos');
}

/** La lista de ventas que mandó Muse, para revisarla. */
export function leerListaDeAviso(id: number) {
  return llamar<{ aviso: { datos: { texto: string }; cerrado_en: string | null } }>(`/api/avisos/${id}`);
}

/** Con 'si' se aplica lo que propuso Muse; `cambios` es lo que Pablo corrigió al confirmarlo. */
export function contestarAviso(id: number, respuesta: 'visto' | 'si' | 'no', cambios?: CambiosOperacion) {
  return llamar<{ operacion: OperacionApi | null }>(`/api/avisos/${id}`, conJson('POST', { respuesta, cambios }));
}

export type ConexionesApi = {
  /** La que se le da a Muse. */
  direccion: string;
  conexiones: { id: string; nombre: string; desde: string }[];
  ultimo_uso: string | null;
};
export function leerConexiones() {
  return llamar<ConexionesApi>('/api/conector');
}

/** Código de un solo uso con el que Pablo autoriza a Muse. */
export function pedirCodigoDeConexion() {
  return llamar<{ direccion: string; codigo: string; vence: string }>('/api/conector', { method: 'POST' });
}

export function desconectar(id: string) {
  return llamar<ConexionesApi>(`/api/conector/${id}`, { method: 'DELETE' });
}

// ---------- Gastos del mes ----------

export type GastoApi = { id: number; concepto: string; monto: number; fecha: string };

export function listarGastos(mes: string) {
  return llamar<{ gastos: GastoApi[] }>(`/api/gastos?mes=${mes}`);
}

export function crearGasto(datos: { concepto: string; monto: number; fecha: string }) {
  return llamar<{ gasto: GastoApi }>('/api/gastos', conJson('POST', datos));
}

export function borrarGasto(id: number) {
  return llamar<{ borrado: number }>(`/api/gastos/${id}`, { method: 'DELETE' });
}

/** Búsquedas de SerpApi que quedan este mes. */
export function cuota() {
  return llamar<{ restantes: number; mensuales: number }>('/api/cuota');
}

// ---------- Cartas Pokémon ----------

export type CartaApi = {
  id: string;
  nombre: string;
  numero: string;
  total: number | null;
  expansion: string | null;
  lanzamiento: number | null;
  rareza: string | null;
  imagen: string | null;
  link: string | null;
  actualizado: string | null;
  precios: { variante: string; mercado: number | null; bajo: number | null; alto: number | null }[];
};
export type CambioApi = { usd_mxn: number; fecha: string; fuente: string } | null;

/** Todas las cartas con su precio del día. `tengo` es la fecha de la guía guardada: si es la misma no se vuelve a bajar. */
export function bajarGuiaPokemon(tengo: string | null) {
  return llamar<(GuiaCruda & { igual?: false }) | { igual: true; fecha: string }>(`/api/cartas/guia${tengo ? `?tengo=${encodeURIComponent(tengo)}` : ''}`);
}

/** IA gratuita: nombre en inglés y número de la carta de la foto. null si no es una carta Pokémon. */
export function leerFotoPokemon(uri: string) {
  return mandarFotos<{ carta: { nombre: string; numero: string; total: string; expansion: string | null } | null }>('/api/cartas/foto', [uri]);
}

type Recuadro = [number, number, number, number] | null;
export type CartaVista = { nombre: string; numero: string; total: string; recuadro: Recuadro };

/** Cámara en vivo: todas las cartas de la foto con su lugar, en una sola consulta. */
export function leerCartasEnVivo(uri: string) {
  return mandarFotos<{ cartas: CartaVista[]; uso: ReconocimientoApi['uso'] }>('/api/cartas/foto', [uri], ['varias=1', 'nueva=1']);
}

/** Respaldo mientras no hay guía en el celular: TCGdex (precios de TCGplayer en dólares) + tipo de cambio. Gratis. */
export function buscarCartas(nombre: string, numero: string) {
  const p = new URLSearchParams();
  if (nombre) p.set('nombre', nombre);
  if (numero) p.set('numero', numero);
  return llamar<{ cartas: CartaApi[]; cambio: CambioApi; fuente: string }>(`/api/cartas?${p}`);
}

// ---------- Tarjetas deportivas ----------

export type TarjetaDeportiva = {
  jugador: string;
  equipo?: string;
  deporte?: string;
  /** "2022" o temporada "2019-20". */
  anio: string;
  coleccion: string;
  numero: string;
  autografo: boolean;
  reliquia: boolean;
  novato?: boolean;
  /** "PSA 10", o null si está suelta (sin calificar). */
  nota: string | null;
  /** Color o acabado, escrito igual que en los precios; '' es la normal. */
  version: string;
};
export type OfertaDeportiva = {
  titulo: string;
  precio: number;
  dolares: number | null;
  envio: number | null;
  pais: string | null;
  link: string;
  imagen: string | null;
  version: string;
  nota: string | null;
  /** Por qué no cuenta (otro número, lote, otra colección…); null si cuenta. */
  aviso: string | null;
};
export type GrupoDeportiva = { version: string; nota: string | null; n: number; rango: { min: number; mediana: number; max: number } | null };
export type PreciosDeportiva = {
  versiones: { nombre: string; n: number }[];
  grupos: GrupoDeportiva[];
  ofertas: OfertaDeportiva[];
  tipoCambio: number | null;
  fuente: string;
  fecha: string;
};

/** IA gratuita: qué tarjeta es, por sus fotos (frente y reverso). null si no es una tarjeta deportiva. */
export function identificarDeportiva(uris: string[]) {
  return mandarFotos<{ tarjeta: TarjetaDeportiva | null }>('/api/deportivas', uris);
}

/** Una tarjeta en la cámara en vivo. El número y el año solo vienen si se ve el reverso o la etiqueta de la funda. */
export type DeportivaVista = TarjetaDeportiva & { lado: 'frente' | 'reverso'; enFunda: boolean; recuadro: Recuadro };

/** Cámara en vivo: todas las tarjetas de la foto con su lugar, en una sola consulta. */
export function leerDeportivasEnVivo(uri: string) {
  return mandarFotos<{ tarjetas: DeportivaVista[]; uso: ReconocimientoApi['uso'] }>('/api/deportivas', [uri], ['varias=1', 'nueva=1']);
}

/** Lo que piden hoy en eBay, separado por versión y calificación. Gratis: no gasta SerpApi. */
export function preciosDeportiva(t: TarjetaDeportiva) {
  const p = new URLSearchParams({ jugador: t.jugador, anio: t.anio, coleccion: t.coleccion, numero: t.numero });
  if (t.autografo) p.set('autografo', '1');
  if (t.reliquia) p.set('reliquia', '1');
  return llamar<PreciosDeportiva>(`/api/deportivas?${p}`);
}

// ---------- IA (Fase V8, oculta con FUNCIONES) ----------

export type InsightApi = {
  resultado: { veredicto: 'buena' | 'regular' | 'mala'; resumen: string; razones: string[]; riesgos: string[] };
  fuentes: { titulo: string; url: string }[];
};

export function pedirInsight(datos: { nombre: string; nuevo?: number; usado?: number; tus_ventas?: number }) {
  return llamar<InsightApi>('/api/insight', conJson('POST', datos));
}

export type AutenticidadApi = {
  resultado: { nivel: 'sin_alertas' | 'dudoso' | 'posible_imitacion'; resumen: string; señales: string[]; revisar: string[] };
};

export async function revisarAutenticidad(uri: string) {
  return llamar<AutenticidadApi>('/api/autenticidad', {
    method: 'POST',
    headers: { 'Content-Type': 'image/jpeg' },
    body: await bytesDeFoto(uri),
  });
}

// ---------- eBay (precio medio de usados) ----------

export type EbayApi = {
  total: number;
  /** Mediana de los que cuentan; null si son menos de 3. */
  rango: { min: number; mediana: number; max: number } | null;
  /** Anuncios que sí son este artículo y tienen un precio normal. */
  cuentan: number;
  /** Las versiones que más se anuncian con ese nombre ("… 3ª generación"), para elegir cuál es. */
  versiones?: { nombre: string; anuncios: number }[];
  tipoCambio: number | null;
  /** Cuándo se consultó eBay. */
  fecha: string;
  /** Se encontraron por el código de barras, no por el nombre. */
  porCodigo?: boolean;
  /** eBay no contestó: es el último precio medio guardado, sin sus anuncios. */
  guardado?: boolean;
  ofertas: {
    titulo: string;
    precio: number;
    dolares: number | null;
    condicion: string;
    pais: string | null;
    link: string;
    imagen: string | null;
    aviso?: string;
  }[];
  fuente: string;
};

/** Usados en eBay con envío a México, en pesos (convertidos por eBay). Con código busca primero el artículo exacto. Gratis. */
export function buscarEbay(q: string, codigo?: string | null) {
  return llamar<EbayApi>(`/api/ebay?q=${encodeURIComponent(q)}${codigo ? `&c=${encodeURIComponent(codigo)}` : ''}`);
}

// ---------- Ajustes y estado ----------

export type AjustesApi = {
  /** Cuánto cambia el precio medio según el estado, en %. */
  porcentaje_sellado: number;
  porcentaje_como_nuevo: number;
  porcentaje_usado_bueno: number;
  porcentaje_con_detalles: number;
  porcentaje_cargador: number;
  porcentaje_caja: number;
  /** A cuánto publicar, contra el precio medio, en %. */
  regla_publicar: number;
  /** Días que sirve el último precio medio si eBay no contesta. */
  dias_cache: number;
  /** Cámara en vivo: 1 = toma la foto sola, 0 = solo con el botón. */
  captura_automatica: number;
  /** Días publicado y cambio del precio medio (%) a partir de los que se avisa. */
  avisar_dias: number;
  avisar_cambio: number;
};

export function leerAjustes() {
  return llamar<{ ajustes: AjustesApi }>('/api/ajustes');
}

export function guardarAjustes(cambios: Partial<AjustesApi>) {
  return llamar<{ ajustes: AjustesApi }>('/api/ajustes', conJson('PATCH', cambios));
}

export type FuenteApi = {
  id: string;
  nombre: string;
  uso: string;
  situacion: 'bien' | 'falla' | 'sin-uso' | 'sin-llave';
  /** Última vez que contestó bien y última que falló. */
  bien: string | null;
  falla: string | null;
  error: string | null;
  /** Algo que conviene saber y no es una falla, como que se acabó lo gratis del día. */
  aviso?: string | null;
  /** Cómo va: en la cámara en vivo, cuánto tardó la última foto. */
  detalle?: string | null;
};
export type EstadoApi = {
  fuentes: FuenteApi[];
  busquedas: { restantes: number; mensuales: number; usadas: number; renovacion: string | null } | null;
  ia: { fotosHoy: number; respaldoHoy: number; respaldoPorcentaje: number } | null;
  guia: { fecha: string; cartas: number } | null;
};

/** Qué fuente, IA o tarea falló y cuándo, y cuánto queda de lo que tiene límite. No gasta consultas. */
export function leerEstado() {
  return llamar<EstadoApi>('/api/estado');
}

type FuenteDelCelular = 'camara-en-vivo' | 'lector-codigos' | 'lector-etiquetas';
const dicho = new Map<FuenteDelCelular, string | null>();

/**
 * Apunta en el servidor si algo del celular funcionó (null) o por qué no, y en cuál celular: se ve en la pantalla de estado.
 * Lo que ya dijo solo lo repite si no llegó.
 */
export function avisarDelCelular(fuente: FuenteDelCelular, falla: unknown) {
  const error = falla instanceof Error ? falla.message : falla === null ? null : String(falla);
  if (dicho.get(fuente) === error) return;
  dicho.set(fuente, error);
  const celular = Platform.OS === 'android' ? `${Platform.constants.Brand} ${Platform.constants.Model}, Android ${Platform.constants.Release}` : 'Navegador';
  void llamar('/api/estado', conJson('POST', { fuente, error: error && `${celular}: ${error}` })).then((r) => {
    if (!r.ok) dicho.delete(fuente);
  });
}

/** Cuánto tardó la última foto de la cámara en vivo: se ve en la pantalla de estado. */
export function avisarTiempos(detalle: string) {
  void llamar('/api/estado', conJson('POST', { fuente: 'camara-en-vivo', error: null, detalle }));
}
