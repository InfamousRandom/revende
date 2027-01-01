/** Lo último que Pablo eligió, para no volver a pedírselo: con qué cámara, qué busca y cuánto quiere ganar. Solo en este celular. */
import { router } from 'expo-router';
import { useSyncExternalStore } from 'react';

import { guardarCopia, leerCopia } from './copia';
import type { TipoVivo } from './tarjetas-vivo';

export type ModoCamara = 'vivo' | 'foto';
type Preferencias = { camara: ModoCamara; tipo: TipoVivo; ganancia: string; gananciaLote: string; /** Notificaciones en el celular. */ avisos: boolean; /** Ya está conectado. */ muse: boolean };

const ARCHIVO = 'preferencias.json';
let preferencias: Preferencias = { camara: 'vivo', tipo: 'aparatos', ganancia: '800', gananciaLote: '1500', avisos: false, muse: false };
const oyentes = new Set<() => void>();

void leerCopia<Partial<Preferencias>>(ARCHIVO).then((guardadas) => {
  if (!guardadas) return;
  preferencias = { ...preferencias, ...guardadas };
  oyentes.forEach((o) => o());
});

export function preferir(cambios: Partial<Preferencias>) {
  if (Object.entries(cambios).every(([clave, valor]) => preferencias[clave as keyof Preferencias] === valor)) return;
  preferencias = { ...preferencias, ...cambios };
  oyentes.forEach((o) => o());
  void guardarCopia(ARCHIVO, () => preferencias);
}

export function usePreferencias(): Preferencias {
  return useSyncExternalStore(
    (o) => {
      oyentes.add(o);
      return () => oyentes.delete(o);
    },
    () => preferencias,
    () => preferencias,
  );
}

/** Abre la cámara como se usó la última vez. `reemplazar`: en lugar de la pantalla actual. */
export function abrirCamara({ reemplazar = false, ...params }: { reemplazar?: boolean; tipo?: TipoVivo; foto?: string; extra?: string; lote?: string; modo?: ModoCamara } = {}) {
  const { modo = preferencias.camara, tipo = preferencias.tipo, ...resto } = params;
  const destino = { pathname: modo === 'vivo' ? '/en-vivo' : '/capturar', params: { ...resto, tipo } } as const;
  if (reemplazar) router.replace(destino);
  else router.push(destino);
}
