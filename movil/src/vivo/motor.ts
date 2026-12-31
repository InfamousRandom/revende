// Mantiene los recuadros sobre cada objeto mientras se mueve la cámara y decide cuándo tomar la foto sola.
// No reconoce nada: compara cada cuadro, en chico y en gris, con el cuadro del momento de la foto.
// Corre en el hilo de la cámara ('worklet') y no usa nada del celular, para poder probarlo en la computadora.
// En ese hilo cada función debe ir escrita después de las que usa; si no, en el celular truena aunque aquí corra.

/** Tamaño al que se reduce cada cuadro. Todas las medidas de este archivo están en estos pixeles. */
export const ANCHO = 72;
export const ALTO = 96;
/** Objetos que se dibujan a la vez, y datos de cada uno: x, y, ancho, alto (de 0 a 1) y si se ve (1 o 0). */
export const MAX_CAJAS = 12;
export const DATOS_CAJA = 5;

const LADO = 8; // cada parche mide 8×8
const MAX_PARCHES = 56;
const MAX_FOTOS = 6; // tomas que recuerda para volver a poner los recuadros al regresar
const FIRME = 0.4; // de 0 a 1; menos que esto, el objeto ya no está donde estaba
const PARECIDO = 0.62; // de -1 a 1; menos que esto, el parche no es el mismo pedazo
/** Nitidez (ver `medirNitidez`) con la que ya se reconoce lo que hay. */
export const PASABLE = 0.12;
const BLOQUES_X = 6; // el cuadro se compara y se cubre por bloques de 12×12
const BLOQUES_Y = 8;
const LADO_BLOQUE = 12;
const ESCALAS = [0.76, 0.87, 1, 1.15, 1.32];

/** Mover, agrandar y girar: x' = a·x − b·y + tx; y' = b·x + a·y + ty. */
export type Pose = { a: number; b: number; tx: number; ty: number };

/** Cuadro de referencia con sus parches. `base` lleva de la escena (su primera foto) a este cuadro. */
type Llave = {
  foto: number; // 0: referencia de paso, no es de una foto
  escena: number;
  base: Pose;
  gris: Uint8Array;
  n: number;
  x: Float32Array;
  y: Float32Array;
  /** Hacia dónde sirve cada parche (xx, xy, yy): una esquina fija las dos direcciones; una orilla recta, solo una. */
  guia: Float32Array;
  plantillas: Float32Array;
  medio: Uint8Array;
  chicas: Float32Array | null;
};

/** Objeto por seguir: centro y tamaño en los pixeles de su escena, y la última foto donde se vio. */
export type Marca = { id: number; foto: number; escena: number; x: number; y: number; ancho: number; alto: number };
/** Lo que hay que guardar de una foto para poder seguirla después de cerrar y abrir la cámara. */
export type Referencia = {
  foto: number;
  escena: number;
  base: Pose;
  gris: Uint8Array;
  /** Objetos de antes que ya no se parecen a lo que hay en su lugar: los quitaron o los cambiaron. */
  ausentes: number[];
};

export type Control = {
  /** Tomar fotos sin que Pablo toque el botón. */
  auto: boolean;
  /** Hay una foto en camino o una hoja abierta: no tomar otra. */
  ocupada: boolean;
};

export type Aviso = 'mueve' | 'borrosa' | 'vacia' | 'lista' | 'siguiendo';

type Motor = {
  gris: Uint8Array;
  suma: Float64Array;
  suma2: Float64Array;
  mini: Float32Array;
  miniAntes: Float32Array;
  hayAntes: boolean;
  u: Float32Array;
  v: Float32Array;
  p: Float32Array;
  ventana: Float32Array;
  ecuaciones: Float64Array;
  llave: Llave | null;
  pose: Pose; // de la llave al cuadro actual
  fotos: Llave[];
  escena: number;
  fallas: number;
  vuelta: number;
  recorrido: Pose; // lo que se ha movido desde que se cuenta como quieta
  quietaDesde: number;
  medio: Uint8Array;
  ancla: Uint8Array;
  bloques: Float32Array;
  brillo: number;
  mapa: Uint8Array;
  distintos: number;
  cubierto: number;
  tomadas: number;
  ultimaFoto: number;
  ultimaNitidez: number;
  /** dx, dy: lo que cada uno se corre aparte del fondo. firme: de 0 a 1, qué tanto sigue ahí. */
  marcas: (Marca & { dx: number; dy: number; firme: number })[];
};

// ---------- Poses

/** Primero `q` y luego `p`. */
export function juntar(p: Pose, q: Pose): Pose {
  'worklet';
  return {
    a: p.a * q.a - p.b * q.b,
    b: p.b * q.a + p.a * q.b,
    tx: p.a * q.tx - p.b * q.ty + p.tx,
    ty: p.b * q.tx + p.a * q.ty + p.ty,
  };
}

export function alReves(p: Pose): Pose {
  'worklet';
  const d = p.a * p.a + p.b * p.b;
  const a = p.a / d;
  const b = -p.b / d;
  return { a, b, tx: b * p.ty - a * p.tx, ty: -b * p.tx - a * p.ty };
}

const tamano = (p: Pose) => {
  'worklet';
  return Math.sqrt(p.a * p.a + p.b * p.b);
};

/** Lo que más se mueve una esquina del cuadro con esa pose, en pixeles. */
function movimiento(p: Pose): number {
  'worklet';
  let mayor = 0;
  for (let i = 0; i < 4; i++) {
    const x = i & 1 ? ANCHO : 0;
    const y = i & 2 ? ALTO : 0;
    const dx = p.a * x - p.b * y + p.tx - x;
    const dy = p.b * x + p.a * y + p.ty - y;
    mayor = Math.max(mayor, dx * dx + dy * dy);
  }
  return Math.sqrt(mayor);
}

// ---------- El cuadro en chico

/**
 * Reduce un cuadro a 72×96: cada pixel es el promedio de 9 puntos de su pedazo. Los puntos van chuecos, sin
 * repetir renglón ni columna, para que una rejilla o una tela no se convierta en manchas que cambian solas.
 */
export function reducir(y: Uint8Array, porFila: number, ancho: number, alto: number, salida: Uint8Array) {
  'worklet';
  const pasoX = ancho / ANCHO;
  const pasoY = alto / ALTO;
  const o: number[] = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      o.push(Math.floor(((3 * r + c + 0.5) * pasoY) / 9) * porFila + Math.floor(((3 * c + 2 - r + 0.5) * pasoX) / 9));
    }
  }
  const [a, b, c, d, e, f, g, h, i] = o;
  let k = 0;
  for (let j = 0; j < ALTO; j++) {
    const fila = Math.floor(j * pasoY) * porFila;
    for (let n = 0; n < ANCHO; n++) {
      const q = fila + Math.floor(n * pasoX);
      const suma = y[q + a] + y[q + b] + y[q + c] + y[q + d] + y[q + e] + y[q + f] + y[q + g] + y[q + h] + y[q + i];
      salida[k++] = (suma * 0.1112) | 0;
    }
  }
}

/** Sumas acumuladas: dan la suma de cualquier rectángulo con cuatro lecturas. */
function acumular(gris: Uint8Array, suma: Float64Array, suma2: Float64Array) {
  'worklet';
  const w = ANCHO + 1;
  let k = 0;
  for (let j = 0; j < ALTO; j++) {
    let s = 0;
    let s2 = 0;
    let d = (j + 1) * w + 1;
    for (let i = 0; i < ANCHO; i++, d++) {
      const g = gris[k++];
      s += g;
      s2 += g * g;
      suma[d] = suma[d - w] + s;
      suma2[d] = suma2[d - w] + s2;
    }
  }
}

/** 18×24 sin el promedio: para saber cuánto se movió de un cuadro al siguiente. */
function achicar(gris: Uint8Array, salida: Float32Array) {
  'worklet';
  let total = 0;
  for (let j = 0; j < 24; j++) {
    for (let i = 0; i < 18; i++) {
      let s = 0;
      for (let y = 0; y < 4; y++) {
        const k = (j * 4 + y) * ANCHO + i * 4;
        s += gris[k] + gris[k + 1] + gris[k + 2] + gris[k + 3];
      }
      salida[j * 18 + i] = s / 16;
      total += s / 16;
    }
  }
  const media = total / 432;
  for (let k = 0; k < 432; k++) salida[k] -= media;
}

/** A la mitad (36×48): suavizado, para que un pulso de un pixel no parezca un cambio. */
function aLaMitad(gris: Uint8Array, salida: Uint8Array) {
  'worklet';
  let k = 0;
  for (let j = 0; j < ALTO; j += 2) {
    let q = j * ANCHO;
    for (let i = 0; i < ANCHO; i += 2, q += 2) {
      salida[k++] = (gris[q] + gris[q + 1] + gris[q + ANCHO] + gris[q + ANCHO + 1]) >> 2;
    }
  }
}

function diferencia(antes: Float32Array, ahora: Float32Array, dx: number, dy: number): number {
  'worklet';
  const x0 = Math.max(0, -dx);
  const x1 = Math.min(18, 18 - dx);
  const y0 = Math.max(0, -dy);
  const y1 = Math.min(24, 24 - dy);
  let s = 0;
  for (let y = y0; y < y1; y++) {
    let k = y * 18 + x0;
    let q = (y + dy) * 18 + x0 + dx;
    for (let x = x0; x < x1; x++) {
      const d = antes[k++] - ahora[q++];
      s += d < 0 ? -d : d;
    }
  }
  return s / ((x1 - x0) * (y1 - y0));
}

/** Cuánto se corrió la imagen de un cuadro al siguiente, en pixeles de 72×96. */
function corrimiento(antes: Float32Array, ahora: Float32Array): { dx: number; dy: number } {
  'worklet';
  let mejor = diferencia(antes, ahora, 0, 0);
  let bx = 0;
  let by = 0;
  // Baja por el vecino que más se parece; de lejos solo revisa saltos de 3.
  for (let y = -6; y <= 6; y += 3) {
    for (let x = -6; x <= 6; x += 3) {
      if (!x && !y) continue;
      const d = diferencia(antes, ahora, x, y);
      if (d < mejor * 0.85) {
        mejor = d;
        bx = x;
        by = y;
      }
    }
  }
  for (let vuelta = 0; vuelta < 4; vuelta++) {
    let mx = bx;
    let my = by;
    for (let y = by - 1; y <= by + 1; y++) {
      for (let x = bx - 1; x <= bx + 1; x++) {
        if ((x === bx && y === by) || x < -8 || x > 8 || y < -10 || y > 10) continue;
        const d = diferencia(antes, ahora, x, y);
        if (d < mejor) {
          mejor = d;
          mx = x;
          my = y;
        }
      }
    }
    if (mx === bx && my === by) break;
    bx = mx;
    by = my;
  }
  const entre = (menos: number, mas: number) => {
    'worklet';
    const lado = Math.max(menos, mas) - mejor;
    return lado > 1e-6 ? (0.5 * (menos - mas)) / lado : 0;
  };
  return {
    dx: 4 * (bx + entre(diferencia(antes, ahora, bx - 1, by), diferencia(antes, ahora, bx + 1, by))),
    dy: 4 * (by + entre(diferencia(antes, ahora, bx, by - 1), diferencia(antes, ahora, bx, by + 1))),
  };
}

// ---------- Parches

function guardarParche(ll: Llave, x: number, y: number, xx: number, xy: number, yy: number) {
  'worklet';
  const n = ll.n;
  const p = ll.plantillas;
  const g = ll.gris;
  const inicio = n * 64;
  let s = 0;
  for (let j = 0, k = inicio; j < LADO; j++) {
    for (let i = 0, q = (y + j) * ANCHO + x; i < LADO; i++) s += p[k++] = g[q++];
  }
  const media = s / 64;
  let e = 0;
  for (let k = inicio; k < inicio + 64; k++) {
    p[k] -= media;
    e += p[k] * p[k];
  }
  const norma = Math.sqrt(e) || 1;
  for (let k = inicio; k < inicio + 64; k++) p[k] /= norma;
  ll.x[n] = x;
  ll.y[n] = y;
  const mayor = (xx + yy + Math.sqrt((xx - yy) * (xx - yy) + 4 * xy * xy)) / 2 || 1;
  ll.guia[n * 3] = xx / mayor;
  ll.guia[n * 3 + 1] = xy / mayor;
  ll.guia[n * 3 + 2] = yy / mayor;
  ll.n = n + 1;
}

/** Esquinas y orillas repartidas por todo el cuadro; de cada zona, la que menos se confunde con lo de al lado. */
function elegirParches(ll: Llave, zonas: number[], minimo: number) {
  'worklet';
  const g = ll.gris;
  const w = ANCHO + 1;
  const xx = new Float64Array(w * (ALTO + 1));
  const yy = new Float64Array(w * (ALTO + 1));
  const xy = new Float64Array(w * (ALTO + 1));
  for (let j = 0; j < ALTO; j++) {
    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    for (let i = 0; i < ANCHO; i++) {
      if (i && j && i < ANCHO - 1 && j < ALTO - 1) {
        const k = j * ANCHO + i;
        const gx = g[k + 1] - g[k - 1];
        const gy = g[k + ANCHO] - g[k - ANCHO];
        sxx += gx * gx;
        syy += gy * gy;
        sxy += gx * gy;
      }
      const d = (j + 1) * w + i + 1;
      xx[d] = xx[d - w] + sxx;
      yy[d] = yy[d - w] + syy;
      xy[d] = xy[d - w] + sxy;
    }
  }
  const area = (s: Float64Array, x: number, y: number) => {
    'worklet';
    const a = y * w + x;
    const b = a + LADO * w;
    return s[b + LADO] - s[b] - s[a + LADO] + s[a];
  };
  for (let z = 0; z < zonas.length && ll.n < MAX_PARCHES; z += 4) {
    let mejor = 0;
    let bx = -1;
    let by = 0;
    const x1 = Math.min(zonas[z + 2], ANCHO - LADO - 1);
    const y1 = Math.min(zonas[z + 3], ALTO - LADO - 1);
    for (let y = Math.max(1, zonas[z + 1]); y <= y1; y += 2) {
      for (let x = Math.max(1, zonas[z]); x <= x1; x += 2) {
        const a = area(xx, x, y);
        const b = area(yy, x, y);
        const c = area(xy, x, y);
        const raiz = Math.sqrt((a - b) * (a - b) + 4 * c * c);
        if (a + b + raiz < minimo * 128) continue;
        const valor = a + b - raiz + 0.15 * (a + b + raiz);
        if (valor <= mejor) continue;
        let libre = true;
        for (let i = 0; i < ll.n && libre; i++) libre = Math.abs(ll.x[i] - x) + Math.abs(ll.y[i] - y) >= 6;
        if (!libre) continue;
        mejor = valor;
        bx = x;
        by = y;
      }
    }
    if (bx >= 0) guardarParche(ll, bx, by, area(xx, bx, by), area(xy, bx, by), area(yy, bx, by));
  }
}

function crearLlave(gris: Uint8Array, foto: number, escena: number, base: Pose): Llave {
  'worklet';
  const ll: Llave = {
    foto,
    escena,
    base,
    gris: gris.slice(),
    n: 0,
    x: new Float32Array(MAX_PARCHES),
    y: new Float32Array(MAX_PARCHES),
    guia: new Float32Array(MAX_PARCHES * 3),
    plantillas: new Float32Array(MAX_PARCHES * 64),
    medio: new Uint8Array(1728),
    chicas: null,
  };
  aLaMitad(gris, ll.medio);
  const zonas: number[] = [];
  for (let j = 0; j < BLOQUES_Y; j++) {
    for (let i = 0; i < BLOQUES_X; i++) {
      const x = i * LADO_BLOQUE;
      const y = j * LADO_BLOQUE;
      zonas.push(x, y, x + LADO_BLOQUE - 1, y + LADO_BLOQUE - 1);
    }
  }
  elegirParches(ll, zonas, 40);
  return ll;
}

/** Busca cada parche alrededor de donde debería estar. Deja su lugar en u, v y su parecido en p (-1: fuera del cuadro). */
function buscarParches(m: Motor, ll: Llave, pose: Pose, radio: number, salto: number): number {
  'worklet';
  const { gris, suma, suma2, u, v, p, ventana } = m;
  const t = ll.plantillas;
  const w = ANCHO + 1;
  const lado = 2 * radio + 1;
  let visibles = 0;
  for (let i = 0; i < ll.n; i++) {
    p[i] = -1;
    if (i % salto) continue;
    const cx = ll.x[i] + 3.5;
    const cy = ll.y[i] + 3.5;
    const x0 = Math.round(pose.a * cx - pose.b * cy + pose.tx - 3.5);
    const y0 = Math.round(pose.b * cx + pose.a * cy + pose.ty - 3.5);
    if (x0 < 0 || y0 < 0 || x0 > ANCHO - LADO || y0 > ALTO - LADO) continue;
    visibles++;
    let mejor = -2;
    let bx = 0;
    let by = 0;
    ventana.fill(-2, 0, lado * lado);
    for (let dy = -radio; dy <= radio; dy++) {
      const y = y0 + dy;
      if (y < 0 || y > ALTO - LADO) continue;
      for (let dx = -radio; dx <= radio; dx++) {
        const x = x0 + dx;
        if (x < 0 || x > ANCHO - LADO) continue;
        const a = y * w + x;
        const b = a + LADO * w;
        const s = suma[b + LADO] - suma[b] - suma[a + LADO] + suma[a];
        const e = suma2[b + LADO] - suma2[b] - suma2[a + LADO] + suma2[a] - (s * s) / 64;
        if (e < 256) continue; // liso: ahí no puede estar
        let c = 0;
        for (let j = 0, k = i * 64, q = y * ANCHO + x; j < LADO; j++, k += 8, q += ANCHO) {
          c +=
            t[k] * gris[q] +
            t[k + 1] * gris[q + 1] +
            t[k + 2] * gris[q + 2] +
            t[k + 3] * gris[q + 3] +
            t[k + 4] * gris[q + 4] +
            t[k + 5] * gris[q + 5] +
            t[k + 6] * gris[q + 6] +
            t[k + 7] * gris[q + 7];
        }
        c /= Math.sqrt(e);
        ventana[(dy + radio) * lado + dx + radio] = c;
        if (c > mejor) {
          mejor = c;
          bx = dx;
          by = dy;
        }
      }
    }
    p[i] = Math.max(0, mejor);
    let fx = 0;
    let fy = 0;
    const k = (by + radio) * lado + bx + radio;
    if (bx > -radio && bx < radio && ventana[k - 1] > -2 && ventana[k + 1] > -2) {
      const d = ventana[k - 1] - 2 * mejor + ventana[k + 1];
      if (d < -1e-6) fx = (0.5 * (ventana[k - 1] - ventana[k + 1])) / d;
    }
    if (by > -radio && by < radio && ventana[k - lado] > -2 && ventana[k + lado] > -2) {
      const d = ventana[k - lado] - 2 * mejor + ventana[k + lado];
      if (d < -1e-6) fy = (0.5 * (ventana[k - lado] - ventana[k + lado])) / d;
    }
    u[i] = x0 + bx + fx + 3.5;
    v[i] = y0 + by + fy + 3.5;
  }
  return visibles;
}

/** Resuelve un sistema de 4×4 (guardado por renglones, con el resultado en la quinta columna). */
function resolver(e: Float64Array): boolean {
  'worklet';
  for (let i = 0; i < 4; i++) {
    const pivote = e[i * 5 + i];
    if (!(pivote > 1e-6)) return false;
    for (let j = 0; j < 4; j++) {
      if (j === i) continue;
      const f = e[j * 5 + i] / pivote;
      for (let k = i; k < 5; k++) e[j * 5 + k] -= f * e[i * 5 + k];
    }
  }
  for (let i = 0; i < 4; i++) e[i * 5 + 4] /= e[i * 5 + i];
  return true;
}

/** La pose que explica a la mayoría de los parches encontrados; los que no cuadran no cuentan. */
function ajustar(m: Motor, ll: Llave, desde: Pose): { pose: Pose; buenos: number } {
  'worklet';
  const { u, v, p, ecuaciones: e } = m;
  const g = ll.guia;
  let pose = desde;
  let buenos = 0;
  for (let vuelta = 0; vuelta < 6; vuelta++) {
    const tope = vuelta < 2 ? 3.5 - vuelta : vuelta === 2 ? 1.8 : 1.2;
    e.fill(0);
    buenos = 0;
    let xx = 0;
    let xy = 0;
    let yy = 0;
    for (let i = 0; i < ll.n; i++) {
      if (p[i] < PARECIDO) continue;
      const cx = ll.x[i] + 3.5;
      const cy = ll.y[i] + 3.5;
      const dx = u[i] - (pose.a * cx - pose.b * cy + pose.tx);
      const dy = v[i] - (pose.b * cx + pose.a * cy + pose.ty);
      const s = g[i * 3];
      const t = g[i * 3 + 1];
      const r = g[i * 3 + 2];
      const gx = s * dx + t * dy;
      const gy = t * dx + r * dy;
      const d = (dx * gx + dy * gy) / (tope * tope);
      if (d >= 1) continue;
      const peso = (1 - d) * (1 - d) * p[i];
      buenos++;
      xx += peso * s;
      xy += peso * t;
      yy += peso * r;
      // Se mide desde el centro del cuadro: ahí el giro y el tamaño no se mezclan con el corrimiento.
      const x = cx - 36;
      const y = cy - 48;
      const ax = s * x + t * y;
      const ay = t * x + r * y;
      const bx = t * x - s * y;
      const by = r * x - t * y;
      e[0] += peso * (x * ax + y * ay);
      e[1] += peso * (x * ay - y * ax);
      e[2] += peso * ax;
      e[3] += peso * ay;
      e[4] += peso * (x * gx + y * gy);
      e[6] += peso * (x * by - y * bx);
      e[7] += peso * bx;
      e[8] += peso * by;
      e[9] += peso * (x * gy - y * gx);
      e[14] += peso * gx;
      e[19] += peso * gy;
    }
    // Sin nada que fije las dos direcciones (una sola orilla recta) no se sabe a dónde se movió.
    if (buenos < 4 || xx + yy - Math.sqrt((xx - yy) * (xx - yy) + 4 * xy * xy) < 1.6) return { pose: desde, buenos: 0 };
    // Con pocos parches juntos el giro y el tamaño no se distinguen: se quedan cerca de lo que ya se sabía.
    const freno = vuelta < 2 ? 1e6 : 250;
    e[0] += freno;
    e[6] += freno;
    e[4] += freno * (desde.a - pose.a);
    e[9] += freno * (desde.b - pose.b);
    e[5] = e[1];
    e[10] = e[2];
    e[11] = e[7];
    e[12] = xx;
    e[13] = xy;
    e[15] = e[3];
    e[16] = e[8];
    e[17] = xy;
    e[18] = yy;
    if (!resolver(e)) return { pose: desde, buenos: 0 };
    const a = pose.a + e[4];
    const b = pose.b + e[9];
    pose = {
      a,
      b,
      tx: pose.tx + e[14] - 36 * e[4] + 48 * e[9],
      ty: pose.ty + e[19] - 36 * e[9] - 48 * e[4],
    };
  }
  return { pose, buenos };
}

// ---------- Qué cambió en la toma

/** Tono en un punto (medido en 72×96) de una imagen a la mitad, promediando sus vecinos; -1 si queda fuera. */
function leer(medio: Uint8Array, x: number, y: number): number {
  'worklet';
  const px = (x - 0.5) / 2;
  const py = (y - 0.5) / 2;
  if (px < 0 || py < 0 || px >= 35 || py >= 47) return -1;
  const ix = px | 0;
  const iy = py | 0;
  const fx = px - ix;
  const fy = py - iy;
  const q = iy * 36 + ix;
  return (medio[q] * (1 - fx) + medio[q + 1] * fx) * (1 - fy) + (medio[q + 36] * (1 - fx) + medio[q + 37] * fx) * fy;
}

/** Qué tanto se parecen dos pedazos (de 0 a 1) por su dibujo y su tono: medias, variaciones y variación en común. */
function parecidos(brillo: number, ma: number, mb: number, va: number, vb: number, c: number): number {
  'worklet';
  const tono = Math.abs(ma - brillo * (mb + 10) + 10);
  const porTono = Math.max(0, Math.min(1, (60 - tono) / 35));
  // Si casi no hay dibujo (liso contra liso), solo queda el tono.
  if (va + vb - 2 * c < 150) return porTono;
  return Math.min(porTono, Math.max(0, c / Math.sqrt(va * vb + 1)));
}

/** Compara el cuadro con otra imagen por bloques (0 igual, 1 distinto, 2 no salía) y cuenta los distintos. */
function compararBloques(m: Motor, r: Uint8Array, pose: Pose): number {
  'worklet';
  const g = m.medio;
  const d = m.bloques;
  const inv = alReves(pose);
  const razones: number[] = [];
  for (let k = 0; k < 48; k++) {
    const x0 = (k % 6) * 6;
    const y0 = ((k / 6) | 0) * 6;
    let n = 0;
    let sa = 0;
    let sb = 0;
    let saa = 0;
    let sbb = 0;
    let sab = 0;
    for (let y = y0; y < y0 + 6; y++) {
      // El centro de cada pixel de la mitad cae medio pixel adentro del cuadro completo.
      const vy = 2 * y + 0.5;
      let rx = (inv.a * (2 * x0 + 0.5) - inv.b * vy + inv.tx - 0.5) / 2;
      let ry = (inv.b * (2 * x0 + 0.5) + inv.a * vy + inv.ty - 0.5) / 2;
      for (let x = x0; x < x0 + 6; x++, rx += inv.a, ry += inv.b) {
        if (rx < 0 || ry < 0 || rx >= 35 || ry >= 47) continue;
        const ix = rx | 0;
        const iy = ry | 0;
        const fx = rx - ix;
        const fy = ry - iy;
        const q = iy * 36 + ix;
        const b = (r[q] * (1 - fx) + r[q + 1] * fx) * (1 - fy) + (r[q + 36] * (1 - fx) + r[q + 37] * fx) * fy;
        const a = g[y * 36 + x];
        n++;
        sa += a;
        sb += b;
        saa += a * a;
        sbb += b * b;
        sab += a * b;
      }
    }
    if (n < 18) {
      m.mapa[k] = 2;
      continue;
    }
    m.mapa[k] = 0;
    d[k * 5] = sa / n;
    d[k * 5 + 1] = sb / n;
    d[k * 5 + 2] = saa / n - (sa * sa) / (n * n);
    d[k * 5 + 3] = sbb / n - (sb * sb) / (n * n);
    d[k * 5 + 4] = sab / n - (sa * sb) / (n * n);
    razones.push((sa / n + 10) / (sb / n + 10));
  }
  // La cámara aclara u oscurece todo el cuadro por igual: eso no es un cambio.
  razones.sort((a, b) => a - b);
  m.brillo = razones.length ? razones[razones.length >> 1] : 1;
  let distintos = 0;
  for (let k = 0; k < 48; k++) {
    if (m.mapa[k] === 2) continue;
    if (parecidos(m.brillo, d[k * 5], d[k * 5 + 1], d[k * 5 + 2], d[k * 5 + 3], d[k * 5 + 4]) > 0.6) continue;
    m.mapa[k] = 1;
    distintos++;
  }
  return distintos;
}

/** ¿Se ve casi igual que en la referencia? Límites de tamaño (0.2 = 20%), y de cuánto se fue de lado y de alto. */
function cercana(p: Pose, tanto: number, deLado: number, deAlto: number): boolean {
  'worklet';
  const k = tamano(p);
  const q = alReves(p);
  return (
    k > 1 / (1 + tanto) &&
    k < 1 + tanto &&
    Math.abs(p.b) / k < tanto &&
    Math.abs(q.a * 36 - q.b * 48 + q.tx - 36) < deLado &&
    Math.abs(q.b * 36 + q.a * 48 + q.ty - 48) < deAlto
  );
}

/** Qué tanto de lo que se ve ahora ya salió en las fotos de esta escena, y qué tanto cambió desde entonces. */
function compararConFotos(m: Motor) {
  'worklet';
  const enVista = juntar(m.pose, m.llave!.base);
  const enEscena = alReves(enVista);
  let dentro = 0;
  for (let j = 0; j < BLOQUES_Y; j++) {
    for (let i = 0; i < BLOQUES_X; i++) {
      const x = i * LADO_BLOQUE + 6;
      const y = j * LADO_BLOQUE + 6;
      for (const f of m.fotos) {
        if (f.escena !== m.escena) continue;
        const p = juntar(f.base, enEscena);
        const fx = p.a * x - p.b * y + p.tx;
        const fy = p.b * x + p.a * y + p.ty;
        // Vista de mucho más cerca cuenta como nueva: puede haber detalles que no se leían.
        if (fx < 0 || fy < 0 || fx > ANCHO || fy > ALTO || tamano(p) < 0.55) continue;
        dentro++;
        break;
      }
    }
  }
  m.cubierto = dentro / 48;
  // Contra la foto más nueva que muestre casi lo mismo: si pusieron otro objeto, ahí se nota.
  for (let i = m.fotos.length - 1; i >= 0; i--) {
    const f = m.fotos[i];
    if (f.escena !== m.escena) continue;
    const p = juntar(enVista, alReves(f.base));
    if (!cercana(p, 0.25, 26, 34)) continue;
    const distintos = compararBloques(m, f.medio, p);
    m.distintos += 0.2 * (distintos - m.distintos);
    return;
  }
  m.distintos = 0;
  m.brillo = 1;
}

/** ¿Cada objeto sigue en su lugar? Compara lo que hay dentro de su recuadro con la foto donde salió. */
function revisarMarcas(m: Motor) {
  'worklet';
  const brillo = m.brillo;
  const enVista = juntar(m.pose, m.llave!.base);
  for (const o of m.marcas) {
    const f = m.fotos.find((x) => x.foto === o.foto);
    if (!f || o.escena !== m.escena) continue;
    const p = juntar(enVista, alReves(f.base));
    if (!cercana(p, 0.35, 45, 60)) continue;
    const k = tamano(f.base) * 0.1;
    const cx = f.base.a * o.x - f.base.b * o.y + f.base.tx;
    const cy = f.base.b * o.x + f.base.a * o.y + f.base.ty;
    let n = 0;
    let sa = 0;
    let sb = 0;
    let saa = 0;
    let sbb = 0;
    let sab = 0;
    for (let j = -4; j <= 4; j++) {
      for (let i = -4; i <= 4; i++) {
        const x = cx + i * k * o.ancho;
        const y = cy + j * k * o.alto;
        const a = leer(m.medio, p.a * x - p.b * y + p.tx + o.dx, p.b * x + p.a * y + p.ty + o.dy);
        const b = leer(f.medio, x, y);
        if (a < 0 || b < 0) continue;
        n++;
        sa += a;
        sb += b;
        saa += a * a;
        sbb += b * b;
        sab += a * b;
      }
    }
    if (n < 40) continue;
    const va = saa / n - (sa * sa) / (n * n);
    const vb = sbb / n - (sb * sb) / (n * n);
    const c = sab / n - (sa * sb) / (n * n);
    o.firme += 0.2 * (parecidos(brillo, sa / n, sb / n, va, vb, c) - o.firme);
  }
}

// ---------- Volver a encontrar una toma

/** 12×16 de la referencia vista más lejos o más cerca; -1 donde no alcanza. */
function versiones(gris: Uint8Array): Float32Array {
  'worklet';
  const salida = new Float32Array(ESCALAS.length * 192);
  for (let e = 0; e < ESCALAS.length; e++) {
    for (let j = 0; j < 16; j++) {
      for (let i = 0; i < 12; i++) {
        let s = 0;
        let n = 0;
        for (let q = 0; q < 9; q++) {
          const x = Math.floor((i * 6 + 1 + 2 * (q % 3) - 36) / ESCALAS[e] + 36);
          const y = Math.floor((j * 6 + 1 + 2 * ((q / 3) | 0) - 48) / ESCALAS[e] + 48);
          if (x < 0 || y < 0 || x >= ANCHO || y >= ALTO) continue;
          s += gris[y * ANCHO + x];
          n++;
        }
        salida[e * 192 + j * 12 + i] = n > 4 ? s / n : -1;
      }
    }
  }
  return salida;
}

function reubicar(m: Motor, ll: Llave): Pose | null {
  'worklet';
  if (ll.n < 10) return null;
  ll.chicas ??= versiones(ll.gris);
  const refs = ll.chicas;
  const ahora = versiones(m.gris).subarray(2 * 192, 3 * 192);
  // De cada tamaño, el lugar que más se parece: [parecido, tamaño, dx, dy].
  const lugares: number[][] = [];
  for (let e = 0; e < ESCALAS.length; e++) {
    let mejor = 0.5;
    let lugar: number[] | null = null;
    for (let dy = -7; dy <= 7; dy++) {
      for (let dx = -5; dx <= 5; dx++) {
        let n = 0;
        let sa = 0;
        let sb = 0;
        let saa = 0;
        let sbb = 0;
        let sab = 0;
        const x0 = Math.max(0, -dx);
        const x1 = Math.min(12, 12 - dx);
        const y1 = Math.min(16, 16 - dy);
        for (let y = Math.max(0, -dy); y < y1; y++) {
          let k = e * 192 + y * 12 + x0;
          let q = (y + dy) * 12 + x0 + dx;
          for (let x = x0; x < x1; x++, k++, q++) {
            const a = refs[k];
            if (a < 0) continue;
            const b = ahora[q];
            n++;
            sa += a;
            sb += b;
            saa += a * a;
            sbb += b * b;
            sab += a * b;
          }
        }
        if (n < 60) continue;
        const va = saa - (sa * sa) / n;
        const vb = sbb - (sb * sb) / n;
        if (va < n * 9 || vb < n * 9) continue;
        // Un pedacito se parece a casi cualquier cosa: pesa más lo que empalma casi todo el cuadro.
        const c = (sab - (sa * sb) / n) / Math.sqrt(va * vb) - 0.12 * (1 - n / 192);
        if (c > mejor) {
          mejor = c;
          lugar = [c, e, dx, dy];
        }
      }
    }
    if (lugar) lugares.push(lugar);
  }
  lugares.sort((a, b) => b[0] - a[0]);
  let gana: Pose | null = null;
  let puntos = 0.55;
  for (let k = 0; k < lugares.length && k < 3; k++) {
    const [, e, dx, dy] = lugares[k];
    const s = ESCALAS[e];
    let pose: Pose = { a: s, b: 0, tx: 36 - s * 36 + dx * 6, ty: 48 - s * 48 + dy * 6 };
    let visibles = buscarParches(m, ll, pose, 4, ll.n > 40 ? 2 : 1);
    let r = ajustar(m, ll, pose);
    if (r.buenos < 5 || r.buenos < visibles * 0.4) continue;
    pose = r.pose;
    buscarParches(m, ll, pose, 3, 1);
    pose = ajustar(m, ll, pose).pose;
    visibles = buscarParches(m, ll, pose, 2, 1);
    r = ajustar(m, ll, pose);
    if (r.buenos < 9 || r.buenos < visibles * puntos) continue;
    gana = r.pose;
    puntos = r.buenos / visibles;
    if (puntos > 0.85) return gana;
  }
  // Casi convencida: que además se parezca por bloques, no solo en las orillas.
  if (!gana) return null;
  const distintos = compararBloques(m, ll.medio, gana);
  let iguales = 0;
  for (let k = 0; k < 48; k++) if (m.mapa[k] === 0) iguales++;
  return distintos <= iguales * (puntos > 0.66 ? 0.3 : 0.08) ? gana : null;
}

// ---------- Por fuera

export function crearMotor(): Motor {
  'worklet';
  const w = (ANCHO + 1) * (ALTO + 1);
  return {
    gris: new Uint8Array(ANCHO * ALTO),
    suma: new Float64Array(w),
    suma2: new Float64Array(w),
    mini: new Float32Array(432),
    miniAntes: new Float32Array(432),
    hayAntes: false,
    u: new Float32Array(MAX_PARCHES),
    v: new Float32Array(MAX_PARCHES),
    p: new Float32Array(MAX_PARCHES),
    ventana: new Float32Array(81),
    ecuaciones: new Float64Array(20),
    llave: null,
    pose: { a: 1, b: 0, tx: 0, ty: 0 },
    fotos: [],
    escena: 0,
    fallas: 0,
    vuelta: 0,
    recorrido: { a: 1, b: 0, tx: 0, ty: 0 },
    quietaDesde: -1,
    medio: new Uint8Array(1728),
    ancla: new Uint8Array(1728),
    bloques: new Float32Array(240),
    brillo: 1,
    mapa: new Uint8Array(48),
    distintos: 0,
    cubierto: 0,
    tomadas: 0,
    ultimaFoto: -1e9,
    ultimaNitidez: 0,
    marcas: [],
  };
}

/** Vuelve a poner las fotos de antes al abrir la cámara otra vez. */
export function recordar(m: Motor, referencias: Referencia[]) {
  'worklet';
  m.fotos = referencias.slice(-MAX_FOTOS).map((r) => crearLlave(r.gris, r.foto, r.escena, r.base));
  if (m.escena && !m.fotos.some((f) => f.escena === m.escena)) m.escena = 0;
  m.tomadas = m.fotos.length;
}

/** Cambia los objetos que se siguen. Los que ya estaban conservan su ajuste fino. */
export function ponerMarcas(m: Motor, marcas: Marca[]) {
  'worklet';
  m.marcas = marcas.slice(0, MAX_CAJAS).map((nueva) => {
    const vieja = m.marcas.find((x) => x.id === nueva.id);
    return { ...nueva, dx: vieja?.dx ?? 0, dy: vieja?.dy ?? 0, firme: vieja?.foto === nueva.foto ? vieja.firme : 1 };
  });
  // Un objeto chico puede no tener parches propios: se le agregan para seguirlo aparte del fondo.
  for (const f of m.fotos) {
    const zonas: number[] = [];
    for (const o of m.marcas) {
      if (o.escena !== f.escena) continue;
      const k = tamano(f.base);
      const x = f.base.a * o.x - f.base.b * o.y + f.base.tx;
      const y = f.base.b * o.x + f.base.a * o.y + f.base.ty;
      const mx = (o.ancho * k) / 2;
      const my = (o.alto * k) / 2;
      let hay = 0;
      for (let i = 0; i < f.n; i++) if (Math.abs(f.x[i] + 3.5 - x) < mx && Math.abs(f.y[i] + 3.5 - y) < my) hay++;
      for (; hay < 3; hay++) zonas.push(Math.round(x - mx), Math.round(y - my), Math.round(x + mx - 8), Math.round(y + my - 8));
    }
    if (zonas.length) elegirParches(f, zonas, 15);
  }
}

/** Avisa que una foto salió en este cuadro: desde aquí se cuentan los recuadros que dé la IA. */
export function marcarFoto(m: Motor, foto: number, t: number): Referencia {
  'worklet';
  const antes = m.fotos.find((f) => f.foto === foto);
  const ausentes = m.marcas.filter((o) => o.escena === m.escena && o.firme < FIRME).map((o) => o.id);
  const sigue = m.escena > 0 && m.escena !== foto && m.fallas === 0 && m.llave !== null;
  const base = sigue ? juntar(m.pose, m.llave!.base) : { a: 1, b: 0, tx: 0, ty: 0 };
  const escena = sigue ? m.escena : foto;
  const ll = crearLlave(m.gris, foto, escena, base);
  m.fotos = m.fotos.filter((f) => f !== antes);
  if (m.fotos.length >= MAX_FOTOS) m.fotos.shift();
  m.fotos.push(ll);
  m.llave = ll;
  m.pose = { a: 1, b: 0, tx: 0, ty: 0 };
  m.escena = escena;
  m.fallas = 0;
  if (!antes) m.tomadas++;
  m.ultimaFoto = t;
  return { foto, escena, base, gris: ll.gris, ausentes };
}

/** Olvida una foto que falló, para que se pueda volver a tomar. */
export function olvidarFoto(m: Motor, foto: number) {
  'worklet';
  m.fotos = m.fotos.filter((f) => f.foto !== foto);
  if (m.llave?.foto === foto) m.llave = { ...m.llave, foto: 0 };
  if (!m.fotos.some((f) => f.escena === m.escena)) m.escena = 0;
}

/** Lo que cada objeto se mueve aparte del fondo: lo que está más cerca de la cámara se corre más. */
function corregirMarcas(m: Motor) {
  'worklet';
  const ll = m.llave!;
  for (const o of m.marcas) {
    if (o.escena !== m.escena) continue;
    const k = tamano(ll.base);
    const x = ll.base.a * o.x - ll.base.b * o.y + ll.base.tx;
    const y = ll.base.b * o.x + ll.base.a * o.y + ll.base.ty;
    const mx = (o.ancho * k) / 2 + 1;
    const my = (o.alto * k) / 2 + 1;
    let xx = 0.6;
    let xy = 0;
    let yy = 0.6;
    let gx = 0;
    let gy = 0;
    for (let i = 0; i < ll.n; i++) {
      const cx = ll.x[i] + 3.5;
      const cy = ll.y[i] + 3.5;
      if (m.p[i] < 0 || Math.abs(cx - x) > mx || Math.abs(cy - y) > my) continue;
      if (m.p[i] < PARECIDO) continue;
      const dx = m.u[i] - (m.pose.a * cx - m.pose.b * cy + m.pose.tx);
      const dy = m.v[i] - (m.pose.b * cx + m.pose.a * cy + m.pose.ty);
      const s = ll.guia[i * 3];
      const t = ll.guia[i * 3 + 1];
      const r = ll.guia[i * 3 + 2];
      if (s * dx * dx + 2 * t * dx * dy + r * dy * dy > 6) continue;
      xx += s;
      xy += t;
      yy += r;
      gx += s * dx + t * dy;
      gy += t * dx + r * dy;
    }
    const d = xx * yy - xy * xy;
    o.dx += 0.35 * ((yy * gx - xy * gy) / d - o.dx);
    o.dy += 0.35 * ((xx * gy - xy * gx) / d - o.dy);
  }
}

/** Si ya se ve muy distinto a la referencia (más cerca, girado, de lado o con otras cosas), toma otra sin perder la escena. */
function cambiarLlave(m: Motor, parecido: number) {
  'worklet';
  const ll = m.llave!;
  const sirve = parecido > 0.65 && cercana(m.pose, 0.19, 30, 40);
  if (ll.foto && sirve) return;
  const enEscena = juntar(m.pose, ll.base);
  if (m.escena) {
    // Regresar a la referencia de una foto quita el error que se junta al ir cambiando.
    for (let i = m.fotos.length - 1; i >= 0; i--) {
      const f = m.fotos[i];
      if (f === ll || f.escena !== m.escena) continue;
      const pose = juntar(enEscena, alReves(f.base));
      if (!cercana(pose, 0.11, 20, 26)) continue;
      const visibles = buscarParches(m, f, pose, 3, 1);
      const r = ajustar(m, f, pose);
      if (r.buenos < 8 || r.buenos < visibles * 0.8) continue;
      m.llave = f;
      m.pose = r.pose;
      return;
    }
  }
  if (sirve) return;
  const nueva = crearLlave(m.gris, 0, ll.escena, enEscena);
  if (nueva.n < 8) return;
  m.llave = nueva;
  m.pose = { a: 1, b: 0, tx: 0, ty: 0 };
}

/**
 * Sigue un cuadro nuevo (ya reducido en `m.gris`). `t` en milisegundos.
 * Regresa si se está siguiendo la escena de alguna foto.
 */
export function seguir(m: Motor, t: number): boolean {
  'worklet';
  acumular(m.gris, m.suma, m.suma2);
  const mini = m.miniAntes;
  m.miniAntes = m.mini;
  m.mini = mini;
  achicar(m.gris, m.mini);
  aLaMitad(m.gris, m.medio);
  m.vuelta++;

  const mover = m.hayAntes ? corrimiento(m.miniAntes, m.mini) : { dx: 0, dy: 0 };
  m.hayAntes = true;
  const antes = m.pose;
  let bien = false;
  let parecido = 0;
  if (m.llave) {
    const previa = { a: antes.a, b: antes.b, tx: antes.tx + mover.dx, ty: antes.ty + mover.dy };
    let visibles = buscarParches(m, m.llave, previa, 2, 1);
    let r = ajustar(m, m.llave, previa);
    bien = r.buenos >= 6 && r.buenos >= visibles * 0.4;
    if (!bien && visibles >= 6) {
      buscarParches(m, m.llave, previa, 4, 2);
      r = ajustar(m, m.llave, previa);
      if (r.buenos >= 4) {
        visibles = buscarParches(m, m.llave, r.pose, 2, 1);
        r = ajustar(m, m.llave, r.pose);
        bien = r.buenos >= 6 && r.buenos >= visibles * 0.4;
      }
    }
    if (bien) m.pose = r.pose;
    parecido = r.buenos / (visibles || 1);
  }

  if (bien) {
    m.fallas = 0;
    const paso = juntar(m.pose, alReves(antes));
    m.recorrido = juntar(paso, m.recorrido);
    corregirMarcas(m);
    cambiarLlave(m, parecido);
  } else {
    m.fallas++;
    m.quietaDesde = -1;
    // Dos cuadros de gracia: un tirón o un reflejo no borra los recuadros.
    if (!m.llave || m.fallas > 2) {
      m.llave = crearLlave(m.gris, 0, 0, { a: 1, b: 0, tx: 0, ty: 0 });
      m.pose = { a: 1, b: 0, tx: 0, ty: 0 };
      m.escena = 0;
    }
  }
  if (!m.escena && m.fotos.length && m.vuelta % 3 === 0) {
    const f = m.fotos[m.fotos.length - 1 - ((m.vuelta / 3) % m.fotos.length)];
    const pose = reubicar(m, f);
    if (pose) {
      m.llave = f;
      m.pose = pose;
      m.escena = f.escena;
      m.fallas = 0;
      for (const o of m.marcas) o.dx = o.dy = 0;
    }
  }

  // ¿Está quieta? Ni la cámara ni lo que hay enfrente (una mano acomodando cosas).
  if (m.fallas) m.quietaDesde = -1;
  else if (m.quietaDesde < 0 || movimiento(m.recorrido) > 2.4 || compararBloques(m, m.ancla, m.recorrido) > 1) {
    m.quietaDesde = t;
    m.recorrido = { a: 1, b: 0, tx: 0, ty: 0 };
    m.ancla.set(m.medio);
  }
  if (!m.escena) m.cubierto = m.distintos = 0;
  else if (!m.fallas) {
    compararConFotos(m);
    revisarMarcas(m);
  }
  return m.escena > 0;
}

/** Recuadros en el cuadro actual, de 0 a 1, en el orden de las marcas. */
export function dondeEstan(m: Motor): number[] {
  'worklet';
  const salida: number[] = [];
  const pose = m.escena && m.llave ? juntar(m.pose, m.llave.base) : null;
  for (const o of m.marcas) {
    if (!pose || o.escena !== m.escena) {
      salida.push(0, 0, 0, 0, 0);
      continue;
    }
    const k = tamano(pose);
    // Al voltear el celular de lado, lo ancho pasa a ser lo alto.
    const deLado = Math.abs(pose.b) > Math.abs(pose.a);
    const w = (deLado ? o.alto : o.ancho) * k;
    const h = (deLado ? o.ancho : o.alto) * k;
    const x = pose.a * o.x - pose.b * o.y + pose.tx + o.dx - w / 2;
    const y = pose.b * o.x + pose.a * o.y + pose.ty + o.dy - h / 2;
    const vx = Math.min(ANCHO, x + w) - Math.max(0, x);
    const vy = Math.min(ALTO, y + h) - Math.max(0, y);
    const seVe = o.firme >= FIRME && vx > 0 && vy > 0 && vx * vy > 0.3 * w * h ? 1 : 0;
    salida.push(x / ANCHO, y / ALTO, w / ANCHO, h / ALTO, seVe);
  }
  return salida;
}

/** Un recuadro (de 0 a 1) en los pixeles de la escena. `pose` lleva de la escena al cuadro donde está el recuadro. */
export function aLaEscena(pose: Pose, izquierda: number, arriba: number, derecha: number, abajo: number): Omit<Marca, 'id' | 'foto' | 'escena'> {
  'worklet';
  const inv = alReves(pose);
  const k = tamano(inv);
  const x = ((izquierda + derecha) / 2) * ANCHO;
  const y = ((arriba + abajo) / 2) * ALTO;
  const w = Math.abs(derecha - izquierda) * ANCHO * k;
  const h = Math.abs(abajo - arriba) * ALTO * k;
  const deLado = Math.abs(inv.b) > Math.abs(inv.a);
  return { x: inv.a * x - inv.b * y + inv.tx, y: inv.b * x + inv.a * y + inv.ty, ancho: deLado ? h : w, alto: deLado ? w : h };
}

/** De la escena que se sigue al cuadro actual; null si no se sigue ninguna. */
export function poseActual(m: Motor): Pose | null {
  'worklet';
  return m.escena && m.llave && !m.fallas ? juntar(m.pose, m.llave.base) : null;
}

/**
 * Nitidez del cuadro completo. En una orilla fuerte, compara el cambio en 2 pixeles contra el cambio en 8:
 * si la imagen salió movida o fuera de foco, la orilla se reparte y el cambio fino desaparece.
 * Da cerca de 0.25 o más si está nítida; 1 si no hay orillas fuertes con qué medir.
 * Esas distancias son para un cuadro de 768 de ancho; en uno del doble se doblan, y el mismo desenfoque da el mismo número.
 */
export function medirNitidez(m: Motor, y: Uint8Array, porFila: number, ancho: number, alto: number): number {
  'worklet';
  const ll = m.llave;
  if (!ll) return 1;
  const k = ancho / ANCHO;
  const ky = alto / ALTO;
  const lado = Math.floor(LADO * k);
  const uno = Math.max(1, Math.round(ancho / 768));
  const cuatro = 4 * uno;
  let fino = 0;
  let grueso = 0;
  let n = 0;
  for (let i = 0; i < ll.n; i++) {
    if (m.p[i] < 0) continue;
    const x0 = Math.max(cuatro, Math.min(ancho - lado - cuatro - 1, Math.floor((m.u[i] - 3.5) * k)));
    const y0 = Math.max(cuatro, Math.min(alto - lado - cuatro - 1, Math.floor((m.v[i] - 3.5) * ky)));
    for (let j = 0; j < lado; j += 6 * uno) {
      let q = (y0 + j) * porFila + x0 + (j % cuatro);
      for (let c = 0; c < lado; c += cuatro, q += cuatro) {
        const b = y[q + cuatro] - y[q - cuatro];
        const e = y[q + cuatro * porFila] - y[q - cuatro * porFila];
        if (b * b + e * e < 1600) continue;
        const a = y[q + uno] - y[q - uno];
        const d = y[q + uno * porFila] - y[q - uno * porFila];
        n++;
        fino += a * a + d * d;
        grueso += b * b + e * e;
      }
    }
  }
  return n < 60 ? 1 : fino / grueso;
}

/** Qué falta para poder tomar la foto sola. Lo barato va primero; la nitidez se mide solo si lo demás ya está. */
export function decidir(m: Motor, t: number, control: Control, nitidez: () => number): Aviso {
  'worklet';
  if (m.quietaDesde < 0) return m.escena ? 'siguiendo' : 'mueve';
  // Lo ya fotografiado no se vuelve a mandar: hace falta que haya algo nuevo enfrente.
  const nuevo = !m.escena || m.cubierto < 0.6 || m.distintos >= 4;
  if (!nuevo) return 'siguiendo';
  // Con el pulso normal la cuenta se reinicia a cada rato: esperando más de medio segundo, la siguiente foto casi nunca salía sola.
  const espera = m.tomadas ? 500 : 350;
  if (t - m.quietaDesde < espera) return 'mueve';
  if (!m.llave || m.llave.n < 9) return 'vacia';
  if (!control.auto || control.ocupada || t - m.ultimaFoto < 3000) return 'siguiendo';
  m.ultimaNitidez = nitidez();
  // Si en dos segundos no enfoca mejor (poca luz, o de veras no hay orillas marcadas), la toma como está.
  return m.ultimaNitidez < PASABLE && t - m.quietaDesde < espera + 2000 ? 'borrosa' : 'lista';
}
