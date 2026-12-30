/** Lado de la pantalla: le pasa a la cámara lo que tiene que hacer y espera el cuadro que corresponde a cada foto. */
import { SIN_ORDENES, type Novedades, type Ordenes } from './lector';
import type { Referencia } from './motor';

const ESPERA = 500; // ms; sin la referencia no se sabría dónde quedó cada objeto

export function crearMandos(mandar: (o: Ordenes) => void) {
  let ordenes = SIN_ORDENES;
  let marcada: Novedades['referencia'] = null;
  const poner = (cambios: Partial<Ordenes>) => {
    ordenes = { ...ordenes, ...cambios };
    mandar(ordenes);
  };
  return {
    poner,
    marcar: (foto: number, vez: number) => poner({ marcar: { foto, vez } }),
    olvidar: (foto: number) => poner({ marcar: null, olvidar: [...ordenes.olvidar, foto].slice(-6) }),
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
