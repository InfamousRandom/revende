/** Preparar fotos para identificar: reducirlas y leer el texto de la etiqueta en el teléfono. */
import { ImageManipulator, SaveFormat, type ImageRef } from 'expo-image-manipulator';
import { scanFromURLAsync } from 'expo-camera';
import { File, Paths } from 'expo-file-system';
import { extractTextFromImage, isSupported } from 'expo-text-extractor';

import { avisarDelCelular } from './api';

/** Foto reducida a 1024 px de ancho en JPEG (Lens acepta hasta 1.5 MB; queda en ~150-300 KB). */
export async function reducirFoto(uri: string, ancho = 1024): Promise<string> {
  const imagen = await ImageManipulator.manipulate(uri).resize({ width: ancho }).renderAsync();
  const resultado = await imagen.saveAsync({ compress: 0.7, format: SaveFormat.JPEG });
  return resultado.uri;
}

const jpg = async (imagen: ImageRef, compress: number) => (await imagen.saveAsync({ compress, format: SaveFormat.JPEG })).uri;

/** Igual, pero suelta la imagen: abierta ocupa muchos megas y la cámara en vivo abre varias seguidas. */
async function jpgYSoltar(imagen: ImageRef, compress: number) {
  const uri = await jpg(imagen, compress);
  imagen.release();
  return uri;
}

/** Borra una foto temporal que ya no hace falta. */
export function borrarFoto(uri: string) {
  try {
    if (/^(blob|data):/.test(uri)) URL.revokeObjectURL(uri);
    else new File(uri).delete();
  } catch {}
}

/** Abre la foto una sola vez, derecha y de hasta 2048 px de ancho, para sacarle varias copias y recortes. Al terminar, `release()`. */
export async function abrirFoto(uri: string): Promise<ImageRef> {
  const entera = await ImageManipulator.manipulate(uri).renderAsync();
  return entera.width > 2048 ? ImageManipulator.manipulate(entera).resize({ width: 2048 }).renderAsync() : entera;
}

/** Copia de la foto ya abierta. Con `ancho` queda chica, para mandarla a la IA. */
export async function copiar(foto: ImageRef, ancho?: number): Promise<string> {
  if (!ancho || foto.width <= ancho) return jpg(foto, ancho ? 0.7 : 0.85);
  return jpgYSoltar(await ImageManipulator.manipulate(foto).resize({ width: ancho }).renderAsync(), 0.7);
}

/** Un pedazo de la foto ya abierta: [arriba, izquierda, abajo, derecha] de 0 a 1000, con un poco de margen. */
export async function recortar(foto: ImageRef, [arriba, izquierda, abajo, derecha]: [number, number, number, number]): Promise<string> {
  const mx = (derecha - izquierda) * 0.06;
  const my = (abajo - arriba) * 0.06;
  const punto = (v: number, largo: number) => Math.round((Math.max(0, Math.min(1000, v)) / 1000) * largo);
  const originX = punto(izquierda - mx, foto.width);
  const originY = punto(arriba - my, foto.height);
  const width = Math.max(1, punto(derecha + mx, foto.width) - originX);
  const height = Math.max(1, punto(abajo + my, foto.height) - originY);
  return jpgYSoltar(await ImageManipulator.manipulate(foto).crop({ originX, originY, width, height }).renderAsync(), 0.85);
}

/** Líneas de texto de la foto (etiqueta, caja); null si el lector del celular falló. En la web no hay lectura: regresa vacío. */
export async function leerEtiqueta(uri: string): Promise<string[] | null> {
  if (!isSupported) return [];
  try {
    const lineas = (await extractTextFromImage(uri)).map((t) => t.trim()).filter(Boolean);
    if (lineas.length) avisarDelCelular('lector-etiquetas', null);
    return lineas;
  } catch (e) {
    avisarDelCelular('lector-etiquetas', e);
    return null;
  }
}

// Un PNG de 112×48 que dice "Hola".
const HOLA =
  'iVBORw0KGgoAAAANSUhEUgAAAHAAAAAwAQAAAADhw8OKAAAAhElEQVR42tXRMQ7CMAyF4T9RhUDK4LEbcA8Gjpajdeg9gI0xQR0ipNZdQE47sDHU2yc/ybbslLo8m2Cmh/ynQaOgjXEYeI/GNAHxQ3d93CgJgAbACwe1cL+Pu9Wg55faAXpadF+rcLtgvhsvJdY7TwktxuMZxCgeqS4KgdB2AG6T3//FGdjUIWMpAk9rAAAAAElFTkSuQmCC';

/** La primera lectura tarda más, porque el lector de Google apenas se carga: se le da algo que leer antes de la primera foto. */
export async function despertarLector() {
  if (!isSupported) return;
  try {
    const hola = new File(Paths.cache, 'hola.png');
    if (!hola.exists) hola.writeSync(Uint8Array.from(atob(HOLA), (c) => c.charCodeAt(0)));
    await extractTextFromImage(hola.uri);
  } catch {
    // Si de veras no funciona, se avisa al leer la primera foto.
  }
}

/** Foto lista para guardarla en el artículo: JPEG de hasta 1600 px (o PNG si tiene el fondo quitado). */
export async function prepararParaGuardar(uri: string, png = false): Promise<string> {
  const actual = await ImageManipulator.manipulate(uri).renderAsync();
  const imagen = actual.width > 1600 ? await ImageManipulator.manipulate(uri).resize({ width: 1600 }).renderAsync() : actual;
  const r = await imagen.saveAsync(png ? { format: SaveFormat.PNG } : { compress: 0.85, format: SaveFormat.JPEG });
  return r.uri;
}

/** Código de barras impreso en una foto (EAN/UPC), o null. */
export async function codigoEnFoto(uri: string): Promise<string | null> {
  try {
    const r = await scanFromURLAsync(uri, ['ean13', 'ean8', 'upc_a', 'upc_e']);
    if (r.length) avisarDelCelular('lector-codigos', null);
    return r.find((c) => /^\d{8,14}$/.test(c.data))?.data ?? null;
  } catch (e) {
    avisarDelCelular('lector-codigos', e);
    return null;
  }
}
