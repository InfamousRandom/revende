/**
 * Cámara en vivo del celular. Cada cuadro se procesa en el hilo de la cámara (`vivo/lector`); a la pantalla solo le
 * llegan los avisos. Nunca debe estar abierta al mismo tiempo que la de expo-camera: la que se cierra después apaga
 * también a la otra. La versión del navegador está en `camara-viva.web.tsx`.
 */
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { StyleSheet } from 'react-native';
import type { Image } from 'react-native-nitro-image';
import {
  Camera,
  CommonResolutions,
  HybridFrameConverter,
  useFrameOutput,
  usePhotoOutput,
  type CameraFrameOutput,
  type CameraRef,
  type Frame,
} from 'react-native-vision-camera';
import { createBarcodeScanner, type TargetBarcodeFormat } from 'react-native-vision-camera-barcode-scanner';
import { createSynchronizable, scheduleOnRN } from 'react-native-worklets';

import { avisarDelCelular } from '@/datos/api';
import type { AvisosCamara, PropsCamara } from '@/vivo/camara';
import { crearLector, leerCuadro, SIN_ORDENES, verCodigo, type Lector, type Novedades, type Ordenes } from '@/vivo/lector';
import { crearMandos } from '@/vivo/mandos';
import type { Referencia } from '@/vivo/motor';
import type { Lugar } from '@/vivo/unir';

const CODIGOS: TargetBarcodeFormat[] = ['ean-13', 'ean-8', 'upc-a', 'upc-e'];
const CADA = 55; // ms: con unos 15 cuadros por segundo basta para seguir los objetos
const CADA_CODIGO = 5; // cuadros
const CADA_MEDIDA = 2000; // ms

/** Lo que el hilo de la cámara recuerda de un cuadro a otro. */
type Hilo = { lector: Lector; version: number; ultimo: number; cuadros: number; desde: number; hechos: number; suma: number; peor: number; sinCodigos: boolean };
type Memoria = { camaraViva?: Hilo; avisado?: boolean };

const nada = () => {};

/** Por qué un cuadro no se pudo usar de foto en este celular. Si falló una vez, no se vuelve a intentar hasta abrir otra vez la app. */
let sinCuadro: string | null = null;
const noSirvio = (falla: unknown) => {
  sinCuadro ??= String(falla).slice(0, 120);
};

function crearBuzon() {
  // El hilo revisa en cada cuadro si subió la versión, y solo entonces copia las órdenes.
  const ordenes = createSynchronizable<Ordenes>(SIN_ORDENES);
  const version = createSynchronizable(0, { fixedType: true });
  let v = 0;
  const mandos = crearMandos<Image>((o) => {
    ordenes.setBlocking(o);
    version.setBlocking(++v);
  });
  return { ordenes, version, mandos };
}

/** El lector de códigos de barras es de Google y puede no arrancar en un celular: los recuadros no dependen de él. */
function crearEscaner() {
  try {
    return { escaner: createBarcodeScanner({ barcodeFormats: CODIGOS }), falla: null };
  } catch (e) {
    return { escaner: null, falla: e };
  }
}

type PropsImagen = Pick<PropsCamara, 'ref' | 'linterna' | 'grandes'> & {
  recibe: RefObject<AvisosCamara | null>;
  seVe: boolean;
  onVerse: (seVe: boolean) => void;
};

export default function CamaraViva({ ref, conLector, grandes, marcas, control, referencias, linterna, posiciones, ...avisos }: PropsCamara) {
  const [seVe, setSeVe] = useState(false);
  // Las funciones que usa el hilo no pueden cambiar: habría que volver a mandarle todo. Y lo que llegue ya cerrada no cuenta.
  const recibe = useRef<AvisosCamara | null>(avisos);
  useLayoutEffect(() => {
    recibe.current = avisos;
  });
  useEffect(
    () => () => {
      recibe.current = null;
    },
    [],
  );
  const imagen: PropsImagen = { ref, linterna, grandes, recibe, seVe, onVerse: setSeVe };
  return conLector ? <ConLector {...imagen} marcas={marcas} control={control} referencias={referencias} posiciones={posiciones} /> : <Imagen {...imagen} />;
}

/** Además de la imagen, lee cada cuadro: recuadros, captura automática y códigos de barras. */
function ConLector({ marcas, control, referencias, posiciones, ...imagen }: PropsImagen & Pick<PropsCamara, 'marcas' | 'control' | 'referencias' | 'posiciones'>) {
  const { recibe, onVerse, grandes } = imagen;
  const [{ ordenes, version, mandos }] = useState(crearBuzon);
  const [deAntes] = useState(referencias);
  const [{ escaner, falla }] = useState(crearEscaner);
  const [convertidor] = useState(HybridFrameConverter);
  useEffect(() => {
    if (falla) avisarDelCelular('lector-codigos', falla);
  }, [falla]);

  const alCambiar = useCallback(
    ({ referencia, escena, aviso }: Pick<Novedades, 'referencia' | 'escena' | 'aviso'>) => {
      if (referencia) mandos.recibir(referencia);
      if (escena !== null) recibe.current?.onEscena(escena);
      if (aviso) recibe.current?.onAviso(aviso);
    },
    [mandos, recibe],
  );
  const alSacar = useCallback(
    (foto: number, imagen: Image | null, referencia: Referencia | null, falla: string | null) => {
      if (falla) noSirvio(falla);
      mandos.recibirCuadro(foto, imagen && referencia ? { imagen, referencia } : null);
    },
    [mandos],
  );
  const alLeerCodigo = useCallback(
    (codigo: string, lugar: Lugar | null) => {
      avisarDelCelular('lector-codigos', null);
      recibe.current?.onCodigo(codigo, lugar);
    },
    [recibe],
  );
  const alMedir = useCallback(
    (medida: string) => {
      onVerse(true); // si llegan cuadros hay imagen, aunque Android no lo haya avisado
      recibe.current?.onMedida(medida);
    },
    [recibe, onVerse],
  );
  const alTropezar = useCallback((mensaje: string) => recibe.current?.onTropiezo(mensaje), [recibe]);
  const alFallarCodigos = useCallback((mensaje: string) => avisarDelCelular('lector-codigos', mensaje), []);

  const onFrame = useCallback(
    (frame: Frame) => {
      'worklet';
      const memoria = globalThis as unknown as Memoria;
      try {
        const t = Date.now();
        let h = memoria.camaraViva;
        if (!h) {
          h = { lector: crearLector(deAntes), version: 0, ultimo: 0, cuadros: 0, desde: t - CADA_MEDIDA, hechos: 0, suma: 0, peor: 0, sinCodigos: false };
          memoria.camaraViva = h;
        }
        if (t - h.ultimo < CADA) return;
        h.ultimo = t;
        h.cuadros++;

        const v = version.getDirty();
        const nuevas = v === h.version ? null : ordenes.getBlocking();
        const { width, height } = frame;
        const plano = frame.getPlanes()[0];
        const n = leerCuadro(h.lector, nuevas, new Uint8Array(plano.getPixelBuffer()), plano.bytesPerRow, width, height, t);
        // Hasta aquí: si el cuadro falla, las órdenes se vuelven a leer con el siguiente.
        h.version = v;
        if (n.posiciones) posiciones.set(n.posiciones);
        if (n.foto) {
          // La imagen y su referencia van juntas, para no esperar a que llegue cada una.
          const { numero, sirve } = n.foto;
          try {
            scheduleOnRN(alSacar, numero, sirve ? convertidor.convertFrameToImage(frame) : null, n.referencia?.referencia ?? null, null);
          } catch (e) {
            scheduleOnRN(alSacar, numero, null, null, String(e));
          }
          n.referencia = null;
        }
        if (n.aviso || n.escena !== null || n.referencia) scheduleOnRN(alCambiar, { aviso: n.aviso, escena: n.escena, referencia: n.referencia });

        if (escaner && !h.sinCodigos && h.cuadros % CADA_CODIGO === 0) {
          try {
            for (const c of escaner.scanCodes(frame)) {
              const codigo = c.rawValue;
              if (!codigo || !/^\d{8,14}$/.test(codigo)) continue;
              const { left, right, top, bottom } = c.boundingBox;
              const leido = verCodigo(h.lector, codigo, { izquierda: left / width, arriba: top / height, derecha: right / width, abajo: bottom / height }, t);
              if (leido) scheduleOnRN(alLeerCodigo, codigo, leido.lugar);
            }
          } catch (e) {
            h.sinCodigos = true;
            scheduleOnRN(alFallarCodigos, String(e));
          }
        }

        const tardo = Date.now() - t;
        h.hechos++;
        h.suma += tardo;
        h.peor = Math.max(h.peor, tardo);
        if (t - h.desde >= CADA_MEDIDA) {
          const porSegundo = Math.round((h.hechos * 1000) / Math.max(1, t - h.desde));
          scheduleOnRN(alMedir, `${width}×${height} · ${porSegundo} por segundo · ${Math.round(h.suma / h.hechos)} ms (máx. ${h.peor})`);
          memoria.avisado = false;
          h.desde = t;
          h.hechos = 0;
          h.suma = 0;
          h.peor = 0;
        }
      } catch (e) {
        if (!memoria.avisado) {
          memoria.avisado = true;
          // Qué falló y en qué función.
          scheduleOnRN(alTropezar, [String(e), ...(e instanceof Error ? (e.stack ?? '').split('\n').slice(1, 3) : [])].join(' '));
        }
      } finally {
        frame.dispose();
      }
    },
    [deAntes, ordenes, version, posiciones, escaner, convertidor, alCambiar, alSacar, alLeerCodigo, alMedir, alTropezar, alFallarCodigos],
  );

  const cuadros = useFrameOutput({
    targetResolution: grandes ? CommonResolutions.FHD_4_3 : CommonResolutions.HD_4_3,
    pixelFormat: 'yuv',
    enablePhysicalBufferRotation: true,
    dropFramesWhileBusy: true,
    onFrameDropped: nada,
    onFrame,
  });
  useEffect(() => mandos.poner({ marcas, control }), [mandos, marcas, control]);

  return <Imagen {...imagen} cuadros={cuadros} mandos={mandos} />;
}

/** La imagen, la foto, la linterna y el enfoque. Sola también sirve, para celulares que no pueden leer los cuadros. */
function Imagen({ ref, linterna, grandes, recibe, seVe, onVerse, cuadros, mandos }: PropsImagen & { cuadros?: CameraFrameOutput; mandos?: ReturnType<typeof crearMandos<Image>> }) {
  const camara = useRef<CameraRef>(null);
  const tamano = useRef({ ancho: 0, alto: 0 });
  const prendida = useRef(false);
  const fotos = usePhotoOutput({ targetResolution: CommonResolutions.QHD_4_3, containerFormat: 'jpeg', quality: 0.9, qualityPrioritization: 'balanced' });

  useEffect(() => {
    recibe.current?.onLista(seVe ? { linterna: camara.current?.controller?.device.hasTorch ?? false } : null);
  }, [recibe, seVe]);
  // La linterna se manda hasta que se ve la imagen: antes, Android la rechaza con un error aunque sea para apagarla. Por eso
  // tampoco se usa `torchMode`, que la manda en cuanto se prepara la cámara.
  useEffect(() => {
    if (!seVe) prendida.current = false;
    if (!seVe || linterna === prendida.current) return;
    prendida.current = linterna;
    camara.current?.controller?.setTorchMode(linterna ? 'on' : 'off').catch(nada);
  }, [seVe, linterna]);

  useImperativeHandle(
    ref,
    () => ({
      async tomar(foto) {
        // La foto de una etiqueta (0) siempre la toma la cámara: ahí cuenta cada detalle.
        const cuadro = foto && grandes && !sinCuadro ? await mandos?.sacar(foto) : null;
        if (cuadro) {
          const { imagen, referencia } = cuadro;
          try {
            const { width } = imagen;
            return { uri: `file://${await imagen.saveToTemporaryFileAsync('jpg', 90)}`, referencia, origen: `cuadro de ${width}` };
          } catch (e) {
            noSirvio(e);
          } finally {
            imagen.dispose();
          }
        }
        if (foto) mandos?.marcar(foto, 1);
        const archivo = await fotos.capturePhotoToFile(
          { flashMode: 'off', enableShutterSound: false },
          // Entre el toque y la foto la mano se mueve: se vuelve a marcar justo cuando sale.
          { onWillCapturePhoto: () => foto && mandos?.marcar(foto, 2) },
        );
        return {
          uri: `file://${archivo.filePath}`,
          referencia: foto && mandos ? await mandos.referenciaDe(foto) : null,
          origen: sinCuadro ? `foto; los cuadros no se pudieron usar: ${sinCuadro}` : grandes ? 'foto; ningún cuadro salió nítido a tiempo' : 'foto',
        };
      },
      olvidar: (foto) => mandos?.olvidar(foto),
      enfocar(x, y) {
        camara.current?.focusTo({ x: x * tamano.current.ancho, y: y * tamano.current.alto }).catch(nada);
      },
    }),
    [fotos, mandos, grandes],
  );

  return (
    <Camera
      ref={camara}
      style={StyleSheet.absoluteFill}
      device="back"
      isActive
      outputs={cuadros ? [cuadros, fotos] : [fotos]}
      resizeMode="contain"
      orientationSource="interface"
      onLayout={({ nativeEvent: { layout } }) => {
        tamano.current = { ancho: layout.width, alto: layout.height };
      }}
      // Las dos juntas: con una sola, la librería falla al cerrar.
      onPreviewStarted={() => onVerse(true)}
      onPreviewStopped={() => onVerse(false)}
      onConfigured={() => recibe.current?.onPaso('preparada')}
      onStarted={() => recibe.current?.onPaso('encendida')}
      onInterruptionStarted={() => recibe.current?.onPaso('ocupada')}
      onError={(e) => recibe.current?.onFalla(e.message)}
    />
  );
}
