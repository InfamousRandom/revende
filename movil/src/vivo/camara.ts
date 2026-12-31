/** Lo que tienen en común la cámara en vivo del celular y la de la computadora (`components/camara-viva`). */
import type { Ref } from 'react';
import type { SharedValue } from 'react-native-reanimated';

import type { Posiciones } from './lector';
import type { Aviso, Control, Marca, Referencia } from './motor';
import type { Lugar } from './unir';
import type { Paso } from './vigia';

export type FotoTomada = {
  uri: string;
  referencia: Referencia | null;
  /** De dónde salió: de un cuadro o de la cámara, y por qué. Para la pantalla de estado. */
  origen: string;
};

export type MandosCamara = {
  /** Con `foto`, el cuadro de ese momento queda como referencia para seguir lo que salga en ella; 0 = solo la foto. */
  tomar(foto: number): Promise<FotoTomada>;
  /** La foto no sirvió: que se pueda volver a tomar. */
  olvidar(foto: number): void;
  /** Enfoca un punto de la imagen (de 0 a 1). */
  enfocar(x: number, y: number): void;
};

export type AvisosCamara = {
  onPaso: (paso: Paso) => void;
  /** Ya se ve la imagen, y si se puede prender la linterna; null = no se ve. */
  onLista: (con: { linterna: boolean } | null) => void;
  onAviso: (aviso: Aviso) => void;
  onEscena: (escena: number) => void;
  onCodigo: (codigo: string, lugar: Lugar | null) => void;
  /** Cuánto tarda cada cuadro, para saber cómo va en este celular. Mientras llegue, los cuadros se están leyendo. */
  onMedida: (medida: string) => void;
  /** No se pudo leer un cuadro. */
  onTropiezo: (mensaje: string) => void;
  /** La cámara dio un error. No quiere decir que no vaya a abrir: eso lo decide `vigia`. */
  onFalla: (mensaje: string) => void;
};

export type PropsCamara = AvisosCamara & {
  ref?: Ref<MandosCamara>;
  /** Sin esto solo da imagen y foto: ni recuadros, ni captura automática, ni códigos. */
  conLector: boolean;
  /** Cuadros con tamaño de foto: el que se vea nítido se usa tal cual, sin esperar a que la cámara tome otra. */
  grandes: boolean;
  marcas: Marca[];
  control: Control;
  /** Fotos de antes: al abrir otra vez la cámara, sus objetos se vuelven a encontrar. */
  referencias: Referencia[];
  linterna: boolean;
  /** Dónde va cada recuadro; lo escribe la cámara con cada cuadro. */
  posiciones: SharedValue<Posiciones>;
};
