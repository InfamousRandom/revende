import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { hoy } from '@/datos/articulos';

const alVolver = (avisar: () => void) => {
  const aviso = AppState.addEventListener('change', avisar);
  return () => aviso.remove();
};

/** La fecha de hoy. Cambia sola si la app siguió abierta de un día para otro. */
export const useHoy = () => useSyncExternalStore(alVolver, hoy, hoy);
