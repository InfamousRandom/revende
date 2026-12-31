/**
 * Cuida que la cámara en vivo abra y siga dando imagen. Solo cuentas, sin cámara, para poder probarlo en la computadora.
 * Un error no la cierra por sí solo: Android avisa de cosas que no impiden ver. Si la imagen llega, el error se olvida.
 */

/** El primero lee cuadros grandes, para que uno sirva de foto; el segundo, chicos; el último no los lee. */
export const INTENTOS = 3;
const SIN_IMAGEN = 6000; // ms
const TRAS_ERROR = 2500;
const SIN_CUADROS = 6000;
const BUEN_RATO = 10_000;

/** El último intento va sin leer cuadros, que es lo que más le pide al celular: sin recuadros, pero con foto. */
export const leeCuadros = (intento: number) => intento < INTENTOS;
export const cuadrosGrandes = (intento: number) => intento === 1;

/** Hasta dónde llegó al abrir. */
export type Paso = 'preparada' | 'encendida' | 'ocupada';
const SIN_VERSE: Record<Paso, string> = {
  preparada: 'Se preparó, pero no encendió',
  encendida: 'Encendió, pero no mandó imagen',
  ocupada: 'Otra app la está usando o el celular la detuvo',
};

/** `sencilla` = la imagen se ve pero no se puede leer: se queda abierta, solo con el botón de foto. */
export type Toca = 'seguir' | 'sencilla' | 'reabrir' | 'rendirse';

export function crearVigia() {
  let intento = 1;
  let desde = 0; // cuándo se empezó a esperar la imagen; 0 = está cerrada
  let seVe = 0; // desde cuándo se ve; 0 = no se ve
  let cuadro = 0; // el último que se leyó
  let error = 0; // cuándo falló por primera vez
  let mensaje = '';
  let tropiezo = '';
  let paso: Paso | null = null;
  let seVio = false; // aunque sea un momento, en este intento
  let caida = false;

  return {
    abrir(numero: number, t: number) {
      intento = numero;
      desde = t;
      seVe = cuadro = error = 0;
      mensaje = tropiezo = '';
      paso = null;
      seVio = caida = false;
    },
    cerrar() {
      desde = 0;
    },
    llego(hasta: Paso) {
      paso = hasta;
    },
    imagen(hay: boolean, t: number) {
      if (hay) {
        seVe = t;
        seVio = true;
        error = 0;
        mensaje = '';
        return;
      }
      // Se dejó de ver: se espera otra vez, menos tiempo si fue por un error.
      desde &&= t;
      seVe = cuadro = 0;
      if (error) error = t;
    },
    /** Se leyó un cuadro. Dice si es el primero desde que se ve la imagen. */
    leyo(t: number): boolean {
      if (!desde) return false;
      const primero = !cuadro;
      cuadro = t;
      // Ya lleva un buen rato bien: si vuelve a fallar, se cuenta desde cero.
      if (seVe && t - seVe > BUEN_RATO) intento = 1;
      return primero;
    },
    /** Un cuadro no se pudo leer. */
    tropezo(porQue: string) {
      tropiezo ||= porQue;
    },
    fallo(porQue: string, t: number) {
      error ||= t;
      mensaje ||= porQue;
    },
    /** Se cayó al dibujarse: ya no hay imagen que esperar. */
    cayo(porQue: string) {
      caida = true;
      seVe = 0;
      mensaje = porQue;
    },
    revisar(t: number): Toca {
      if (!desde) return 'seguir';
      const otraVez = leeCuadros(intento) ? 'reabrir' : 'rendirse';
      if (!seVe) return caida || t - desde >= SIN_IMAGEN || (error && t - error >= TRAS_ERROR) ? otraVez : 'seguir';
      if (!leeCuadros(intento) || t - Math.max(seVe, cuadro) < SIN_CUADROS) return 'seguir';
      // Si ninguno se pudo leer, puede ser por el tamaño: antes de quedarse sin recuadros se prueba con los chicos.
      return cuadro || cuadrosGrandes(intento) ? otraVez : 'sencilla';
    },
    /** Si se cayó sin llegar a verse, igual se volvería a caer: se pasa directo al intento que no lee cuadros. */
    siguiente: () => (caida && !seVio ? INTENTOS : intento + 1),
    porQue(): string {
      if (seVe) return `${cuadro ? 'Dejó de leer la imagen' : 'La imagen se ve, pero no se puede leer'}${tropiezo && `: ${tropiezo}`}`;
      return mensaje || (paso ? SIN_VERSE[paso] : 'La cámara no contestó');
    },
  };
}
