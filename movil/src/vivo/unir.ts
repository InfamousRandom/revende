/** Junta lo que la IA vio en una foto nueva con lo que ya se tenía de la misma toma. Solo cuentas: sin cámara ni internet. */
import type { Marca } from './motor';

export type Lugar = Omit<Marca, 'id'>;
type Conocido = Lugar & { id: number; nombre: string };
type Visto = Lugar & { nombre: string };

/** Qué tanto se enciman dos recuadros, de 0 a 1. */
export function encimados(a: Lugar, b: Lugar): number {
  const w = Math.min(a.x + a.ancho / 2, b.x + b.ancho / 2) - Math.max(a.x - a.ancho / 2, b.x - b.ancho / 2);
  const h = Math.min(a.y + a.alto / 2, b.y + b.alto / 2) - Math.max(a.y - a.alto / 2, b.y - b.alto / 2);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / (a.ancho * a.alto + b.ancho * b.alto - w * h);
}

/** ¿El centro de `b` cae dentro de `a`? */
export const contiene = (a: Lugar, b: Lugar) => Math.abs(a.x - b.x) <= a.ancho / 2 && Math.abs(a.y - b.y) <= a.alto / 2;

/** El objeto que está en ese lugar; si hay varios encimados, el más chico. */
export function enEseLugar<T extends Lugar>(objetos: T[], lugar: Lugar): T | null {
  const ahi = objetos.filter((o) => o.escena === lugar.escena && o.ancho > 0 && contiene(o, lugar));
  return ahi.sort((a, b) => a.ancho * a.alto - b.ancho * b.alto)[0] ?? null;
}

/**
 * Por cada objeto visto, el id del que ya se tenía en ese lugar (o null si es nuevo), y los que ya no están.
 * `ausentes` son los que cambiaron por completo en la imagen: ahí ya hay otra cosa, salvo que la IA diga lo mismo.
 */
export function unir(conocidos: Conocido[], vistos: Visto[], ausentes: number[]): { parejas: (number | null)[]; seFueron: number[] } {
  const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const posibles: { i: number; id: number; valor: number }[] = [];
  vistos.forEach((v, i) => {
    if (!v.ancho) return;
    for (const c of conocidos) {
      if (c.escena !== v.escena || !c.ancho) continue;
      const mismo = igual(c.nombre, v.nombre);
      if (ausentes.includes(c.id) && !mismo) continue;
      const encima = encimados(c, v);
      const area = (c.ancho * c.alto) / (v.ancho * v.alto);
      const cerca = area > 0.4 && area < 2.5 && Math.hypot(c.x - v.x, c.y - v.y) < 0.35 * Math.min(c.ancho, c.alto, v.ancho, v.alto);
      // Dos cosas distintas pueden encimarse un poco: sin el mismo nombre se pide más.
      if (encima >= (mismo ? 0.2 : 0.4) || cerca) posibles.push({ i, id: c.id, valor: encima + (mismo ? 0.5 : 0) });
    }
  });
  posibles.sort((a, b) => b.valor - a.valor);
  const parejas: (number | null)[] = vistos.map(() => null);
  const usados = new Set<number>();
  for (const { i, id } of posibles) {
    if (parejas[i] !== null || usados.has(id)) continue;
    parejas[i] = id;
    usados.add(id);
  }
  return { parejas, seFueron: ausentes.filter((id) => !usados.has(id)) };
}

/** La IA a veces repite el mismo aparato con casi el mismo recuadro: se queda uno. */
export function sinRepetir<T extends Visto>(vistos: T[]): T[] {
  return vistos.filter((v, i) => !vistos.slice(0, i).some((o) => o.ancho > 0 && v.ancho > 0 && o.nombre === v.nombre && encimados(o, v) > 0.8));
}
