/**
 * Guía de precios Pokémon guardada en el celular: todas las cartas en inglés con el precio de mercado de
 * TCGplayer. El servidor la arma una vez al día y aquí se baja en un solo archivo (menos de 1 MB por la red).
 */
import { File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import * as api from './api';
import type { CambioApi } from './api';
import { leerEtiqueta, reducirFoto } from './escaneo';
import { buscar, buscarPorLectura, exactas, indexar, numerosEn, type CartaPokemon, type GuiaCruda, type Indice } from './pokemon';

export type EstadoGuia = {
  /** Todavía no se sabe si hay guía en el celular. */
  abriendo: boolean;
  bajando: boolean;
  /** Cuándo se actualizaron los precios de la guía guardada; null si no hay. */
  fecha: string | null;
  /** Días que han pasado desde esa fecha. */
  dias: number;
  cartas: number;
  cambio: CambioApi;
  error: string | null;
};

// En la vista previa web solo vive en memoria.
const PERSISTE = Platform.OS !== 'web';
const HORA = 60 * 60 * 1000;
/** La fuente cambia una vez al día. */
const VIGENCIA = 24 * HORA;
const archivo = () => new File(Paths.document, 'pokemon.json');

let estado: EstadoGuia = { abriendo: true, bajando: false, fecha: null, dias: 0, cartas: 0, cambio: null, error: null };
let indice: Indice | null = null;
let ultimoIntento = 0;
const oyentes = new Set<() => void>();

const edad = (fecha: string) => Date.now() - Date.parse(fecha);
const diasDe = (fecha: string) => Math.floor(edad(fecha) / VIGENCIA);

function cambiar(cambios: Partial<EstadoGuia>) {
  estado = { ...estado, ...cambios };
  oyentes.forEach((o) => o());
}

export function useGuia(): EstadoGuia {
  return useSyncExternalStore(
    (o) => {
      oyentes.add(o);
      return () => oyentes.delete(o);
    },
    () => estado,
    () => estado,
  );
}

function usar(guia: GuiaCruda) {
  indice = indexar(guia);
  cambiar({ fecha: guia.fecha, dias: diasDe(guia.fecha), cartas: guia.cartas, cambio: guia.cambio });
}

let abierta: Promise<void> | null = null;
/** Lee la guía guardada; solo la primera vez que se necesita, para no hacer más lento el inicio. */
function abrirGuia(): Promise<void> {
  abierta ??= (async () => {
    try {
      const a = archivo();
      if (PERSISTE && a.exists) usar(JSON.parse(await a.text()) as GuiaCruda);
    } catch {
      // Archivo a medias o dañado: se vuelve a bajar.
    }
    cambiar({ abriendo: false });
  })();
  return abierta;
}

let bajada: Promise<void> | null = null;
/** Baja la guía si el servidor tiene una más nueva. Si falla, se queda la que ya estaba. */
export function actualizarGuia(): Promise<void> {
  bajada ??= (async () => {
    await abrirGuia();
    ultimoIntento = Date.now();
    cambiar({ bajando: true, error: null });
    const r = await api.bajarGuiaPokemon(estado.fecha);
    if (!r.ok) return cambiar({ bajando: false, error: r.error });
    if (!r.datos.igual) {
      const { fecha, cartas, cambio, grupos } = r.datos;
      usar({ fecha, cartas, cambio, grupos });
      if (PERSISTE) {
        try {
          // Se escribe aparte y luego reemplaza a la anterior: si se cierra la app a medias, no se pierde.
          const nueva = new File(Paths.document, 'pokemon-nueva.json');
          await nueva.write(JSON.stringify({ fecha, cartas, cambio, grupos }));
          await nueva.move(archivo(), { overwrite: true });
        } catch {
          return cambiar({ bajando: false, error: 'No se pudo guardar la guía en el celular. Revisa que tengas espacio.' });
        }
      }
    }
    cambiar({ bajando: false });
  })().finally(() => {
    bajada = null;
  });
  return bajada;
}

/** Al abrir la pantalla de cartas: baja la guía la primera vez y luego cuando ya tiene más de un día. */
export async function refrescarGuia(): Promise<void> {
  await abrirGuia();
  if (estado.fecha) cambiar({ dias: diasDe(estado.fecha) });
  const vieja = !estado.fecha || edad(estado.fecha) > VIGENCIA;
  // Sin guía se intenta cada vez que se abre: el servidor pudo estar armándola.
  const espera = estado.fecha ? HORA : 0;
  if (vieja && Date.now() - ultimoIntento > espera) await actualizarGuia();
}

export type Hallazgo = {
  cartas: CartaPokemon[];
  /** Cuántas hay en total, aunque se muestren menos. */
  total: number;
  /** De dónde salió: la guía del celular o, mientras no se baja, el servidor. */
  fuente: 'guia' | 'servidor';
  cambio: CambioApi;
  /** Cuándo se actualizó el precio. */
  fecha: string | null;
  error: string | null;
};

export async function buscarCartas(nombre: string, numero: string): Promise<Hallazgo> {
  await abrirGuia();
  if (indice) {
    let r = buscar(indice, nombre, numero);
    // El número pudo leerse o escribirse mal: se muestran las de ese nombre.
    if (!r.total && nombre && numero) r = buscar(indice, nombre, '');
    return { ...r, fuente: 'guia', cambio: estado.cambio, fecha: estado.fecha, error: null };
  }
  const r = await api.buscarCartas(nombre, numero.split('/')[0]);
  if (!r.ok) return { cartas: [], total: 0, fuente: 'servidor', cambio: null, fecha: null, error: r.error };
  const cartas = r.datos.cartas.map((c) => ({
    ...c,
    numero: c.total ? `${c.numero}/${c.total}` : c.numero,
    anio: c.lanzamiento ? String(c.lanzamiento) : null,
    precios: c.precios.map((p) => ({ ...p, variante: VARIANTES_SERVIDOR[p.variante] ?? p.variante })),
  }));
  return { cartas, total: cartas.length, fuente: 'servidor', cambio: r.datos.cambio, fecha: r.datos.cartas[0]?.actualizado ?? null, error: null };
}

// ---------- Cámara en vivo: siempre con la guía del celular, para que el precio salga al instante

/** ¿Ya hay guía? Si no, la baja; con una de otro día se contesta de una vez y se actualiza después. */
export async function guiaLista(): Promise<boolean> {
  await abrirGuia();
  const refrescada = refrescarGuia();
  if (!indice) await refrescada;
  return indice !== null;
}

/** Las cartas que son justo esa, con el tipo de cambio de la guía. */
export const cartasExactas = (nombre: string, numero: string) => ({
  hallada: indice ? exactas(indice, nombre, numero) : { cartas: [], completo: false },
  cambio: estado.cambio,
});

/** El número que no leyó la IA, en lo que lee el celular viendo la carta de cerca. */
export function numeroDeCerca(nombre: string, lineas: string[]): string | null {
  return numerosEn(lineas).find((n) => cartasExactas(nombre, n).hallada.cartas.length > 0) ?? null;
}

/** Sin señal: la carta que el celular lee solo, si no hay duda de cuál es. */
export function cartaSinSenal(lineas: string[]): { nombre: string; numero: string } | null {
  if (!indice) return null;
  const { cartas, segura } = buscarPorLectura(indice, lineas);
  const numeros = numerosEn(lineas);
  if (!segura || numeros.length !== 1) return null;
  const suya = cartas.find((c) => cartasExactas(c.nombre, numeros[0]).hallada.cartas.some((x) => x.id === c.id));
  return suya ? { nombre: suya.nombre.replace(/ ?[([].*$/, ''), numero: numeros[0] } : null;
}

const VARIANTES_SERVIDOR: Record<string, string> = {
  normal: 'Normal',
  holofoil: 'Holo',
  reverseHolofoil: 'Reverse holo',
  '1stEditionHolofoil': '1a edición holo',
  '1stEdition': '1a edición',
  '1stEditionNormal': '1a edición',
  unlimitedHolofoil: 'Unlimited holo',
  unlimited: 'Unlimited',
};

/** Lo que se leyó en la foto, para llenar los campos. */
export type CartaLeida = Hallazgo & { nombre: string; numero: string };

/**
 * Qué carta es la de la foto. Primero lee el celular, sin internet; si no queda claro y hay señal, la lee
 * la IA gratuita. Siempre es aproximado: tú eliges la carta comparando con la imagen.
 */
export async function leerCartaDeFoto(uri: string): Promise<CartaLeida> {
  await abrirGuia();
  const base = { fuente: 'guia' as const, cambio: estado.cambio, fecha: estado.fecha };
  // El número es muy chico: para leerlo en el celular se usa la foto más grande.
  const local = indice ? buscarPorLectura(indice, (await leerEtiqueta(await reducirFoto(uri, 1800))) ?? []) : { cartas: [], segura: false };
  const deLocal = (error: string | null): CartaLeida => ({
    ...base,
    cartas: local.cartas,
    total: local.cartas.length,
    error,
    nombre: local.cartas[0]?.nombre.replace(/ ?[([].*$/, '') ?? '',
    numero: local.segura ? (local.cartas[0]?.numero ?? '') : '',
  });
  if (local.segura) return deLocal(null);

  const r = await api.leerFotoPokemon(await reducirFoto(uri));
  if (!r.ok) {
    if (local.cartas.length) return deLocal(null);
    return deLocal(r.status === 0 ? 'No hay señal y el celular no alcanzó a leer la carta. Escribe su nombre y número.' : r.error);
  }
  const c = r.datos.carta;
  if (!c) return deLocal(local.cartas.length ? null : 'No se reconoce una carta Pokémon. Tómala de frente, completa y sin reflejos.');
  const numero = c.numero && c.total ? `${c.numero}/${c.total}` : c.numero;
  return { ...(await buscarCartas(c.nombre, numero)), nombre: c.nombre, numero };
}
