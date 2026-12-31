/** Importar una lista de ventas: qué preguntar en cada renglón, cuántos se van a guardar y cómo leer el archivo. */
import type { ListaApi, RenglonLista, Respuestas } from './api';
import { fechaCorta, pesos } from './formato';
import { codigoDe, NOMBRE_ESTADO } from './tipos';

/** Con estas columnas la app no tiene que adivinar nada. El precio real casi nunca lo sabe Muse. */
export const PARA_MUSE = `Dame una lista de todo lo que he vendido en Marketplace, separada por comas y con este primer renglón:
producto,modelo,precio_publicado,precio_venta,fecha_venta,codigo_anuncio

Un renglón por artículo vendido. Si un dato lleva comas, ponlo entre comillas. En fecha_venta usa el formato 2026-12-30. En precio_venta pon en cuánto se vendió de verdad; si no lo sabes, déjalo vacío y no repitas ahí el precio publicado. En codigo_anuncio pon el código que termina la descripción, como R-0042, si lo tiene. No agregues texto antes ni después de la lista.`;

export const NOMBRE_DATO: Record<string, string> = {
  codigo_articulo: 'código del artículo',
  codigo_barras: 'código de barras',
  producto: 'nombre',
  descripcion: 'descripción',
  modelo: 'modelo',
  marca: 'marca',
  categoria: 'categoría',
  variante: 'variante',
  precio_publicado: 'precio publicado',
  precio_compra: 'precio de compra',
  precio_nuevo_ref: 'precio nuevo',
  precio_venta: 'precio real de venta',
  fecha_publicado: 'fecha en que se publicó',
  fecha_compra: 'fecha de compra',
  fecha_apartado: 'fecha en que se apartó',
  fecha_descartado: 'fecha en que se descartó',
  fecha_venta: 'fecha de venta',
  lugar_compra: 'dónde se compró',
  canal: 'dónde se vendió',
  envio_mxn: 'envío',
  otros_gastos_mxn: 'gastos',
  notas: 'notas',
  verificado_por: 'cómo se verificó',
  trae_cargador: 'trae cargador',
  trae_caja: 'trae caja',
  condicion: 'cómo está',
  estado: 'si se vendió o cómo está',
};

type Que = RenglonLista['que'];
type Grupo = { id: string; de: Que[]; titulo: string; ayuda?: string; /** Se ve completo desde el principio. */ abierto?: boolean };
/** Primero lo que necesita respuesta. */
const GRUPOS: Grupo[] = [
  { id: 'decidir', de: ['decidir'], titulo: 'Dime qué son', ayuda: 'Lo que dejes sin contestar no se guarda.', abierto: true },
  { id: 'precio', de: ['falta-precio'], titulo: '¿En cuánto se vendieron?', ayuda: 'La lista no dice el precio real. Lo que dejes vacío no se guarda.', abierto: true },
  { id: 'error', de: ['error'], titulo: 'Con algo mal', ayuda: 'No se guardan. Corrígelos y vuelve a traer la lista: lo ya guardado no se repite.', abierto: true },
  { id: 'vende', de: ['vende'], titulo: 'De tu inventario: pasan a vendidos' },
  { id: 'nueva', de: ['nueva'], titulo: 'Nuevas' },
  { id: 'cambia', de: ['cambia'], titulo: 'Se corrigen con la lista' },
  { id: 'repetida', de: ['repetida'], titulo: 'Ya guardadas' },
  { id: 'fuera', de: ['sin-vender', 'omitida'], titulo: 'No se guardan', ayuda: 'La lista dice que no se han vendido, o tú decidiste no guardarlas.' },
];

export const enGrupos = (renglones: RenglonLista[]) =>
  GRUPOS.map((g) => ({ ...g, renglones: renglones.filter((r) => g.de.includes(r.que)) })).filter((g) => g.renglones.length);

const LISTO: Que[] = ['nueva', 'vende', 'cambia'];
/** ¿Este renglón se va a guardar con lo que ya se contestó? */
export function seGuarda(r: RenglonLista, { decisiones, precios }: Respuestas): boolean {
  if (r.que === 'decidir') return decisiones[r.linea] !== undefined && decisiones[r.linea] !== 'omitir';
  if (r.que === 'falta-precio') return precios[r.linea] > 0;
  return LISTO.includes(r.que);
}
/** Necesita que Pablo conteste algo y todavía no lo hace. */
export const faltaContestar = (r: RenglonLista, { decisiones, precios }: Respuestas) =>
  (r.que === 'decidir' && decisiones[r.linea] === undefined) || (r.que === 'falta-precio' && !(precios[r.linea] > 0));

/** "Venta de $900 el 12 oct" */
export function resumenDe(r: RenglonLista): string {
  const que = r.tipo === 'compra' ? 'Compra' : 'Venta';
  const cuando = r.fecha ? ` el ${fechaCorta(r.fecha)}` : '';
  if (r.precio != null) return `${que} de ${pesos(r.precio)}${cuando}`;
  return r.que === 'falta-precio' ? `Vendido${cuando}${r.publicado ? ` · publicado en ${pesos(r.publicado)}` : ''}` : '';
}

type Guardado = NonNullable<RenglonLista['articulos']>[number];
function guardadoEn(a: Guardado): string {
  const compra = a.precio_compra == null ? null : `te costó ${pesos(a.precio_compra)}`;
  const venta = a.precio_venta == null || !a.fecha_venta ? NOMBRE_ESTADO[a.situacion].toLowerCase() : `vendido en ${pesos(a.precio_venta)} el ${fechaCorta(a.fecha_venta)}`;
  return [codigoDe(a.id), a.nombre, venta, compra].filter(Boolean).join(' · ');
}

const PREGUNTA: Record<NonNullable<RenglonLista['motivo']>, (r: RenglonLista) => string> = {
  parecida: () => 'Ya tienes guardada una venta muy parecida. ¿Es la misma?',
  'repetida-en-lista': (r) => `Viene dos veces en la lista${r.repetido ? ` (la otra, en el renglón ${r.repetido})` : ''}. ¿Es la misma?`,
  'sin-vender': (r) => (r.articulos?.length === 1 ? 'Tienes uno igual sin vender. ¿Es ese?' : 'Tienes varios iguales sin vender. ¿Es alguno de esos?'),
  'otro-nombre': (r) => `El código ${codigoDe(r.articulos![0].id)} es de un artículo con otro nombre. ¿Es ese?`,
  descartado: () => 'Ese artículo lo habías descartado. ¿Se vendió?',
  'otros-datos': () => 'Ese artículo ya está guardado con otros datos. ¿Cuáles valen?',
};
export const preguntaDe = (r: RenglonLista) => (r.motivo ? PREGUNTA[r.motivo](r) : '');

export type Decision = Respuestas['decisiones'][number];
export type Opcion = { valor: Decision; texto: string; detalle?: string };

/** Lo que se puede contestar en un renglón por decidir. Un artículo ya elegido en otro renglón no se vuelve a ofrecer. */
export function opcionesDe(r: RenglonLista, decisiones: Respuestas['decisiones']): Opcion[] {
  const enOtros = Object.entries(decisiones).flatMap(([linea, d]) => (Number(linea) === r.linea ? [] : [d]));
  const candidatos = (r.articulos ?? []).filter((a) => !enOtros.includes(a.id));
  if (r.motivo === 'otros-datos') {
    return [
      { valor: 'omitir', texto: 'Dejar los guardados', detalle: r.articulos?.map(guardadoEn)[0] },
      ...candidatos.map((a) => ({ valor: a.id, texto: 'Usar los de la lista', detalle: resumenDe(r) })),
    ];
  }
  const repetido = r.motivo === 'parecida' || r.motivo === 'repetida-en-lista';
  return [
    ...(repetido ? [{ valor: 'omitir' as const, texto: 'Es la misma: no guardarla otra vez' }] : []),
    ...candidatos.map((a) => ({
      valor: a.id,
      texto: a.fecha_venta || r.tipo === 'compra' ? 'Es este: corregirlo con lo que dice la lista' : 'Es este: marcarlo vendido',
      detalle: guardadoEn(a),
    })),
    { valor: 'nueva', texto: `Es otra ${r.tipo === 'compra' ? 'compra' : 'venta'}: guardarla aparte` },
    ...(repetido ? [] : [{ valor: 'omitir' as const, texto: 'No guardarlo' }]),
  ];
}

/** Después de guardar: cuántas quedaron, y la lista ya sin ellas entre lo pendiente. */
export function yaGuardada(lista: ListaApi): { guardadas: number; lista: ListaApi } {
  const renglones = lista.renglones.map((r) => (LISTO.includes(r.que) ? { ...r, que: 'repetida' as const, aviso: undefined } : r));
  return { guardadas: lista.renglones.filter((r) => LISTO.includes(r.que)).length, lista: { ...lista, renglones } };
}

const MAXIMO = 1024 * 1024;
/** El texto de un archivo. Excel lo guarda a veces en su propia codificación: sin esto, los acentos salen mal. */
export function textoDeArchivo(bytes: Uint8Array, comoUtf8: string): string {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) throw new Error('Ese archivo es de Excel. Ábrelo, elige «Guardar como», tipo CSV, y trae ese.');
  if (bytes.length > MAXIMO) throw new Error('La lista es demasiado grande: máximo 1 MB. Divídela en dos.');
  if (bytes.includes(0)) throw new Error('Ese archivo no es una lista. Busca uno que termine en .csv o .txt.');
  if (!comoUtf8.includes('\uFFFD')) return comoUtf8;
  let texto = '';
  for (let i = 0; i < bytes.length; i += 4096) texto += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return texto;
}
