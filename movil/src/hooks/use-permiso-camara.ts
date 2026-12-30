/** Permiso de la cámara. Si el celular ya no deja preguntarlo, el botón abre sus ajustes; al volver se revisa otra vez. */
import { useCameraPermissions } from 'expo-camera';
import { useEffect } from 'react';
import { AppState, Linking } from 'react-native';

export function usePermisoCamara() {
  const [permiso, preguntar, revisar] = useCameraPermissions();
  const enAjustes = permiso !== null && !permiso.granted && !permiso.canAskAgain;

  useEffect(() => {
    const oyente = AppState.addEventListener('change', (e) => {
      if (e === 'active') void revisar();
    });
    return () => oyente.remove();
  }, [revisar]);

  return {
    /** null mientras no se sabe. */
    permitida: permiso?.granted ?? null,
    boton: {
      texto: enAjustes ? 'Abrir ajustes del celular' : 'Permitir cámara',
      onPress: () => void (enAjustes ? Linking.openSettings() : preguntar()),
    },
  };
}
