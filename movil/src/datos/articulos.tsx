/**
 * Artículos de la app. Emparejado: viven en D1, con copia en el celular (`sincronia.ts`). En modo de ejemplo (solo desarrollo):
 * datos inventados que se pueden modificar en memoria para probar los flujos sin tocar nada real.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import * as api from './api';
import type { CambiosOperacion, DatosProducto, Respuesta } from './api';
import { EN_BLANCO, OPERACIONES_EJEMPLO } from './ejemplo';
import { useEmparejado } from './emparejado';
import { ponerOperacion, quitarOperacion, sincronizar, useSincronia } from './sincronia';
import { articuloDeApi, type Articulo, type OperacionApi } from './tipos';

export type Cambios = CambiosOperacion & { producto?: DatosProducto };

type Contexto = {
  /** Lo último que compraste, primero. */
  articulos: Articulo[];
  sonDeEjemplo: boolean;
  cargando: boolean;
  /** Por qué no se pudo sincronizar; lo que se ve es lo último guardado. */
  error: string | null;
  /** Última vez que el celular quedó igual que el servidor. */
  sincronizado: string | null;
  /** Vuelve a bajar todo. */
  recargar: () => Promise<void>;
  actualizar: (id: number, cambios: Cambios) => Promise<Respuesta<Articulo>>;
  /** Guarda una compra o una venta. Con la misma `clave` (una por formulario) no se guarda dos veces. */
  registrar: (producto: { id: number } | DatosProducto, datos: CambiosOperacion, clave: string) => Promise<Respuesta<Articulo>>;
  borrar: (id: number) => Promise<Respuesta<null>>;
  /** Vuelve a leer un artículo (por ejemplo después de agregar fotos). */
  refrescar: (id: number) => Promise<void>;
};

const ArticulosContexto = createContext<Contexto | null>(null);

/** Al volver a la app se trae lo que cambió, si ya pasó este tiempo. */
const ESPERA = 5 * 60 * 1000;

/** Fecha de hoy en México como 'AAAA-MM-DD'. */
export function hoy(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
}

/** Identifica un registro nuevo: si el envío se repite por mala señal, el servidor sabe que es el mismo. */
export const nuevaClave = () => [Date.now(), Math.random(), Math.random()].map((n) => n.toString(36).slice(-10)).join('-');

/** Modo de ejemplo: lo mismo que haría el servidor. */
function cambiarEjemplo(o: OperacionApi, { producto, trae_cargador, trae_caja, ...c }: Cambios): OperacionApi {
  const siONo = (v: boolean | null | undefined, antes: number | null) => (v === undefined ? antes : v === null ? null : Number(v));
  const r = { ...o, ...c, trae_cargador: siONo(trae_cargador, o.trae_cargador), trae_caja: siONo(trae_caja, o.trae_caja) } as OperacionApi;
  if (producto) Object.assign(r, { ...producto, producto: producto.nombre });
  if (r.precio_compra != null) r.fecha_compra ??= hoy();
  if (r.precio_publicado != null && !r.fecha_venta) r.fecha_publicado ??= hoy();
  r.fecha_venta = r.precio_venta == null ? null : (r.fecha_venta ?? hoy());
  return r;
}

export function ArticulosProvider({ children }: { children: ReactNode }) {
  const { estado } = useEmparejado();
  const ejemplo = estado === 'ejemplo';
  const real = useSincronia();
  const [deEjemplo, setDeEjemplo] = useState(OPERACIONES_EJEMPLO);
  const [recargando, setRecargando] = useState(false);
  const operaciones = ejemplo ? deEjemplo : real.operaciones;

  const articulos = useMemo(() => {
    const cuando = (a: Articulo) => a.fechaCompra ?? a.fechaVenta ?? '';
    return operaciones.map(articuloDeApi).sort((a, b) => cuando(b).localeCompare(cuando(a)) || b.id - a.id);
  }, [operaciones]);

  // Al entrar y cada vez que se vuelve a la app.
  const { hora } = real;
  useEffect(() => {
    if (estado === 'emparejado') void sincronizar();
  }, [estado]);
  useEffect(() => {
    if (estado !== 'emparejado') return;
    const s = AppState.addEventListener('change', (a) => {
      if (a === 'active' && !(hora && Date.now() - Date.parse(hora) < ESPERA)) void sincronizar();
    });
    return () => s.remove();
  }, [estado, hora]);

  const recargar = useCallback(async () => {
    if (ejemplo) return;
    setRecargando(true);
    await sincronizar(true);
    setRecargando(false);
  }, [ejemplo]);

  const poner = useCallback(
    (o: OperacionApi): Articulo => {
      if (ejemplo) setDeEjemplo((lista) => (lista.some((x) => x.id === o.id) ? lista.map((x) => (x.id === o.id ? o : x)) : [...lista, o]));
      else ponerOperacion(o);
      return articuloDeApi(o);
    },
    [ejemplo],
  );

  const actualizar = useCallback(
    async (id: number, cambios: Cambios): Promise<Respuesta<Articulo>> => {
      if (ejemplo) {
        const actual = deEjemplo.find((o) => o.id === id);
        return actual ? { ok: true, datos: poner(cambiarEjemplo(actual, cambios)) } : { ok: false, status: 404, error: 'Ese artículo no existe' };
      }
      const r = await api.actualizarOperacion(id, cambios);
      return r.ok ? { ok: true, datos: poner(r.datos.operacion) } : r;
    },
    [ejemplo, deEjemplo, poner],
  );

  const registrar = useCallback<Contexto['registrar']>(
    async (producto, datos, clave) => {
      if (ejemplo) {
        const id = Math.max(0, ...deEjemplo.map((o) => o.id)) + 1;
        const elegido = 'id' in producto ? deEjemplo.find((o) => o.producto_id === producto.id) : null;
        const { marca = null, modelo = null, categoria = null, producto: nombre = '' } = elegido ?? {};
        const base = { ...EN_BLANCO, id, producto_id: elegido?.producto_id ?? id, creado_en: new Date().toISOString() };
        return { ok: true, datos: poner(cambiarEjemplo(base, { ...datos, producto: 'id' in producto ? { nombre, marca, modelo, categoria } : producto })) };
      }
      let id = 'id' in producto ? producto.id : 0;
      if (!('id' in producto)) {
        const p = await api.crearProducto(producto);
        if (!p.ok) return p;
        id = p.datos.producto.id;
      }
      const r = await api.crearOperacion({ ...datos, producto_id: id, clave_unica: clave });
      return r.ok ? { ok: true, datos: poner(r.datos.operacion) } : r;
    },
    [ejemplo, deEjemplo, poner],
  );

  const borrar = useCallback(
    async (id: number): Promise<Respuesta<null>> => {
      if (ejemplo) setDeEjemplo((lista) => lista.filter((o) => o.id !== id));
      else {
        const r = await api.borrarOperacion(id);
        // Si ya no estaba en el servidor, también se quita de aquí.
        if (!r.ok && r.status !== 404) return r;
        quitarOperacion(id);
      }
      return { ok: true, datos: null };
    },
    [ejemplo],
  );

  const refrescar = useCallback(
    async (id: number) => {
      if (ejemplo) return;
      const r = await api.leerOperacion(id);
      if (r.ok) poner(r.datos.operacion);
    },
    [ejemplo, poner],
  );

  const cargando = !ejemplo && (recargando || (!real.hora && !real.error));
  const error = ejemplo ? null : real.error;
  const sincronizado = ejemplo ? null : real.hora;
  const valor = useMemo(
    () => ({ articulos, sonDeEjemplo: ejemplo, cargando, error, sincronizado, recargar, actualizar, registrar, borrar, refrescar }),
    [articulos, ejemplo, cargando, error, sincronizado, recargar, actualizar, registrar, borrar, refrescar],
  );

  return <ArticulosContexto.Provider value={valor}>{children}</ArticulosContexto.Provider>;
}

export function useArticulos(): Contexto {
  const c = useContext(ArticulosContexto);
  if (!c) throw new Error('useArticulos fuera de ArticulosProvider');
  return c;
}

export function useArticulo(id: number): Articulo | undefined {
  return useArticulos().articulos.find((a) => a.id === id);
}

/** Guardar cambios de un artículo desde un formulario: mientras se manda queda ocupado, y si falla dice por qué. */
export function useGuardar(id: number, alTerminar: () => void) {
  const { actualizar } = useArticulos();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const guardar = async (cambios: Cambios) => {
    setOcupado(true);
    setError(null);
    const r = await actualizar(id, cambios);
    setOcupado(false);
    if (r.ok) alTerminar();
    else setError(r.error);
  };
  return { ocupado, error, setError, guardar };
}
