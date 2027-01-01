/** El historial de un artículo, en palabras. */
import type { CambioArticulo } from './api';
import { fechaCorta, pesos } from './formato';
import { NOMBRE_CANAL, NOMBRE_CONDICION, NOMBRE_VERIFICADO, type Canal, type Condicion, type VerificadoPor } from './tipos';

type Valor = string | number;
const dinero = (v: Valor) => pesos(Number(v));
const dia = (v: Valor) => fechaCorta(String(v));
const siONo = (v: Valor) => (v ? 'sí' : 'no');

const CAMPOS: [campo: string, nombre: string, escribir: (v: Valor) => string][] = [
  ['producto', 'Artículo', String],
  ['precio_venta', 'Precio de venta', dinero],
  ['fecha_venta', 'Fecha de venta', dia],
  ['canal', 'Dónde se vendió', (v) => NOMBRE_CANAL[v as Canal]],
  ['precio_publicado', 'Precio publicado', dinero],
  ['fecha_publicado', 'Fecha en que se publicó', dia],
  ['enlace_anuncio', 'Enlace del anuncio', String],
  ['fecha_apartado', 'Fecha en que se apartó', dia],
  ['fecha_descartado', 'Fecha en que se descartó', dia],
  ['precio_compra', 'Precio de compra', dinero],
  ['fecha_compra', 'Fecha de compra', dia],
  ['lugar_compra', 'Lugar de compra', String],
  ['envio_mxn', 'Envío', dinero],
  ['otros_gastos_mxn', 'Gastos', dinero],
  ['condicion', 'Estado', (v) => NOMBRE_CONDICION[v as Condicion]],
  ['trae_cargador', 'Trae cargador', siONo],
  ['trae_caja', 'Trae caja', siONo],
  ['verificado_por', 'Modelo', (v) => NOMBRE_VERIFICADO[v as VerificadoPor]],
  ['notas', 'Notas', String],
];

function titulo([antes, despues]: CambioArticulo['datos'][string]): string {
  if (despues === 'vendido') return 'Vendido';
  if (despues === 'descartado') return 'Descartado';
  if (antes === 'vendido') return 'Se quitó la venta';
  if (antes === 'descartado') return 'Regresó al inventario';
  if (despues === 'apartado') return 'Apartado';
  if (antes === 'apartado') return 'Ya no está apartado';
  return despues === 'publicado' ? 'Publicado' : 'Se quitó de publicado';
}

/** Qué pasó y los datos que cambiaron: { titulo: 'Vendido', detalle: ['Precio de venta: $900'] }. */
export function enPalabras({ datos, fecha }: Pick<CambioArticulo, 'datos' | 'fecha'>): { titulo: string; detalle: string[] } {
  const diaDelCambio = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date(fecha));
  const detalle: string[] = [];
  for (const [campo, nombre, escribir] of CAMPOS) {
    if (!datos[campo]) continue;
    const [antes, despues] = datos[campo];
    // Una fecha del mismo día del cambio, o la que se quita junto con su precio, no dice nada nuevo.
    if (campo.startsWith('fecha_') && (despues === null || despues === diaDelCambio)) continue;
    if (despues === null) detalle.push(`${nombre}: se quitó${antes === null ? '' : ` (era ${escribir(antes)})`}`);
    else detalle.push(`${nombre}: ${antes === null ? '' : `${escribir(antes)} → `}${escribir(despues)}`);
  }
  return { titulo: datos.situacion ? titulo(datos.situacion) : 'Corrección', detalle };
}
