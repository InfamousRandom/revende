/**
 * Cartas Pokémon y tarjetas deportivas en la cámara en vivo: cuándo es la misma, qué le falta por leer y cuánto vale.
 * Solo cuentas: sin cámara ni internet. Ante la duda no se da precio.
 */
import type { CambioApi, DeportivaVista, PreciosDeportiva, TarjetaDeportiva } from './api';
import { normal } from './formato';
import { esDudoso, seParecen, type CartaPokemon } from './pokemon';

/** Qué se busca con la cámara en vivo. */
export type TipoVivo = 'aparatos' | 'pokemon' | 'deportivas';
export const TIPOS_VIVO: { id: TipoVivo; nombre: string }[] = [
  { id: 'aparatos', nombre: 'Aparatos' },
  { id: 'pokemon', nombre: 'Pokémon' },
  { id: 'deportivas', nombre: 'Deportivas' },
];
export const esTipoVivo = (t: string | undefined): t is TipoVivo => TIPOS_VIVO.some((x) => x.id === t);

export type CartaViva = {
  /** Lo que se leyó en la carta. */
  nombre: string;
  numero: string;
  /** Las de la guía con ese nombre y número; más de una si salió en varias versiones. */
  opciones: CartaPokemon[];
  elegida: CartaPokemon | null;
  /** Normal, Holo, Reverse holo… null = no se sabe cuál es. */
  variante: string | null;
  cambio: CambioApi;
};

export type DeportivaViva = {
  tarjeta: TarjetaDeportiva;
  /** Se vio por el frente: ya se sabe de qué color es. */
  frente: boolean;
  enFunda: boolean;
  precios: PreciosDeportiva | null;
};

export type Valor = {
  /** En pesos. Con varias versiones posibles, el de la más barata. */
  medio: number;
  min: number;
  max: number;
  /** De qué versión es el precio, o cuántos anuncios lo respaldan. */
  nota: string;
  /** Se vende poco y el precio engaña: se muestra, pero no se suma. */
  dudoso: boolean;
};

// ---------- Pokémon

/** Qué cartas de la guía son la que se leyó. Solo se da por elegida si es una y se leyó su número completo. */
export function cartaViva(leida: { nombre: string; numero: string }, hallada: { cartas: CartaPokemon[]; completo: boolean }, cambio: CambioApi): CartaViva {
  const { cartas, completo } = hallada;
  return { ...leida, opciones: cartas, elegida: completo && cartas.length === 1 ? cartas[0] : null, variante: null, cambio };
}

/** ¿Lo que se ve ahora es la carta que ya estaba en ese lugar? Dos cartas se parecen mucho en chico: manda lo que se lee. */
export function mismaCarta(antes: CartaViva, ahora: CartaViva): boolean {
  if (!seParecen(antes.nombre, ahora.nombre)) return false;
  if (!antes.opciones.length || !ahora.opciones.length) return true;
  return antes.opciones.some((a) => ahora.opciones.some((b) => a.id === b.id));
}

/** Junta dos lecturas de la misma carta: se queda la que más sabe. */
export const mejorCarta = (antes: CartaViva, ahora: CartaViva) =>
  antes.elegida || !ahora.opciones.length || (!ahora.elegida && antes.opciones.length) ? antes : ahora;

export function valorDeCarta({ elegida, variante, cambio }: CartaViva): Valor | null {
  if (!elegida || !cambio) return null;
  const suyos = elegida.precios
    .filter((p) => variante === null || p.variante === variante)
    .flatMap((p) => {
      const dolares = p.mercado ?? p.bajo;
      return dolares == null ? [] : [{ variante: p.variante, pesos: Math.round(dolares * cambio.usd_mxn), dudoso: esDudoso(p), bajo: p.mercado == null }];
    })
    .sort((a, b) => a.pesos - b.pesos);
  if (!suyos.length) return null;
  const [menor] = suyos;
  return {
    medio: menor.pesos,
    min: menor.pesos,
    max: suyos[suyos.length - 1].pesos,
    dudoso: menor.dudoso,
    nota: menor.dudoso ? 'Se vende poco' : suyos.length > 1 ? 'Según la versión' : `${menor.variante}${menor.bajo ? ', lo más bajo' : ''}`,
  };
}

/** Entre cuánto y cuánto valen las opciones, mientras no se sepa cuál es. */
export function rangoDeOpciones(c: CartaViva): [number, number] | null {
  const valores = c.opciones.map((o) => valorDeCarta({ ...c, elegida: o, variante: null })).filter((v): v is Valor => v !== null);
  return valores.length ? [Math.min(...valores.map((v) => v.min)), Math.max(...valores.map((v) => v.max))] : null;
}

// ---------- Deportivas

export const datosCompletos = (t: TarjetaDeportiva) => Boolean(t.jugador && t.anio && t.coleccion && t.numero);

/** Lo que falta para poder dar su precio; null si ya se puede buscar. */
export function faltaDe(d: DeportivaViva): 'reverso' | 'datos' | 'calificacion' | null {
  if (!datosCompletos(d.tarjeta)) return d.tarjeta.numero || d.tarjeta.anio ? 'datos' : 'reverso';
  // Calificada vale hasta 100 veces más o menos que suelta, y por atrás de la funda no dice cuánto sacó.
  return d.enFunda && !d.tarjeta.nota ? 'calificacion' : null;
}

export function deportivaViva({ lado, enFunda, recuadro: _, ...tarjeta }: DeportivaVista): DeportivaViva {
  return { tarjeta, frente: lado === 'frente', enFunda, precios: null };
}

const numeroJunto = (n: string) => normal(n).replace(/ /g, '').replace(/^0+(?=\d)/, '');
const palabrasDe = (t: string) => normal(t).split(' ').filter(Boolean);
/** "Panini Prizm" y "Panini Prizm World Cup" pueden ser la misma; "Topps Chrome" y "Panini Prizm", no. */
const coleccionPosible = (a: string, b: string) => {
  const [x, y] = [palabrasDe(a), palabrasDe(b)].sort((m, n) => m.length - n.length);
  return !x.length || x.some((p) => y.includes(p));
};

/** ¿Pueden ser la misma tarjeta, vista por el mismo lado o por el otro? */
export function mismaDeportiva(a: DeportivaViva, b: DeportivaViva): boolean {
  const [x, y] = [a.tarjeta, b.tarjeta];
  if (normal(x.jugador) !== normal(y.jugador)) return false;
  if (x.numero && y.numero && numeroJunto(x.numero) !== numeroJunto(y.numero)) return false;
  return coleccionPosible(x.coleccion, y.coleccion);
}

/** ¿Una es el lado que le falta a la otra? Para la que se volteó y ya no está en el mismo lugar. */
export const seCompletan = (a: DeportivaViva, b: DeportivaViva) => a.frente !== b.frente && mismaDeportiva(a, b);

/** Junta el frente (color y calificación) con el reverso (número, año y colección). Lo que Pablo eligió no se cambia. */
export function juntarLados(antes: DeportivaViva, ahora: DeportivaViva): DeportivaViva {
  const [a, b] = [antes.tarjeta, ahora.tarjeta];
  // La colección se lee mejor donde viene el número.
  const [conNumero, otra] = b.numero && !a.numero ? [b, a] : [a, b];
  const tarjeta: TarjetaDeportiva = {
    ...a,
    numero: a.numero || b.numero,
    anio: a.anio || b.anio,
    coleccion: conNumero.coleccion || otra.coleccion,
    version: a.version || b.version,
    nota: a.nota ?? b.nota,
    autografo: a.autografo || b.autografo,
    reliquia: a.reliquia || b.reliquia,
  };
  const igual = llaveDePrecio(tarjeta) === llaveDePrecio(a);
  return { tarjeta, frente: antes.frente || ahora.frente, enFunda: antes.enFunda || ahora.enFunda, precios: igual ? antes.precios : null };
}

/** Lo que se le pregunta a eBay; la versión y la calificación se separan después. */
export const llaveDePrecio = (t: TarjetaDeportiva) => [t.jugador, t.anio, t.coleccion, t.numero, t.autografo, t.reliquia].join('|');

export function valorDeDeportiva({ tarjeta: t, precios, frente }: DeportivaViva, confirmada: boolean): Valor | null {
  const g = precios?.grupos.find((x) => x.version === t.version && x.nota === t.nota);
  if (!g?.rango) return null;
  // Por atrás casi todas las versiones son iguales: no se sabe si es la normal.
  const version = t.version || (frente || confirmada ? 'Normal' : 'Si es la normal');
  return { medio: g.rango.mediana, min: g.rango.min, max: g.rango.max, nota: [version, t.nota].filter(Boolean).join(' · '), dudoso: false };
}
