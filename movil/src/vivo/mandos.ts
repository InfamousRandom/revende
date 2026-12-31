/** Lado de la pantalla: le pasa a la cámara lo que tiene que hacer y espera el cuadro que corresponde a cada foto. */
import { SIN_ORDENES, type Novedades, type Ordenes } from './lector';
import type { Referencia } from './motor';

const ESPERA = 500; // ms; sin la referencia no se sabría dónde quedó cada objeto
const ESPERA_CUADRO = 900; // ms; el hilo de la cámara siempre contesta antes, a menos que se atore

/** Un cuadro de la cámara que sirve de foto. Ocupa muchos megas: hay que soltarlo en cuanto se guarde. */
export type Cuadro<Imagen> = { imagen: Imagen; referencia: Referencia };

export function crearMandos<Imagen extends { dispose(): void }>(mandar: (o: Ordenes) => void) {
  let ordenes = SIN_ORDENES;
  let marcada: Novedades['referencia'] = null;
  let pendiente: { foto: number; listo: (cuadro: Cuadro<Imagen> | null) => void } | null = null;
  const poner = (cambios: Partial<Ordenes>) => {
    ordenes = { ...ordenes, ...cambios };
    mandar(ordenes);
  };
  return {
    poner,
    marcar: (foto: number, vez: number) => poner({ marcar: { foto, vez } }),
    olvidar: (foto: number) => poner({ sacar: 0, marcar: null, olvidar: [...ordenes.olvidar, foto].slice(-6) }),
    /** Pide que la foto sea uno de los cuadros que ya se están viendo; null si ninguno salió nítido. */
    sacar: (foto: number) =>
      new Promise<Cuadro<Imagen> | null>((resolver) => {
        const listo = (cuadro: Cuadro<Imagen> | null) => {
          clearTimeout(reloj);
          if (pendiente?.foto === foto) pendiente = null;
          if (!cuadro) poner({ sacar: 0 });
          resolver(cuadro);
        };
        const reloj = setTimeout(() => listo(null), ESPERA_CUADRO);
        pendiente = { foto, listo };
        poner({ sacar: foto });
      }),
    recibirCuadro(foto: number, cuadro: Cuadro<Imagen> | null) {
      if (pendiente?.foto === foto) pendiente.listo(cuadro);
      else cuadro?.imagen.dispose(); // llegó tarde
    },
    recibir: (nueva: NonNullable<Novedades['referencia']>) => {
      marcada = nueva;
    },
    async referenciaDe(foto: number): Promise<Referencia | null> {
      const hasta = Date.now() + ESPERA;
      const falta = () => marcada?.referencia.foto !== foto || marcada.vez < (ordenes.marcar?.vez ?? 0);
      while (falta() && Date.now() < hasta) await new Promise((r) => setTimeout(r, 20));
      return marcada?.referencia.foto === foto ? marcada.referencia : null;
    },
  };
}
