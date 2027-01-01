/** Cuentas de las ventas de un mes. Nada se estima: lo que no dice cuánto costó no entra a la ganancia. */
import { mediana } from './decision';
import { gananciaTotal } from './inventario';
import { diasEnVender, gananciaDe, type Articulo } from './tipos';
import { mismoModelo } from './ventas';

export type Mes = { mes: string; data: Articulo[] };

/** Lo vendido, del mes más reciente al más viejo. `siempre`: un mes que se ve aunque esté vacío. */
export function ventasPorMes(articulos: Articulo[], siempre?: string): Mes[] {
  const meses = new Map<string, Articulo[]>();
  if (siempre) meses.set(siempre, []);
  const vendidos = articulos.filter((a) => a.fechaVenta && a.precioVenta != null);
  for (const a of vendidos.sort((x, y) => y.fechaVenta!.localeCompare(x.fechaVenta!) || y.id - x.id)) {
    const mes = a.fechaVenta!.slice(0, 7);
    if (!meses.has(mes)) meses.set(mes, []);
    meses.get(mes)!.push(a);
  }
  return [...meses].map(([mes, data]) => ({ mes, data })).sort((x, y) => y.mes.localeCompare(x.mes));
}

/** `ganancia`: null si ninguna venta dice cuánto costó. `dias`: lo que se suele tardar en venderse. */
export function resumenDelMes(ventas: Articulo[]) {
  const { total, de } = gananciaTotal(ventas);
  const dias = ventas.map(diasEnVender).filter((d) => d !== null);
  return {
    ganancia: de ? total : null,
    conCosto: de,
    vendido: ventas.reduce((s, a) => s + (a.precioVenta ?? 0), 0),
    dias: dias.length ? mediana(dias) : null,
  };
}

export type ModeloVendido = { nombre: string; ventas: number; dias: number; ganancia: number | null };

/** Los modelos que se vendieron más rápido, sin importar cómo se escribió cada uno. */
export function masRapidos(ventas: Articulo[], cuantos = 5): ModeloVendido[] {
  const grupos: Articulo[][] = [];
  for (const a of ventas) {
    if (diasEnVender(a) == null) continue;
    const suyo = grupos.find(([b]) => b.productoId === a.productoId || mismoModelo(b.nombre, a.nombre));
    if (suyo) suyo.push(a);
    else grupos.push([a]);
  }
  return grupos
    .map((g) => {
      const ganancia = gananciaTotal(g);
      return { nombre: g[0].nombre, ventas: g.length, dias: mediana(g.map((a) => diasEnVender(a)!)), ganancia: ganancia.de ? Math.round(ganancia.total / ganancia.de) : null };
    })
    .sort((x, y) => x.dias - y.dias || y.ventas - x.ventas)
    .slice(0, cuantos);
}

/** Cuánto dejó cada categoría, de más a menos. */
export function porCategoria(ventas: Articulo[]): [categoria: string | null, ganancia: number][] {
  const suma = new Map<string | null, number>();
  for (const a of ventas) {
    const g = gananciaDe(a);
    if (g != null) suma.set(a.categoria, (suma.get(a.categoria) ?? 0) + g);
  }
  return [...suma].sort((x, y) => y[1] - x[1]);
}

/** 'AAAA-MM' movido tantos meses. */
export function otroMes(mes: string, mover: number): string {
  const [anio, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(anio, m - 1 + mover, 1)).toISOString().slice(0, 7);
}
