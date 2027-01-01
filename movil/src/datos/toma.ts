/**
 * Lo que se ve en la cámara en vivo: qué es cada objeto, si está verificado y su precio medio. Se busca una cosa a la vez:
 * aparatos, cartas Pokémon (el precio sale de la guía del celular) o tarjetas deportivas (de eBay).
 * Cada foto es una sola consulta a la IA; el código y la etiqueta se leen en el celular. Aquí nunca se usa
 * Google (SerpApi): el precio medio sale de eBay, que no gasta búsquedas.
 * Vive en memoria mientras la app está abierta.
 */
import type { ImageRef } from 'expo-image-manipulator';
import { useSyncExternalStore } from 'react';

import { aLaEscena, type Marca, type Referencia } from '@/vivo/motor';
import { contiene, enEseLugar, sinRepetir, unir, type Lugar } from '@/vivo/unir';

import { SIN_ESTADO, type EstadoArticulo } from './ajustes';
import * as api from './api';
import { conCorreccion, opcionesDe, reconocerUnaVez, recordarModelo, verificarConEtiqueta, type Resultado } from './busqueda';
import { abrirFoto, borrarFoto, codigoEnFoto, copiar, leerEtiqueta, recortar } from './escaneo';
import { mismaMarca, modelosEnEtiqueta, traeContrasena } from './etiqueta';
import { normal } from './formato';
import { nombreDeTarjeta } from './deportivas';
import { cartasExactas, cartaSinSenal, guiaLista, numeroDeCerca } from './guia-pokemon';
import type { CartaPokemon } from './pokemon';
import {
  cartaViva,
  deportivaViva,
  faltaDe,
  juntarLados,
  llaveDePrecio,
  mejorCarta,
  mismaCarta,
  mismaDeportiva,
  seCompletan,
  type CartaViva,
  valorDeCarta,
  valorDeDeportiva,
  type DeportivaViva,
  type TipoVivo,
  type Valor,
} from './tarjetas-vivo';
import type { VerificadoPor } from './tipos';
import { mismoModelo } from './ventas';

/** Un objeto de la toma. Su lugar está en los pixeles de la escena; `ancho` 0 = sin recuadro. */
export type Objeto = Lugar & {
  id: number;
  tipo: TipoVivo;
  carta: CartaViva | null;
  deportiva: DeportivaViva | null;
  nombre: string;
  /** Nombre completo del catálogo, si se leyó su código o su etiqueta. */
  nombreLargo: string | null;
  marca: string | null;
  familia: boolean;
  sinModelo: boolean;
  opciones: Resultado['opciones'];
  /** null = aproximado: solo por cómo se ve. */
  verificado: VerificadoPor | null;
  codigo: string | null;
  /** Como lo llamó la IA, para recordar la corrección. */
  segunIa: string | null;
  /** Recorte de la foto: miniatura, y foto del artículo si se compra. */
  imagen: string | null;
  precio: 'sin-modelo' | 'buscando' | 'sin-respuesta' | 'listo';
  ebay: api.EbayApi | null;
  /** Cómo está el de Pablo (lo elige en el detalle). */
  estado: EstadoArticulo;
  /** Ya se registró su compra desde aquí. */
  comprado: boolean;
  /** Lo quitaron o lo cambiaron por otra cosa. */
  seFue: boolean;
};

type Toma = {
  /** Qué se está buscando. Lo de los otros tipos se conserva, pero no se ve. */
  tipo: TipoVivo;
  objetos: Objeto[];
  /** La toma que se está viendo: el número de su primera foto, o 0 si aún no hay. */
  escena: number;
  /** Fotos que hoy se han mandado a la IA gratuita; null = todavía no se sabe. */
  fotosHoy: number | null;
};

export type Salida = {
  que: 'bien' | 'sin-aparatos' | 'contrasena' | 'sin-senal' | 'cuota' | 'falla';
  mensaje: string | null;
  /** Cuánto tardó (ms) en revisar la foto en el celular y en contestar la IA. */
  tardo?: { etiqueta: number; ia: number };
};

const MAX_REFERENCIAS = 6; // las mismas que recuerda el motor
const MAX_OBJETOS = 40;

let toma: Toma = { tipo: 'aparatos', objetos: [], escena: 0, fotosHoy: null };
let referencias: Referencia[] = [];
let ultimoId = 0;
let ultimaFoto = 0;
const oyentes = new Set<() => void>();

function cambiar(cambios: Partial<Toma>) {
  toma = { ...toma, ...cambios };
  oyentes.forEach((o) => o());
}

export function useToma(): Toma {
  return useSyncExternalStore(
    (o) => {
      oyentes.add(o);
      return () => oyentes.delete(o);
    },
    () => toma,
    () => toma,
  );
}

const leer = (id: number) => toma.objetos.find((o) => o.id === id);

export function cambiarObjeto(id: number, cambios: Partial<Objeto>) {
  cambiar({ objetos: toma.objetos.map((o) => (o.id === id ? { ...o, ...cambios } : o)) });
}

/** ¿Está en la toma que se ve ahora? Los demás quedan en la lista, pero no cuentan para el total. */
export const enLaToma = (o: Objeto, escena: number) => !o.seFue && o.escena === escena;

export const tipoActual = () => toma.tipo;

/** Cuánto vale, según lo que sea; null si no hay datos. */
export function valorDe(o: Objeto): Valor | null {
  if (o.carta) return valorDeCarta(o.carta);
  if (o.deportiva) return valorDeDeportiva(o.deportiva, o.verificado !== null);
  const r = o.ebay?.rango;
  return r ? { medio: r.mediana, min: r.min, max: r.max, nota: `${o.ebay!.cuentan} anuncios`, dudoso: false } : null;
}

/** Con qué nombre se guarda en el inventario: de una tarjeta, todo lo que la distingue de otra. */
export function nombreCompleto(o: Objeto): string {
  if (o.deportiva) return nombreDeTarjeta(o.deportiva.tarjeta);
  const c = o.carta?.elegida;
  return c ? [c.nombre, c.numero, c.expansion ? `(${c.expansion})` : null, c.precios.length > 1 ? o.carta!.variante : null].filter(Boolean).join(' ') : o.nombre;
}

export const numeroDeFoto = () => ++ultimaFoto;
export const referenciasGuardadas = () => referencias;

/** Lo que el motor tiene que seguir. Van primero los de la toma actual, por si no caben todos. */
export function marcasDe({ objetos, escena }: Pick<Toma, 'objetos' | 'escena'>): Marca[] {
  return objetos
    .filter((o) => !o.seFue && o.ancho > 0)
    .sort((a, b) => Number(b.escena === escena) - Number(a.escena === escena))
    .map(({ id, foto, escena, x, y, ancho, alto }) => ({ id, foto, escena, x, y, ancho, alto }));
}

/** La cámara volvió a una toma de antes: sus objetos vuelven a contar. */
export function verEscena(escena: number) {
  if (escena !== toma.escena && toma.objetos.some((o) => o.escena === escena && !o.seFue)) cambiar({ escena });
}

export function quitarObjeto(id: number) {
  cambiar({ objetos: toma.objetos.filter((o) => o.id !== id) });
}

export function vaciarToma() {
  referencias = [];
  cambiar({ objetos: toma.objetos.filter((o) => o.tipo !== toma.tipo), escena: 0 });
}

/** Buscar otra cosa con la misma cámara. Regresa las fotos que la cámara debe olvidar: lo que se ve hay que mirarlo otra vez. */
export function cambiarTipo(tipo: TipoVivo): number[] {
  if (tipo === toma.tipo) return [];
  const fotos = referencias.map((r) => r.foto);
  referencias = [];
  cambiar({ tipo, escena: 0 });
  // Los precios de Pokémon salen de la guía: que ya esté cuando se lea la primera carta.
  if (tipo === 'pokemon') void guiaLista();
  return fotos;
}

export async function leerFotosDeHoy() {
  const r = await api.leerEstado();
  if (r.ok && r.datos.ia) cambiar({ fotosHoy: r.datos.ia.fotosHoy + r.datos.ia.respaldoHoy });
}

// ---------- Precio medio: 3 a la vez, para no saturar el servidor

const porBuscar: number[] = [];
let buscadores = 0;

function buscarPrecio(id: number) {
  cambiarObjeto(id, { precio: 'buscando', ebay: null });
  if (!porBuscar.includes(id)) porBuscar.push(id);
  if (buscadores < 3) void atenderPrecios();
}

async function atenderPrecios() {
  buscadores++;
  for (let id = porBuscar.shift(); id !== undefined; id = porBuscar.shift()) {
    const o = leer(id);
    if (!o) continue;
    if (o.deportiva) {
      const pedido = llaveDePrecio(o.deportiva.tarjeta);
      const p = await api.preciosDeportiva(o.deportiva.tarjeta);
      const ahora = leer(id)?.deportiva;
      // Si mientras tanto cambió la tarjeta, ese precio ya no es el suyo.
      if (!ahora || llaveDePrecio(ahora.tarjeta) !== pedido) continue;
      cambiarObjeto(id, p.ok ? { precio: 'listo', deportiva: { ...ahora, precios: p.datos } } : { precio: 'sin-respuesta' });
      continue;
    }
    const r = await api.buscarEbay(o.nombre, o.codigo);
    // Si mientras tanto se corrigió el modelo, este precio ya no es el suyo.
    if (leer(id)?.nombre !== o.nombre) continue;
    cambiarObjeto(id, r.ok ? { precio: 'listo', ebay: r.datos } : { precio: 'sin-respuesta' });
  }
  buscadores--;
}

export async function reintentarPrecio(id: number) {
  const carta = leer(id)?.carta;
  if (!carta) return buscarPrecio(id);
  cambiarObjeto(id, { precio: 'buscando' });
  const hayGuia = await guiaLista();
  if (leer(id)?.carta === carta) cambiarObjeto(id, deCarta(leerCarta(carta.nombre, carta.numero), hayGuia));
}

// ---------- Saber qué es

/** Cambia el modelo de un objeto y vuelve a buscar su precio si hace falta. */
function ponerModelo(id: number, cambios: Pick<Objeto, 'nombre' | 'verificado'> & Partial<Objeto>) {
  const antes = leer(id);
  if (!antes) return;
  cambiarObjeto(id, { familia: false, sinModelo: false, ...cambios });
  const mismoPrecio = antes.nombre === cambios.nombre && antes.precio !== 'sin-modelo' && !cambios.codigo;
  if (!mismoPrecio) buscarPrecio(id);
}

const marcaSiCoincide = (marca: string | null, nombre: string) => (marca && nombre.toLowerCase().includes(marca.toLowerCase()) ? marca : null);

// ---------- Cartas Pokémon

const leerCarta = (nombre: string, numero: string) => {
  const { hallada, cambio } = cartasExactas(nombre, numero);
  return cartaViva({ nombre, numero }, hallada, cambio);
};

const deCarta = (carta: CartaViva, hayGuia = true): Pick<Objeto, 'carta' | 'nombre' | 'precio'> => ({
  carta,
  nombre: carta.elegida ? `${carta.elegida.nombre} ${carta.elegida.numero}` : `${carta.nombre} ${carta.numero}`.trim(),
  precio: carta.elegida ? 'listo' : hayGuia ? 'sin-modelo' : 'sin-respuesta',
});

const comoSeLeyo = (c: { nombre: string; numero: string }) => `${c.nombre} ${c.numero}`.trim();
/** Pablo ya la corrigió, y la IA vuelve a leer lo mismo que leyó mal. */
const yaCorregida = (o: Objeto, leido: string) => o.verificado !== null && o.segunIa === leido;

/** Pone una carta en la toma; si ya estaba en ese lugar solo se actualiza. */
function ponerCarta(carta: CartaViva, lugar: Lugar, pareja: number | null, hayGuia: boolean): number {
  const antes = pareja === null ? undefined : leer(pareja);
  if (antes?.carta && (yaCorregida(antes, comoSeLeyo(carta)) || mismaCarta(antes.carta, carta))) {
    const mejor = antes.verificado ? antes.carta : mejorCarta(antes.carta, carta);
    cambiarObjeto(antes.id, { ...lugar, ...(mejor === antes.carta ? {} : deCarta(mejor, hayGuia)) });
    return antes.id;
  }
  if (antes) cambiarObjeto(antes.id, { seFue: true });
  return agregar({ ...deCarta(carta, hayGuia), ...lugar, verificado: null, segunIa: comoSeLeyo(carta) });
}

/** Pablo dice cuál es la carta. */
export function elegirCarta(id: number, elegida: CartaPokemon) {
  const carta = leer(id)?.carta;
  if (!carta) return;
  const variante = elegida.precios.some((p) => p.variante === carta.variante) ? carta.variante : null;
  cambiarObjeto(id, {
    ...deCarta({ ...carta, nombre: elegida.nombre.replace(/ ?[([].*$/, ''), numero: elegida.numero, elegida, variante, cambio: cartasExactas('', '').cambio }),
    verificado: 'confirmado',
  });
}

/** Pablo escribió el nombre y el número. false si en la guía no hay ninguna así. */
export function corregirCarta(id: number, nombre: string, numero: string): boolean {
  const carta = leerCarta(nombre, numero);
  if (!carta.opciones.length) return false;
  cambiarObjeto(id, { ...deCarta(carta), verificado: carta.elegida ? 'confirmado' : null });
  return true;
}

export function elegirVariante(id: number, variante: string | null) {
  const carta = leer(id)?.carta;
  if (carta) cambiarObjeto(id, { carta: { ...carta, variante } });
}

// ---------- Tarjetas deportivas

const nombreDeportiva = ({ tarjeta: t }: DeportivaViva) => [t.jugador, t.anio, t.coleccion, t.numero ? `#${t.numero}` : ''].filter(Boolean).join(' ');

function actualizarDeportiva(id: number, deportiva: DeportivaViva, cambios: Partial<Objeto> = {}) {
  const falta = faltaDe(deportiva);
  cambiarObjeto(id, { ...cambios, deportiva, nombre: nombreDeportiva(deportiva) });
  if (falta) cambiarObjeto(id, { precio: 'sin-modelo' });
  else if (deportiva.precios) cambiarObjeto(id, { precio: 'listo' });
  else buscarPrecio(id);
}

/** Pone una tarjeta en la toma. Si es el otro lado de una que ya estaba, se juntan aunque la hayan movido. */
function ponerDeportiva(vista: DeportivaViva, lugar: Lugar, pareja: number | null, enUso: Set<number>, seFueron: number[]): number {
  let antes = pareja === null ? undefined : leer(pareja);
  if (antes?.deportiva && !yaCorregida(antes, nombreDeportiva(vista)) && !mismaDeportiva(antes.deportiva, vista)) {
    cambiarObjeto(antes.id, { seFue: true });
    antes = undefined;
  }
  if (!antes) {
    const posibles = toma.objetos.filter((o) => o.deportiva && !enUso.has(o.id) && (!o.seFue || seFueron.includes(o.id)) && seCompletan(o.deportiva, vista));
    if (posibles.length === 1) antes = posibles[0];
  }
  if (!antes?.deportiva) {
    const id = agregar({ nombre: '', deportiva: vista, ...lugar, verificado: null, precio: 'sin-modelo', segunIa: nombreDeportiva(vista) });
    actualizarDeportiva(id, vista);
    return id;
  }
  // Lo que Pablo ya confirmó no se cambia.
  const junta = antes.verificado ? { ...antes.deportiva, frente: antes.deportiva.frente || vista.frente } : juntarLados(antes.deportiva, vista);
  const seguia = antes.precio === 'buscando' && llaveDePrecio(junta.tarjeta) === llaveDePrecio(antes.deportiva.tarjeta);
  if (seguia) cambiarObjeto(antes.id, { ...lugar, seFue: false, deportiva: junta, nombre: nombreDeportiva(junta) });
  else actualizarDeportiva(antes.id, junta, { ...lugar, seFue: false });
  return antes.id;
}

/** Pablo eligió la versión o la calificación, confirmó la tarjeta o corrigió sus datos en la otra pantalla. */
export function corregirDeportiva(id: number, tarjeta: api.TarjetaDeportiva, verificada: boolean, precios?: api.PreciosDeportiva) {
  const antes = leer(id)?.deportiva;
  if (!antes) return;
  const misma = llaveDePrecio(antes.tarjeta) === llaveDePrecio(tarjeta);
  // Ya dijo cuánto sacó, o que está suelta.
  const enFunda = antes.enFunda && Boolean(tarjeta.nota);
  actualizarDeportiva(id, { ...antes, tarjeta, enFunda, precios: precios ?? (misma ? antes.precios : null) }, { verificado: verificada ? 'confirmado' : null });
}

/** Pablo dice cuál es. Si corrige a la IA, se recuerda para la próxima. */
export function elegirModelo(id: number, nombre: string) {
  const o = leer(id);
  if (!o) return;
  const igual = nombre.toLowerCase() === o.nombre.toLowerCase();
  recordarModelo(o, nombre);
  ponerModelo(id, {
    nombre: igual ? o.nombre : nombre,
    marca: igual ? o.marca : marcaSiCoincide(o.marca, nombre),
    verificado: 'confirmado',
    ...(igual ? {} : { codigo: null, nombreLargo: null }),
  });
}

type Exacto = Pick<Objeto, 'nombre' | 'nombreLargo' | 'marca' | 'codigo' | 'verificado' | 'opciones'>;

async function delCodigo(codigo: string): Promise<api.Respuesta<Exacto>> {
  const r = await api.buscarCodigo(codigo);
  if (!r.ok) return r;
  const nombre = r.datos.busqueda || r.datos.nombre;
  const nombreLargo = r.datos.nombre.toLowerCase() === nombre.toLowerCase() ? null : r.datos.nombre;
  return { ok: true, datos: { nombre, nombreLargo, marca: r.datos.marca, codigo, verificado: 'codigo', opciones: [] } };
}

async function deLaEtiqueta(o: Pick<Objeto, 'nombre' | 'marca' | 'familia' | 'sinModelo'> & { opciones: string[] }, lineas: string[]): Promise<Exacto | null> {
  const v = await verificarConEtiqueta(o, lineas);
  return v && { nombre: v.nombre, nombreLargo: v.nombreLargo, marca: v.marca, codigo: null, verificado: 'etiqueta', opciones: [] };
}
const soloNombres = (o: Objeto) => ({ ...o, opciones: o.opciones.map((x) => x.nombre) });

function agregar(datos: Pick<Objeto, 'nombre' | 'verificado' | 'precio'> & Partial<Objeto>): number {
  const id = ++ultimoId;
  const nuevo: Objeto = {
    id,
    tipo: toma.tipo,
    carta: null,
    deportiva: null,
    foto: 0,
    escena: toma.escena,
    x: 0,
    y: 0,
    ancho: 0,
    alto: 0,
    nombreLargo: null,
    marca: null,
    familia: false,
    sinModelo: false,
    opciones: [],
    codigo: null,
    segunIa: null,
    imagen: null,
    ebay: null,
    estado: SIN_ESTADO,
    comprado: false,
    seFue: false,
    ...datos,
  };
  // Los más viejos salen de la lista: es lo que se ve ahora, no un historial.
  cambiar({ objetos: [...toma.objetos, nuevo].slice(-MAX_OBJETOS) });
  return id;
}

/** ¿Lo que se ve podría ser este modelo exacto? "JBL Flip" sí puede ser "JBL Flip 6"; "Router Netgear", un "Netgear R7000". */
function podriaSer(o: Objeto, exacto: Exacto) {
  if ([o.nombre, ...o.opciones.map((x) => x.nombre)].some((n) => mismoModelo(n, exacto.nombre))) return true;
  if (o.sinModelo) return mismaMarca(exacto.marca, o.marca, []);
  const suyas = normal(exacto.nombre).split(' ');
  return o.familia && normal(o.nombre).split(' ').every((p) => suyas.includes(p));
}

const codigosEnCamino = new Set<string>();

/** Código de barras visto por la cámara (sin foto ni IA). `lugar` = dónde está, si ya se sigue una toma. */
export async function codigoEnVivo(codigo: string, lugar: Lugar | null, para: number | null = null): Promise<Salida> {
  const nada: Salida = { que: 'bien', mensaje: null };
  if (codigosEnCamino.has(codigo)) return nada;
  if (para === null && toma.objetos.some((o) => o.codigo === codigo && enLaToma(o, toma.escena))) return nada;
  codigosEnCamino.add(codigo);
  const leido = await delCodigo(codigo);
  // Un código que no está en los catálogos no se vuelve a preguntar en un rato; sin señal, sí.
  setTimeout(() => codigosEnCamino.delete(codigo), !leido.ok && leido.status !== 0 ? 60_000 : 3_000);
  if (!leido.ok) {
    if (leido.status === 0) return { que: 'sin-senal', mensaje: 'Sin señal: no se pudo buscar el código.' };
    return { que: 'falla', mensaje: leido.status === 404 ? `El código ${codigo} no está en los catálogos.` : leido.error };
  }
  let suyo = para !== null ? leer(para) : lugar && enEseLugar(toma.objetos.filter((o) => !o.seFue), lugar);
  if (!suyo && para === null) {
    // Para leer el código hay que acercarse y se deja de ver la toma: si solo uno puede ser ese modelo, es él.
    const posibles = toma.objetos.filter((o) => enLaToma(o, toma.escena) && !o.verificado && podriaSer(o, leido.datos));
    if (posibles.length === 1) suyo = posibles[0];
  }
  if (suyo) ponerModelo(suyo.id, leido.datos);
  else buscarPrecio(agregar({ ...leido.datos, ...(lugar ?? {}), precio: 'buscando' }));
  return { que: 'bien', mensaje: `Código leído: ${leido.datos.nombre}` };
}

// Mientras más se sabe del modelo, mejor: exacto, familia, solo qué es.
const detalle = (o: Pick<Objeto, 'familia' | 'sinModelo'>) => (o.sinModelo ? 0 : o.familia ? 1 : 2);

let advertido = false;
/**
 * Por qué no se manda la foto a la IA; null si se puede. Si el lector falló no se sabe si trae una contraseña: se advierte una
 * vez, antes de mandar la primera, y de ahí en adelante ya se manda.
 */
function porContrasena(lineas: string[] | null, siSeLee: string): Salida | null {
  if (traeContrasena(lineas)) return { que: 'contrasena', mensaje: siSeLee };
  if (lineas || advertido) return null;
  advertido = true;
  return { que: 'contrasena', mensaje: 'Tu celular no puede revisar si se ve una contraseña, como la del WiFi. Si hay una, tápala, y toma otra vez la foto.' };
}

/**
 * Abre la foto y le saca la copia que ve la IA. Siempre es bastante más chica que la foto donde se buscó una contraseña:
 * si ahí no se alcanzó a leer, en la copia menos.
 */
async function prepararParaIa(uri: string) {
  const foto = await abrirFoto(uri);
  return { foto, paraIa: await copiar(foto, Math.min(1024, Math.round(foto.width / 1.4))) };
}

/** Lo que se vio en la foto. `nombre` es con lo que se reconoce que es lo mismo de antes. */
type Visto = { recuadro: api.ObjetoReconocido['recuadro']; nombre: string } & (
  | { tipo: 'aparatos'; aparato: ReturnType<typeof conCorreccion> }
  | { tipo: 'pokemon'; carta: CartaViva }
  | { tipo: 'deportivas'; deportiva: DeportivaViva }
);
type Mirada = api.Respuesta<{ vistos: Visto[]; uso: api.ReconocimientoApi['uso']; hayGuia: boolean }>;

/** Le pregunta a la IA por lo que se está buscando: una sola consulta por foto. */
async function mirar(tipo: TipoVivo, uri: string, paraIa: string): Promise<Mirada> {
  if (tipo === 'pokemon') {
    const [r, hayGuia] = await Promise.all([api.leerCartasEnVivo(paraIa), guiaLista()]);
    if (!r.ok) return r;
    const vistos = r.datos.cartas.map(({ nombre, numero, total, recuadro }): Visto => {
      return { tipo, recuadro, nombre, carta: leerCarta(nombre, numero && total ? `${numero}/${total}` : numero) };
    });
    return { ok: true, datos: { vistos, uso: r.datos.uso, hayGuia } };
  }
  if (tipo === 'deportivas') {
    const r = await api.leerDeportivasEnVivo(paraIa);
    if (!r.ok) return r;
    const vistos = r.datos.tarjetas.map((t): Visto => ({ tipo, recuadro: t.recuadro, nombre: normal(t.jugador), deportiva: deportivaViva(t) }));
    return { ok: true, datos: { vistos, uso: r.datos.uso, hayGuia: true } };
  }
  const r = await reconocerUnaVez([uri], [paraIa], true);
  if (!r.ok) return r;
  const vistos = r.datos.objetos.map((o): Visto => {
    const aparato = conCorreccion(o);
    return { tipo, recuadro: o.recuadro, nombre: aparato.nombre, aparato };
  });
  return { ok: true, datos: { vistos, uso: r.datos.uso, hayGuia: true } };
}

const conQueSeReconoce = (o: Objeto) => ({ ...o, nombre: o.carta?.nombre ?? (o.deportiva ? normal(o.deportiva.tarjeta.jugador) : o.nombre) });
const NO_SE_VEN: Record<TipoVivo, string> = {
  aparatos: 'No se ven aparatos en la foto.',
  pokemon: 'No se ven cartas Pokémon en la foto.',
  deportivas: 'No se ven tarjetas deportivas en la foto.',
};

/** Sin señal, o sin IA por hoy: la carta que el celular alcanzó a leer solo. No se sabe dónde está, así que va sin recuadro. */
async function sinIa(lineas: string[]): Promise<Salida | null> {
  const leida = (await guiaLista()) ? cartaSinSenal(lineas) : null;
  if (!leida) return null;
  const carta = leerCarta(leida.nombre, leida.numero);
  if (!toma.objetos.some((o) => o.carta && enLaToma(o, toma.escena) && mismaCarta(o.carta, carta))) agregar({ ...deCarta(carta), verificado: null });
  return { que: 'bien', mensaje: 'La leyó tu celular, sin internet.' };
}

/**
 * Identifica todo lo que se ve en una foto con una sola consulta y lo junta con lo que ya había en la toma.
 * Sin `ref` (la cámara no pudo leer los cuadros) no hay recuadros y cada foto es una toma aparte.
 */
export async function identificarFoto(uri: string, numero: number, ref: Referencia | null): Promise<Salida> {
  const { tipo } = toma;
  const inicio = Date.now();
  // Lo que se puede, a la vez; pero nada sale del celular hasta saber si se ve una contraseña.
  const [lineas, { foto, paraIa }] = await Promise.all([leerEtiqueta(uri), prepararParaIa(uri)]);
  const noSeManda = porContrasena(lineas, 'Se alcanza a leer una contraseña, como la del WiFi, y esa foto no se manda. Tápala o mueve la cámara.');
  if (noSeManda) {
    foto.release();
    borrarFoto(paraIa);
    return noSeManda;
  }
  const mandada = Date.now();
  const respuesta = mirar(tipo, uri, paraIa);
  // La copia para los recortes se guarda mientras la IA contesta.
  const copia = copiar(foto).catch(() => null);
  const r = await respuesta;
  const tardo = { etiqueta: mandada - inicio, ia: Date.now() - mandada };
  borrarFoto(paraIa);
  const terminar = (s: Salida): Salida => {
    void copia.then((grande) => {
      foto.release();
      if (grande) borrarFoto(grande);
    });
    return { ...s, tardo };
  };
  // Mientras contestaba, Pablo pidió buscar otra cosa: esta foto ya no es de lo que se ve.
  if (toma.tipo !== tipo) return terminar({ que: 'bien', mensaje: null });
  if (!r.ok) {
    const porElCelular = tipo === 'pokemon' ? await sinIa(lineas ?? []) : null;
    if (porElCelular) return terminar(porElCelular);
    if (r.status === 0) return terminar({ que: 'sin-senal', mensaje: 'Sin señal: la foto no se pudo identificar.' });
    return terminar({ que: r.status === 429 ? 'cuota' : 'falla', mensaje: r.error });
  }
  const { uso } = r.datos;
  if (uso) cambiar({ fotosHoy: uso.gemini + uso['gemini-dos'] + uso.respaldo });
  const fotosDeAntes = referencias;
  if (ref) referencias = [...referencias.filter((x) => x.foto !== numero), ref].slice(-MAX_REFERENCIAS);
  const escena = ref?.escena ?? numero;
  if (!r.datos.vistos.length) return terminar({ que: 'sin-aparatos', mensaje: NO_SE_VEN[tipo] });

  const vistos = sinRepetir(
    r.datos.vistos.map((visto) => {
      const [arriba, izquierda, abajo, derecha] = (visto.recuadro ?? [0, 0, 0, 0]).map((v) => v / 1000);
      const lugar = visto.recuadro && ref ? aLaEscena(ref.base, izquierda, arriba, derecha, abajo) : { x: 0, y: 0, ancho: 0, alto: 0 };
      return { ...lugar, foto: numero, escena, nombre: visto.nombre, visto };
    }),
  );

  // Los códigos leídos antes de la primera foto pasan a esta toma.
  if (!toma.escena) cambiar({ objetos: toma.objetos.map((o) => (o.escena || o.tipo !== tipo ? o : { ...o, escena })) });
  const { parejas, seFueron } = unir(toma.objetos.filter((o) => !o.seFue && o.tipo === tipo).map(conQueSeReconoce), vistos, ref?.ausentes ?? []);
  cambiar({ escena, objetos: toma.objetos.map((o) => (seFueron.includes(o.id) ? { ...o, seFue: true } : o)) });

  const porRevisar: { id: number; recuadro: api.ObjetoReconocido['recuadro']; frente?: boolean }[] = [];
  const enUso = new Set(parejas.filter((id) => id !== null));
  vistos.forEach(({ visto: loVisto, nombre: _, ...lugar }, i) => {
    const id = parejas[i];
    const { recuadro } = loVisto;
    if (loVisto.tipo !== 'aparatos') {
      const suyo =
        loVisto.tipo === 'pokemon' ? ponerCarta(loVisto.carta, lugar, id, r.datos.hayGuia) : ponerDeportiva(loVisto.deportiva, lugar, id, enUso, seFueron);
      enUso.add(suyo);
      porRevisar.push({ id: suyo, recuadro, frente: loVisto.tipo === 'pokemon' || loVisto.deportiva.frente });
      return;
    }
    const visto = loVisto.aparato;
    const conocido = id === null ? undefined : leer(id);
    const datos = {
      nombre: visto.nombre,
      marca: visto.marca,
      familia: visto.familia,
      sinModelo: visto.sinModelo,
      opciones: opcionesDe(visto, visto.numeros[0]),
      segunIa: visto.segunIa,
    };
    const precio = visto.familia || visto.sinModelo ? 'sin-modelo' : 'buscando';
    if (!conocido) {
      const nuevo = agregar({ ...datos, ...lugar, verificado: null, precio });
      if (precio === 'buscando') buscarPrecio(nuevo);
      porRevisar.push({ id: nuevo, recuadro });
      return;
    }
    // Es el mismo de antes: se actualiza su lugar. Lo que dijo la IA solo cambia si ahora sabe más
    // (o igual, pero viéndolo más de cerca); lo verificado no se toca.
    const deCerca = ref !== null && lugar.ancho > 0 && acercamiento(ref) > 1.25 * acercamiento(fotosDeAntes.find((x) => x.foto === conocido.foto) ?? ref);
    const mejora = !conocido.verificado && (detalle(datos) > detalle(conocido) || (deCerca && detalle(datos) === detalle(conocido) && datos.nombre !== conocido.nombre));
    cambiarObjeto(conocido.id, { ...lugar, ...(mejora ? { ...datos, precio } : {}) });
    if (mejora && precio === 'buscando') buscarPrecio(conocido.id);
    if (!conocido.imagen || deCerca || !conocido.verificado) porRevisar.push({ id: conocido.id, recuadro });
  });

  void copia.then(async (grande) => {
    if (grande) await (tipo === 'aparatos' ? revisarDeCerca(foto, grande, lineas ?? [], porRevisar, vistos.length) : recortarTarjetas(foto, grande, porRevisar)).catch(() => {});
    foto.release();
    if (grande && !toma.objetos.some((o) => o.imagen === grande)) borrarFoto(grande);
  });
  return { que: 'bien', mensaje: null, tardo };
}

// Cuánto más de cerca se ve esta foto que la primera de su toma.
const acercamiento = (ref: Referencia) => Math.hypot(ref.base.a, ref.base.b);

/** Después de mostrar los nombres: el recorte de cada uno, y si su código o etiqueta dice cuál es. */
async function revisarDeCerca(
  foto: ImageRef,
  grande: string,
  lineas: string[],
  objetos: { id: number; recuadro: api.ObjetoReconocido['recuadro'] }[],
  cuantos: number,
) {
  // Primero se busca en la foto completa: si ahí no hay código ni número de modelo, no hace falta revisar uno por uno.
  const codigoEntera = await codigoEnFoto(grande);
  const hayNumero = modelosEnEtiqueta(lineas).length > 0;
  const recortes: { id: number; codigo: string; area: number }[] = [];
  for (const { id, recuadro } of objetos) {
    const imagen = recuadro ? await recortar(foto, recuadro) : cuantos === 1 ? grande : null;
    if (!imagen) continue;
    cambiarObjeto(id, { imagen });
    const o = leer(id);
    if (!o || o.verificado) continue;
    if (codigoEntera) {
      const codigo = cuantos === 1 ? codigoEntera : await codigoEnFoto(imagen);
      if (codigo) recortes.push({ id, codigo, area: o.ancho * o.alto });
    }
    if (!hayNumero) continue;
    const v = await deLaEtiqueta(soloNombres(o), cuantos === 1 ? lineas : ((await leerEtiqueta(imagen)) ?? []));
    if (v && !leer(id)?.verificado) ponerModelo(id, v);
  }
  // Si dos recortes se enciman, el código es del más chico.
  const deQuien = new Map<string, { id: number; area: number }>();
  for (const c of recortes) if (c.area < (deQuien.get(c.codigo)?.area ?? Infinity)) deQuien.set(c.codigo, c);
  for (const [codigo, { id }] of deQuien) {
    if (toma.objetos.some((o) => o.id !== id && o.codigo === codigo && o.ancho > 0 && enLaToma(o, toma.escena))) continue;
    const leido = await delCodigo(codigo);
    if (!leido.ok) continue;
    ponerModelo(id, leido.datos);
    // El mismo código leído antes de la foto era este objeto.
    for (const o of toma.objetos) if (o.id !== id && o.codigo === codigo && !o.ancho) quitarObjeto(o.id);
  }
}

/** El recorte de cada tarjeta. De la carta que la IA no pudo decir cuál es, el celular lee el número de cerca. */
async function recortarTarjetas(foto: ImageRef, grande: string, tarjetas: { id: number; recuadro: api.ObjetoReconocido['recuadro']; frente?: boolean }[]) {
  for (const { id, recuadro, frente } of tarjetas) {
    const antes = leer(id);
    // La foto que se queda es la del frente.
    if (!antes || (antes.imagen && (antes.carta?.elegida || !frente))) continue;
    const imagen = recuadro ? await recortar(foto, recuadro) : tarjetas.length === 1 ? grande : null;
    if (!imagen) continue;
    const { carta, verificado } = leer(id) ?? {};
    cambiarObjeto(id, { imagen });
    if (!carta || carta.elegida || verificado) continue;
    const numero = numeroDeCerca(carta.nombre, (await leerEtiqueta(imagen)) ?? []);
    if (!numero || leer(id)?.carta !== carta) continue;
    const mejor = mejorCarta(carta, leerCarta(carta.nombre, numero));
    if (mejor !== carta) cambiarObjeto(id, deCarta(mejor));
  }
}

/** Foto de la etiqueta de un objeto que ya está en la lista. Primero lo que se lee en el celular; si no basta, la IA. */
export async function leerEtiquetaDe(id: number, uri: string): Promise<Salida> {
  const o = leer(id);
  if (!o) return { que: 'falla', mensaje: 'Ese objeto ya no está en la lista.' };
  const foto = await abrirFoto(uri);
  const [grande, chica] = await Promise.all([copiar(foto), copiar(foto, 1024)]);
  foto.release();
  try {
    return await conSuEtiqueta(o, uri, grande, chica);
  } finally {
    borrarFoto(grande);
    borrarFoto(chica);
  }
}

async function conSuEtiqueta(o: Objeto, uri: string, grande: string, chica: string): Promise<Salida> {
  const usar = (exacto: Exacto): Salida => {
    ponerModelo(o.id, exacto);
    return { que: 'bien', mensaje: `${exacto.verificado === 'codigo' ? 'Código leído' : 'Etiqueta leída'}: ${exacto.nombre}` };
  };
  const codigo = await codigoEnFoto(grande);
  const porCodigo = codigo ? await delCodigo(codigo) : null;
  if (porCodigo?.ok) return usar(porCodigo.datos);

  const leidas = await leerEtiqueta(grande);
  const lineas = leidas ?? [];
  const directo = await deLaEtiqueta(soloNombres(o), lineas);
  if (directo) return usar(directo);
  const noSeManda = porContrasena(leidas, 'En la etiqueta se alcanza a leer una contraseña y esa foto no se manda. Tápala y toma otra.');
  if (noSeManda) return noSeManda;
  const suFoto = o.imagen ? await reducida(o.imagen) : null;
  const r = await reconocerUnaVez(suFoto ? [o.imagen!, uri] : [uri], suFoto ? [suFoto, chica] : [chica], true);
  if (suFoto) borrarFoto(suFoto);
  if (!r.ok) {
    if (r.status === 0) return { que: 'sin-senal', mensaje: 'Sin señal: la etiqueta no se pudo leer.' };
    return { que: r.status === 429 ? 'cuota' : 'falla', mensaje: r.error };
  }
  const { uso } = r.datos;
  if (uso) cambiar({ fotosHoy: uso.gemini + uso['gemini-dos'] + uso.respaldo });
  if (!r.datos.objetos.length) return { que: 'falla', mensaje: 'No se alcanza a leer el modelo. Acércate más a la etiqueta.' };
  const visto = conCorreccion(r.datos.objetos[0]);
  const exacto = await deLaEtiqueta(visto, lineas);
  if (exacto) return usar(exacto);
  // Todavía no es seguro: queda aproximado, con lo leído como primera opción.
  const sabeMas = detalle(visto) >= detalle(o);
  cambiarObjeto(o.id, {
    ...(sabeMas ? { nombre: visto.nombre, marca: visto.marca, familia: visto.familia, sinModelo: visto.sinModelo, segunIa: visto.segunIa } : {}),
    opciones: opcionesDe(visto, modelosEnEtiqueta(lineas)[0] ?? visto.numeros[0]),
  });
  if (sabeMas && !visto.familia && !visto.sinModelo && visto.nombre !== o.nombre) buscarPrecio(o.id);
  return { que: 'bien', mensaje: 'La etiqueta no lo confirma del todo: revisa cuál es.' };
}

async function reducida(uri: string) {
  const foto = await abrirFoto(uri);
  const copia = await copiar(foto, 1024);
  foto.release();
  return copia;
}

/** ¿Un punto de la pantalla (de 0 a 1) cae en alguno de estos recuadros? Regresa el id del más chico. */
export function tocado(posiciones: { ids: number[]; datos: number[] }, x: number, y: number, margenX: number, margenY: number): number | null {
  let mejor: number | null = null;
  let area = Infinity;
  posiciones.ids.forEach((id, i) => {
    const [bx, by, w, h, seVe] = posiciones.datos.slice(i * 5, i * 5 + 5);
    if (!seVe) return;
    const caja = { foto: 0, escena: 0, x: bx + w / 2, y: by + h / 2, ancho: w + 2 * margenX, alto: h + 2 * margenY };
    if (contiene(caja, { foto: 0, escena: 0, x, y, ancho: 0, alto: 0 }) && w * h < area) {
      mejor = id;
      area = w * h;
    }
  });
  return mejor;
}
