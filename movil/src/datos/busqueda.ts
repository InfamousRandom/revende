/**
 * Flujo de búsqueda de Revende 2.0. Foto, código o texto terminan en el mismo resultado.
 * Orden para gastar lo menos posible de SerpApi:
 *  - Foto: se lee el código y la etiqueta en el teléfono (verificado). Si no alcanza, la IA gratuita
 *    dice qué parece ser (aproximado). Google Lens (1 búsqueda) solo si la IA no pudo.
 *  - Código de barras: Mercado Libre o UPCitemdb (gratis).
 *  - Luego: catálogo (gratis), Google Shopping (1 búsqueda, con memoria de 24 h) y tus ventas (gratis).
 */
import { useEffect, useState } from 'react';

import * as api from './api';
import { RESULTADO_EJEMPLO } from './ejemplo';
import { codigoEnFoto, leerEtiqueta, reducirFoto } from './escaneo';
import { mismaMarca, modelosEnEtiqueta, opcionEnEtiqueta, traeContrasena } from './etiqueta';
import { normal } from './formato';
import { guardadoSegunLectura, guardarReciente, idDeReciente, yaBuscado } from './recientes';
import { operacionesGuardadas } from './sincronia';
import type { VerificadoPor } from './tipos';
import { resumenDeVentas } from './ventas';

export type Entrada =
  /** `visto`: lo que ya se sabe porque lo reconoció la cámara en vivo. */
  | { tipo: 'texto'; consulta: string; visto?: Pick<Resultado, 'marca' | 'codigo' | 'verificado' | 'segunIa' | 'familia' | 'sinModelo' | 'opciones' | 'foto'> }
  | { tipo: 'codigo'; codigo: string }
  /** `extra`: más fotos del mismo artículo (etiqueta, código, otro ángulo). */
  | { tipo: 'foto'; uri: string; extra?: string[]; /** Cuál aparato, si en la foto se ven varios (0 = el principal). */ objeto?: number };

type Rango = { min: number; mediana: number; max: number };

export type Resultado = {
  /** Con este nombre se buscan los precios y se guarda el artículo. */
  nombre: string;
  /** Nombre completo del catálogo cuando se supo por código o etiqueta; null si es el mismo. */
  nombreLargo: string | null;
  marca: string | null;
  /** Código de barras leído. */
  codigo: string | null;
  /** Categoría según Mercado Libre, para sugerirla al registrar. */
  categoria: string | null;
  lanzamiento: number | null;
  /** De dónde salió el nombre. */
  origen: 'texto' | 'codigo' | 'etiqueta' | 'ia' | 'lens' | 'ejemplo';
  /** Cómo se confirmó el modelo; null = aproximado (solo por apariencia). */
  verificado: VerificadoPor | null;
  /** Como lo llamó la IA, para recordar la corrección; null si el nombre no salió de ella. */
  segunIa: string | null;
  /** El nombre es de una familia y falta elegir la versión. */
  familia: boolean;
  /** Solo se sabe qué es, no el modelo. */
  sinModelo: boolean;
  /** Falta elegir el modelo: no se buscaron precios porque serían de otros aparatos. */
  sinPrecios: boolean;
  /** Modelos entre los que puede elegir Pablo si es aproximado. */
  opciones: { nombre: string; nota: string | null }[];
  /** Los demás aparatos que se ven en la foto; `objeto` sirve para buscar ese. */
  otrosObjetos: { nombre: string; objeto: number }[];
  /** Otros nombres que se pueden probar si el sugerido no es. */
  alternativas: string[];
  nuevos: { rango: Rango | null; ofertas: api.OfertaApi[] } | null;
  usados: { rango: Rango | null; ofertas: api.OfertaApi[] } | null;
  mercadoLibre: api.CatalogoApi['precios'];
  lens: api.IdentificacionApi['precios'];
  tusVentas: { rango: Rango & { n: number }; diasMediana: number | null } | null;
  /** Producto de tu catálogo con ese nombre (si ya existe). */
  producto: { id: number; nombre: string } | null;
  /** Precios de usado que viste publicados (Marketplace, etc.), de los últimos 12 meses. */
  capturas: api.CapturaApi[];
  /** Lo que piden en Marketplace, según Muse. Va aparte: no cuenta para la calculadora. */
  marketplace?: api.MarketplaceApi | null;
  /** Precios de búsquedas anteriores, para ver si sube o baja. */
  historial: api.PrecioVisto[];
  /** Precio medio de usados: no cuenta para la calculadora. null si no se pudo consultar. */
  ebay: api.EbayApi | null;
  /** Foto reducida (para guardarla en el artículo si se compra). */
  foto: string | null;
  avisos: string[];
  /** Fuentes que todavía no contestan. */
  faltan: FuentePrecio[];
};

/** `tuyo`: tus ventas, los precios que anotaste y los de Muse. `catalogo`: Mercado Libre. */
export type FuentePrecio = 'google' | 'ebay' | 'catalogo' | 'tuyo';
const TODAS: FuentePrecio[] = ['google', 'ebay', 'catalogo', 'tuyo'];

export const PASOS: Record<Entrada['tipo'], string[]> = {
  foto: ['Revisando la foto', 'Leyendo la etiqueta', 'Identificando el artículo', 'Buscando precios'],
  codigo: ['Buscando el código', 'Buscando precios'],
  texto: ['Buscando precios'],
};

/** Lo mínimo para un resultado guardado antes de que existiera la verificación. */
export function completarResultado(r: Resultado): Resultado {
  const porFoto = r.origen === 'lens';
  return {
    ...r,
    nombreLargo: r.nombreLargo ?? null,
    codigo: r.codigo ?? null,
    // Los guardados antes no traían cuántos cuentan ni cuándo se consultó. Los anuncios de eBay solo se muestran si tienen menos de 6 horas.
    ebay: r.ebay
      ? {
          ...r.ebay,
          cuentan: r.ebay.cuentan ?? r.ebay.ofertas.filter((o) => !o.aviso).length,
          fecha: r.ebay.fecha ?? '',
          ofertas: r.ebay.fecha && Date.now() - Date.parse(r.ebay.fecha) < 6 * 60 * 60 * 1000 ? r.ebay.ofertas : [],
        }
      : null,
    verificado: r.verificado !== undefined ? r.verificado : porFoto ? null : r.origen === 'codigo' || r.origen === 'etiqueta' ? r.origen : 'confirmado',
    segunIa: r.segunIa !== undefined ? r.segunIa : r.origen === 'ia' ? r.nombre : null,
    familia: r.familia ?? false,
    sinModelo: r.sinModelo ?? false,
    sinPrecios: r.sinPrecios ?? false,
    opciones: r.opciones ?? (porFoto ? r.alternativas.map((nombre) => ({ nombre, nota: null })) : []),
    otrosObjetos: r.otrosObjetos ?? [],
    faltan: [],
  };
}

/** No hubo conexión con el servidor: la búsqueda se puede guardar para hacerla al volver la señal. */
export class SinConexion extends Error {
  /** `guardado`: lo ya buscado que dice ser, según el código o la etiqueta de la foto (`foto`, la de ahora). */
  constructor(
    readonly guardado?: ReturnType<typeof guardadoSegunLectura>,
    readonly foto: string | null = null,
  ) {
    super('No hay señal. Puedes guardar la búsqueda y se hará sola cuando vuelva el internet.');
  }
}

// Una respuesta fallida sin conexión (status 0) se vuelve SinConexion; cualquier otra, un error normal.
function exigir<T>(r: api.Respuesta<T>): T {
  if (r.ok) return r.datos;
  throw r.status === 0 ? new SinConexion() : new Error(r.error);
}

type Estado = {
  paso: number;
  /** Lo que ya se sabe; `faltan` dice qué se sigue consultando. */
  resultado: Resultado | null;
  /** De cuándo son los precios, si todavía son los de la última vez que se buscó. */
  deAntes: string | null;
  error: string | null;
  sinConexion: boolean;
};

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Lo que llena cada fuente. Tus ventas no están: salen del celular y siempre son las de ahora. */
const CAMPOS: Record<FuentePrecio, (keyof Resultado)[]> = {
  google: ['nuevos', 'usados', 'historial'],
  ebay: ['ebay'],
  catalogo: ['mercadoLibre', 'categoria', 'lanzamiento', 'alternativas'],
  tuyo: ['capturas', 'producto', 'marketplace'],
};

/** Mientras una fuente no contesta, se ve lo que dijo la última vez. */
function conLoDeAntes(r: Resultado, antes: Resultado): Resultado {
  const suyos = r.faltan.flatMap((f) => CAMPOS[f]).map((campo) => [campo, antes[campo]]);
  return { ...r, foto: r.foto ?? antes.foto, ...(Object.fromEntries(suyos) as Partial<Resultado>) };
}

const sinSenal = (r: Resultado): Resultado => ({ ...r, tusVentas: resumenDeVentas(operacionesGuardadas(), r.nombre) ?? r.tusVentas, faltan: [] });

/** La foto es la de ahora, y lo que solo dice la etiqueta se pregunta. */
const segunLectura = (por: 'codigo' | 'etiqueta', foto: string | null): Partial<Resultado> => ({
  origen: por,
  verificado: por === 'codigo' ? 'codigo' : null,
  segunIa: null,
  opciones: [],
  foto,
});

export function useBusqueda(entrada: Entrada, deEjemplo: boolean): Estado {
  // Si ya se había buscado, sus precios se ven desde el primer momento mientras llegan los de hoy.
  const [antes] = useState(() => (deEjemplo ? undefined : yaBuscado(entrada)));
  const [estado, setEstado] = useState<Estado>({
    paso: 0,
    resultado: antes ? { ...antes.resultado, faltan: TODAS } : null,
    deAntes: antes?.fecha ?? null,
    error: null,
    sinConexion: false,
  });

  useEffect(() => {
    let vigente = true;
    const avanzar = (paso: number) => vigente && setEstado((e) => ({ ...e, paso }));
    const mostrar = (r: Resultado) => {
      if (!vigente) return;
      const sirve = antes && idDeReciente(r.nombre) === antes.id ? antes : undefined;
      const resultado = sirve ? conLoDeAntes(r, sirve.resultado) : r;
      setEstado((e) => ({ ...e, resultado, deAntes: sirve && r.faltan.length ? sirve.fecha : null, error: null }));
    };

    (deEjemplo ? buscarEjemplo(entrada, avanzar) : buscar(entrada, avanzar, mostrar)).then(mostrar).catch((e: unknown) => {
      if (!vigente) return;
      const corte = e instanceof SinConexion ? e : null;
      // Sin señal se queda a la vista lo de la última vez.
      const leido = corte?.guardado;
      const ultimo = corte ? (leido?.reciente ?? antes) : undefined;
      setEstado((x) => ({
        ...x,
        resultado: ultimo ? { ...sinSenal(ultimo.resultado), ...(leido ? segunLectura(leido.por, corte?.foto ?? null) : {}) } : null,
        deAntes: ultimo?.fecha ?? null,
        error: e instanceof Error ? e.message : 'Algo falló. Intenta de nuevo.',
        sinConexion: Boolean(corte),
      }));
    });
    return () => {
      vigente = false;
    };
    // La búsqueda se repite solo si cambia lo que se busca.
  }, [entrada.tipo, 'consulta' in entrada ? entrada.consulta : 'codigo' in entrada ? entrada.codigo : entrada.uri, deEjemplo]); // eslint-disable-line react-hooks/exhaustive-deps

  return estado;
}

// Respuestas de la IA de esta sesión, por fotos originales. Al elegir otro aparato de la misma foto se
// usa la misma respuesta: no gasta otra consulta ni cambia la lista. Con una foto más se pregunta de nuevo.
const reconocidas = new Map<string, Awaited<ReturnType<typeof api.reconocerFotos>>>();

/** `nueva` = se acaba de tomar (cámara en vivo): el servidor no pierde tiempo buscando si ya la había visto. */
export async function reconocerUnaVez(originales: string[], reducidas: string[], nueva = false) {
  const original = originales.join('|');
  const antes = reconocidas.get(original);
  if (antes) return antes;
  const r = await api.reconocerFotos(reducidas, nueva);
  if (r.ok) {
    if (reconocidas.size >= 20) reconocidas.delete(reconocidas.keys().next().value!);
    reconocidas.set(original, r);
  }
  return r;
}

/** Lo que vio la IA, con las correcciones de Pablo ya aplicadas. */
export type Visto = api.ObjetoReconocido & { segunIa: string };

/**
 * Si Pablo ya corrigió ese mismo nombre, se usa lo que él dijo y lo de la IA queda como opción; sigue siendo aproximado.
 * No con una familia o sin modelo (ahí le toca elegir) ni si la IA leyó el número en la etiqueta.
 */
export function conCorreccion(visto: api.ObjetoReconocido): Visto {
  const seSabe = !visto.familia && !visto.sinModelo && !visto.numeros.length;
  return { ...visto, segunIa: visto.nombre, nombre: (seSabe && visto.corregidos[0]) || visto.nombre };
}

/** Recuerda qué era en realidad, y también si la corrección de antes volvió a servir o esta vez la IA tenía razón. */
export function recordarModelo({ nombre, segunIa }: { nombre: string; segunIa: string | null }, elegido: string) {
  const dijo = segunIa?.toLowerCase();
  if (dijo && (elegido.toLowerCase() !== dijo || nombre.toLowerCase() !== dijo)) void api.guardarCorreccion(segunIa!, elegido);
}

// Primero lo leído en la etiqueta y lo ya corregido antes; luego lo que propone la IA.
export function opcionesDe(visto: Visto, leido: string | null | undefined): Resultado['opciones'] {
  const lista = [
    ...(leido ? [{ nombre: visto.marca ? `${visto.marca} ${leido}` : leido, nota: 'Número leído en la etiqueta' }] : []),
    ...visto.corregidos.map((nombre) => ({ nombre, nota: 'Lo corregiste así antes' })),
    { nombre: visto.segunIa, nota: 'Lo que reconoció la IA' },
    ...visto.opciones.map((nombre) => ({ nombre, nota: null })),
  ];
  const vistos = new Set([visto.nombre.toLowerCase()]);
  return lista.filter((o) => !vistos.has(o.nombre.toLowerCase()) && vistos.add(o.nombre.toLowerCase()));
}

/**
 * ¿La etiqueta dice cuál es? Sí, si trae el número de una de las opciones de la IA, o si el catálogo tiene
 * ese modelo completo y de la misma marca. null si no alcanza para estar seguros.
 */
export async function verificarConEtiqueta(
  visto: Pick<api.ObjetoReconocido, 'nombre' | 'marca' | 'familia' | 'sinModelo' | 'opciones'> | undefined,
  texto: string[],
): Promise<{ nombre: string; nombreLargo: string | null; marca: string | null; catalogo: api.CatalogoApi | null } | null> {
  const marca = visto?.marca ?? null;
  const enEtiqueta = visto ? opcionEnEtiqueta(texto, [...(visto.familia || visto.sinModelo ? [] : [visto.nombre]), ...visto.opciones]) : null;
  if (enEtiqueta) return { nombre: enEtiqueta, nombreLargo: null, marca, catalogo: null };
  for (const modelo of modelosEnEtiqueta(texto)) {
    const c = await api.buscarCatalogo(marca ? `${marca} ${modelo}` : modelo);
    const p = c.ok ? c.datos.productos[0] : undefined;
    if (c.ok && p?.completo && mismaMarca(p.marca, marca, texto)) {
      // Se llama como dice la etiqueta; el nombre del catálogo es largo y a veces trae otro modelo o no trae el número.
      return { nombre: `${marca ?? p.marca ?? ''} ${modelo}`.trim(), nombreLargo: p.nombre, marca: marca ?? p.marca, catalogo: c.datos };
    }
  }
  return null;
}

// Los códigos que hoy no se encontraron: la cámara los sigue viendo, y volver a buscarlos daría lo mismo.
const sinEncontrar = new Set<string>();
export const codigoDesconocido = (codigo: string) => sinEncontrar.has(codigo);

/** La misma búsqueda sin pantalla (para el lote). */
export async function buscar(
  entrada: Entrada,
  avanzar: (paso: number) => void = () => {},
  /** Recibe lo que ya se sabe cada vez que contesta una fuente. */
  parcial: (r: Resultado) => void = () => {},
): Promise<Resultado> {
  let nombre = '';
  let nombreLargo: string | null = null;
  let codigo: string | null = null;
  let origen: Resultado['origen'] = 'texto';
  let lens: Resultado['lens'] = [];
  let foto: string | null = null;
  let catalogo: api.CatalogoApi | null = null;
  const avisos: string[] = [];
  let verificado: Resultado['verificado'] = 'confirmado';
  let segunIa: string | null = null;
  let familia = false;
  let sinModelo = false;
  let marca: string | null = null;
  let opciones: Resultado['opciones'] = [];
  let otrosObjetos: Resultado['otrosObjetos'] = [];

  // Con el nombre completo del catálogo casi no salen precios: se usa el corto y el completo queda como detalle.
  const usarCodigo = (leido: string, visto: { nombre: string; marca: string | null; busqueda?: string }) => {
    codigo = leido;
    nombre = visto.busqueda || visto.nombre;
    nombreLargo = visto.nombre.toLowerCase() === nombre.toLowerCase() ? null : visto.nombre;
    marca = visto.marca;
    origen = verificado = 'codigo';
  };

  if (entrada.tipo === 'texto') {
    nombre = entrada.consulta;
    if (entrada.visto) ({ marca, codigo, verificado, segunIa, familia, sinModelo, opciones, foto } = entrada.visto);
  } else if (entrada.tipo === 'codigo') {
    const c = await api.buscarCodigo(entrada.codigo);
    if (!c.ok && c.status !== 0) sinEncontrar.add(entrada.codigo);
    usarCodigo(entrada.codigo, exigir(c));
    avanzar(1);
  } else {
    // Todas las fotos del artículo (máximo 5), reducidas.
    const fotos = await Promise.all([entrada.uri, ...(entrada.extra ?? [])].slice(0, 5).map((f) => reducirFoto(f)));
    foto = fotos[0];
    avanzar(1);
    verificado = null;
    const objeto = entrada.objeto ?? 0;
    // 1) Código de barras en cualquiera de las fotos: gratis y exacto (es del aparato principal).
    const codigos: string[] = [];
    for (const f of objeto === 0 ? fotos : []) {
      const leido = await codigoEnFoto(f);
      if (!leido) continue;
      codigos.push(leido);
      const r = await api.buscarCodigo(leido);
      if (r.ok) {
        usarCodigo(leido, r.datos);
        break;
      }
    }
    if (!nombre) {
      const originales = [entrada.uri, ...(entrada.extra ?? [])].slice(0, 5);
      // La letra de las etiquetas es muy chica: se lee en una copia más grande, que no sale del teléfono.
      const lineas = await Promise.all(originales.map(async (f) => leerEtiqueta(await reducirFoto(f, 2048))));
      const texto = objeto === 0 ? lineas.flatMap((l) => l ?? []) : [];
      const modelos = modelosEnEtiqueta(texto);
      avanzar(2);
      // 2) La IA ve todas las fotos juntas. Una con una contraseña a la vista no se manda a ningún servicio.
      //    Si se eligió otro aparato de la primera foto, las demás no son de él.
      const seguras = fotos.map((uri, i) => ({ uri, original: originales[i], i })).filter(({ i }) => !traeContrasena(lineas[i]) && (objeto === 0 || i === 0));
      const rIa = seguras.length ? await reconocerUnaVez(seguras.map((f) => f.original), seguras.map((f) => f.uri)) : null;
      if (rIa && !rIa.ok && rIa.status === 0) throw new SinConexion(guardadoSegunLectura(codigos, texto), foto);
      const objetos = rIa?.ok ? rIa.datos.objetos.map(conCorreccion) : [];
      const visto = objetos[objeto] ?? objetos[0];
      marca = visto?.marca ?? null;
      // 3) Lo que diga la etiqueta manda.
      const enEtiqueta = await verificarConEtiqueta(visto, texto);
      if (enEtiqueta) {
        ({ nombre, nombreLargo, marca, catalogo } = enEtiqueta);
        origen = verificado = 'etiqueta';
      }
      if (visto) {
        if (!nombre) {
          nombre = visto.nombre;
          segunIa = visto.segunIa;
          origen = 'ia';
          familia = visto.familia;
          sinModelo = visto.sinModelo;
        }
        opciones = opcionesDe(visto, verificado ? null : (modelos[0] ?? visto.numeros[0]));
        otrosObjetos = objetos.map((o, i) => ({ nombre: o.nombre, objeto: i })).filter((o) => o.objeto !== objetos.indexOf(visto));
        if (rIa?.ok && rIa.datos.proveedor === 'respaldo' && !verificado) avisos.push('Gemini no estuvo disponible y se usó la IA de respaldo, que se equivoca más. Revisa bien el modelo.');
      } else if (!nombre) {
        // 4) La IA no pudo: Google Lens.
        if (!seguras.length) throw new Error('En la foto se alcanza a leer una contraseña, como la del WiFi. No la mandamos. Toma otra foto sin esa etiqueta.');
        const identificado = exigir(await api.identificarFoto(seguras[0].uri));
        nombre = identificado.sugerido;
        opciones = identificado.candidatos.map((c) => ({ nombre: c, nota: null }));
        lens = identificado.precios;
        origen = 'lens';
      }
      if (lineas.some(traeContrasena)) avisos.push('En una foto se alcanza a leer una contraseña, como la del WiFi. Tápala antes de publicarla.');
      else if (lineas.includes(null)) avisos.push('Tu celular no pudo revisar si en la foto se ve una contraseña, como la del WiFi. Si hay una, tápala antes de tomar otra.');
    }
    avanzar(3);
  }

  const base: Resultado = {
    nombre, nombreLargo, marca, codigo, categoria: null, lanzamiento: null, origen, verificado, segunIa, familia, sinModelo, sinPrecios: false, opciones, otrosObjetos,
    alternativas: [], nuevos: null, usados: null, mercadoLibre: null, lens, tusVentas: null, producto: null, capturas: [], historial: [], ebay: null, foto, avisos, faltan: [],
  };
  // Con una familia ("Nighthawk") o sin modelo ("Mouse inalámbrico") los precios serían de otros
  // aparatos: se buscan hasta que Pablo elija cuál es. Así tampoco se gasta una búsqueda.
  if (!verificado && (familia || sinModelo)) return { ...base, sinPrecios: true };

  // Todas las fuentes a la vez; cada precio se ve en cuanto contesta la suya, sin esperar a la más lenta.
  let r: Resultado = { ...base, tusVentas: resumenDeVentas(operacionesGuardadas(), nombre), faltan: TODAS };
  let ebay: api.EbayApi | null = null;
  const poner = (fuente: FuentePrecio, cambios: Partial<Resultado>) => {
    r = { ...r, ...cambios, alternativas: alternativasDe(nombre, ebay, catalogo), faltan: r.faltan.filter((f) => f !== fuente) };
    parcial(r);
  };
  parcial(r);

  const deGoogle = async () => {
    const p = await api.buscarPrecios(nombre);
    poner(
      'google',
      p.ok
        ? { nuevos: p.datos.nuevos, usados: p.datos.usados, historial: p.datos.historial ?? [] }
        : { avisos: p.status === 0 ? r.avisos : [...r.avisos, p.error] },
    );
    return p;
  };
  const deEbay = async () => {
    const e = await api.buscarEbay(nombre, codigo);
    if (e.ok) ebay = e.datos;
    poner('ebay', { ebay });
    return e;
  };
  const delCatalogo = async () => {
    const c = catalogo ? null : await api.buscarCatalogo(nombre);
    if (c?.ok) catalogo = c.datos;
    const principal = principalDe(catalogo);
    poner('catalogo', {
      marca: principal?.marca ?? marca,
      categoria: catalogo?.categoria ?? null,
      // Si el principal no trae año, el de otra variante del mismo producto (mismo nombre completo).
      lanzamiento: principal?.lanzamiento ?? catalogo?.productos.find((p) => p.completo && p.lanzamiento)?.lanzamiento ?? null,
      mercadoLibre: principal ? (catalogo?.precios ?? null) : null,
    });
  };
  const deLoTuyo = async () => {
    const t = await api.buscarReferencias(nombre);
    const ventas = t.ok ? t.datos.resumen?.ventas : null;
    poner(
      'tuyo',
      t.ok
        ? {
            tusVentas: r.tusVentas ?? (ventas ? { rango: ventas, diasMediana: t.datos.resumen?.dias_mediana ?? null } : null),
            producto: t.datos.producto,
            capturas: t.datos.capturas ?? [],
            marketplace: t.datos.marketplace ?? null,
          }
        : {},
    );
    return t;
  };

  const [rGoogle, rEbay, rTuyo] = await Promise.all([deGoogle(), deEbay(), deLoTuyo(), delCatalogo()]);
  if ([rGoogle, rEbay, rTuyo].every((x) => !x.ok && x.status === 0)) throw new SinConexion();
  // El precio nuevo de hoy se recuerda con tu producto, para guardarlo cuando lo vendas.
  const precioNuevo = rGoogle.ok ? rGoogle.datos.nuevos.rango?.mediana : undefined;
  if (precioNuevo && r.producto) void api.buscarReferencias(nombre, Math.round(precioNuevo));
  void guardarReciente(r);
  return r;
}

const principalDe = (catalogo: api.CatalogoApi | null) => catalogo?.productos.find((p) => p.completo) ?? null;

/** Otros nombres que podrían ser el suyo. */
function alternativasDe(nombre: string, ebay: api.EbayApi | null, catalogo: api.CatalogoApi | null): string[] {
  // "Echo Dot" también se vende como "Echo Dot 3ª generación", con otro precio.
  const lista = (ebay?.versiones ?? []).map((v) => v.nombre);
  // Buscando "JBL Flip 6" no sirve sugerir el "JBL Flip 3": solo los que traen los mismos números.
  const conNumero = normal(nombre).split(' ').filter((t) => /\d/.test(t));
  const mismosNumeros = (otro: string) => conNumero.every((n) => normal(otro).split(' ').includes(n));
  const principal = principalDe(catalogo);
  for (const p of catalogo?.productos ?? []) if (p !== principal && mismosNumeros(p.nombre)) lista.push(p.nombre);
  return [...new Set(lista)].filter((a) => a !== nombre).slice(0, 5);
}

// Modo de ejemplo: mismo recorrido con pausas y datos inventados.
export async function buscarEjemplo(entrada: Entrada, avanzar: (paso: number) => void = () => {}): Promise<Resultado> {
  const pasos = PASOS[entrada.tipo].length;
  for (let i = 1; i < pasos; i++) {
    await esperar(600);
    avanzar(i);
  }
  await esperar(600);
  const r = RESULTADO_EJEMPLO;
  const oferta = (o: (typeof r.ofertas)[number]): api.OfertaApi => ({ ...o, condicion: o.usado ? 'Usado' : 'Nuevo', miniatura: null });
  return {
    nombre: entrada.tipo === 'texto' ? entrada.consulta : r.nombre,
    nombreLargo: null,
    marca: r.marca,
    codigo: entrada.tipo === 'codigo' ? entrada.codigo : null,
    categoria: r.categoria,
    lanzamiento: r.lanzamiento ?? null,
    origen: 'ejemplo',
    verificado: entrada.tipo === 'foto' ? null : entrada.tipo === 'codigo' ? 'codigo' : 'confirmado',
    segunIa: null,
    familia: false,
    sinModelo: false,
    sinPrecios: false,
    opciones: entrada.tipo === 'foto' ? ['Nintendo Switch OLED', 'Nintendo Switch V2'].map((nombre) => ({ nombre, nota: null })) : [],
    otrosObjetos: [],
    alternativas: ['Nintendo Switch Lite Coral', 'Nintendo Switch OLED'],
    nuevos: { rango: r.nuevo, ofertas: r.ofertas.filter((o) => !o.usado).map(oferta) },
    usados: { rango: r.usado, ofertas: r.ofertas.filter((o) => o.usado).map(oferta) },
    mercadoLibre: null,
    lens: [],
    tusVentas: { rango: { n: 2, mediana: 3300, min: 3100, max: 3500 }, diasMediana: 9 },
    producto: null,
    capturas: [
      { id: 1, precio: 3000, fecha: '2026-10-14', fuente: 'marketplace', condicion: 'usado_bueno', url: null },
      { id: 2, precio: 3400, fecha: '2026-10-02', fuente: 'marketplace', condicion: 'como_nuevo', url: null },
    ],
    historial: [
      { fecha: '2026-10-20', nuevo: 4499, usado: 3150 },
      { fecha: '2026-09-18', nuevo: 4699, usado: 3300 },
    ],
    ebay: {
      total: 4,
      rango: { min: 2700, mediana: 2950, max: 3300 },
      cuentan: 3,
      tipoCambio: 19.9,
      fecha: new Date().toISOString(),
      fuente: 'Ejemplo',
      ofertas: [2700, 2950, 3300, 420].map((precio, i) => ({
        titulo: i < 3 ? `Nintendo Switch Lite de ejemplo ${i + 1}` : 'Funda de ejemplo para Switch Lite',
        precio,
        dolares: Math.round(precio / 19.9),
        condicion: 'Usado',
        pais: 'US',
        link: 'https://example.com/ebay',
        imagen: null,
        ...(i < 3 ? {} : { aviso: 'Parece accesorio o refacción' }),
      })),
    },
    foto: entrada.tipo === 'foto' ? entrada.uri : null,
    avisos: [],
    faltan: [],
  };
}
