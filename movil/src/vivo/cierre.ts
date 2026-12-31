/**
 * Si leer la imagen cierra la app en algún celular no hay error que atrapar: la app ya no está. Por eso queda una marca mientras la
 * cámara lee cuadros; si al volver a entrar sigue ahí, la app se cerró sola y ahora se abre sin recuadros, para que no se repita.
 */
import { File, Paths } from 'expo-file-system';
import * as Updates from 'expo-updates';
import { Platform } from 'react-native';

type Momento = 'encender' | 'leer';

const PERSISTE = Platform.OS !== 'web';
/** Con una versión nueva de la app se vuelve a intentar con recuadros. */
const VERSION = Updates.updateId ?? 'sin versión';
const marca = () => new File(Paths.document, 'camara-abierta.json');

/** En qué va la cámara; null = se cerró bien. */
export function marcar(momento: Momento | null) {
  if (!PERSISTE) return;
  try {
    const m = marca();
    if (momento) m.writeSync(JSON.stringify({ version: VERSION, momento }));
    else if (m.exists) m.delete();
  } catch {
    // Sin la marca solo se pierde esta protección: la cámara abre igual.
  }
}

/** Qué estaba haciendo la cámara cuando la app se cerró sola; null si no pasó. */
export function seCerroSola(): string | null {
  if (!PERSISTE) return null;
  try {
    const m = marca();
    if (!m.exists) return null;
    const { version, momento } = JSON.parse(m.textSync()) as { version: string; momento: Momento };
    return version === VERSION ? `La app se cerró sola al ${momento === 'leer' ? 'leer la imagen' : 'encender la cámara'}` : null;
  } catch {
    return null;
  }
}
