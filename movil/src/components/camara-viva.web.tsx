/** La misma cámara en vivo, en el navegador: cada cuadro se procesa en la pantalla. */
import { useEffect, useImperativeHandle, useRef, useState } from 'react';

import type { PropsCamara } from '@/vivo/camara';
import { crearLector, leerCuadro, verCodigo, type Ordenes } from '@/vivo/lector';
import { crearMandos } from '@/vivo/mandos';

const ANCHO = 384;
const ALTO = 512;
const CADA = 66;

type Codigos = { detect(c: HTMLCanvasElement): Promise<{ rawValue: string; boundingBox: DOMRectReadOnly }[]> };

function crearBuzon() {
  const buzon: { nuevas: Ordenes | null } = { nuevas: null };
  const mandos = crearMandos<never>((o) => {
    buzon.nuevas = o;
  });
  return { buzon, mandos };
}

/** Copia al lienzo el centro del video, en vertical (3:4), igual que se ve en la pantalla. */
function copiar(video: HTMLVideoElement, lienzo: HTMLCanvasElement) {
  const k = Math.min(video.videoWidth / 3, video.videoHeight / 4);
  const pincel = lienzo.getContext('2d', { willReadFrequently: true })!;
  pincel.drawImage(video, (video.videoWidth - 3 * k) / 2, (video.videoHeight - 4 * k) / 2, 3 * k, 4 * k, 0, 0, lienzo.width, lienzo.height);
  return pincel;
}

export default function CamaraViva({ ref, conLector, marcas, control, referencias, posiciones, ...avisos }: PropsCamara) {
  const video = useRef<HTMLVideoElement>(null);
  const [{ buzon, mandos }] = useState(crearBuzon);
  const [deAntes] = useState(referencias);
  const recibe = useRef(avisos);
  useEffect(() => {
    recibe.current = avisos;
  });

  useEffect(() => mandos.poner({ marcas, control }), [mandos, marcas, control]);

  useEffect(() => {
    let abierta = true;
    let flujo: MediaStream | null = null;
    let reloj: ReturnType<typeof setInterval> | undefined;
    const lector = crearLector(deAntes);
    const lienzo = document.createElement('canvas');
    lienzo.width = ANCHO;
    lienzo.height = ALTO;
    const gris = new Uint8Array(ANCHO * ALTO);
    const { BarcodeDetector } = window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Codigos };
    const escaner = BarcodeDetector ? new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] }) : null;
    let cuadros = 0;
    let suma = 0;

    const cuadro = () => {
      const v = video.current;
      if (!v?.videoWidth) return;
      const t = Date.now();
      const { data } = copiar(v, lienzo).getImageData(0, 0, ANCHO, ALTO);
      for (let i = 0; i < gris.length; i++) gris[i] = (data[4 * i] * 77 + data[4 * i + 1] * 150 + data[4 * i + 2] * 29) >> 8;
      const { nuevas } = buzon;
      buzon.nuevas = null;
      const n = leerCuadro(lector, nuevas, gris, ANCHO, ANCHO, ALTO, t);
      if (n.posiciones) posiciones.set(n.posiciones);
      if (n.referencia) mandos.recibir(n.referencia);
      if (n.escena !== null) recibe.current.onEscena(n.escena);
      if (n.aviso) recibe.current.onAviso(n.aviso);
      suma += Date.now() - t;
      if (cuadros++ % 5 === 0 && escaner) {
        escaner.detect(lienzo).then(
          (codigos) =>
            codigos.forEach(({ rawValue, boundingBox: b }) => {
              const leido = verCodigo(lector, rawValue, { izquierda: b.left / ANCHO, arriba: b.top / ALTO, derecha: b.right / ANCHO, abajo: b.bottom / ALTO }, t);
              if (leido && abierta) recibe.current.onCodigo(rawValue, leido.lugar);
            }),
          () => {},
        );
      }
      if (cuadros % 30 === 1) recibe.current.onMedida(`${v.videoWidth}×${v.videoHeight} · ${Math.round(suma / cuadros)} ms`);
    };

    (async () => {
      try {
        const nuevo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1440 }, height: { ideal: 1920 } } });
        if (!abierta || !video.current) return nuevo.getTracks().forEach((p) => p.stop());
        flujo = nuevo;
        video.current.srcObject = nuevo;
        await video.current.play();
        if (!abierta) return;
        recibe.current.onLista({ linterna: false });
        if (conLector) reloj = setInterval(cuadro, CADA);
      } catch (e) {
        if (abierta) recibe.current.onFalla(e instanceof Error ? e.message : String(e));
      }
    })();

    return () => {
      abierta = false;
      clearInterval(reloj);
      flujo?.getTracks().forEach((p) => p.stop());
    };
  }, [conLector, buzon, mandos, deAntes, posiciones]);

  useImperativeHandle(
    ref,
    () => ({
      async tomar(foto) {
        const v = video.current;
        if (!v?.videoWidth) throw new Error('La cámara todavía no abre.');
        if (foto) mandos.marcar(foto, 1);
        const grande = document.createElement('canvas');
        const k = Math.min(v.videoWidth / 3, v.videoHeight / 4, 648);
        grande.width = Math.round(3 * k);
        grande.height = Math.round(4 * k);
        copiar(v, grande);
        const archivo = await new Promise<Blob | null>((r) => grande.toBlob(r, 'image/jpeg', 0.9));
        if (!archivo) throw new Error('No se pudo guardar la foto.');
        return { uri: URL.createObjectURL(archivo), referencia: foto ? await mandos.referenciaDe(foto) : null, origen: 'navegador' };
      },
      olvidar: mandos.olvidar,
      enfocar: () => {},
    }),
    [mandos],
  );

  return <video ref={video} muted playsInline style={{ position: 'absolute', width: '100%', height: '100%', objectFit: 'cover' }} />;
}
