/** Tomar fotos o elegirlas de la galería, y guardarlas en un artículo. */
import * as ImagePicker from 'expo-image-picker';

import * as api from './api';
import { prepararParaGuardar } from './escaneo';

export type Origen = 'camara' | 'galeria';

/** Las fotos elegidas (ninguna si se canceló) o por qué no se pudo. */
export async function pedirFotos(origen: Origen, maximo: number): Promise<{ uris: string[]; error: string | null }> {
  if (origen === 'camara') {
    const permiso = await ImagePicker.requestCameraPermissionsAsync();
    if (!permiso.granted) return { uris: [], error: 'Para tomar fotos, permite el uso de la cámara en los ajustes del celular.' };
  }
  const r =
    origen === 'camara'
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, allowsMultipleSelection: maximo > 1, selectionLimit: maximo });
  return { uris: r.canceled ? [] : r.assets.slice(0, maximo).map((a) => a.uri), error: null };
}

/** Las guarda en ese orden (la primera es la portada). Dice cuántas faltaron si algo falló; null si todas quedaron. */
export async function subirFotos(articuloId: number, uris: string[]): Promise<string | null> {
  for (const [i, uri] of uris.entries()) {
    const r = await api.subirFoto(articuloId, await prepararParaGuardar(uri), 'image/jpeg').catch(() => null);
    if (r?.ok) continue;
    const faltan = uris.length - i;
    return `${faltan === 1 ? 'No se guardó una foto' : `No se guardaron ${faltan} fotos`}: ${r ? r.error : 'no se pudo abrir la foto.'}`;
  }
  return null;
}
