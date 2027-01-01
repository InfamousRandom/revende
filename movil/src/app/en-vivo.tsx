/**
 * Cámara en vivo: varios aparatos, cartas Pokémon o tarjetas deportivas a la vez, cada uno con su recuadro, en cuánto lo
 * vendió Pablo y su precio medio.
 * No manda video: solo una foto cuando la imagen está quieta (o con el botón), y el celular sigue los objetos.
 */
import { Image } from 'expo-image';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router, useFocusEffect, useLocalSearchParams, type ErrorBoundaryProps } from 'expo-router';
import { Eraser, Flashlight, Layers, Package } from '@/components/iconos';
import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, useTapGesture } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BarraCamara, BotonCamara, ControlesCamara, Globo, SinCamara, TextoGlobo } from '@/components/camara-comun';
import { DetalleObjeto } from '@/components/detalle-objeto';
import { DetalleTarjeta } from '@/components/detalle-tarjeta';
import { Hoja } from '@/components/hoja';
import { MarcaSeguro, precioCorto, Recuadro } from '@/components/recuadros';
import { ThemedText } from '@/components/themed-text';
import { Colors, IconSize, Radius, Spacing } from '@/constants/theme';
import { useAjustes } from '@/datos/ajustes';
import { avisarDelCelular, avisarTiempos } from '@/datos/api';
import { useArticulos } from '@/datos/articulos';
import { borrarFoto, despertarLector } from '@/datos/escaneo';
import { pesos } from '@/datos/formato';
import { pedirFotos } from '@/datos/fotos';
import { agregarAlLote } from '@/datos/lote';
import { esTipoVivo, faltaDe, type TipoVivo } from '@/datos/tarjetas-vivo';
import {
  cambiarTipo,
  codigoEnVivo,
  enLaToma,
  identificarFoto,
  leerEtiquetaDe,
  leerFotosDeHoy,
  marcasDe,
  nombreCompleto,
  numeroDeFoto,
  referenciasGuardadas,
  tipoActual,
  tocado,
  useToma,
  vaciarToma,
  valorDe,
  verEscena,
  type Objeto,
  type Salida,
} from '@/datos/toma';
import { ultimaVenta } from '@/datos/ventas';
import { usePermisoCamara } from '@/hooks/use-permiso-camara';
import type { MandosCamara } from '@/vivo/camara';
import { fallo, marcar, primerIntento, seCerroSola } from '@/vivo/cierre';
import { SIN_POSICIONES, type Posiciones } from '@/vivo/lector';
import type { Aviso } from '@/vivo/motor';
import { crearVigia, cuadrosGrandes, INTENTOS, leeCuadros } from '@/vivo/vigia';

// Aparte, para que un problema al cargarla no tumbe la app.
const cargarCamara = () => import('@/components/camara-viva');
const CamaraViva = lazy(cargarCamara);

const C = Colors.dark;
const BARRA = 56;
const PANEL = 264;
/** Fotos que toma sola antes de preguntar si se sigue: que una cámara olvidada no gaste la cuota. */
const MAX_SOLAS = 15;
const MAX_VACIAS = 2;
/** Cuánto se espera para encenderla (ms): al entrar, la otra cámara ya se cerró; si es esta misma, apenas se está cerrando. */
const AL_ENTRAR = 200;
const AL_REABRIR = 450;

/** Cómo se le dice a lo que se busca. */
const COSAS: Record<TipoVivo, { apunta: string; total: string }> = {
  aparatos: { apunta: 'los aparatos', total: 'Total del lote' },
  pokemon: { apunta: 'las cartas', total: 'Total de las cartas' },
  deportivas: { apunta: 'las tarjetas', total: 'Total de las tarjetas' },
};

const TOMAR_FOTO = { texto: 'Mejor tomarle foto', onPress: () => router.replace('/capturar') };

const avisar = (falla: string | null) => avisarDelCelular('camara-en-vivo', falla);

/** Los milisegundos que van desde que se llamó. */
function cronometro() {
  const inicio = Date.now();
  return () => Date.now() - inicio;
}

/** Cuánto tardó cada parte. Se ve en la pantalla de estado: en la computadora no se puede medir la cámara de verdad. */
function decirTiempos(foto: number, { etiqueta, ia }: NonNullable<Salida['tardo']>, origen: string) {
  const s = (ms: number) => (ms / 1000).toFixed(1);
  avisarTiempos(`Última foto: ${s(foto + etiqueta + ia)} s. Tomarla ${s(foto)}, leer etiquetas ${s(etiqueta)}, IA ${s(ia)} (${origen})`);
}

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => avisar(error.message), [error]);
  return (
    <SinCamara
      titulo="La cámara en vivo no abrió"
      texto="Puedes intentar otra vez o tomarle foto."
      detalle={error.message}
      accion={{ texto: 'Reintentar', onPress: () => void retry() }}
      otra={TOMAR_FOTO}
    />
  );
}

/**
 * La cámara se enciende un momento después de entrar, cuando la otra ya se cerró, y se apaga al salir de la pantalla o
 * de la app. Qué hacer si no abre o deja de dar imagen lo decide `vivo/vigia`.
 */
function useEncendido(permitida: boolean) {
  const [enfocada, setEnfocada] = useState(false);
  const [enFrente, setEnFrente] = useState(AppState.currentState !== 'background');
  const [vigia] = useState(crearVigia);
  const [vez, setVez] = useState(() => ({ intento: primerIntento() })); // con un objeto nuevo se cierra y se vuelve a abrir
  const [encendida, setEncendida] = useState<typeof vez | null>(null);
  const [sinCuadros, setSinCuadros] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);
  const cerrada = useRef(0);
  const toca = permitida && enfocada && enFrente && falla === null;

  useFocusEffect(
    useCallback(() => {
      setEnfocada(true);
      return () => setEnfocada(false);
    }, []),
  );
  useEffect(() => {
    const oyente = AppState.addEventListener('change', (e) => setEnFrente(e === 'active'));
    return () => oyente.remove();
  }, []);
  useEffect(() => {
    const cierre = seCerroSola();
    if (cierre) avisar(cierre);
  }, []);
  useEffect(() => {
    if (!toca) return;
    const conCuadros = leeCuadros(vez.intento);
    if (conCuadros) marcar('encender', vez.intento);
    cargarCamara().catch(() => {}); // que ya esté lista cuando toque encenderla; si falla, se dice al dibujarla
    const abrir = setTimeout(
      () => {
        vigia.abrir(vez.intento, Date.now());
        setEncendida(vez);
      },
      Math.max(AL_ENTRAR, cerrada.current + AL_REABRIR - Date.now()),
    );
    const vigilar = setInterval(() => {
      const que = vigia.revisar(Date.now());
      if (que === 'seguir') return;
      avisar(vigia.porQue());
      if (que === 'sencilla') setSinCuadros(true);
      else if (que === 'rendirse') setFalla(vigia.porQue());
      else {
        fallo(vez.intento);
        setVez({ intento: vigia.siguiente() });
      }
    }, 500);
    return () => {
      clearTimeout(abrir);
      clearInterval(vigilar);
      vigia.cerrar();
      if (conCuadros) marcar(null, vez.intento);
      cerrada.current = Date.now();
      setEncendida(null);
      setSinCuadros(false);
    };
  }, [toca, vez, vigia]);

  return {
    enfocada,
    encendida: toca && encendida === vez,
    vigia,
    intento: vez.intento,
    /** La imagen se ve pero no se pueden leer los cuadros: queda el botón de foto, sin recuadros. */
    sencilla: sinCuadros || !leeCuadros(vez.intento),
    /** Se leyó un cuadro. */
    alLeer: () => {
      if (vigia.leyo(Date.now())) {
        avisar(null);
        marcar('leer', vez.intento);
      }
      setSinCuadros(false);
    },
    falla,
    reintentar: () => {
      setFalla(null);
      // Aquí Pablo pide los recuadros, aunque la vez pasada no se haya podido: nunca se empieza por el que no los pone.
      setVez({ intento: Math.min(primerIntento(), INTENTOS - 1) });
    },
  };
}

/** Si la cámara falla al dibujarse cuenta como que no abrió, y se intenta de otra forma; no se cae la pantalla. */
class SiFalla extends Component<{ onFalla: (mensaje: string) => void; children: ReactNode }, { fallo: boolean }> {
  state = { fallo: false };
  static getDerivedStateFromError = () => ({ fallo: true });
  componentDidCatch(error: Error) {
    this.props.onFalla(error.message);
  }
  render() {
    return this.state.fallo ? null : this.props.children;
  }
}

export default function EnVivo() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { permitida, boton: permitir } = usePermisoCamara();
  const { articulos, sonDeEjemplo } = useArticulos();
  const { captura_automatica } = useAjustes();
  const { tipo, objetos: todos, escena, fotosHoy } = useToma();
  const pedido = useLocalSearchParams<{ tipo?: string }>().tipo;

  const camara = useRef<MandosCamara>(null);
  const posiciones = useSharedValue<Posiciones>(SIN_POSICIONES);
  const [saliendo, setSaliendo] = useState(false);
  const { enfocada, encendida, vigia, intento, sencilla, alLeer, falla, reintentar } = useEncendido(permitida === true && !saliendo);
  const [lista, setLista] = useState<{ linterna: boolean } | null>(null);
  const [linterna, setLinterna] = useState(false);
  const [aviso, setAviso] = useState<Aviso>('mueve');
  /** La toma que reconoce la cámara, aunque ya no tenga objetos en la lista; 0 si es nueva. */
  const [vista, setVista] = useState(0);
  /** Se está tomando la foto, o ya se tomó y se está identificando. */
  const [paso, setPaso] = useState<'foto' | 'ia' | null>(null);
  const ocupada = paso !== null;
  const [pausa, setPausa] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<{ texto: string } | null>(null);
  const [detalle, setDetalle] = useState<number | null>(null);
  const [etiquetaDe, setEtiquetaDe] = useState<number | null>(null);
  const [enfoque, setEnfoque] = useState<{ x: number; y: number } | null>(null);
  const [medida, setMedida] = useState<string | null>(null);
  const [verMedida, setVerMedida] = useState(false);
  const trabajando = useRef(false);
  const seguidas = useRef({ solas: 0, vacias: 0 });

  const abierta = encendida && lista !== null;
  const automatica = captura_automatica === 1 && !pausa && etiquetaDe === null && !sonDeEjemplo && !sencilla;
  const control = useMemo(() => ({ auto: automatica, ocupada: ocupada || !abierta || detalle !== null }), [automatica, ocupada, abierta, detalle]);
  const objetos = useMemo(() => todos.filter((o) => o.tipo === tipo), [todos, tipo]);
  const marcas = useMemo(() => marcasDe({ objetos, escena }), [objetos, escena]);
  const vendi = useMemo(
    () => new Map(objetos.map((o) => [o.id, o.familia || o.sinModelo ? null : ultimaVenta(articulos, nombreCompleto(o), o.tipo !== 'aparatos')])),
    [objetos, articulos],
  );

  const ahora = objetos.filter((o) => enLaToma(o, escena));
  const antes = objetos.filter((o) => !enLaToma(o, escena)).reverse();
  const elDetalle = objetos.find((o) => o.id === detalle);
  const elDeEtiqueta = objetos.find((o) => o.id === etiquetaDe);

  useEffect(() => {
    // Las dos dejan listo lo que hará falta con la primera foto: la conexión con el servidor y el lector de etiquetas.
    void leerFotosDeHoy();
    void despertarLector();
  }, []);
  useEffect(() => {
    // La cámara todavía no se abre: no tiene fotos que olvidar.
    if (esTipoVivo(pedido)) cambiarTipo(pedido);
  }, [pedido]);
  useEffect(() => {
    if (!mensaje) return;
    const reloj = setTimeout(() => setMensaje(null), 5000);
    return () => clearTimeout(reloj);
  }, [mensaje]);
  useEffect(() => {
    if (!enfoque) return;
    const reloj = setTimeout(() => setEnfoque(null), 700);
    return () => clearTimeout(reloj);
  }, [enfoque]);
  useEffect(() => {
    if (!encendida) return;
    // Que la pantalla no se apague mientras se apunta. En algunos navegadores no se puede, y no importa.
    activateKeepAwakeAsync('en-vivo').catch(() => {});
    return () => {
      deactivateKeepAwake('en-vivo').catch(() => {});
      // Al volver a abrir hay que esperar otra vez a que se vea la imagen.
      setLista(null);
      setVista(0);
    };
  }, [encendida]);

  const decir = (texto: string | null) => setMensaje(texto ? { texto } : null);

  const tomar = async (sola: boolean) => {
    if (trabajando.current || !abierta || !camara.current) return;
    if (sonDeEjemplo) return decir('Con los datos de ejemplo no se identifican fotos.');
    trabajando.current = true;
    setPaso('foto');
    setMensaje(null);
    if (!sola) {
      seguidas.current = { solas: 0, vacias: 0 };
      setPausa(null);
    }
    const de = etiquetaDe;
    const foto = de === null ? numeroDeFoto() : 0;
    const buscado = tipoActual();
    const lleva = cronometro();
    let uri: string | null = null;
    try {
      const tomada = await camara.current.tomar(sencilla ? 0 : foto);
      uri = tomada.uri;
      const enTomarla = lleva();
      setPaso('ia');
      const r: Salida = await (de !== null ? leerEtiquetaDe(de, uri) : identificarFoto(uri, foto, tomada.referencia));

      if (de !== null) {
        decir(r.mensaje);
        if (r.que === 'bien') {
          setEtiquetaDe(null);
          setDetalle(de);
        }
        return;
      }
      if (r.tardo) decirTiempos(enTomarla, r.tardo, tomada.origen);
      if (tipoActual() !== buscado) {
        // Se pidió otra cosa mientras contestaba: lo que se ve hay que mirarlo otra vez.
        camara.current?.olvidar(foto);
        return;
      }
      if (r.que !== 'bien' && r.que !== 'sin-aparatos') camara.current?.olvidar(foto);
      if (r.que === 'bien') seguidas.current.vacias = 0;
      else if (r.que === 'sin-aparatos') seguidas.current.vacias++;
      if (sola) seguidas.current.solas++;
      const { solas, vacias } = seguidas.current;
      // Lo que no se arregla solo detiene la captura automática, para no gastar fotos de más.
      if (sola && r.que !== 'bien' && (r.que !== 'sin-aparatos' || vacias >= MAX_VACIAS)) setPausa(r.mensaje ?? 'Captura automática en pausa');
      else if (sola && solas >= MAX_SOLAS) setPausa(`Van ${solas} fotos automáticas seguidas. ¿Seguimos?`);
      else decir(r.mensaje);
    } catch {
      camara.current?.olvidar(foto);
      decir('No se pudo tomar la foto. Intenta otra vez.');
    } finally {
      if (uri) borrarFoto(uri);
      trabajando.current = false;
      setPaso(null);
    }
  };

  const alLeerCodigo = async (codigo: string, lugar: Parameters<typeof codigoEnVivo>[1]) => {
    // Las fundas de las tarjetas también traen códigos, pero no dicen cuál es.
    if (sonDeEjemplo || detalle !== null || tipo !== 'aparatos') return;
    const para = etiquetaDe;
    const r = await codigoEnVivo(codigo, lugar, para);
    if (r.mensaje) decir(r.mensaje);
    if (r.que === 'bien' && r.mensaje && para !== null) {
      setEtiquetaDe(null);
      setDetalle(para);
    }
  };

  const seguir = () => {
    seguidas.current = { solas: 0, vacias: 0 };
    setPausa(null);
  };

  const buscarOtraCosa = (nuevo: TipoVivo) => {
    cambiarTipo(nuevo).forEach((foto) => camara.current?.olvidar(foto));
    setEtiquetaDe(null);
    setDetalle(null);
    setMensaje(null);
    seguir();
  };

  const irAFoto = (elegidas?: string[]) => {
    // Las dos cámaras no pueden estar abiertas a la vez: primero se cierra esta.
    setSaliendo(true);
    setTimeout(() => router.replace({ pathname: '/capturar', params: { tipo, elegidas: elegidas && JSON.stringify(elegidas) } }), 350);
  };
  const deGaleria = async () => {
    const { uris } = await pedirFotos('galeria', tipo === 'aparatos' ? 10 : tipo === 'deportivas' ? 2 : 1);
    const [foto, ...otras] = uris;
    if (!foto) return;
    if (tipo === 'pokemon') return router.push({ pathname: '/buscar', params: { tipo, foto } });
    if (tipo === 'deportivas') return router.push({ pathname: '/deportiva', params: { foto, extra: otras[0] ?? '' } });
    // Con varias hay que decir si son del mismo artículo.
    if (otras.length) return irAFoto([foto, ...otras]);
    router.push({ pathname: '/resultado', params: { foto, desde: 'vivo' } });
  };
  /** Todo lo que se ve, como un lote: cuánto pagar por todo junto. */
  const comoLote = () => {
    for (const { nombre, marca, codigo, verificado, segunIa, familia, sinModelo, opciones, imagen } of ahora) {
      agregarAlLote({ tipo: 'texto', consulta: nombre, visto: { marca, codigo, verificado, segunIa, familia, sinModelo, opciones, foto: imagen } });
    }
    router.push('/lote');
  };

  if (permitida === null) return <View style={styles.pantalla} />;
  if (!permitida) {
    return (
      <SinCamara
        titulo="Permite usar la cámara"
        texto="La necesitamos para reconocer lo que tienes enfrente. No se graba video: solo se manda una foto a la vez para saber qué es."
        accion={permitir}
        otra={{ texto: 'Elegir de la galería', onPress: () => void deGaleria() }}
      />
    );
  }
  if (falla !== null) {
    return (
      <SinCamara
        titulo="La cámara no responde"
        texto="Cierra otras apps que la estén usando e intenta otra vez."
        detalle={falla}
        accion={{ texto: 'Reintentar', onPress: reintentar }}
        otra={TOMAR_FOTO}
      />
    );
  }

  // La imagen se ve completa, sin recortar: así cada recuadro cae justo sobre su objeto.
  const altoCamara = Math.round(Math.min((width * 4) / 3, height - insets.top - insets.bottom - BARRA - PANEL));
  const anchoCamara = Math.round((altoCamara * 3) / 4);
  // Lo que le toca a cada objeto, en promedio: con poco espacio los letreros van cortos para no encimarse.
  // Las tarjetas se acomodan pegadas unas a otras.
  const compacto = anchoCamara / Math.sqrt(ahora.length || 1) < (tipo === 'aparatos' ? 175 : 220);

  const alTocar = (x: number, y: number) => {
    if (!abierta) return;
    const id = sencilla ? null : tocado(posiciones.get(), x / anchoCamara, y / altoCamara, 14 / anchoCamara, 26 / altoCamara);
    if (id !== null && etiquetaDe === null) return setDetalle(id);
    setEnfoque({ x, y });
    camara.current?.enfocar(x / anchoCamara, y / altoCamara);
  };

  const { apunta } = COSAS[tipo];
  // Lo que falta para saber cuáles son, si a alguna le falta.
  const faltan = ahora.flatMap((o) => (o.deportiva ? (faltaDe(o.deportiva) ?? []) : o.carta && o.precio === 'sin-modelo' && !o.carta.opciones.length ? 'cerca' : []));
  const queHacer = faltan.includes('reverso')
    ? 'Voltea las tarjetas: atrás vienen el número y el año'
    : faltan.includes('calificacion')
      ? 'Enseña el frente de la funda: ahí viene la calificación'
      : faltan.length
        ? 'Acércate: no se alcanza a leer el número'
        : null;

  const ayuda = !abierta
    ? intento > 1
      ? 'Abriendo la cámara otra vez…'
      : 'Abriendo la cámara…'
    : ocupada
      ? etiquetaDe !== null
        ? 'Leyendo la etiqueta…'
        : paso === 'ia'
          ? 'Identificando… ya puedes mover el celular'
          : 'Identificando…'
      : (mensaje?.texto ??
        (elDeEtiqueta
          ? `Acércate a la etiqueta o al código de barras de ${elDeEtiqueta.nombre} y toca el botón`
          : (pausa ??
            (ahora.length
              ? queHacer
              : sencilla
                ? 'Aquí no se pueden poner los recuadros. Apunta y toca el botón'
                : vista
                  ? 'Esta toma ya se revisó. Apunta a otra cosa o toca el botón para repetirla'
                  : !automatica
                    ? `Apunta a ${apunta} y toca el botón`
                    : aviso === 'borrosa'
                      ? 'Se ve borroso: aléjate un poco o busca más luz'
                      : `Apunta a ${apunta} y mantén quieto el celular`))));

  return (
    <View style={[styles.pantalla, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <BarraCamara tipo={tipo} onTipo={buscarOtraCosa} />

      <View style={[styles.camara, { width: anchoCamara, height: altoCamara }]}>
        {encendida ? (
          <SiFalla
            onFalla={(m) => {
              vigia.cayo(m);
              setLista(null);
              setLinterna(false);
            }}>
            <Suspense fallback={null}>
              <CamaraViva
                ref={camara}
                conLector={leeCuadros(intento)}
                grandes={cuadrosGrandes(intento)}
                marcas={marcas}
                control={control}
                referencias={referenciasGuardadas()}
                linterna={linterna}
                posiciones={posiciones}
                onPaso={vigia.llego}
                onLista={(con) => {
                  vigia.imagen(con !== null, Date.now());
                  setLista(con);
                }}
                onAviso={(a) => {
                  setAviso(a);
                  if (a === 'lista') void tomar(true);
                }}
                onEscena={(escena) => {
                  setVista(escena);
                  verEscena(escena);
                }}
                onCodigo={(codigo, lugar) => void alLeerCodigo(codigo, lugar)}
                onMedida={(m) => {
                  alLeer();
                  setMedida(m);
                }}
                onTropiezo={vigia.tropezo}
                onFalla={(m) => {
                  vigia.fallo(m, Date.now());
                  setMedida(m);
                }}
              />
            </Suspense>
          </SiFalla>
        ) : null}
        <Toques onTocar={alTocar}>
          {abierta && !sencilla && etiquetaDe === null
            ? objetos
                .filter((o) => !o.seFue && o.ancho > 0)
                .map((o) => (
                  <Recuadro
                    key={o.id}
                    o={o}
                    posiciones={posiciones}
                    ancho={anchoCamara}
                    alto={altoCamara}
                    vendi={vendi.get(o.id)?.precio ?? null}
                    compacto={compacto}
                  />
                ))
            : null}
          {enfoque ? <View style={[styles.enfoque, { left: enfoque.x - 32, top: enfoque.y - 32 }]} /> : null}
        </Toques>

        {lista?.linterna ? (
          <View style={styles.linterna}>
            <BotonCamara etiqueta="Linterna" Icono={Flashlight} activo={linterna} onPress={() => setLinterna((v) => !v)} />
          </View>
        ) : null}
        <View pointerEvents="box-none" style={styles.sobreImagen}>
          {verMedida && medida ? (
            <ThemedText type="etiqueta" style={styles.medida}>
              {medida}
            </ThemedText>
          ) : null}
          {ayuda ? (
            <Globo>
              {ocupada || !abierta ? <ActivityIndicator size="small" color={C.fondo} /> : null}
              <TextoGlobo texto={ayuda} />
              {elDeEtiqueta && !ocupada ? <Accion texto="Cancelar" onPress={() => setEtiquetaDe(null)} /> : null}
              {pausa && !ocupada && !mensaje && !elDeEtiqueta ? <Accion texto="Seguir" onPress={seguir} /> : null}
              {sencilla && abierta && !pausa && !ocupada && !mensaje && !elDeEtiqueta ? <Accion texto="Reintentar" onPress={reintentar} /> : null}
            </Globo>
          ) : null}
        </View>
      </View>

      <View style={styles.panel}>
        <Total
          objetos={ahora}
          titulo={COSAS[tipo].total}
          fotosHoy={fotosHoy}
          onLote={tipo === 'aparatos' && ahora.length > 1 && !sonDeEjemplo ? comoLote : null}
          onMedida={() => setVerMedida((v) => !v)}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.lista} contentContainerStyle={styles.contenidoLista}>
          {ahora.map((o) => (
            <Ficha key={o.id} o={o} vendi={vendi.get(o.id)?.precio ?? null} onPress={() => setDetalle(o.id)} />
          ))}
          {antes.length ? (
            <ThemedText type="etiqueta" style={{ color: C.textoTenue }}>
              Antes
            </ThemedText>
          ) : null}
          {antes.map((o) => (
            <Ficha key={o.id} o={o} vendi={vendi.get(o.id)?.precio ?? null} deAntes onPress={() => setDetalle(o.id)} />
          ))}
          {objetos.length ? (
            <BotonCamara etiqueta="Vaciar la lista" Icono={Eraser} onPress={vaciarToma} />
          ) : (
            <ThemedText type="chico" style={{ color: C.textoSecundario }}>
              Aquí aparece cada {tipo === 'pokemon' ? 'carta' : tipo === 'deportivas' ? 'tarjeta' : 'objeto'} con su precio medio.
            </ThemedText>
          )}
        </ScrollView>
        <ControlesCamara
          modo="vivo"
          onModo={() => irAFoto()}
          tipo={tipo}
          onGaleria={() => void deGaleria()}
          onFoto={() => void tomar(false)}
          etiquetaFoto={etiquetaDe === null ? 'Identificar lo que se ve' : 'Tomar foto de la etiqueta'}
          lista={abierta && !ocupada}
        />
      </View>

      <Hoja visible={elDetalle !== undefined && enfocada} titulo={elDetalle?.nombre ?? ''} onCerrar={() => setDetalle(null)}>
        {elDetalle && elDetalle.tipo !== 'aparatos' ? (
          <DetalleTarjeta key={elDetalle.id} o={elDetalle} venta={vendi.get(elDetalle.id) ?? null} onCerrar={() => setDetalle(null)} />
        ) : elDetalle ? (
          <DetalleObjeto
            key={elDetalle.id}
            o={elDetalle}
            venta={vendi.get(elDetalle.id) ?? null}
            onCerrar={() => setDetalle(null)}
            onEtiqueta={() => {
              setEtiquetaDe(elDetalle.id);
              setDetalle(null);
              setMensaje(null);
            }}
          />
        ) : null}
      </Hoja>
    </View>
  );
}

/** La imagen completa se puede tocar: un objeto abre su detalle y lo demás enfoca. Con lector de pantalla se usa la lista. */
function Toques({ onTocar, children }: { onTocar: (x: number, y: number) => void; children: ReactNode }) {
  const gesto = useTapGesture({ runOnJS: true, onActivate: ({ x, y }) => onTocar(x, y) });
  return (
    <GestureDetector gesture={gesto}>
      <View collapsable={false} importantForAccessibility="no-hide-descendants" aria-hidden style={StyleSheet.absoluteFill}>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {children}
        </View>
      </View>
    </GestureDetector>
  );
}

/** Suma de los precios medios de lo que se ve. Un precio dudoso no se suma. */
function Total({
  objetos,
  titulo,
  fotosHoy,
  onLote,
  onMedida,
}: {
  objetos: Objeto[];
  titulo: string;
  fotosHoy: number | null;
  /** Hacer las cuentas de todo lo que se ve; null si no aplica. */
  onLote: (() => void) | null;
  onMedida: () => void;
}) {
  const conPrecio = objetos.flatMap((o) => {
    const v = o.precio === 'listo' ? valorDe(o) : null;
    return v && !v.dudoso ? { medio: v.medio, provisional: !o.verificado || (v.min < v.max && o.carta !== null) } : [];
  });
  const total = conPrecio.reduce((s, v) => s + v.medio, 0);
  const provisional = conPrecio.some((v) => v.provisional);
  const sinTotal = !objetos.length ? '—' : objetos.some((o) => o.precio === 'buscando') ? 'Buscando…' : 'Sin datos';
  return (
    <View style={styles.total} aria-live="polite">
      <Pressable
        accessibilityLabel={fotosHoy === null ? titulo : `${titulo}. ${fotosHoy} fotos identificadas hoy`}
        accessibilityHint="Mantén presionado para ver qué tan rápido va la cámara"
        onLongPress={onMedida}
        style={{ flex: 1 }}>
        <ThemedText type="cuerpoFuerte" numberOfLines={1} style={{ color: C.texto }}>
          {titulo}
          {fotosHoy === null ? null : (
            <ThemedText type="etiqueta" style={{ color: C.textoSecundario }}>
              {`   ${fotosHoy} ${fotosHoy === 1 ? 'foto' : 'fotos'} hoy`}
            </ThemedText>
          )}
        </ThemedText>
        <ThemedText type="etiqueta" numberOfLines={1} style={{ color: C.textoSecundario }}>
          {!objetos.length
            ? 'Suma del precio medio de lo que se ve'
            : `${conPrecio.length} de ${objetos.length} con precio medio${provisional ? ' · provisional' : ''}`}
        </ThemedText>
      </Pressable>
      <ThemedText type="subtitulo" style={{ color: conPrecio.length ? C.dinero : C.textoTenue }}>
        {conPrecio.length ? pesos(total) : sinTotal}
      </ThemedText>
      {onLote ? <BotonCamara etiqueta="Hacer las cuentas de todo el lote" Icono={Layers} onPress={onLote} /> : null}
    </View>
  );
}

/** Un objeto en la lista de abajo; hace lo mismo que tocarlo en la imagen. */
function Ficha({ o, vendi, deAntes = false, onPress }: { o: Objeto; vendi: number | null; deAntes?: boolean; onPress: () => void }) {
  const { principal, hay } = precioCorto(o);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[o.nombre, o.verificado ? 'verificado' : 'aproximado', principal, vendi !== null ? `vendí ${pesos(vendi)}` : null].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => [styles.ficha, { opacity: pressed ? 0.7 : deAntes ? 0.55 : 1 }]}>
      {o.imagen ? (
        <Image source={{ uri: o.imagen }} style={styles.fichaImagen} contentFit="cover" />
      ) : (
        <View style={[styles.fichaImagen, { alignItems: 'center', justifyContent: 'center' }]}>
          <Package size={IconSize.md} color={C.textoTenue} />
        </View>
      )}
      <View style={{ flexShrink: 1, gap: 2 }}>
        <View style={styles.fichaNombre}>
          <MarcaSeguro verificado={o.verificado !== null} />
          <ThemedText type="etiqueta" numberOfLines={1} style={{ color: C.texto, flexShrink: 1 }}>
            {o.nombre}
          </ThemedText>
        </View>
        <ThemedText type="chico" numberOfLines={1} style={{ color: hay ? C.dinero : C.textoSecundario }}>
          {principal}
        </ThemedText>
      </View>
    </Pressable>
  );
}

function Accion({ texto, onPress }: { texto: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={texto} onPress={onPress} hitSlop={8} style={({ pressed }) => [styles.accion, { opacity: pressed ? 0.7 : 1 }]}>
      <ThemedText type="chico" style={{ color: C.sobrePrimario }}>
        {texto}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pantalla: {
    flex: 1,
    backgroundColor: '#000000',
  },
  camara: {
    alignSelf: 'center',
    overflow: 'hidden',
    backgroundColor: C.fondo,
  },
  enfoque: {
    position: 'absolute',
    width: 64,
    height: 64,
    borderWidth: 2,
    borderRadius: Radius.md,
    borderColor: '#FFFFFF',
  },
  linterna: {
    position: 'absolute',
    top: Spacing.sm,
    right: Spacing.sm,
  },
  sobreImagen: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: Spacing.md,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  medida: {
    color: '#FFFFFF',
    backgroundColor: 'rgba(0,0,0,0.7)',
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.sm,
    overflow: 'hidden',
  },
  accion: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.pildora,
    backgroundColor: C.primario,
  },
  panel: {
    flex: 1,
    justifyContent: 'space-between',
    paddingTop: Spacing.sm,
  },
  total: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
  },
  lista: {
    flexGrow: 0,
    height: 60,
  },
  contenidoLista: {
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
  },
  ficha: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    maxWidth: 230,
    minHeight: 56,
    padding: Spacing.xs,
    paddingRight: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: C.superficie,
  },
  fichaImagen: {
    width: 48,
    height: 48,
    borderRadius: Radius.sm,
    backgroundColor: C.superficieAlta,
  },
  fichaNombre: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
});
