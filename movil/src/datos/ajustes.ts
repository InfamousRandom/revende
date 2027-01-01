/**
 * Ajustes de Pablo: cuánto cambia el precio medio según el estado del artículo y cuántos días sirve un
 * precio guardado. Viven en el servidor; aquí queda una copia para que las cuentas salgan sin señal.
 */
import { File, Paths } from 'expo-file-system';
import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import * as api from './api';
import type { AjustesApi } from './api';
import { leerCodigo } from './dispositivo';
import { pesos } from './formato';
import { NOMBRE_CONDICION, type Articulo, type Condicion } from './tipos';

/** De fábrica el estado no cambia el precio: esos porcentajes los pone Pablo. */
const DE_FABRICA: AjustesApi = {
  porcentaje_sellado: 0,
  porcentaje_como_nuevo: 0,
  porcentaje_usado_bueno: 0,
  porcentaje_con_detalles: 0,
  porcentaje_cargador: 0,
  porcentaje_caja: 0,
  regla_publicar: -5,
  dias_cache: 7,
  captura_automatica: 1,
  avisar_dias: 21,
  avisar_cambio: 15,
};

type Guardado = 'guardado' | 'guardando' | 'pendiente';
type Estado = {
  ajustes: AjustesApi;
  /** Lo que ya se cambió aquí y todavía no tiene el servidor. */
  porMandar: Partial<AjustesApi>;
  guardado: Guardado;
};

const PERSISTE = Platform.OS !== 'web';
const archivo = () => new File(Paths.document, 'ajustes.json');

let estado: Estado = { ajustes: DE_FABRICA, porMandar: {}, guardado: 'guardado' };
const oyentes = new Set<() => void>();
const hayPorMandar = () => Object.keys(estado.porMandar).length > 0;

function cambiar(cambios: Partial<Estado>) {
  estado = { ...estado, ...cambios };
  oyentes.forEach((o) => o());
}

async function recordar() {
  if (!PERSISTE) return;
  try {
    await archivo().write(JSON.stringify({ ajustes: estado.ajustes, porMandar: estado.porMandar }));
  } catch {
    // Sin copia en el celular: se vuelven a pedir al servidor.
  }
}

let abiertos: Promise<void> | null = null;
/** Una vez por sesión: la copia del celular y luego lo que tenga el servidor. */
function abrir(): Promise<void> {
  abiertos ??= (async () => {
    try {
      const a = archivo();
      if (PERSISTE && a.exists) {
        const { ajustes, porMandar } = JSON.parse(await a.text()) as Pick<Estado, 'ajustes' | 'porMandar'>;
        cambiar({ ajustes: { ...DE_FABRICA, ...ajustes }, porMandar });
      }
    } catch {
      // Copia dañada: se usan los de fábrica hasta que conteste el servidor.
    }
    if (hayPorMandar()) return mandar();
    if (!(await leerCodigo())) return; // datos de ejemplo
    const r = await api.leerAjustes();
    if (!r.ok) return;
    // Si mientras tanto Pablo cambió algo, gana lo suyo.
    cambiar({ ajustes: { ...DE_FABRICA, ...r.datos.ajustes, ...estado.porMandar } });
    await recordar();
  })();
  return abiertos;
}

let temporizador: ReturnType<typeof setTimeout> | undefined;
let mandando = false;

/** Manda lo que falte. Si no hay señal se queda guardado en el celular y se intenta la próxima vez. */
export async function mandar(): Promise<void> {
  if (mandando || !hayPorMandar()) return;
  if (!(await leerCodigo())) return cambiar({ porMandar: {}, guardado: 'guardado' });
  mandando = true;
  const envio = estado.porMandar;
  cambiar({ guardado: 'guardando' });
  const r = await api.guardarAjustes(envio);
  mandando = false;
  if (!r.ok) return cambiar({ guardado: 'pendiente' });
  // Lo que se volvió a cambiar durante el envío sigue por mandar.
  const quedan = Object.fromEntries(Object.entries(estado.porMandar).filter(([k, v]) => envio[k as keyof AjustesApi] !== v)) as Partial<AjustesApi>;
  cambiar({ porMandar: quedan, guardado: 'guardado' });
  await recordar();
  if (hayPorMandar()) await mandar();
}

/** Se nota al instante; al servidor llega un momento después, para no mandar cada toque. */
export function cambiarAjuste(clave: keyof AjustesApi, valor: number) {
  if (estado.ajustes[clave] === valor) return;
  cambiar({ ajustes: { ...estado.ajustes, [clave]: valor }, porMandar: { ...estado.porMandar, [clave]: valor }, guardado: 'guardando' });
  void recordar();
  clearTimeout(temporizador);
  temporizador = setTimeout(() => void mandar(), 800);
}

function useEstado(): Estado {
  const e = useSyncExternalStore(
    (o) => {
      oyentes.add(o);
      return () => oyentes.delete(o);
    },
    () => estado,
    () => estado,
  );
  useEffect(() => {
    void abrir();
  }, []);
  return e;
}

export const useAjustes = (): AjustesApi => useEstado().ajustes;
export const useGuardadoDeAjustes = (): Guardado => useEstado().guardado;

/** Cómo está el artículo de Pablo; `condicion` null = todavía no lo dice. */
export type EstadoArticulo = { condicion: Condicion | null; cargador: boolean; caja: boolean };
export const SIN_ESTADO: EstadoArticulo = { condicion: null, cargador: false, caja: false };
export const comoEsta = (a: Articulo): EstadoArticulo => ({ condicion: a.condicion, cargador: a.traeCargador === true, caja: a.traeCaja === true });
/** Para guardarlo. Al quitar "Trae caja" ya se sabe que no la trae; si nunca se marcó, sigue sin saberse. */
export const estadoParaGuardar = (a: Articulo, e: EstadoArticulo) => ({
  condicion: e.condicion,
  trae_cargador: e.cargador || (a.traeCargador == null ? null : false),
  trae_caja: e.caja || (a.traeCaja == null ? null : false),
});

export type Ajuste = {
  /** La suma: −20 y +5 dan −15. */
  porcentaje: number;
  /** De dónde sale: "Con detalles −20 %". */
  partes: string[];
  /** Pablo todavía no pone ningún porcentaje en Ajustes. */
  sinDefinir: boolean;
};

// Con espacios que no se parten, para que el número no quede solo en otro renglón.
const conSigno = (n: number) => `${n > 0 ? '+' : '−'}${Math.abs(n)}\u00a0%`;

/** Porcentaje que le toca al estado elegido; null si no ha elegido nada. */
export function ajusteDe(e: EstadoArticulo, a: AjustesApi): Ajuste | null {
  const elegidos: [string, number][] = [];
  if (e.condicion) elegidos.push([NOMBRE_CONDICION[e.condicion], a[`porcentaje_${e.condicion}`]]);
  if (e.cargador) elegidos.push(['Trae cargador', a.porcentaje_cargador]);
  if (e.caja) elegidos.push(['Trae caja', a.porcentaje_caja]);
  if (!elegidos.length) return null;
  const conCambio = elegidos.filter(([, n]) => n !== 0);
  return {
    porcentaje: conCambio.reduce((s, [, n]) => s + n, 0),
    partes: conCambio.map(([nombre, n]) => `${nombre.replace(/ /g, '\u00a0')}\u00a0${conSigno(n)}`),
    sinDefinir: Object.entries(a).every(([clave, n]) => !clave.startsWith('porcentaje_') || n === 0),
  };
}

/** Precio con el porcentaje aplicado; null si los porcentajes lo dejan en cero. */
export function aplicarAjuste(precio: number, porcentaje: number): number | null {
  const ajustado = Math.round(precio * (1 + porcentaje / 100));
  return ajustado > 0 ? ajustado : null;
}

/** En cuánto publicarlo según la regla de Pablo: el precio medio, ajustado a su estado, menos (o más) su porcentaje. En decenas. */
export function precioParaPublicar(medio: number, e: EstadoArticulo, a: AjustesApi): { precio: number; partes: string[] } | null {
  const ajuste = ajusteDe(e, a);
  const conRegla = medio * (1 + (ajuste?.porcentaje ?? 0) / 100) * (1 + a.regla_publicar / 100);
  const precio = Math.round(conRegla / 10) * 10;
  if (precio <= 0) return null;
  const regla = a.regla_publicar ? [`tu regla\u00a0${conSigno(a.regla_publicar)}`] : [];
  return { precio, partes: [`Medio ${pesos(medio)}`, ...(ajuste?.partes ?? []), ...regla] };
}
