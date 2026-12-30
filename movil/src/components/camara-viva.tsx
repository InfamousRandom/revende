/**
 * Cámara en vivo del celular. Cada cuadro se procesa en el hilo de la cámara (`vivo/lector`); a la pantalla solo le
 * llegan los avisos. Nunca debe estar abierta al mismo tiempo que la de expo-camera: la que se cierra después apaga
 * también a la otra. La versión del navegador está en `camara-viva.web.tsx`.
 */
import { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Camera, CommonResolutions, useCameraDevice, useFrameOutput, usePhotoOutput, type CameraRef, type Frame } from 'react-native-vision-camera';
import { useBarcodeScanner, type TargetBarcodeFormat } from 'react-native-vision-camera-barcode-scanner';
import { createSynchronizable, scheduleOnRN } from 'react-native-worklets';

import type { PropsCamara } from '@/vivo/camara';
import { crearLector, leerCuadro, SIN_ORDENES, verCodigo, type Lector, type Novedades, type Ordenes } from '@/vivo/lector';
import { crearMandos } from '@/vivo/mandos';
import type { Lugar } from '@/vivo/unir';

const CODIGOS: TargetBarcodeFormat[] = ['ean-13', 'ean-8', 'upc-a', 'upc-e'];
const CADA = 55; // ms: con unos 15 cuadros por segundo basta para seguir los objetos
const CADA_CODIGO = 5; // cuadros
const CADA_MEDIDA = 2000; // ms

/** Lo que el hilo de la cámara recuerda de un cuadro a otro. */
type Hilo = { lector: Lector; version: number; ultimo: number; cuadros: number; desde: number; hechos: number; suma: number; peor: number };
type Memoria = { camaraViva?: Hilo; avisado?: boolean };

const nada = () => {};

function crearBuzon() {
  // El hilo revisa en cada cuadro si subió la versión, y solo entonces copia las órdenes.
  const ordenes = createSynchronizable<Ordenes>(SIN_ORDENES);
  const version = createSynchronizable(0, { fixedType: true });
  let v = 0;
  const mandos = crearMandos((o) => {
    ordenes.setBlocking(o);
    version.setBlocking(++v);
  });
  return { ordenes, version, mandos };
}

export default function CamaraViva({ ref, marcas, control, referencias, linterna, posiciones, ...avisos }: PropsCamara) {
  const device = useCameraDevice('back');
  const hayLinterna = device?.hasTorch ?? false;
  const camara = useRef<CameraRef>(null);
  const tamano = useRef({ ancho: 0, alto: 0 });
  const [seVe, setSeVe] = useState(false);
  const [{ ordenes, version, mandos }] = useState(crearBuzon);
  const [deAntes] = useState(referencias);
  const escaner = useBarcodeScanner({ barcodeFormats: CODIGOS });

  // Las funciones que usa el hilo no pueden cambiar: habría que volver a mandarle todo.
  const recibe = useRef(avisos);
  useEffect(() => {
    recibe.current = avisos;
  });
  const alCambiar = useCallback(
    ({ referencia, escena, aviso }: Omit<Novedades, 'posiciones'>) => {
      if (referencia) mandos.recibir(referencia);
      if (escena !== null) recibe.current.onEscena(escena);
      if (aviso) recibe.current.onAviso(aviso);
    },
    [mandos],
  );
  const alLeerCodigo = useCallback((codigo: string, lugar: Lugar | null) => recibe.current.onCodigo(codigo, lugar), []);
  const alMedir = useCallback((medida: string) => recibe.current.onMedida(medida), []);
  const alTropezar = useCallback((mensaje: string) => recibe.current.onTropiezo(mensaje), []);

  const onFrame = useCallback(
    (frame: Frame) => {
      'worklet';
      const memoria = globalThis as unknown as Memoria;
      try {
        const t = Date.now();
        let h = memoria.camaraViva;
        if (!h) {
          h = { lector: crearLector(deAntes), version: 0, ultimo: 0, cuadros: 0, desde: t - CADA_MEDIDA, hechos: 0, suma: 0, peor: 0 };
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
        if (n.aviso || n.escena !== null || n.referencia) scheduleOnRN(alCambiar, { aviso: n.aviso, escena: n.escena, referencia: n.referencia });

        if (h.cuadros % CADA_CODIGO === 0) {
          for (const c of escaner.scanCodes(frame)) {
            const codigo = c.rawValue;
            if (!codigo || !/^\d{8,14}$/.test(codigo)) continue;
            const { left, right, top, bottom } = c.boundingBox;
            const leido = verCodigo(h.lector, codigo, { izquierda: left / width, arriba: top / height, derecha: right / width, abajo: bottom / height }, t);
            if (leido) scheduleOnRN(alLeerCodigo, codigo, leido.lugar);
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
          scheduleOnRN(alTropezar, e instanceof Error ? `${e.message} ${(e.stack ?? '').split('\n').slice(0, 3).join(' ')}` : String(e));
        }
      } finally {
        frame.dispose();
      }
    },
    [deAntes, ordenes, version, posiciones, escaner, alCambiar, alLeerCodigo, alMedir, alTropezar],
  );

  const cuadros = useFrameOutput({
    targetResolution: CommonResolutions.HD_4_3,
    pixelFormat: 'yuv',
    enablePhysicalBufferRotation: true,
    dropFramesWhileBusy: true,
    onFrameDropped: nada,
    onFrame,
  });
  const fotos = usePhotoOutput({ targetResolution: CommonResolutions.QHD_4_3, containerFormat: 'jpeg', quality: 0.9, qualityPrioritization: 'balanced' });

  useEffect(() => mandos.poner({ marcas, control }), [mandos, marcas, control]);
  useEffect(() => {
    if (seVe) recibe.current.onLista({ linterna: hayLinterna });
  }, [seVe, hayLinterna]);

  useImperativeHandle(
    ref,
    () => ({
      async tomar(foto) {
        if (foto) mandos.marcar(foto, 1);
        const archivo = await fotos.capturePhotoToFile(
          { flashMode: 'off', enableShutterSound: false },
          // Entre el toque y la foto la mano se mueve: se vuelve a marcar justo cuando sale.
          { onWillCapturePhoto: () => foto && mandos.marcar(foto, 2) },
        );
        return { uri: `file://${archivo.filePath}`, referencia: foto ? await mandos.referenciaDe(foto) : null };
      },
      olvidar: mandos.olvidar,
      enfocar(x, y) {
        camara.current?.focusTo({ x: x * tamano.current.ancho, y: y * tamano.current.alto }).catch(nada);
      },
    }),
    [fotos, mandos],
  );

  return (
    <Camera
      ref={camara}
      style={StyleSheet.absoluteFill}
      device={device ?? 'back'}
      isActive
      outputs={[cuadros, fotos]}
      resizeMode="contain"
      orientationSource="interface"
      torchMode={linterna && hayLinterna ? 'on' : 'off'}
      onLayout={({ nativeEvent: { layout } }) => {
        tamano.current = { ancho: layout.width, alto: layout.height };
      }}
      // Las dos juntas: con una sola, la librería falla al cerrar.
      onPreviewStarted={() => setSeVe(true)}
      onPreviewStopped={() => setSeVe(false)}
      onError={(e) => recibe.current.onFalla(e.message)}
    />
  );
}
