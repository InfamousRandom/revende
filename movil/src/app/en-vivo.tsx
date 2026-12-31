/**
 * Cámara en vivo: varios aparatos a la vez, cada uno con su recuadro, en cuánto lo vendió Pablo y su precio medio.
 * No manda video: solo una foto cuando la imagen está quieta (o con el botón), y el celular sigue los objetos.
 */
import { Image } from 'expo-image';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router, useFocusEffect, type ErrorBoundaryProps } from 'expo-router';
import { Camera, CameraOff, Eraser, Flashlight, Package, X } from 'lucide-react-native';
import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, useTapGesture } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { DetalleObjeto } from '@/components/detalle-objeto';
import { Hoja } from '@/components/hoja';
import { ModosCamara, type ModoCamara } from '@/components/modos-camara';
import { PantallaVacia } from '@/components/pantalla-vacia';
import { precioCorto, Recuadro, Seguro } from '@/components/recuadros';
import { ThemedText } from '@/components/themed-text';
import { Boton } from '@/components/ui';
import { Colors, IconSize, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import { cambiarAjuste, useAjustes } from '@/datos/ajustes';
import { avisarDelCelular, avisarTiempos } from '@/datos/api';
import { useArticulos } from '@/datos/articulos';
import { borrarFoto, despertarLector } from '@/datos/escaneo';
import { pesos } from '@/datos/formato';
import {
  codigoEnVivo,
  enLaToma,
  identificarFoto,
  leerEtiquetaDe,
  leerFotosDeHoy,
  marcasDe,
  numeroDeFoto,
  referenciasGuardadas,
  tocado,
  useToma,
  vaciarToma,
  verEscena,
  type Objeto,
  type Salida,
} from '@/datos/toma';
import { ultimaVenta } from '@/datos/ventas';
import { usePermisoCamara } from '@/hooks/use-permiso-camara';
import { useTheme } from '@/hooks/use-theme';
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
const PANEL = 256;
/** Fotos que toma sola antes de preguntar si se sigue: que una cámara olvidada no gaste la cuota. */
const MAX_SOLAS = 15;
const MAX_VACIAS = 2;
/** Cuánto se espera para encenderla (ms): al entrar, la otra cámara ya se cerró; si es esta misma, apenas se está cerrando. */
const AL_ENTRAR = 200;
const AL_REABRIR = 450;

const avisar = (falla: string | null) => avisarDelCelular('camara-en-vivo', falla);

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
      texto="Puedes intentar otra vez o usar la cámara de siempre."
      detalle={error.message}
      accion={{ texto: 'Reintentar', onPress: () => void retry() }}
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
  const { objetos, escena, fotosHoy } = useToma();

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
  const marcas = useMemo(() => marcasDe({ objetos, escena, fotosHoy: null }), [objetos, escena]);
  const vendi = useMemo(
    () => new Map(objetos.map((o) => [o.id, o.familia || o.sinModelo ? null : ultimaVenta(articulos, o.nombre)])),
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
    const inicio = Date.now();
    let uri: string | null = null;
    try {
      const tomada = await camara.current.tomar(sencilla ? 0 : foto);
      uri = tomada.uri;
      const enTomarla = Date.now() - inicio;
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
    if (sonDeEjemplo || detalle !== null) return;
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

  const cambiarModo = (modo: ModoCamara) => {
    // Las dos cámaras no pueden estar abiertas a la vez: primero se cierra esta.
    setSaliendo(true);
    setTimeout(() => router.replace({ pathname: '/capturar', params: { modo } }), 350);
  };

  if (permitida === null) return <View style={styles.pantalla} />;
  if (!permitida) {
    return (
      <SinCamara
        titulo="Permite usar la cámara"
        texto="La necesitamos para reconocer lo que tienes enfrente. No se graba video: solo se manda una foto a la vez para saber qué es."
        accion={permitir}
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
      />
    );
  }

  // La imagen se ve completa, sin recortar: así cada recuadro cae justo sobre su objeto.
  const altoCamara = Math.round(Math.min((width * 4) / 3, height - insets.top - insets.bottom - BARRA - PANEL));
  const anchoCamara = Math.round((altoCamara * 3) / 4);
  // Lo que le toca a cada objeto, en promedio: con poco espacio los letreros van cortos para no encimarse.
  const compacto = anchoCamara / Math.sqrt(ahora.length || 1) < 175;

  const alTocar = (x: number, y: number) => {
    if (!abierta) return;
    const id = sencilla ? null : tocado(posiciones.get(), x / anchoCamara, y / altoCamara, 14 / anchoCamara, 26 / altoCamara);
    if (id !== null && etiquetaDe === null) return setDetalle(id);
    setEnfoque({ x, y });
    camara.current?.enfocar(x / anchoCamara, y / altoCamara);
  };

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
              ? null
              : sencilla
                ? 'Aquí no se pueden poner los recuadros. Apunta a los aparatos y toca el botón'
                : vista
                  ? 'Esta toma ya se revisó. Apunta a otra cosa o toca el botón para repetirla'
                  : !automatica
                    ? 'Apunta a los aparatos y toca el botón'
                    : aviso === 'borrosa'
                      ? 'Se ve borroso: aléjate un poco o busca más luz'
                      : 'Apunta a los aparatos y mantén quieto el celular'))));

  return (
    <View style={[styles.pantalla, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={styles.barra}>
        <Redondo etiqueta="Cerrar" Icono={X} onPress={() => router.back()} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={fotosHoy === null ? 'Fotos de hoy' : `${fotosHoy} fotos identificadas hoy`}
          accessibilityHint="Mantén presionado para ver qué tan rápido va la cámara"
          onLongPress={() => setVerMedida((v) => !v)}
          style={styles.contador}>
          <ThemedText type="chico" style={{ color: C.textoSecundario }}>
            {fotosHoy === null ? 'Fotos de hoy: —' : `${fotosHoy} ${fotosHoy === 1 ? 'foto' : 'fotos'} hoy`}
          </ThemedText>
        </Pressable>
        <View style={{ flex: 1 }} />
        {lista?.linterna ? <Redondo etiqueta="Linterna" Icono={Flashlight} activo={linterna} onPress={() => setLinterna((v) => !v)} /> : null}
      </View>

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

        <View pointerEvents="box-none" style={styles.sobreImagen}>
          {verMedida && medida ? (
            <ThemedText type="etiqueta" style={styles.medida}>
              {medida}
            </ThemedText>
          ) : null}
          {ayuda ? (
            <View style={styles.globo} aria-live="polite">
              {ocupada || !abierta ? <ActivityIndicator size="small" color={C.fondo} /> : null}
              <ThemedText type="chico" style={styles.textoGlobo}>
                {ayuda}
              </ThemedText>
              {elDeEtiqueta && !ocupada ? <Accion texto="Cancelar" onPress={() => setEtiquetaDe(null)} /> : null}
              {pausa && !ocupada && !mensaje && !elDeEtiqueta ? <Accion texto="Seguir" onPress={seguir} /> : null}
              {sencilla && abierta && !pausa && !ocupada && !mensaje && !elDeEtiqueta ? <Accion texto="Reintentar" onPress={reintentar} /> : null}
            </View>
          ) : null}
        </View>
      </View>

      <View style={styles.panel}>
        <Total objetos={ahora} />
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
          {objetos.length ? null : (
            <ThemedText type="chico" style={{ color: C.textoSecundario }}>
              Aquí aparece cada objeto con su precio medio.
            </ThemedText>
          )}
        </ScrollView>
        <View style={styles.controles}>
          <View style={styles.lado}>
            {objetos.length ? <Redondo etiqueta="Vaciar la lista" Icono={Eraser} onPress={vaciarToma} /> : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={etiquetaDe === null ? 'Identificar lo que se ve' : 'Tomar foto de la etiqueta'}
            aria-disabled={ocupada || !abierta}
            disabled={ocupada || !abierta}
            onPress={() => void tomar(false)}
            style={({ pressed }) => [styles.disparador, { transform: [{ scale: pressed ? 0.94 : 1 }], opacity: ocupada || !abierta ? 0.5 : 1 }]}>
            <View style={styles.disparadorInterior} />
          </Pressable>
          <View style={[styles.lado, { alignItems: 'flex-end' }]}>
            {sencilla ? null : (
              <Pressable
                accessibilityRole="switch"
                accessibilityLabel="Captura automática"
                aria-checked={captura_automatica === 1}
                onPress={() => {
                  seguir();
                  cambiarAjuste('captura_automatica', captura_automatica ? 0 : 1);
                }}
                style={({ pressed }) => [styles.auto, captura_automatica ? { backgroundColor: C.destacado } : null, { opacity: pressed ? 0.7 : 1 }]}>
                <ThemedText type="etiqueta" style={{ color: captura_automatica ? C.sobreDestacado : C.texto, textAlign: 'center' }}>
                  {captura_automatica ? 'Auto: sí' : 'Auto: no'}
                </ThemedText>
              </Pressable>
            )}
          </View>
        </View>
        <ModosCamara actual="vivo" onCambio={cambiarModo} />
      </View>

      <Hoja visible={elDetalle !== undefined && enfocada} titulo={elDetalle?.nombre ?? ''} onCerrar={() => setDetalle(null)}>
        {elDetalle ? (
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

/** Suma de los precios medios de lo que se ve. */
function Total({ objetos }: { objetos: Objeto[] }) {
  const conPrecio = objetos.filter((o) => o.ebay?.rango);
  const total = conPrecio.reduce((s, o) => s + o.ebay!.rango!.mediana, 0);
  const provisional = conPrecio.some((o) => !o.verificado);
  const sinTotal = !objetos.length ? '—' : objetos.some((o) => o.precio === 'buscando') ? 'Buscando…' : 'Sin datos';
  return (
    <View style={styles.total} aria-live="polite">
      <View style={{ flex: 1 }}>
        <ThemedText type="cuerpoFuerte" style={{ color: C.texto }}>
          Total del lote
        </ThemedText>
        <ThemedText type="etiqueta" numberOfLines={1} style={{ color: C.textoSecundario }}>
          {!objetos.length
            ? 'Suma del precio medio de lo que se ve'
            : `${conPrecio.length} de ${objetos.length} con precio medio${provisional ? ' · provisional' : ''}`}
        </ThemedText>
      </View>
      <ThemedText type="subtitulo" style={{ color: conPrecio.length ? C.dinero : C.textoTenue }}>
        {conPrecio.length ? pesos(total) : sinTotal}
      </ThemedText>
    </View>
  );
}

/** Un objeto en la lista de abajo; hace lo mismo que tocarlo en la imagen. */
function Ficha({ o, vendi, deAntes = false, onPress }: { o: Objeto; vendi: number | null; deAntes?: boolean; onPress: () => void }) {
  const { principal } = precioCorto(o);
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
          <Seguro verificado={o.verificado !== null} />
          <ThemedText type="etiqueta" numberOfLines={1} style={{ color: C.texto, flexShrink: 1 }}>
            {o.nombre}
          </ThemedText>
        </View>
        <ThemedText type="chico" numberOfLines={1} style={{ color: o.ebay?.rango ? C.dinero : C.textoSecundario }}>
          {principal}
        </ThemedText>
      </View>
    </Pressable>
  );
}

function Redondo({ etiqueta, Icono, activo = false, onPress }: { etiqueta: string; Icono: typeof X; activo?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={etiqueta}
      aria-pressed={activo}
      onPress={onPress}
      style={({ pressed }) => [styles.redondo, { backgroundColor: activo ? C.texto : C.superficieAlta, opacity: pressed ? 0.6 : 1 }]}>
      <Icono size={IconSize.md} color={activo ? C.fondo : C.texto} />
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

function SinCamara({ titulo, texto, detalle, accion }: { titulo: string; texto: string; detalle?: string; accion: { texto: string; onPress: () => void } }) {
  const theme = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.fondo }}>
      <PantallaVacia Icono={CameraOff} titulo={titulo} texto={texto} />
      <View style={{ padding: Spacing.lg, gap: Spacing.md }}>
        <Boton texto={accion.texto} Icono={Camera} onPress={accion.onPress} />
        <Boton texto="Usar la cámara de siempre" variante="secundario" onPress={() => router.replace('/capturar')} />
        <Boton texto="Cerrar" variante="secundario" onPress={() => router.back()} />
        {detalle ? (
          <ThemedText type="etiqueta" selectable numberOfLines={6} style={{ color: theme.textoSecundario, textAlign: 'center' }}>
            Detalle: {detalle}
          </ThemedText>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  pantalla: {
    flex: 1,
    backgroundColor: '#000000',
  },
  barra: {
    height: BARRA,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
  },
  redondo: {
    width: TocableMinimo,
    height: TocableMinimo,
    borderRadius: Radius.pildora,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contador: {
    minHeight: TocableMinimo,
    justifyContent: 'center',
    paddingHorizontal: Spacing.sm,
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
  globo: {
    maxWidth: '92%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.lg,
    backgroundColor: 'rgba(245,247,251,0.94)',
  },
  textoGlobo: {
    flexShrink: 1,
    color: C.fondo,
    textAlign: 'center',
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
  controles: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
  },
  lado: {
    width: 88,
  },
  disparador: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  disparadorInterior: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FFFFFF',
  },
  auto: {
    minHeight: TocableMinimo,
    minWidth: 80,
    justifyContent: 'center',
    borderRadius: Radius.pildora,
    backgroundColor: C.superficieAlta,
    paddingHorizontal: Spacing.md,
  },
});
