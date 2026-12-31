/**
 * Cuentas sobre lo que tienes: cuánto lleva cada artículo, cuáles están estancados y cuánto vale hoy (en cuánto lo publicaste, el
 * precio medio de usados en eBay o la última mediana de Google Shopping; nunca estimado).
 */
import { useEffect, useSyncExternalStore } from 'react';

import { ajusteDe, aplicarAjuste, comoEsta } from './ajustes';
import * as api from './api';
import type { AjustesApi, ValorArticuloApi } from './api';
import { hoy, useArticulos } from './articulos';
import { diasEntre, normal } from './formato';
import { NOMBRE_CONDICION, codigoDe, gananciaDe, loQueTrae, sinVender, type Articulo, type Producto } from './tipos';

/** Días desde la compra de un artículo que sigue sin venderse. */
export function diasSinVender(a: Articulo): number | null {
  return sinVender(a) && a.fechaCompra ? diasEntre(a.fechaCompra, hoy()) : null;
}

/** Cuánto tardas en vender (mediana); null si hay menos de 3 ventas con fecha de compra. */
export function diasTipicosDeVenta(articulos: Articulo[]): number | null {
  const dias = articulos
    .filter((a) => a.fechaVenta && a.fechaCompra)
    .map((a) => diasEntre(a.fechaCompra as string, a.fechaVenta as string))
    .sort((x, y) => x - y);
  return dias.length >= 3 ? dias[Math.floor(dias.length / 2)] : null;
}

/** A partir de cuántos días un artículo se considera estancado: el doble de lo que sueles tardar, o 30. */
export function umbralEstancado(articulos: Articulo[]): number {
  const tipico = diasTipicosDeVenta(articulos);
  return tipico != null ? Math.max(14, tipico * 2) : 30;
}

export function estancados(articulos: Articulo[]): { articulo: Articulo; dias: number }[] {
  const umbral = umbralEstancado(articulos);
  return articulos
    .map((articulo) => ({ articulo, dias: diasSinVender(articulo) ?? 0 }))
    .filter((x) => x.dias > umbral)
    .sort((a, b) => b.dias - a.dias);
}

/** La ganancia de varias ventas y de cuántas sale: de las que no dicen cuánto costaron no se puede saber. */
export function gananciaTotal(ventas: Articulo[]): { total: number; de: number } {
  const ganancias = ventas.map(gananciaDe).filter((g) => g !== null);
  return { total: ganancias.reduce((s, g) => s + g, 0), de: ganancias.length };
}

export type ValorHoy = { precio: number; fuente: 'publicado' | 'ebay' | 'google'; fecha: string | null };

/** Lo que vale hoy un artículo sin vender y de dónde sale; null si no hay datos. */
export function valorDe(a: Articulo, v: ValorArticuloApi | undefined, ajustes: AjustesApi): ValorHoy | null {
  if (!sinVender(a)) return null;
  if (a.precioPublicado) return { precio: a.precioPublicado, fuente: 'publicado', fecha: a.fechaPublicado };
  const medio = v?.medio && aplicarAjuste(v.medio.precio, ajusteDe(comoEsta(a), ajustes)?.porcentaje ?? 0);
  if (medio) return { precio: medio, fuente: 'ebay', fecha: v.medio!.fecha };
  return v?.fuente === 'google' && v.precio ? { precio: v.precio, fuente: 'google', fecha: v.fecha } : null;
}

// Los precios guardados en el servidor. Se comparten entre pantallas para no pedirlos cada vez que se abre un artículo.
const VIGENCIA = 10 * 60 * 1000;
let valores = { deQue: '', hora: 0, porId: new Map<number, ValorArticuloApi>() };
const oyentes = new Set<() => void>();

async function pedirValores(deQue: string) {
  const antes = valores;
  valores = { ...valores, deQue, hora: Date.now() };
  const r = await api.valorInventario();
  if (valores.deQue !== deQue) return; // ya se pidió otra vez
  valores = r.ok ? { ...valores, porId: new Map(r.datos.articulos.map((v) => [v.id, v])) } : antes;
  oyentes.forEach((o) => o());
}

/** Precios guardados de cada artículo sin vender, por id. No gasta búsquedas. */
export function useValores(): Map<number, ValorArticuloApi> {
  const { articulos, sonDeEjemplo } = useArticulos();
  const leer = () => valores.porId;
  const porId = useSyncExternalStore(
    (o) => {
      oyentes.add(o);
      return () => oyentes.delete(o);
    },
    leer,
    leer,
  );
  const deQue = articulos.filter(sinVender).map((a) => `${a.id}:${a.nombre}`).join('|');
  useEffect(() => {
    if (sonDeEjemplo || !deQue) return;
    if (deQue !== valores.deQue || Date.now() - valores.hora > VIGENCIA) void pedirValores(deQue);
  }, [sonDeEjemplo, deQue]);
  return porId;
}

/** Vuelve a consultar eBay para un artículo; el servidor guarda el precio medio nuevo. */
export async function actualizarMedio(a: Articulo) {
  const r = await api.buscarEbay(a.nombre, a.codigoBarras);
  if (r.ok) await pedirValores(valores.deQue);
  return r;
}

/** ¿Trae todas esas palabras? También pegadas: "WH1000XM4" es "WH-1000XM4". */
export function dice({ nombre, marca, modelo }: Pick<Producto, 'nombre' | 'marca' | 'modelo'>, texto: string): boolean {
  const todo = normal(`${nombre} ${marca ?? ''} ${modelo ?? ''}`);
  return normal(texto)
    .split(' ')
    .every((p) => todo.includes(p) || todo.replace(/ /g, '').includes(p));
}

/** ¿Es lo que se busca? Por su código ("R-0042", "42") o por lo que dice. */
export function coincide(a: Articulo, texto: string): boolean {
  const codigo = /^r?\s*0*(\d{1,6})$/.exec(normal(texto));
  return (codigo !== null && Number(codigo[1]) === a.id) || dice(a, texto);
}

/** Tu catálogo: cada producto que has comprado o vendido, una vez. */
export function productosDe(articulos: Articulo[]): Producto[] {
  return [...new Map(articulos.map((a) => [a.productoId, { id: a.productoId, nombre: a.nombre, marca: a.marca, modelo: a.modelo, categoria: a.categoria }])).values()];
}

export type Anuncio = { titulo: string; descripcion: string; precio: string };

/** Texto inicial del anuncio; Pablo lo edita antes de compartir. Las notas son privadas y no se incluyen. */
export function borradorAnuncio(a: Articulo, precio: number | null): Anuncio {
  const condicion = a.condicion ? NOMBRE_CONDICION[a.condicion] : null;
  const trae = loQueTrae(a);
  const titulo = [a.nombre, condicion].filter(Boolean).join(' · ');
  const descripcion = [
    `${a.nombre}${a.marca && !normal(a.nombre).includes(normal(a.marca)) ? ` (${a.marca})` : ''}.`,
    condicion ? `Condición: ${condicion.toLowerCase()}.` : null,
    trae ? `${trae}.` : null,
    'Entrega en persona. Pregunta sin compromiso.',
  ]
    .filter(Boolean)
    .join('\n');
  return { titulo, descripcion, precio: precio ? String(precio) : '' };
}

/** El anuncio completo. Al final siempre lleva el código del artículo, para relacionarlo con su venta. */
export function textoDeAnuncio(id: number, { titulo, descripcion, precio }: Anuncio): string {
  const n = Number(precio);
  return [titulo.trim(), descripcion.trim(), n > 0 ? `Precio: $${n.toLocaleString('es-MX')}.` : '', codigoDe(id)].filter(Boolean).join('\n\n');
}
