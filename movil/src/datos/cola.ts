/**
 * Lo que se guarda sin señal (compras, ventas, cambios y fotos) espera aquí, en el celular, y se manda solo en cuanto hay internet.
 * Mientras tanto ya se ve en la app. Repetir un envío no duplica nada: cada uno lleva su clave.
 */
import { Directory, File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import * as api from './api';
import type { CambiosOperacion, DatosProducto } from './api';
import { guardarCopia, leerCopia } from './copia';
import { prepararParaGuardar } from './escaneo';
import { ponerOperacion } from './sincronia';
import type { OperacionApi } from './tipos';

export type Cambios = CambiosOperacion & { producto?: DatosProducto };
/** `id` negativo: el servidor todavía no le da el suyo. `error`: el servidor no lo aceptó y Pablo decide qué hacer. */
type Comun = { clave: string; id: number; error?: string };
export type PorMandar =
  | (Comun & { tipo: 'registrar'; producto: { id: number } | DatosProducto; datos: CambiosOperacion; /** Como se ve mientras. */ vista: OperacionApi })
  | (Comun & { tipo: 'cambiar'; cambios: Cambios })
  | (Comun & { tipo: 'foto'; uri: string; mime: string });

const ARCHIVO = 'por-mandar.json';
const PERSISTE = Platform.OS !== 'web';
/** Con mala señal es mejor dejarlo esperando que tener a Pablo viendo «Guardando…». */
export const ESPERA_GUARDAR = 6000;

let cola: PorMandar[] = [];
/** El id temporal de lo que ya se guardó → el que le dio el servidor, por si su pantalla sigue abierta. */
const reales = new Map<number, number>();
const oyentes = new Set<() => void>();

function cambiar(nueva: PorMandar[]) {
  cola = nueva;
  oyentes.forEach((o) => o());
  void guardarCopia(ARCHIVO, () => cola);
}

const abierta: Promise<void> = leerCopia<PorMandar[]>(ARCHIVO).then((guardada) => {
  if (!guardada?.length) return;
  cola = [...guardada, ...cola];
  oyentes.forEach((o) => o());
});

const oir = (o: () => void) => {
  oyentes.add(o);
  return () => oyentes.delete(o);
};
export function useCola(): PorMandar[] {
  return useSyncExternalStore(oir, () => cola, () => cola);
}

export const idReal = (id: number) => reales.get(id) ?? id;
/** Para una pantalla que se quedó abierta: cambia sola en cuanto el servidor le da su id. */
export const useIdReal = (id: number) => useSyncExternalStore(oir, () => idReal(id), () => idReal(id));
const nuevoId = () => Math.min(0, ...cola.map((x) => x.id), ...reales.keys()) - 1;
/** Identifica un envío: si se repite por mala señal, el servidor sabe que es el mismo. */
export const nuevaClave = () => [Date.now(), Math.random(), Math.random()].map((n) => n.toString(36).slice(-10)).join('-');

/** Lo mismo que haría el servidor con esos cambios. */
export function aplicarCambios(o: OperacionApi, { producto, trae_cargador, trae_caja, ...c }: Cambios, hoy: string): OperacionApi {
  const siONo = (v: boolean | null | undefined, antes: number | null) => (v === undefined ? antes : v === null ? null : Number(v));
  const r = { ...o, ...c, trae_cargador: siONo(trae_cargador, o.trae_cargador), trae_caja: siONo(trae_caja, o.trae_caja) } as OperacionApi;
  if (producto) Object.assign(r, { ...producto, producto: producto.nombre });
  if (r.precio_compra != null) r.fecha_compra ??= hoy;
  if (r.precio_publicado != null && !r.fecha_venta) r.fecha_publicado ??= hoy;
  r.fecha_venta = r.precio_venta == null ? null : (r.fecha_venta ?? hoy);
  return r;
}

/** Los artículos del servidor con lo que todavía está por mandarse encima. */
export function conPorMandar(operaciones: OperacionApi[], lista: PorMandar[], hoy: string): OperacionApi[] {
  if (!lista.length) return operaciones;
  const todas = new Map(operaciones.map((o) => [o.id, o]));
  for (const x of lista) {
    if (x.tipo === 'registrar') todas.set(x.id, x.vista);
    else {
      const o = todas.get(x.id);
      if (o && x.tipo === 'cambiar') todas.set(x.id, aplicarCambios(o, x.cambios, hoy));
      else if (o && o.portada_id === null && !o.foto_local) todas.set(x.id, { ...o, foto_local: (x as { uri: string }).uri });
    }
  }
  return [...todas.values()];
}

/** ¿Ya hay algo de este artículo esperando? Lo siguiente debe formarse atrás para no llegar en desorden. */
export const tieneEspera = (id: number) => id < 0 || cola.some((x) => x.id === id && x.tipo !== 'foto');

export async function formarRegistro(producto: { id: number } | DatosProducto, datos: CambiosOperacion, clave: string, base: OperacionApi, hoy: string): Promise<OperacionApi> {
  await abierta;
  const ya = cola.find((x) => x.clave === clave && x.tipo === 'registrar');
  if (ya?.tipo === 'registrar') return ya.vista;
  const id = nuevoId();
  const vista = aplicarCambios({ ...base, id, producto_id: base.producto_id || id }, datos, hoy);
  cambiar([...cola, { tipo: 'registrar', clave, id, producto, datos, vista }]);
  return vista;
}

export async function formarCambio(id: number, cambios: Cambios) {
  await abierta;
  cambiar([...cola, { tipo: 'cambiar', clave: nuevaClave(), id: idReal(id), cambios }]);
}

/** Las fotos siempre se mandan por aquí: nadie espera a que suban. */
export async function guardarFotos(id: number, uris: string[], mime = 'image/jpeg') {
  await abierta;
  const nuevas: PorMandar[] = [];
  for (const uri of uris) {
    const clave = nuevaClave();
    nuevas.push({ tipo: 'foto', clave, id, mime, uri: await copiar(uri, clave) });
  }
  cambiar([...cola, ...nuevas.map((x) => ({ ...x, id: idReal(id) }))]);
  void mandarCola();
}

// Lo que toma la cámara vive en la memoria temporal y el sistema lo puede borrar.
async function copiar(uri: string, clave: string): Promise<string> {
  if (!PERSISTE) return uri;
  const dir = new Directory(Paths.document, 'por-mandar');
  dir.create({ intermediates: true, idempotent: true });
  const destino = new File(dir, `${clave}${/\.png$/i.test(uri) ? '.png' : '.jpg'}`);
  await new File(uri).copy(destino);
  return destino.uri;
}
function tirarFoto(x: PorMandar) {
  if (x.tipo !== 'foto' || !PERSISTE) return;
  try {
    new File(x.uri).delete();
  } catch {
    // Ya no estaba.
  }
}

/** Quita lo que esperaba de un artículo que se borró. */
export function olvidarPorMandar(id: number) {
  cola.filter((x) => x.id === id).forEach(tirarFoto);
  cambiar(cola.filter((x) => x.id !== id));
}

/** Lo que el servidor no aceptó: se vuelve a intentar o se olvida. Si era un registro nuevo, se va con todo lo suyo. */
export function reintentar() {
  cambiar(cola.map(({ error, ...x }) => x as PorMandar));
  void mandarCola();
}
export function descartar(x: PorMandar) {
  if (x.tipo === 'registrar') return olvidarPorMandar(x.id);
  tirarFoto(x);
  cambiar(cola.filter((y) => y.clave !== x.clave));
}

// ---------- Mandar ----------

type Quedo = 'bien' | 'sin-senal' | { error: string };
const quedoDe = (r: { ok: false; status: number; error: string }): Quedo =>
  // Sin conexión, el servidor con problemas o el celular por emparejar: no es culpa de lo que se manda.
  r.status === 0 || r.status === 401 || r.status === 429 || r.status >= 500 ? 'sin-senal' : { error: r.error };
const sacar = (clave: string) => cambiar(cola.filter((x) => x.clave !== clave));

async function mandarUno(x: PorMandar): Promise<Quedo> {
  if (x.tipo === 'registrar') {
    let productoId = 'id' in x.producto ? x.producto.id : 0;
    if (!('id' in x.producto)) {
      const p = await api.crearProducto(x.producto);
      if (!p.ok) return quedoDe(p);
      productoId = p.datos.producto.id;
    }
    const r = await api.crearOperacion({ ...x.datos, producto_id: productoId, clave_unica: x.clave });
    if (!r.ok) return quedoDe(r);
    const { operacion } = r.datos;
    reales.set(x.id, operacion.id);
    ponerOperacion(operacion);
    cambiar(cola.filter((y) => y.clave !== x.clave).map((y) => (y.id === x.id ? { ...y, id: operacion.id } : y)));
    return 'bien';
  }
  if (x.tipo === 'cambiar') {
    const r = await api.actualizarOperacion(x.id, x.cambios);
    if (!r.ok) return quedoDe(r);
    ponerOperacion(r.datos.operacion);
    sacar(x.clave);
    return 'bien';
  }
  const lista = await prepararParaGuardar(x.uri, x.mime === 'image/png').catch(() => null);
  if (!lista) return { error: 'No se pudo abrir la foto.' };
  const r = await api.subirFoto(x.id, lista, x.mime, x.clave);
  if (!r.ok) return quedoDe(r);
  // Con la última ya se puede pedir la portada.
  if (!cola.some((y) => y.tipo === 'foto' && y.id === x.id && y.clave !== x.clave && !y.error)) {
    const o = await api.leerOperacion(x.id);
    if (o.ok) ponerOperacion(o.datos.operacion);
  }
  sacar(x.clave);
  tirarFoto(x);
  return 'bien';
}

let enCurso: Promise<boolean> | null = null;
/** Manda lo que se pueda, en orden. false si se quedó sin señal y hay que volver a intentar. */
export function mandarCola(): Promise<boolean> {
  return (enCurso ??= (async () => {
    await abierta;
    for (;;) {
      // Lo que no se aceptó detiene solo lo que sigue de ese mismo artículo.
      const detenidos = new Set(cola.filter((x) => x.error && x.tipo !== 'foto').map((x) => x.id));
      const x = cola.find((y) => !y.error && !detenidos.has(y.id));
      if (!x) return true;
      const quedo = await mandarUno(x);
      if (quedo === 'sin-senal') return false;
      if (quedo !== 'bien') cambiar(cola.map((y) => (y.clave === x.clave ? { ...y, error: quedo.error } : y)));
    }
  })().finally(() => {
    enCurso = null;
  }));
}
