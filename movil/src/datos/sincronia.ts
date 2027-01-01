/**
 * Copia del inventario en el celular. Se muestra al instante y sin señal; al abrir la app se trae solo lo que cambió, y una vez
 * al día (o al jalar la lista) se vuelve a bajar completo por si algo se escapó.
 */
import { useSyncExternalStore } from 'react';

import * as api from './api';
import { borrarCopia, guardarCopia, leerCopia } from './copia';
import type { OperacionApi } from './tipos';

type Copia = {
  operaciones: OperacionApi[];
  /** Hasta dónde se ha traído; lo da el servidor. */
  cursor: string;
  /** Última vez que quedó igual que el servidor; null = nunca. */
  hora: string | null;
  /** Última vez que se bajó todo. */
  completa: string | null;
};
export type Sincronia = Copia & { sincronizando: boolean; error: string | null };

const ARCHIVO = 'articulos.json';
const DIA = 24 * 60 * 60 * 1000;
const VACIA: Sincronia = { operaciones: [], cursor: '', hora: null, completa: null, sincronizando: false, error: null };

let estado = VACIA;
/** Sube al olvidar el celular: lo que venía en camino ya no se guarda. */
let vez = 0;
const oyentes = new Set<() => void>();

function cambiar(cambios: Partial<Sincronia>) {
  estado = { ...estado, ...cambios };
  oyentes.forEach((o) => o());
}
const recordar = () => {
  const mia = vez;
  void guardarCopia(ARCHIVO, (): Copia | undefined => {
    const { operaciones, cursor, hora, completa } = estado;
    return mia === vez ? { operaciones, cursor, hora, completa } : undefined;
  });
};

let abierta: Promise<void> | null = null;
function abrir(): Promise<void> {
  abierta ??= leerCopia<Copia>(ARCHIVO).then((guardada) => {
    if (guardada && !estado.hora) cambiar(guardada);
  });
  return abierta;
}

let borrados = new Set<number>();
let enCurso: Promise<void> | null = null;
/** Trae lo que cambió; con `todo`, la lista completa. */
export function sincronizar(todo = false): Promise<void> {
  if (enCurso) return enCurso;
  const esta = traer(todo).finally(() => {
    if (enCurso === esta) enCurso = null;
  });
  return (enCurso = esta);
}

async function traer(todo: boolean) {
  const mia = vez;
  await abrir();
  cambiar({ sincronizando: true });
  borrados = new Set();
  const completa = todo || !estado.completa || Date.now() - Date.parse(estado.completa) > DIA;
  const hora = new Date().toISOString();
  const habia = new Set(estado.operaciones.map((o) => o.id));
  const traidas: OperacionApi[] = [];
  let cursor = completa ? '' : estado.cursor;
  let existen: Set<number> | null = null;
  while (!existen) {
    const r = await api.sincronizarInventario(cursor);
    if (mia !== vez) return;
    if (!r.ok) return cambiar({ sincronizando: false, error: r.error });
    traidas.push(...r.datos.articulos);
    cursor = r.datos.cursor;
    if (!r.datos.sigue) existen = new Set(r.datos.ids);
  }
  // Mientras llegaba la respuesta se pudo registrar, cambiar o borrar algo aquí: eso es más nuevo.
  const lista = new Map(estado.operaciones.filter((o) => existen.has(o.id) || !habia.has(o.id)).map((o) => [o.id, o]));
  for (const o of traidas) {
    const aqui = lista.get(o.id);
    if (existen.has(o.id) && !borrados.has(o.id) && !(aqui && aqui.actualizado_en > o.actualizado_en)) lista.set(o.id, o);
  }
  cambiar({ operaciones: [...lista.values()], cursor, hora, completa: completa ? hora : estado.completa, sincronizando: false, error: null });
  recordar();
}

/** Pone un artículo recién registrado o cambiado, tal como lo regresó el servidor. */
export function ponerOperacion(o: OperacionApi) {
  const esta = estado.operaciones.some((x) => x.id === o.id);
  cambiar({ operaciones: esta ? estado.operaciones.map((x) => (x.id === o.id ? o : x)) : [...estado.operaciones, o] });
  recordar();
}

export function quitarOperacion(id: number) {
  borrados.add(id);
  cambiar({ operaciones: estado.operaciones.filter((o) => o.id !== id) });
  recordar();
}

/** El celular ya no está conectado al servidor: no se queda con los datos. */
export function olvidarCopia() {
  vez++;
  enCurso = null;
  abierta = Promise.resolve();
  cambiar(VACIA);
  void borrarCopia(ARCHIVO);
}

/** Fuera de una pantalla. */
export const operacionesGuardadas = () => estado.operaciones;
export function useSincronia(): Sincronia {
  return useSyncExternalStore(
    (o) => {
      oyentes.add(o);
      return () => oyentes.delete(o);
    },
    () => estado,
    () => estado,
  );
}
