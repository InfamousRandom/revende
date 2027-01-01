/**
 * Avisos del servidor: lo que lleva mucho publicado, lo que cambió de precio y lo que propone Muse. Se ven en el inventario y en la
 * ficha; si Pablo quiere, también como notificación (`tarea-avisos.ts`).
 */
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import * as api from './api';
import type { AvisoApi, CambiosOperacion } from './api';
import { useArticulos } from './articulos';
import { pesos } from './formato';
import { ponerOperacion } from './sincronia';
import { sinVender } from './tipos';

const VIGENCIA = 5 * 60 * 1000;
/** `visto`: ya se abrió, pero se queda en su ficha mientras siga en pantalla. */
export type Aviso = AvisoApi & { visto?: boolean };

let estado = { avisos: [] as Aviso[], hora: 0 };
/** Lo que ya hizo Pablo mientras venía en camino una lista más vieja. */
const vistos = new Set<number>();
const cerrados = new Set<number>();
/** Hasta qué cambio del inventario se preguntó: vender o publicar algo cierra sus avisos. */
let deQue = '';
const oyentes = new Set<() => void>();
function cambiar(avisos: Aviso[]) {
  estado = { ...estado, avisos };
  oyentes.forEach((o) => o());
}

/** Primero lo que espera una respuesta, y de eso, lo que ya se vendió. */
const TURNO = ['vendido', 'apartado', 'precio', 'modelo'];
const turnoDe = (a: Aviso) => (a.tipo === 'propuesta' ? TURNO.indexOf(a.datos.que) : a.tipo === 'ventas' ? 4 : 5);

async function traer() {
  estado.hora = Date.now();
  const r = await api.leerAvisos();
  if (!r.ok) {
    estado.hora = 0;
    return;
  }
  const llegaron = new Set(r.datos.avisos.map((a) => a.id));
  const antes = estado.avisos.filter((a) => a.visto && !llegaron.has(a.id));
  cambiar([...antes, ...r.datos.avisos.filter((a) => !cerrados.has(a.id)).map((a) => (vistos.has(a.id) ? { ...a, visto: true } : a))]);
}

/** Los avisos abiertos. Consultarlos no gasta búsquedas. */
export function useAvisos(): Aviso[] {
  const { articulos, sonDeEjemplo } = useArticulos();
  const { avisos } = useSyncExternalStore(
    (o) => {
      oyentes.add(o);
      return () => oyentes.delete(o);
    },
    () => estado,
    () => estado,
  );
  const ultimo = articulos.reduce((u, a) => (a.actualizadoEn > u ? a.actualizadoEn : u), '');
  useEffect(() => {
    if (sonDeEjemplo) return;
    const alDia = () => {
      if (ultimo === deQue && Date.now() - estado.hora < VIGENCIA) return;
      deQue = ultimo;
      void traer();
    };
    alDia();
    const s = AppState.addEventListener('change', (a) => {
      if (a === 'active') alDia();
    });
    return () => s.remove();
  }, [sonDeEjemplo, ultimo]);

  const porVender = new Set(articulos.filter(sinVender).map((a) => a.id));
  return avisos.filter((a) => a.tipo === 'propuesta' || a.tipo === 'ventas' || porVender.has(a.operacion_id ?? 0)).sort((a, b) => turnoDe(a) - turnoDe(b));
}

/** Ya se enteró: no se vuelve a avisar de lo mismo. Si no hay señal, se queda para la próxima. */
export function marcarVisto(id: number) {
  if (vistos.has(id)) return;
  vistos.add(id);
  cambiar(estado.avisos.map((a) => (a.id === id ? { ...a, visto: true } : a)));
  void api.contestarAviso(id, 'visto').then((r) => {
    if (!r.ok) vistos.delete(id);
  });
}

/** Lo que decide Pablo de una propuesta de Muse o de una lista que mandó. null si quedó, o por qué no. */
export async function contestar(id: number, respuesta: 'si' | 'no' | 'visto', cambios?: CambiosOperacion): Promise<string | null> {
  const r = await api.contestarAviso(id, respuesta, cambios);
  if (!r.ok && r.status !== 404) return r.error;
  cerrados.add(id);
  if (r.ok && r.datos.operacion) ponerOperacion(r.datos.operacion);
  cambiar(estado.avisos.filter((a) => a.id !== id));
  return null;
}

const dias = (n: number) => `${n} ${n === 1 ? 'día' : 'días'}`;

/** En palabras: lo mismo en el inventario y en la notificación. */
export function enPalabras(a: AvisoApi): { titulo: string; detalle: string } {
  const nombre = a.nombre ?? 'Un artículo';
  if (a.tipo === 'dias') return { titulo: nombre, detalle: `Lleva ${dias(a.dias)} publicado` };
  if (a.tipo === 'precio') {
    const { antes, ahora } = a.datos;
    return { titulo: nombre, detalle: `Su precio medio ${ahora > antes ? 'subió' : 'bajó'} de ${pesos(antes)} a ${pesos(ahora)}` };
  }
  if (a.tipo === 'ventas') {
    const n = a.datos.cuantas;
    return { titulo: `Muse mandó ${n} ${n === 1 ? 'venta' : 'ventas'}`, detalle: 'Revísalas antes de guardarlas' };
  }
  const { que, cambios } = a.datos;
  return {
    titulo: nombre,
    detalle: {
      vendido: `Muse vio que se vendió${cambios.precio_venta ? ` en ${pesos(cambios.precio_venta)}` : ''}. ¿Es cierto?`,
      apartado: 'Muse vio que lo apartaron. ¿Es cierto?',
      modelo: `Muse cree que es ${cambios.producto?.nombre ?? 'otro modelo'}`,
      precio: `En su anuncio dice ${pesos(cambios.precio_publicado ?? 0)}`,
    }[que],
  };
}

export const rutaDe = (a: AvisoApi) => (a.tipo === 'ventas' ? (`/importar?aviso=${a.id}` as const) : (`/articulo/${a.operacion_id}` as const));
