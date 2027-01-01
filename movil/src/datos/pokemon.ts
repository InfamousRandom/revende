/**
 * Buscar en la guía de cartas Pokémon guardada en el celular: por nombre y número, o por el texto que el
 * celular alcanzó a leer en una foto. Todo se hace aquí mismo, sin internet.
 */
import type { CambioApi } from './api';
import { normal } from './formato';

/** [id de TCGplayer, nombre, número, rareza, [variante, mercado, más bajo, variante, ...]] en dólares. */
export type CartaCruda = [number, string, string, string | null, (string | number | null)[]];
/** [id, expansión, año, 1 si va al final (réplicas, promociones), cartas] */
export type GrupoCrudo = [number, string, string, 0 | 1, CartaCruda[]];
export type GuiaCruda = { fecha: string; cartas: number; cambio: CambioApi; grupos: GrupoCrudo[] };

type Fila = {
  carta: CartaCruda;
  grupo: GrupoCrudo;
  /** Nombre para comparar palabras: "charizard ex". */
  nombre: string;
  /** Sin espacios ni lo que va entre paréntesis: "charizardex". */
  junto: string;
  numero: string;
  total: string;
};
export type Indice = { filas: Fila[]; porNumero: Map<string, Fila[]>; porNombre: Map<string, Fila[]> };

export type CartaPokemon = {
  id: string;
  nombre: string;
  numero: string;
  expansion: string | null;
  anio: string | null;
  rareza: string | null;
  imagen: string | null;
  link: string | null;
  precios: { variante: string; mercado: number | null; bajo: number | null }[];
};

/**
 * El precio de mercado sale de ventas pasadas. Si lo más barato que hay en venta cuesta mucho más, son
 * ventas viejas o muy pocas y el precio engaña (Charizard 1a edición: mercado 500, en venta desde 100,000).
 */
export const esDudoso = (p: { mercado: number | null; bajo: number | null }) => p.mercado != null && p.bajo != null && p.bajo > p.mercado * 1.5;

const VARIANTES: Record<string, string> = {
  N: 'Normal',
  H: 'Holo',
  R: 'Reverse holo',
  '1': '1a edición',
  '1H': '1a edición holo',
  U: 'Unlimited',
  UH: 'Unlimited holo',
};

// Son 28 mil cartas: lo común ("199/165", nombres sin acentos) va por un camino corto.
const compararNombre = (t: string) => (/^[A-Za-z0-9 ]*$/.test(t) ? t.toLowerCase() : normal(t));
// "004" → "4", "TG03" → "tg3".
const sinCeros = (t: string) =>
  t
    .toLowerCase()
    .replace(/[^a-z0-9?!]/g, '')
    .replace(/^([a-z]*)0+(?=\d)/, '$1');

/** "199/165" → ["199", "165"]; "SWSH149" → ["swsh149", ""]. */
export function partirNumero(texto: string): [string, string] {
  const simple = /^0*(\d+)\/0*(\d+)$/.exec(texto);
  if (simple) return [simple[1], simple[2]];
  const [numero = '', total = ''] = texto.split('&')[0].split('/');
  return [sinCeros(numero), sinCeros(total)];
}

function agregar(mapa: Map<string, Fila[]>, clave: string, fila: Fila) {
  const lista = mapa.get(clave);
  if (lista) lista.push(fila);
  else mapa.set(clave, [fila]);
}

/** Lo que se escribe en un solo campo: "Charizard ex 199/165" → nombre y número. */
export function partirCarta(texto: string): { nombre: string; numero: string } {
  const limpio = texto.replace(/\s+/g, ' ').replace(/ ?\/ ?/g, '/').trim();
  const m = /^(.*?)(?:^| )#?([a-z]{0,5}\d{1,4}[a-z]?(?:\/[a-z]{0,5}\d{0,4})?)$/i.exec(limpio);
  return m ? { nombre: m[1].trim(), numero: m[2] } : { nombre: limpio, numero: '' };
}

export function indexar(guia: GuiaCruda): Indice {
  const indice: Indice = { filas: [], porNumero: new Map(), porNombre: new Map() };
  // Muchas cartas repiten nombre.
  const nombres = new Map<string, { nombre: string; junto: string }>();
  for (const grupo of guia.grupos) {
    for (const carta of grupo[4]) {
      let n = nombres.get(carta[1]);
      if (!n) {
        const nombre = compararNombre(carta[1]);
        const corte = carta[1].search(/[([]/);
        n = { nombre, junto: (corte < 0 ? nombre : compararNombre(carta[1].slice(0, corte))).replace(/ /g, '') };
        nombres.set(carta[1], n);
      }
      const [numero, total] = partirNumero(carta[2]);
      const fila = { carta, grupo, nombre: n.nombre, junto: n.junto, numero, total };
      indice.filas.push(fila);
      agregar(indice.porNumero, numero, fila);
      agregar(indice.porNombre, fila.junto, fila);
    }
  }
  return indice;
}

function presentar({ carta, grupo }: Fila): CartaPokemon {
  const precios: CartaPokemon['precios'] = [];
  for (let i = 0; i < carta[4].length; i += 3) {
    const v = String(carta[4][i]);
    precios.push({ variante: VARIANTES[v] ?? v, mercado: carta[4][i + 1] as number | null, bajo: carta[4][i + 2] as number | null });
  }
  return {
    id: String(carta[0]),
    nombre: carta[1],
    numero: carta[2],
    expansion: grupo[1],
    anio: grupo[2],
    rareza: carta[3],
    imagen: `https://tcgplayer-cdn.tcgplayer.com/product/${carta[0]}_200w.jpg`,
    link: `https://www.tcgplayer.com/product/${carta[0]}`,
    precios,
  };
}

// Primero las cartas normales y las más nuevas; réplicas y promociones al final.
const porOrden = (a: Fila, b: Fila) => a.grupo[3] - b.grupo[3] || a.carta[1].length - b.carta[1].length || Number(b.grupo[2]) - Number(a.grupo[2]);

/** Por lo que escribiste. `total` dice cuántas hay, aunque solo se regresen las primeras. */
export function buscar(indice: Indice, nombre: string, numeroEscrito: string, maximo = 40): { cartas: CartaPokemon[]; total: number } {
  const palabras = normal(nombre).split(' ').filter(Boolean);
  const [numero, total] = partirNumero(numeroEscrito);
  if (!palabras.length && !numero) return { cartas: [], total: 0 };
  let filas = (numero ? (indice.porNumero.get(numero) ?? []) : indice.filas).filter((f) => palabras.every((p) => ` ${f.nombre}`.includes(` ${p}`)));
  const conTotal = total ? filas.filter((f) => f.total === total) : [];
  if (conTotal.length) filas = conTotal;
  return { cartas: [...filas].sort(porOrden).slice(0, maximo).map(presentar), total: filas.length };
}

/** ¿Es el mismo nombre, con a lo más una letra mal leída? "Shelos" y "Shellos". */
export function seParecen(a: string, b: string): boolean {
  const [x, y] = [a, b].map((t) => normal(t).replace(/ /g, ''));
  return x === y || (Math.min(x.length, y.length) >= 6 && diferencia(x, y, 1) <= 1);
}

/**
 * Las cartas que son justo esa: mismo número, mismo total y mismo nombre. Con un número mal leído casi nunca hay ninguna, y
 * así no se da el precio de otra. `completo` = el número dice por sí solo cuál es; sin el total hay que preguntar.
 */
export function exactas(indice: Indice, nombre: string, numeroLeido: string): { cartas: CartaPokemon[]; completo: boolean } {
  const [numero, total] = partirNumero(numeroLeido);
  if (!numero || !nombre.trim()) return { cartas: [], completo: false };
  const palabras = normal(nombre).split(' ').filter(Boolean);
  const filas = (indice.porNumero.get(numero) ?? []).filter(
    (f) => (!total || f.total === total) && (palabras.every((p) => ` ${f.nombre}`.includes(` ${p}`)) || seParecen(f.junto, nombre)),
  );
  return { cartas: filas.sort(porOrden).slice(0, 12).map(presentar), completo: Boolean(total) || /[a-z]/.test(numero) };
}

// ---------- Por el texto leído en la foto ----------

// Lo que el lector confunde dentro de un número.
const comoDigitos = (t: string) => t.replace(/[liI|]/g, '1').replace(/[oO]/g, '0');
const FRACCION = /([A-Z]{0,2}[\dlIO|]{1,3}[a-z]?) ?\/ ?([A-Z]{0,2}[\dlIO|]{2,3})/g;
const CODIGO = /\b(SWSH|SVP|HGSS|XY|BW|SM|DP|MEP|TG|GG|SV|RC) ?(\d{1,3}[a-z]?)\b/g;
const NO_ES_NOMBRE = /^(evolves? from|evoluciona|put |illus|ilus|basic|basico|stage|fase|trainer|entrenador|supporter|item|ability|habilidad|weakness|debilidad|resistance|retreat|regla|v rule)/;
// El dibujo de "ex", "V" o "GX" casi nunca se lee bien.
const TERMINACION = /(?:ex|gx|vmax|vstar|vunion|v|break|legend)$/;

/** Letras de diferencia entre dos palabras; más de `tope` ya no interesa. */
function diferencia(a: string, b: string, tope: number): number {
  if (Math.abs(a.length - b.length) > tope) return tope + 1;
  let previa = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const actual = [i];
    let menor = i;
    for (let j = 1; j <= b.length; j++) {
      actual[j] = Math.min(previa[j] + 1, actual[j - 1] + 1, previa[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (actual[j] < menor) menor = actual[j];
    }
    if (menor > tope) return tope + 1;
    previa = actual;
  }
  return previa[b.length];
}

/** Qué tanto se parece un nombre de la guía a alguna línea leída (0 a 3). */
function parecido(nombre: string, lineas: string[]): number {
  const raiz = nombre.replace(TERMINACION, '');
  let mejor = 0;
  for (const l of lineas) {
    let p = 0;
    if (l === nombre) p = 3;
    else if (nombre.length >= 4 && (l.startsWith(nombre) || l.endsWith(nombre)) && nombre.length >= l.length * 0.6) p = 2.5;
    else if (raiz !== nombre && raiz.length >= 3 && l.startsWith(raiz) && l.length <= raiz.length + 2) p = 2;
    // Solo se leyó una parte: "Spheal" de "Team Aqua's Spheal".
    else if (l.length >= 4 && nombre.length > l.length && (nombre.startsWith(l) || nombre.endsWith(l))) p = 1;
    if (p > mejor) mejor = p;
  }
  return mejor;
}

/** Los números de carta que se alcanzan a leer: ["199/165", "SWSH149"]. */
export function numerosEn(lineas: string[]): string[] {
  const vistos = lineas.flatMap((l) => [
    ...[...l.matchAll(FRACCION)].map(([, a, b]) => `${comoDigitos(a)}/${comoDigitos(b)}`),
    ...[...l.matchAll(CODIGO)].map(([, letras, n]) => `${letras}${n}`),
  ]);
  return [...new Set(vistos)];
}

export type Lectura = {
  cartas: CartaPokemon[];
  /** Coinciden el nombre y el número; si no, son solo parecidas. */
  segura: boolean;
};

export function buscarPorLectura(indice: Indice, lineas: string[], maximo = 24): Lectura {
  const nombres = lineas
    .map((l) => normal(l.replace(/\b\d+\s*hp\b|\bhp\s*\d*\b/gi, ' ')))
    .filter((l) => !NO_ES_NOMBRE.test(l))
    .map((l) => l.replace(/ /g, ''))
    .filter((l) => l.length >= 3 && l.length <= 32 && /[a-z]{2}/.test(l));

  const puntosNombre = new Map<string, number>();
  for (const n of indice.porNombre.keys()) {
    const p = parecido(n, nombres);
    if (p) puntosNombre.set(n, p);
  }
  // Ningún nombre completo: quizá se leyó con una o dos letras mal.
  if (![...puntosNombre.values()].some((p) => p >= 2)) {
    for (const n of indice.porNombre.keys()) {
      if (n.length < 6) continue;
      const tope = n.length >= 9 ? 2 : 1;
      if (nombres.some((l) => diferencia(n, l, tope) <= tope)) puntosNombre.set(n, 1.5);
    }
  }

  const puntosNumero = new Map<Fila, number>();
  const anotar = (filas: Fila[] | undefined, puntos: (f: Fila) => number) =>
    filas?.forEach((f) => {
      const p = puntos(f);
      if (p > (puntosNumero.get(f) ?? 0)) puntosNumero.set(f, p);
    });
  for (const l of lineas) {
    for (const [, a, b] of l.matchAll(FRACCION)) {
      const [numero, total] = [sinCeros(comoDigitos(a)), sinCeros(comoDigitos(b))];
      // "55/980" es 55/98 con el símbolo de rareza pegado.
      anotar(indice.porNumero.get(numero), (f) => (f.total === total ? 3 : f.total.length > 1 && f.total === total.slice(0, -1) ? 2.5 : 0));
      // Un dígito mal leído, si el nombre también coincide.
      for (const [n, p] of puntosNombre) {
        if (p < 1.5) continue;
        anotar(indice.porNombre.get(n), (f) => (f.total === total && f.numero.length === numero.length && diferencia(f.numero, numero, 1) === 1 ? 2 : 0));
      }
    }
    for (const [, letras, n] of l.matchAll(CODIGO)) anotar(indice.porNumero.get(sinCeros(`${letras}${n}`)), () => 3);
  }

  const candidatas: { f: Fila; nombre: number; numero: number }[] = [];
  const vistas = new Set<Fila>();
  for (const [f, numero] of puntosNumero) {
    vistas.add(f);
    candidatas.push({ f, numero, nombre: puntosNombre.get(f.junto) ?? 0 });
  }
  const mejorNombre = Math.max(0, ...puntosNombre.values());
  if (mejorNombre >= 1.5) {
    for (const [n, p] of puntosNombre) {
      // "Golurk V" se lee "GolurkW": también entran las de la misma familia.
      if (p < mejorNombre && p < 2) continue;
      for (const f of indice.porNombre.get(n) ?? []) if (!vistas.has(f)) candidatas.push({ f, numero: 0, nombre: p });
    }
  }
  if (!candidatas.length) return { cartas: [], segura: false };
  const mejor = Math.max(...candidatas.map((c) => c.nombre + c.numero));
  const segura = candidatas.some((c) => c.nombre >= 1 && c.numero >= 2);
  const elegidas = candidatas.filter((c) => c.nombre + c.numero >= mejor - (segura ? 0.5 : 1));
  return {
    segura,
    cartas: elegidas
      .sort((a, b) => b.nombre + b.numero - (a.nombre + a.numero) || b.nombre - a.nombre || porOrden(a.f, b.f))
      .slice(0, maximo)
      .map((c) => presentar(c.f)),
  };
}
