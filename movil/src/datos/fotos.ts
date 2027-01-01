/** Tomar fotos o elegirlas de la galería. Se guardan con `guardarFotos` (`cola.ts`), que no hace esperar. */
import * as ImagePicker from 'expo-image-picker';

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
