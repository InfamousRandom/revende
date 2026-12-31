// Lo que se hace con cada cuadro de la cámara: seguir los objetos, decidir si toca tomar la foto y leer códigos.
// Corre en el hilo de la cámara ('worklet'); por eso cada función va escrita después de las que usa.
import {
  aLaEscena,
  crearMotor,
  decidir,
  dondeEstan,
  marcarFoto,
  medirNitidez,
  olvidarFoto,
  PASABLE,
  ponerMarcas,
  poseActual,
  recordar,
  reducir,
  seguir,
  type Aviso,
  type Control,
  type Marca,
  type Referencia,
} from './motor';
import type { Lugar } from './unir';

/** Dónde está cada objeto en la imagen: 5 datos por cada id (x, y, ancho, alto de 0 a 1, y 1 si se ve). */
export type Posiciones = { ids: number[]; datos: number[] };
export const SIN_POSICIONES: Posiciones = { ids: [], datos: [] };

/** Lo que la pantalla le pide a la cámara. Siempre va completo, así que no importa si se salta alguno. */
export type Ordenes = {
  marcas: Marca[];
  control: Control;
  /** Que la foto con ese número salga de los mismos cuadros, del primero que se vea nítido; 0 = ninguna. */
  sacar: number;
  /** La foto que está tomando la cámara. `vez` sube cuando se sabe mejor el momento exacto en que salió. */
  marcar: { foto: number; vez: number } | null;
  olvidar: number[];
};
export const SIN_ORDENES: Ordenes = { marcas: [], control: { auto: false, ocupada: true }, sacar: 0, marcar: null, olvidar: [] };

/** Lo que cambió con este cuadro; lo que venga en null sigue igual. */
export type Novedades = {
  posiciones: Posiciones | null;
  aviso: Aviso | null;
  escena: number | null;
  referencia: { referencia: Referencia; vez: number } | null;
  /** Contesta a `sacar`: este cuadro es esa foto, o ninguno sirvió y hay que tomarla con la cámara. */
  foto: { numero: number; sirve: boolean } | null;
};

const ESPERA_AVISO = 300; // para que el letrero no parpadee

// Para que un cuadro sirva de foto. Lo que no se logre en ese rato lo hace mejor la cámara, como con poca luz.
const NITIDO = 0.15; // probado con fotos reales: desde aquí la IA contesta lo mismo que con la foto perfecta
const ANCHO_FOTO = 1000; // pixeles; con menos no se leen las etiquetas
const EN_ENFOCAR = 600; // ms quieta; hasta entonces no se conforma con uno pasable
const NO_ENFOCA = 2000; // ms quieta; si para entonces no se ve nítido, ya no va a enfocar
const ESPERA_FOTO = 450; // ms desde que se pide

/** Memoria de la cámara entre un cuadro y el siguiente. */
export function crearLector(referencias: Referencia[]) {
  'worklet';
  const motor = crearMotor();
  recordar(motor, referencias);
  return {
    motor,
    ordenes: null as Ordenes | null,
    marcada: '',
    porSacar: 0,
    pedida: 0,
    pedidaDesde: 0,
    aviso: 'mueve' as Aviso,
    avisoDesde: 0,
    dicho: '' as Aviso | '',
    escena: 0,
    vacias: true,
    codigosVistos: {} as Record<string, number>,
    codigosDichos: {} as Record<string, number>,
  };
}
export type Lector = ReturnType<typeof crearLector>;

/** Procesa un cuadro: `y` son sus tonos de gris y `porFila` cuántos bytes ocupa cada renglón. */
export function leerCuadro(l: Lector, nuevas: Ordenes | null, y: Uint8Array, porFila: number, ancho: number, alto: number, t: number): Novedades {
  'worklet';
  const m = l.motor;
  const n: Novedades = { posiciones: null, aviso: null, escena: null, referencia: null, foto: null };
  reducir(y, porFila, ancho, alto, m.gris);
  seguir(m, t);

  if (nuevas) {
    l.ordenes = nuevas;
    for (const foto of nuevas.olvidar) olvidarFoto(m, foto);
    const pedida = nuevas.marcar ? `${nuevas.marcar.foto}-${nuevas.marcar.vez}` : '';
    if (nuevas.marcar && pedida !== l.marcada) {
      l.marcada = pedida;
      n.referencia = { referencia: marcarFoto(m, nuevas.marcar.foto, t), vez: nuevas.marcar.vez };
    }
    if (nuevas.sacar !== l.pedida) {
      l.porSacar = l.pedida = nuevas.sacar;
      l.pedidaDesde = t;
    }
    ponerMarcas(m, nuevas.marcas);
  }

  if (l.porSacar) {
    const quieta = m.quietaDesde < 0 ? 0 : t - m.quietaDesde;
    const cabe = ancho >= ANCHO_FOTO;
    // Mientras se mueve no se mide: sin puntos que comparar, un cuadro barrido pasaría por bueno.
    const nitidez = cabe && quieta >= 60 ? medirNitidez(m, y, porFila, ancho, alto) : 0;
    const sirve = nitidez >= NITIDO || (nitidez >= PASABLE && quieta >= EN_ENFOCAR);
    if (sirve || !cabe || quieta >= NO_ENFOCA || t - l.pedidaDesde >= ESPERA_FOTO) {
      n.foto = { numero: l.porSacar, sirve };
      // La foto es este mismo cuadro: los recuadros van a caer justo donde están los objetos.
      if (sirve) n.referencia = { referencia: marcarFoto(m, l.porSacar, t), vez: 1 };
      l.porSacar = 0;
    }
  }

  if (m.marcas.length || !l.vacias) {
    n.posiciones = { ids: m.marcas.map((o) => o.id), datos: dondeEstan(m) };
    l.vacias = !m.marcas.length;
  }

  if (m.escena !== l.escena) {
    l.escena = m.escena;
    n.escena = m.escena;
  }

  const control = l.ordenes ? l.ordenes.control : { auto: false, ocupada: true };
  const aviso = decidir(m, t, control, () => medirNitidez(m, y, porFila, ancho, alto));
  if (aviso !== l.aviso) {
    l.aviso = aviso;
    l.avisoDesde = t;
  }
  if (aviso !== l.dicho && (aviso === 'lista' || t - l.avisoDesde >= ESPERA_AVISO)) {
    l.dicho = aviso;
    n.aviso = aviso;
  }
  return n;
}

/** Un código de barras cuenta cuando se lee igual dos veces en poco tiempo. La caja va de 0 a 1. */
export function verCodigo(l: Lector, codigo: string, caja: { izquierda: number; arriba: number; derecha: number; abajo: number }, t: number): { lugar: Lugar | null } | null {
  'worklet';
  const antes = l.codigosVistos[codigo] ?? -1e9;
  l.codigosVistos[codigo] = t;
  if (t - antes > 1500 || t - (l.codigosDichos[codigo] ?? -1e9) < 4000) return null;
  l.codigosDichos[codigo] = t;
  const pose = poseActual(l.motor);
  if (!pose) return { lugar: null };
  return { lugar: { ...aLaEscena(pose, caja.izquierda, caja.arriba, caja.derecha, caja.abajo), foto: l.motor.escena, escena: l.motor.escena } };
}
