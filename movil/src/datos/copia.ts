/** Copias de datos en el celular, para verlos al instante y sin señal. En la vista previa web solo viven en memoria. */
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

const PERSISTE = Platform.OS !== 'web';
const archivo = (nombre: string) => new File(Paths.document, nombre);

/** null si no hay o está dañada: se vuelve a pedir al servidor. */
export async function leerCopia<T>(nombre: string): Promise<T | null> {
  if (!PERSISTE) return null;
  try {
    const a = archivo(nombre);
    return a.exists ? (JSON.parse(await a.text()) as T) : null;
  } catch {
    return null;
  }
}

let turno: Promise<void> = Promise.resolve();
/**
 * Se escribe aparte y luego reemplaza a la anterior: si la app se cierra a medias, no se pierde. Una escritura a la vez; `datos` se
 * pide al llegar su turno, y si da undefined no se escribe.
 */
export function guardarCopia(nombre: string, datos: () => unknown): Promise<void> {
  if (!PERSISTE) return Promise.resolve();
  turno = turno.then(async () => {
    try {
      const texto = JSON.stringify(datos());
      if (texto === undefined) return;
      const nueva = archivo(`nueva-${nombre}`);
      await nueva.write(texto);
      await nueva.move(archivo(nombre), { overwrite: true });
    } catch {
      // Sin espacio en el celular: los datos siguen en el servidor.
    }
  });
  return turno;
}

export function borrarCopia(nombre: string): Promise<void> {
  if (!PERSISTE) return Promise.resolve();
  turno = turno.then(() => {
    const a = archivo(nombre);
    if (a.exists) a.delete();
  });
  return turno;
}
