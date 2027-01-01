/**
 * Artículos de la app. Emparejado: viven en D1, con copia en el celular (`sincronia.ts`). En modo de ejemplo (solo desarrollo):
 * datos inventados que se pueden modificar en memoria para probar los flujos sin tocar nada real.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import * as api from './api';
import type { CambiosOperacion, DatosProducto, Respuesta } from './api';
import { aplicarCambios, conPorMandar, ESPERA_GUARDAR, formarCambio, formarRegistro, idReal, mandarCola, olvidarPorMandar, tieneEspera, useCola, useIdReal, type Cambios } from './cola';
import { EN_BLANCO, OPERACIONES_EJEMPLO } from './ejemplo';
import { useEmparejado } from './emparejado';
import { ponerOperacion, quitarOperacion, sincronizar, useSincronia } from './sincronia';
import { articuloDeApi, type Articulo, type OperacionApi } from './tipos';

export type { Cambios } from './cola';
export { nuevaClave } from './cola';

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

export function ArticulosProvider({ children }: { children: ReactNode }) {
  const { estado } = useEmparejado();
  const ejemplo = estado === 'ejemplo';
  const real = useSincronia();
  const cola = useCola();
  const [deEjemplo, setDeEjemplo] = useState(OPERACIONES_EJEMPLO);
  const [recargando, setRecargando] = useState(false);
  const operaciones = useMemo(() => (ejemplo ? deEjemplo : conPorMandar(real.operaciones, cola, hoy())), [ejemplo, deEjemplo, real.operaciones, cola]);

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
        return actual ? { ok: true, datos: poner(aplicarCambios(actual, cambios, hoy())) } : { ok: false, status: 404, error: 'Ese artículo no existe' };
      }
      const cual = idReal(id);
      if (!tieneEspera(cual)) {
        const r = await api.actualizarOperacion(cual, cambios, ESPERA_GUARDAR);
        if (r.ok) return { ok: true, datos: poner(r.datos.operacion) };
        if (r.status !== 0) return r;
      }
      const actual = operaciones.find((o) => o.id === cual);
      if (!actual) return { ok: false, status: 404, error: 'Ese artículo no existe' };
      await formarCambio(cual, cambios);
      void mandarCola();
      return { ok: true, datos: articuloDeApi(aplicarCambios(actual, cambios, hoy())) };
    },
    [ejemplo, deEjemplo, operaciones, poner],
  );

  const registrar = useCallback<Contexto['registrar']>(
    async (producto, datos, clave) => {
      // Como se va a ver, sin esperar al servidor.
      const vista = (id: number): OperacionApi => {
        const elegido = 'id' in producto ? operaciones.find((o) => o.producto_id === producto.id) : null;
        const { marca = null, modelo = null, categoria = null, producto: nombre = '' } = elegido ?? {};
        const base = { ...EN_BLANCO, id, producto_id: elegido?.producto_id ?? id, creado_en: new Date().toISOString() };
        return aplicarCambios(base, { ...datos, producto: 'id' in producto ? { nombre, marca, modelo, categoria } : producto }, hoy());
      };
      if (ejemplo) return { ok: true, datos: poner(vista(Math.max(0, ...deEjemplo.map((o) => o.id)) + 1)) };
      const esperar = async (): Promise<Respuesta<Articulo>> => ({ ok: true, datos: articuloDeApi(await formarRegistro(producto, datos, clave, vista(0), hoy())) });
      let id = 'id' in producto ? producto.id : 0;
      if (!('id' in producto)) {
        const p = await api.crearProducto(producto, ESPERA_GUARDAR);
        if (!p.ok) return p.status === 0 ? esperar() : p;
        id = p.datos.producto.id;
      }
      const r = await api.crearOperacion({ ...datos, producto_id: id, clave_unica: clave }, ESPERA_GUARDAR);
      if (r.ok) return { ok: true, datos: poner(r.datos.operacion) };
      return r.status === 0 ? esperar() : r;
    },
    [ejemplo, deEjemplo, operaciones, poner],
  );

  const borrar = useCallback(
    async (id: number): Promise<Respuesta<null>> => {
      const cual = idReal(id);
      if (ejemplo) setDeEjemplo((lista) => lista.filter((o) => o.id !== id));
      else {
        // Lo que nunca llegó al servidor solo se quita de aquí.
        const r = cual < 0 ? null : await api.borrarOperacion(cual);
        // Si ya no estaba en el servidor, también.
        if (r && !r.ok && r.status !== 404) return r;
        olvidarPorMandar(cual);
        quitarOperacion(cual);
      }
      return { ok: true, datos: null };
    },
    [ejemplo],
  );

  const refrescar = useCallback(
    async (id: number) => {
      if (ejemplo || id < 0) return;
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
  const cual = useIdReal(id);
  return useArticulos().articulos.find((a) => a.id === cual);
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
