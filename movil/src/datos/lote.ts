/**
 * Lote: varios artículos que se compran juntos (fotos, códigos o lo que reconoció la cámara en vivo).
 * Vive en memoria mientras la app está abierta.
 */
import { useSyncExternalStore } from 'react';

import type { Entrada, Resultado } from './busqueda';

export type ElementoLote = {
  id: string;
  entrada: Entrada;
  estado: 'pendiente' | 'buscando' | 'listo' | 'error';
  resultado?: Resultado;
  error?: string;
};

let elementos: ElementoLote[] = [];
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((o) => o());

function suscribir(oyente: () => void) {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
}

export function useLote(): ElementoLote[] {
  return useSyncExternalStore(suscribir, () => elementos, () => elementos);
}

/** El mismo código leído dos veces, o el mismo objeto de la cámara en vivo, no se duplica. */
const esElMismo = (a: Entrada, b: Entrada) =>
  (a.tipo === 'codigo' && b.tipo === 'codigo' && a.codigo === b.codigo) || (a.tipo === 'texto' && b.tipo === 'texto' && a.consulta === b.consulta && a.visto?.foto === b.visto?.foto);

export function agregarAlLote(entrada: ElementoLote['entrada']) {
  if (elementos.some((e) => esElMismo(e.entrada, entrada))) return false;
  elementos = [...elementos, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, entrada, estado: 'pendiente' }];
  avisar();
  return true;
}

export function actualizarElemento(id: string, cambios: Partial<ElementoLote>) {
  elementos = elementos.map((e) => (e.id === id ? { ...e, ...cambios } : e));
  avisar();
}

export function quitarDelLote(id: string) {
  elementos = elementos.filter((e) => e.id !== id);
  avisar();
}

export function vaciarLote() {
  elementos = [];
  avisar();
}

export const leerElemento = (id: string) => elementos.find((e) => e.id === id);

/** Búsquedas de SerpApi que puede gastar el lote: foto hasta 2 (Lens si la IA no pudo + precios), código 1. */
export function busquedasEstimadas(lista: ElementoLote[]): number {
  return lista.filter((e) => e.estado === 'pendiente').reduce((n, e) => n + (e.entrada.tipo === 'foto' ? 2 : 1), 0);
}
