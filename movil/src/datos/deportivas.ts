/**
 * Tarjetas deportivas ya buscadas. Se guardan en el celular con sus precios y su foto para verlas sin
 * conexión; el precio siempre se muestra con la fecha en que se consultó.
 */
import { Directory, File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import type { PreciosDeportiva, TarjetaDeportiva } from './api';
import { normal } from './formato';

export type Guardada = {
  id: string;
  tarjeta: TarjetaDeportiva;
  precios: PreciosDeportiva;
  foto: string | null;
  /** La confirmaste tú (o la escribiste); si no, sigue siendo aproximada. */
  verificada: boolean;
};

const MAXIMO = 200;
/** Anuncios que se guardan de cada versión y calificación, para no llenar el celular. */
const POR_GRUPO = 5;
// En la vista previa web solo vive en memoria.
const PERSISTE = Platform.OS !== 'web';
const carpeta = () => new Directory(Paths.document, 'deportivas');
const archivo = () => new File(Paths.document, 'deportivas.json');

/** Los anuncios de eBay no se guardan más de 6 horas (lo pide su licencia); el precio medio sí, con su fecha. */
export const VIGENCIA_MS = 6 * 60 * 60 * 1000;
export const sinAnunciosViejos = (p: PreciosDeportiva): PreciosDeportiva => (Date.now() - Date.parse(p.fecha) > VIGENCIA_MS ? { ...p, ofertas: [] } : p);

let lista: Guardada[] = [];
const oyentes = new Set<() => void>();

function cambiar(nueva: Guardada[]) {
  lista = nueva;
  oyentes.forEach((o) => o());
  if (PERSISTE) void archivo().write(JSON.stringify(lista)).catch(() => {});
}

const cargado: Promise<void> = (async () => {
  if (!PERSISTE) return;
  try {
    const a = archivo();
    if (!a.exists) return;
    lista = (JSON.parse(await a.text()) as Guardada[]).map((g) => ({ ...g, precios: sinAnunciosViejos(g.precios) }));
    oyentes.forEach((o) => o());
  } catch {
    lista = [];
  }
})();

export function useGuardadas(): Guardada[] {
  return useSyncExternalStore(
    (o) => {
      oyentes.add(o);
      return () => oyentes.delete(o);
    },
    () => lista,
    () => lista,
  );
}

/** Una misma tarjeta (jugador, año, colección y número) se guarda una sola vez. */
export const idDeTarjeta = (t: TarjetaDeportiva) => [t.jugador, t.anio, t.coleccion, t.numero].map(normal).join('|');

export async function leerGuardada(id: string): Promise<Guardada | undefined> {
  await cargado;
  return lista.find((g) => g.id === id);
}

function borrarFoto(uri: string | null) {
  if (!PERSISTE || !uri?.includes('/deportivas/')) return;
  try {
    new File(uri).delete();
  } catch {}
}

// La foto de la cámara es temporal y el sistema la puede borrar: se copia.
async function copiarFoto(uri: string): Promise<string | null> {
  if (!PERSISTE || uri.includes('/deportivas/')) return uri;
  try {
    const dir = carpeta();
    dir.create({ intermediates: true, idempotent: true });
    const destino = new File(dir, `${Date.now()}-${Math.random().toString(36).slice(2, 6)}.jpg`);
    await new File(uri).copy(destino);
    return destino.uri;
  } catch {
    return null;
  }
}

export async function guardarTarjeta(tarjeta: TarjetaDeportiva, precios: PreciosDeportiva, foto: string | null, verificada: boolean): Promise<void> {
  await cargado;
  const id = idDeTarjeta(tarjeta);
  const antes = lista.find((g) => g.id === id);
  let copia = antes?.foto ?? null;
  if (foto && foto !== copia) {
    const nueva = await copiarFoto(foto);
    if (nueva) {
      borrarFoto(copia);
      copia = nueva;
    }
  }
  const cuantas = new Map<string, number>();
  const ofertas = precios.ofertas.filter((o) => {
    if (o.aviso) return false;
    const grupo = `${o.version}|${o.nota ?? ''}`;
    cuantas.set(grupo, (cuantas.get(grupo) ?? 0) + 1);
    return cuantas.get(grupo)! <= POR_GRUPO;
  });
  const todas = [{ id, tarjeta, precios: { ...precios, ofertas }, foto: copia, verificada }, ...lista.filter((g) => g.id !== id)];
  todas.slice(MAXIMO).forEach((g) => borrarFoto(g.foto));
  cambiar(todas.slice(0, MAXIMO));
}

/** Guarda lo que elegiste (versión, calificación, confirmada) sin volver a buscar precios. */
export function actualizarGuardada(id: string, cambios: Partial<Pick<Guardada, 'tarjeta' | 'verificada'>>) {
  if (lista.some((g) => g.id === id)) cambiar(lista.map((g) => (g.id === id ? { ...g, ...cambios } : g)));
}

export function quitarGuardada(id: string) {
  borrarFoto(lista.find((g) => g.id === id)?.foto ?? null);
  cambiar(lista.filter((g) => g.id !== id));
}

const SUFIJOS = /^(jr|sr|junior|senior|ii|iii|iv)$/;
const apellido = (jugador: string) =>
  normal(jugador)
    .split(' ')
    .filter((p) => !SUFIJOS.test(p))
    .pop() ?? '';

/** Sin señal: tarjetas guardadas que coinciden con lo que el celular alcanza a leer en las fotos. */
export async function coincidencias(lineas: string[]): Promise<Guardada[]> {
  await cargado;
  const leido = ` ${normal(lineas.join(' '))} `;
  return lista
    .map((g) => {
      const quien = apellido(g.tarjeta.jugador);
      if (!quien || !leido.includes(` ${quien} `)) return null;
      const numero = normal(g.tarjeta.numero);
      const anio = g.tarjeta.anio.slice(0, 4);
      return { g, puntos: (numero && leido.includes(` ${numero} `) ? 2 : 0) + (anio && leido.includes(anio) ? 1 : 0) };
    })
    .filter((x): x is { g: Guardada; puntos: number } => x !== null)
    .sort((a, b) => b.puntos - a.puntos)
    .slice(0, 5)
    .map((x) => x.g);
}

/** Filtro de la lista de guardadas: todas las palabras escritas deben aparecer. */
export function filtrar(guardadas: Guardada[], texto: string): Guardada[] {
  const palabras = normal(texto).split(' ').filter(Boolean);
  if (!palabras.length) return guardadas;
  return guardadas.filter((g) => {
    const t = normal(nombreDeTarjeta(g.tarjeta));
    return palabras.every((p) => t.includes(p));
  });
}

/** "Lionel Messi 2022 Panini Prizm #7 Silver PSA 9". */
export function nombreDeTarjeta(t: TarjetaDeportiva): string {
  return [t.jugador, t.anio, t.coleccion, t.numero ? `#${t.numero}` : '', t.version, t.nota].filter(Boolean).join(' ');
}
