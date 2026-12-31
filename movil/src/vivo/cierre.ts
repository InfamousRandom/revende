/**
 * Lo que la cámara recuerda de un día a otro, para no repetir lo que en este celular ya falló.
 * Si leer la imagen cierra la app no hay error que atrapar: la app ya no está. Por eso queda apuntado con qué intento estaba
 * abierta la cámara; si al arrancar sigue apuntado, la app se cerró sola, y se empieza con el intento que sigue, que pide menos.
 */
import { File, Paths } from 'expo-file-system';
import * as Updates from 'expo-updates';
import { Platform } from 'react-native';

import { INTENTOS } from './vigia';

type Momento = 'encender' | 'leer';
type Memoria = {
  version: string;
  /** Con qué intento empezar. */
  desde: number;
  /** Veces seguidas que el primero no abrió o dejó de dar imagen. */
  fallas: number;
  abierta: { momento: Momento; intento: number } | null;
};

const PERSISTE = Platform.OS !== 'web';
/** Con una versión nueva de la app se vuelve a intentar todo. */
const VERSION = Updates.updateId ?? 'sin versión';
const archivo = () => new File(Paths.document, 'camara-abierta.json');

let memoria: Memoria | null = null;
let seCerro: string | null = null;

function recordar(): Memoria {
  if (memoria) return memoria;
  memoria = { version: VERSION, desde: 1, fallas: 0, abierta: null };
  if (!PERSISTE) return memoria;
  try {
    const a = archivo();
    const antes = a.exists ? (JSON.parse(a.textSync()) as Memoria) : null;
    if (antes?.version === VERSION && antes.desde >= 1) {
      const { abierta } = antes;
      if (abierta) seCerro = `La app se cerró sola al ${abierta.momento === 'leer' ? 'leer la imagen' : 'encender la cámara'}`;
      memoria = { ...antes, desde: abierta ? Math.min(INTENTOS, Math.max(antes.desde, abierta.intento + 1)) : antes.desde, abierta: null };
    }
  } catch {
    // Sin lo apuntado solo se pierde esta protección: la cámara abre igual.
  }
  return memoria;
}

function apuntar(cambios: Partial<Memoria>) {
  memoria = { ...recordar(), ...cambios };
  if (!PERSISTE) return;
  try {
    archivo().writeSync(JSON.stringify(memoria));
  } catch {}
}

/** El intento con el que conviene abrir en este celular. */
export const primerIntento = () => recordar().desde;

/** Qué estaba haciendo la cámara cuando la app se cerró sola; null si no pasó. Solo se dice una vez. */
export function seCerroSola(): string | null {
  recordar();
  const que = seCerro;
  seCerro = null;
  return que;
}

/** En qué va la cámara con ese intento; null = se cerró. */
export function marcar(momento: Momento | null, intento: number) {
  const { abierta, desde, fallas } = recordar();
  if (momento) return apuntar({ abierta: { momento, intento } });
  // Si leyó la imagen hasta que se cerró, ese intento sí sirve aquí.
  const sirvio = abierta?.momento === 'leer';
  apuntar({ abierta: null, desde: sirvio ? Math.min(desde, intento) : desde, fallas: sirvio && intento === 1 ? 0 : fallas });
}

/** Ese intento falló. Una vez puede ser casualidad; si el primero falla dos seguidas, se empieza con el segundo. */
export function fallo(intento: number) {
  const { desde, fallas } = recordar();
  if (intento === 1) apuntar({ abierta: null, fallas: fallas + 1, desde: fallas ? Math.max(desde, 2) : desde });
}
