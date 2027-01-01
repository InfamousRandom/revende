/**
 * Lo que ya buscaste, con sus precios y su foto. Se queda en el celular: se abre al instante y sin señal, siempre diciendo de
 * cuándo es. De eBay solo se guarda el precio medio, no los anuncios (lo pide su licencia).
 */
import { Directory, File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import type { Entrada, Resultado } from './busqueda';
import { guardarCopia, leerCopia } from './copia';
import { precioDeReventa } from './decision';
import { mismaMarca, opcionEnEtiqueta } from './etiqueta';
import { normal } from './formato';

export type Reciente = { id: string; fecha: string; resultado: Resultado };

const ARCHIVO = 'recientes.json';
const MAXIMO = 60;
// En la vista previa web solo vive en memoria.
const PERSISTE = Platform.OS !== 'web';
const carpeta = () => new Directory(Paths.document, 'recientes');

let lista: Reciente[] = [];
const oyentes = new Set<() => void>();

function cambiar(nueva: Reciente[]) {
  lista = nueva;
  oyentes.forEach((o) => o());
  void guardarCopia(ARCHIVO, () => lista);
}

const cargado = leerCopia<Reciente[]>(ARCHIVO).then((guardada) => {
  if (!guardada) return;
  const nuevas = new Set(lista.map((r) => r.id));
  lista = [...lista, ...guardada.filter((r) => !nuevas.has(r.id))];
  oyentes.forEach((o) => o());
});

export function useRecientes(): Reciente[] {
  return useSyncExternalStore(
    (o) => {
      oyentes.add(o);
      return () => oyentes.delete(o);
    },
    () => lista,
    () => lista,
  );
}

export const idDeReciente = (nombre: string) => normal(nombre);
export const leerReciente = (id: string) => lista.find((r) => r.id === id);

/** El precio que se enseña en la lista, y de dónde sale: lo tuyo, usados en Google, usados en eBay o nuevos. */
export function precioDeReciente(r: Resultado): { precio: number; fuente: string } | null {
  const reventa = precioDeReventa(r);
  if (reventa) return { precio: reventa.precio, fuente: r.tusVentas ? 'tus ventas' : r.capturas.length ? 'lo que viste' : 'usado, Google' };
  if (r.ebay?.rango) return { precio: r.ebay.rango.mediana, fuente: 'usado, eBay' };
  return r.nuevos?.rango ? { precio: Math.round(r.nuevos.rango.mediana), fuente: 'nuevo, Google' } : null;
}

/** Lo mismo que se busca ahora, si ya se había buscado por su nombre o su código. Con una foto no se sabe qué es hasta verla. */
export function yaBuscado(entrada: Entrada): Reciente | undefined {
  if (entrada.tipo === 'texto') return leerReciente(idDeReciente(entrada.consulta));
  return entrada.tipo === 'codigo' ? lista.find((r) => r.resultado.codigo === entrada.codigo) : undefined;
}

/**
 * Sin señal: lo ya buscado que corresponde a lo que el celular leyó en la foto. El código es exacto. La etiqueta debe decir la marca
 * y el modelo de uno solo de los guardados, y aun así Pablo confirma: la de un cargador también dice para qué modelo es.
 */
export function guardadoSegunLectura(codigos: string[], etiqueta: string[]): { reciente: Reciente; por: 'codigo' | 'etiqueta' } | undefined {
  const exacto = lista.find((r) => r.resultado.codigo && codigos.includes(r.resultado.codigo));
  if (exacto) return { reciente: exacto, por: 'codigo' };
  const suyos = lista.filter(({ resultado: r }) => r.verificado && mismaMarca(r.marca ?? r.nombre.split(' ')[0], null, etiqueta));
  const nombre = opcionEnEtiqueta(etiqueta, suyos.map((r) => r.resultado.nombre));
  const reciente = nombre ? suyos.find((r) => r.resultado.nombre === nombre) : undefined;
  return reciente && { reciente, por: 'etiqueta' };
}

function borrarFoto(uri: string | null) {
  if (!PERSISTE || !uri?.includes('/recientes/')) return;
  try {
    new File(uri).delete();
  } catch {}
}

// La foto de la cámara es temporal y el sistema la puede borrar: se copia.
async function copiarFoto(uri: string | null): Promise<string | null> {
  if (!PERSISTE || !uri || uri.includes('/recientes/')) return uri;
  try {
    const dir = carpeta();
    dir.create({ intermediates: true, idempotent: true });
    const destino = new File(dir, `${Date.now()}-${Math.random().toString(36).slice(2, 6)}.jpg`);
    await new File(uri).copy(destino);
    return destino.uri;
  } catch {
    return null;
  }
}

/** Guarda lo que se acaba de buscar; si ya estaba, se queda con los precios nuevos. */
export async function guardarReciente(r: Resultado): Promise<void> {
  await cargado;
  const id = idDeReciente(r.nombre);
  if (!id || r.sinPrecios) return;
  const antes = leerReciente(id);
  const foto = (await copiarFoto(r.foto)) ?? antes?.resultado.foto ?? null;
  const resultado: Resultado = {
    ...r,
    foto,
    codigo: r.codigo ?? antes?.resultado.codigo ?? null,
    ebay: r.ebay && { ...r.ebay, ofertas: [] },
    avisos: [],
    otrosObjetos: [],
    lens: [],
  };
  const quedan = lista.filter((x) => x.id !== id);
  for (const viejo of quedan.slice(MAXIMO - 1)) borrarFoto(viejo.resultado.foto);
  if (antes && antes.resultado.foto !== foto) borrarFoto(antes.resultado.foto);
  cambiar([{ id, fecha: new Date().toISOString(), resultado }, ...quedan.slice(0, MAXIMO - 1)]);
}

/** Pablo ya dijo que sí es ese. */
export function confirmarReciente(nombre: string) {
  const id = idDeReciente(nombre);
  const r = leerReciente(id);
  if (r && !r.resultado.verificado) cambiar(lista.map((x) => (x.id === id ? { ...x, resultado: { ...x.resultado, verificado: 'confirmado' } } : x)));
}

export function quitarReciente(id: string) {
  borrarFoto(leerReciente(id)?.resultado.foto ?? null);
  cambiar(lista.filter((r) => r.id !== id));
}
