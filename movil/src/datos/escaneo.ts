/** Preparar fotos para identificar: reducirlas y leer el texto de la etiqueta en el teléfono. */
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { scanFromURLAsync } from 'expo-camera';
import { extractTextFromImage, isSupported } from 'expo-text-extractor';

/** Foto reducida a 1024 px de ancho en JPEG (Lens acepta hasta 1.5 MB; queda en ~150-300 KB). */
export async function reducirFoto(uri: string, ancho = 1024): Promise<string> {
  const imagen = await ImageManipulator.manipulate(uri).resize({ width: ancho }).renderAsync();
  const resultado = await imagen.saveAsync({ compress: 0.7, format: SaveFormat.JPEG });
  return resultado.uri;
}

/** Líneas de texto de la foto (etiqueta, caja). En la web no hay lectura: regresa vacío. */
export async function leerEtiqueta(uri: string): Promise<string[]> {
  if (!isSupported) return [];
  try {
    return (await extractTextFromImage(uri)).map((t) => t.trim()).filter(Boolean);
  } catch {
    return [];
  }
}

// Palabras impresas en las cartas que no son el nombre.
const NO_NOMBRE = /^(hp|basic|basico|stage\s*\d|etapa|pokemon|trainer|entrenador|energy|energia|weakness|resistance|retreat|illus\.?.*|ability|habilidad)$/i;

/** Nombre y número de una carta Pokémon a partir del texto de la foto (ej. "Charizard ex", "199"). */
export function datosDeCarta(lineas: string[]): { nombre: string; numero: string } {
  const numero = lineas.map((l) => /(\d{1,3})\s*\/\s*\d{1,3}/.exec(l)?.[1]).find(Boolean) ?? '';
  const nombre =
    lineas
      .map((l) => l.replace(/\b\d+\s*hp\b|\bhp\s*\d+\b/gi, '').trim())
      .find((l) => /^[A-Za-zÀ-ÿ'’.\- ]{3,30}$/.test(l) && !NO_NOMBRE.test(l)) ?? '';
  return { nombre, numero: numero.replace(/^0+/, '') };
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
    return r.find((c) => /^\d{8,14}$/.test(c.data))?.data ?? null;
  } catch {
    return null;
  }
}
