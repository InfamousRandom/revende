/** Lo que tienen en común la cámara en vivo del celular y la de la computadora (`components/camara-viva`). */
import type { Ref } from 'react';
import type { SharedValue } from 'react-native-reanimated';

import type { Posiciones } from './lector';
import type { Aviso, Control, Marca, Referencia } from './motor';
import type { Lugar } from './unir';

export type FotoTomada = { uri: string; referencia: Referencia | null };

export type MandosCamara = {
  /** Con `foto`, el cuadro de ese momento queda como referencia para seguir lo que salga en ella; 0 = solo la foto. */
  tomar(foto: number): Promise<FotoTomada>;
  /** La foto no sirvió: que se pueda volver a tomar. */
  olvidar(foto: number): void;
  /** Enfoca un punto de la imagen (de 0 a 1). */
  enfocar(x: number, y: number): void;
};

export type PropsCamara = {
  ref?: Ref<MandosCamara>;
  marcas: Marca[];
  control: Control;
  /** Fotos de antes: al abrir otra vez la cámara, sus objetos se vuelven a encontrar. */
  referencias: Referencia[];
  linterna: boolean;
  /** Dónde va cada recuadro; lo escribe la cámara con cada cuadro. */
  posiciones: SharedValue<Posiciones>;
  /** Ya se ve la imagen. */
  onLista: (con: { linterna: boolean }) => void;
  onAviso: (aviso: Aviso) => void;
  onEscena: (escena: number) => void;
  onCodigo: (codigo: string, lugar: Lugar | null) => void;
  /** Cuánto tarda cada cuadro, para saber cómo va en este celular. */
  onMedida: (medida: string) => void;
  /** No se pudo leer un cuadro. Si pasa con todos deja de llegar `onMedida`, y la pantalla vuelve a abrir la cámara. */
  onTropiezo: (mensaje: string) => void;
  onFalla: (mensaje: string) => void;
};
