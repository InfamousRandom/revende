/** Mandar el anuncio a otra app con el menú de Android: las fotos y el texto juntos. */
import * as Clipboard from 'expo-clipboard';
import { requireOptionalNativeModule } from 'expo';
import * as Sharing from 'expo-sharing';
import { Share } from 'react-native';

import { descargarFoto } from './editor';
import type { Foto } from './tipos';

/** Está en `movil/modules/compartir`. En la vista previa web no existe. */
const nativo = requireOptionalNativeModule<{ compartir(archivos: string[], texto: string, titulo: string): Promise<void> }>('Compartir');

/** Las que aceptan casi todas las apps de una vez. */
export const MAX_COMPARTIR = 10;
const extension = (tipo: string) => (tipo === 'image/png' ? '.png' : tipo === 'image/webp' ? '.webp' : '.jpg');

/**
 * El texto siempre queda también copiado, por si la otra app solo recibe las fotos. Regresa cuántas fotos se mandaron; falla si no se
 * pudo abrir el menú.
 */
export async function compartirAnuncio(fotos: Foto[], texto: string, titulo: string): Promise<number> {
  await Clipboard.setStringAsync(texto);
  // Sin el módulo solo se puede mandar una, sin texto.
  const van = fotos.slice(0, nativo ? MAX_COMPARTIR : 1);
  const archivos = await Promise.all(van.map((f) => descargarFoto(f.id, extension(f.tipo))));
  if (nativo) await nativo.compartir(archivos, texto, titulo);
  else if (archivos.length && (await Sharing.isAvailableAsync())) await Sharing.shareAsync(archivos[0], { mimeType: van[0].tipo, dialogTitle: titulo });
  else await Share.share({ title: titulo, message: texto });
  return archivos.length;
}
