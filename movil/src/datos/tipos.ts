/** Tipos de la app. Siguen el modelo de D1 (`migrations/`); montos en pesos enteros. */
import { diasEntre } from './formato';

export type Condicion = 'sellado' | 'como_nuevo' | 'usado_bueno' | 'con_detalles';
/** Cómo se confirmó el modelo exacto. Sin esto el artículo no entra al inventario. */
export type VerificadoPor = 'codigo' | 'etiqueta' | 'confirmado';
export type Canal = 'en_persona' | 'marketplace' | 'otro';
export type Estado = 'inventario' | 'publicado' | 'apartado' | 'vendido' | 'descartado';

/** Una operación de compra/venta con los datos de su producto. */
export type Articulo = {
  id: number;
  productoId: number;
  nombre: string;
  marca: string | null;
  modelo: string | null;
  codigoBarras: string | null;
  /** Texto libre, guardado en minúsculas y sin acentos (ej. "consolas"). */
  categoria: string | null;
  condicion: Condicion | null;
  /** null = no se sabe. */
  traeCargador: boolean | null;
  traeCaja: boolean | null;
  /** Puede faltar en ventas que se apuntaron sin su compra. */
  precioCompra: number | null;
  fechaCompra: string | null;
  lugarCompra: string | null;
  envio: number;
  otrosGastos: number;
  /** En cuánto decidió venderlo; al publicarlo manda `precioPublicado`. */
  precioAprobado: number | null;
  precioPublicado: number | null;
  fechaPublicado: string | null;
  enlaceAnuncio: string | null;
  fechaApartado: string | null;
  /** El real, no el publicado: puede haber regateo. */
  precioVenta: number | null;
  fechaVenta: string | null;
  canal: Canal | null;
  fechaDescartado: string | null;
  verificadoPor: VerificadoPor;
  notas: string | null;
  fotos: number;
  portadaId: number | null;
  /** La primera foto mientras se sube. */
  fotoLocal: string | null;
  /** Momento en que se registró y del último cambio, según el servidor. */
  creadoEn: string;
  actualizadoEn: string;
};

export type Producto = {
  id: number;
  nombre: string;
  marca: string | null;
  categoria: string | null;
  modelo: string | null;
};

export type Foto = { id: number; tipo: string; orden: number };

export type Oferta = {
  titulo: string;
  tienda: string;
  precio: number;
  link: string;
  usado: boolean;
};

export type ResultadoEscaneo = {
  nombre: string;
  marca: string;
  categoria: string;
  /** Año de lanzamiento, si se conoce. Se muestra discreto junto a la marca. */
  lanzamiento?: number;
  nuevo: { min: number; mediana: number; max: number };
  usado: { min: number; mediana: number; max: number };
  ofertas: Oferta[];
};

/** Mismo criterio que la columna `situacion` del Worker. */
export function estadoDe(a: Articulo): Estado {
  if (a.fechaVenta) return 'vendido';
  if (a.fechaDescartado) return 'descartado';
  if (a.fechaApartado) return 'apartado';
  if (a.fechaPublicado) return 'publicado';
  return 'inventario';
}

/** Lo que tienes: ni vendido ni descartado. */
export const sinVender = (a: Articulo) => !a.fechaVenta && !a.fechaDescartado;

/** Se registró sin señal: el servidor todavía no le da su código. */
export const sinCodigo = (a: Articulo) => a.id < 0;

/** 42 → "R-0042": va al final del anuncio para relacionar anuncio, venta e inventario. */
export const codigoDe = (id: number) => (id < 0 ? 'Por guardar' : `R-${String(id).padStart(4, '0')}`);

/** Lo que gastaste en él además de comprarlo: envío, reparación… */
export const gastosDe = (a: Articulo) => a.envio + a.otrosGastos;

/** Compra más gastos. */
export const costoDe = (a: Articulo) => (a.precioCompra == null ? null : a.precioCompra + gastosDe(a));

export function gananciaDe(a: Articulo): number | null {
  const costo = costoDe(a);
  return a.precioVenta == null || costo == null ? null : a.precioVenta - costo;
}

/** Días que tardó en venderse, desde que lo compraste. */
export const diasEnVender = (a: Articulo) => (a.fechaVenta && a.fechaCompra ? diasEntre(a.fechaCompra, a.fechaVenta) : null);

export const NOMBRE_CONDICION: Record<Condicion, string> = {
  sellado: 'Sellado',
  como_nuevo: 'Como nuevo',
  usado_bueno: 'Usado, buen estado',
  con_detalles: 'Con detalles',
};

/** "Trae cargador y caja"; null si no se sabe o no trae nada. */
export function loQueTrae(a: Pick<Articulo, 'traeCargador' | 'traeCaja'>): string | null {
  const trae = [a.traeCargador ? 'cargador' : null, a.traeCaja ? 'caja' : null].filter(Boolean);
  return trae.length ? `Trae ${trae.join(' y ')}` : null;
}

export const NOMBRE_VERIFICADO: Record<VerificadoPor, string> = {
  codigo: 'Por el código de barras',
  etiqueta: 'Leído en la etiqueta',
  confirmado: 'Lo confirmaste tú',
};

export const NOMBRE_ESTADO: Record<Estado, string> = {
  inventario: 'Por publicar',
  publicado: 'Publicado',
  apartado: 'Apartado',
  vendido: 'Vendido',
  descartado: 'Descartado',
};

export const NOMBRE_CANAL: Record<Canal, string> = {
  en_persona: 'En persona',
  marketplace: 'Marketplace',
  otro: 'Otro',
};

/** "consolas" → "Consolas"; sin categoría → "Sin categoría". */
export function nombreCategoria(categoria: string | null): string {
  if (!categoria) return 'Sin categoría';
  return categoria.charAt(0).toUpperCase() + categoria.slice(1);
}

/** Operación tal como la devuelve el Worker (`SELECT_OPERACION`). */
export type OperacionApi = {
  id: number;
  producto_id: number;
  producto: string;
  marca: string | null;
  modelo: string | null;
  codigo_barras: string | null;
  categoria: string | null;
  condicion: Condicion | null;
  /** 1, 0 o null (no se sabe). */
  trae_cargador: number | null;
  trae_caja: number | null;
  precio_compra: number | null;
  fecha_compra: string | null;
  lugar_compra: string | null;
  envio_mxn: number;
  otros_gastos_mxn: number;
  precio_publicado: number | null;
  /** Estos dos faltan en las copias viejas del celular. */
  precio_aprobado?: number | null;
  enlace_anuncio?: string | null;
  fecha_publicado: string | null;
  fecha_apartado: string | null;
  precio_venta: number | null;
  fecha_venta: string | null;
  canal: Canal | null;
  fecha_descartado: string | null;
  verificado_por: VerificadoPor;
  notas: string | null;
  fotos: number;
  portada_id: number | null;
  /** Solo en el celular. */
  foto_local?: string;
  creado_en: string;
  actualizado_en: string;
};

const siONo = (v: number | null | undefined) => (v == null ? null : v === 1);

export function articuloDeApi(o: OperacionApi): Articulo {
  return {
    id: o.id,
    productoId: o.producto_id,
    nombre: o.producto,
    marca: o.marca,
    modelo: o.modelo,
    codigoBarras: o.codigo_barras,
    categoria: o.categoria,
    condicion: o.condicion,
    traeCargador: siONo(o.trae_cargador),
    traeCaja: siONo(o.trae_caja),
    precioCompra: o.precio_compra,
    fechaCompra: o.fecha_compra,
    lugarCompra: o.lugar_compra,
    envio: o.envio_mxn,
    otrosGastos: o.otros_gastos_mxn,
    precioAprobado: o.precio_aprobado ?? null,
    precioPublicado: o.precio_publicado,
    fechaPublicado: o.fecha_publicado,
    enlaceAnuncio: o.enlace_anuncio ?? null,
    fechaApartado: o.fecha_apartado,
    precioVenta: o.precio_venta,
    fechaVenta: o.fecha_venta,
    canal: o.canal,
    fechaDescartado: o.fecha_descartado,
    verificadoPor: o.verificado_por,
    notas: o.notas,
    fotos: o.fotos,
    portadaId: o.portada_id,
    fotoLocal: o.foto_local ?? null,
    creadoEn: o.creado_en,
    actualizadoEn: o.actualizado_en,
  };
}
