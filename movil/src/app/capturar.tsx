import { CameraView, type BarcodeScanningResult } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { Camera, FlaskConical, Grid3x3, Images, Layers, PencilLine, RefreshCw, Search, X } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { esModo, ModosCamara, type ModoCamara } from '@/components/modos-camara';
import { PantallaVacia } from '@/components/pantalla-vacia';
import { ThemedText } from '@/components/themed-text';
import { Boton } from '@/components/ui';
import { IconSize, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import { avisarDelCelular } from '@/datos/api';
import { USAR_DATOS_DE_EJEMPLO } from '@/datos/ejemplo';
import { agregarAlLote, useLote } from '@/datos/lote';
import { usePermisoCamara } from '@/hooks/use-permiso-camara';
import { useTheme } from '@/hooks/use-theme';

type Modo = Exclude<ModoCamara, 'vivo'>;
const AYUDA: Record<Modo, string> = {
  identificar: 'Toma una o varias fotos (frente, etiqueta, código) y toca Identificar',
  codigo: 'Apunta al código de barras',
  lote: 'Toma una foto o lee el código de cada artículo; al final buscamos todos',
  cartas: 'Foto de la carta Pokémon completa, con el nombre y el número visibles',
  deportivas: 'Toma el frente de la tarjeta y luego el reverso',
};
const CODIGOS = ['ean13', 'ean8', 'upc_a', 'upc_e'] as const;
/** Fotos de un mismo artículo para identificarlo mejor. */
const MAX_FOTOS = 5;
/** De una tarjeta deportiva: frente y reverso (ahí vienen el número y el año). */
const MAX_TARJETA = 2;

/** Cámara a pantalla completa (estilo SellRaze): foto para identificar o lectura de código de barras. */
export default function Capturar() {
  // Desde un resultado aproximado: falta la foto de la etiqueta del mismo artículo.
  const previo = useLocalSearchParams<{ foto?: string; extra?: string; modo?: string }>();
  const paraReverso = Boolean(previo.foto) && previo.modo === 'deportivas';
  const paraEtiqueta = Boolean(previo.foto);
  const theme = useTheme();
  const { permitida, boton: permitir } = usePermisoCamara();
  const camara = useRef<CameraView>(null);
  const [modo, setModo] = useState<Modo>(esModo(previo.modo) && previo.modo !== 'vivo' ? previo.modo : 'identificar');
  const [saliendo, setSaliendo] = useState(false);
  const [frontal, setFrontal] = useState(false);
  const [cuadricula, setCuadricula] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const leido = useRef(false);
  const lote = useLote();
  const [agregado, setAgregado] = useState<string | null>(null);
  // Fotos del artículo en modo Identificar: la primera es la principal.
  const [fotos, setFotos] = useState<string[]>([]);

  const avisarAgregado = (texto: string) => {
    setAgregado(texto);
    setTimeout(() => setAgregado(null), 1200);
  };

  const irAResultado = (params: { foto?: string; codigo?: string; extra?: string }) => router.replace({ pathname: '/resultado', params });

  const tomarFoto = async () => {
    if (ocupado || !camara.current) return;
    setOcupado(true);
    try {
      const foto = await camara.current.takePictureAsync({ quality: 0.8 });
      if (!foto?.uri) return;
      if (modo === 'lote') {
        agregarAlLote({ tipo: 'foto', uri: foto.uri });
        avisarAgregado(`Agregado al lote (${lote.length + 1})`);
      } else if (modo === 'cartas') {
        router.replace({ pathname: '/cartas', params: { foto: foto.uri } });
      } else {
        agregarFotos([foto.uri]);
      }
    } finally {
      setOcupado(false);
    }
  };

  const irADeportivas = (uris: string[]) =>
    router.replace({ pathname: '/deportivas', params: { foto: uris[0], extra: uris[1] ?? '' } });

  const agregarFotos = (uris: string[]) => {
    if (paraReverso) return irADeportivas([previo.foto!, uris[0]]);
    if (previo.foto) {
      let antes: string[] = [];
      try {
        antes = previo.extra ? (JSON.parse(previo.extra) as string[]) : [];
      } catch {}
      irAResultado({ foto: previo.foto, extra: JSON.stringify([...antes, ...uris].slice(1 - MAX_FOTOS)) });
      return;
    }
    // Sin permiso de cámara no se ve la bandeja de fotos: con las de la galería se busca de una vez.
    if (!permitida) {
      if (modo === 'deportivas') return irADeportivas(uris.slice(0, MAX_TARJETA));
      return irAResultado({ foto: uris[0], extra: uris.length > 1 ? JSON.stringify(uris.slice(1, MAX_FOTOS)) : undefined });
    }
    const maximo = modo === 'deportivas' ? MAX_TARJETA : MAX_FOTOS;
    const espacio = maximo - fotos.length;
    if (espacio <= 0) return avisarAgregado(modo === 'deportivas' ? 'Ya están frente y reverso: toca Buscar' : `Máximo ${MAX_FOTOS} fotos por artículo`);
    const nuevas = uris.slice(0, espacio);
    // Con frente y reverso ya no hace falta nada más: se busca sola.
    if (modo === 'deportivas' && fotos.length + nuevas.length === MAX_TARJETA) return irADeportivas([...fotos, ...nuevas]);
    setFotos((f) => [...f, ...nuevas]);
    const total = fotos.length + nuevas.length;
    if (modo === 'deportivas') return;
    avisarAgregado(`${total} ${total === 1 ? 'foto' : 'fotos'} · toma más o toca Identificar`);
  };

  // Todas las fotos sirven para identificar (etiqueta, código, Lens) y se guardan con el artículo.
  const identificar = () => {
    if (!fotos.length) return;
    if (modo === 'deportivas') return irADeportivas(fotos);
    irAResultado({ foto: fotos[0], extra: fotos.length > 1 ? JSON.stringify(fotos.slice(1)) : undefined });
  };

  // Se pueden elegir varias de la galería. En modo Lote, cada foto es un artículo distinto.
  const desdeGaleria = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
      allowsMultipleSelection: true,
      selectionLimit: 10,
    });
    if (r.canceled || !r.assets.length) return;
    const uris = r.assets.map((a) => a.uri);
    if (modo === 'cartas') return router.replace({ pathname: '/cartas', params: { foto: uris[0] } });
    if (modo === 'lote') {
      uris.forEach((uri) => agregarAlLote({ tipo: 'foto', uri }));
      avisarAgregado(`${uris.length} ${uris.length === 1 ? 'foto agregada' : 'fotos agregadas'} al lote`);
      return;
    }
    agregarFotos(uris);
  };

  const alLeerCodigo = ({ data }: BarcodeScanningResult) => {
    if (leido.current || !/^\d{8,14}$/.test(data)) return;
    avisarDelCelular('lector-codigos', null);
    if (modo === 'lote') {
      if (agregarAlLote({ tipo: 'codigo', codigo: data })) avisarAgregado(`Código ${data} agregado (${lote.length + 1})`);
      return;
    }
    leido.current = true;
    irAResultado({ codigo: data });
  };

  const cambiarModo = (m: ModoCamara) => {
    if (m === 'vivo') {
      // La cámara en vivo es otra y no pueden estar abiertas las dos: primero se cierra esta.
      setSaliendo(true);
      setTimeout(() => router.replace('/en-vivo'), 300);
      return;
    }
    leido.current = false;
    // Las fotos son de una cosa o de la otra, no se mezclan.
    if ((modo === 'deportivas') !== (m === 'deportivas')) setFotos([]);
    setModo(m);
  };

  const cerrar = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Cerrar"
      onPress={() => router.back()}
      hitSlop={8}
      style={({ pressed }) => [styles.circular, { opacity: pressed ? 0.6 : 1 }]}>
      <X size={IconSize.md} color="#FFFFFF" />
    </Pressable>
  );

  if (permitida === null || saliendo) return <View style={[styles.contenedor, { backgroundColor: '#000' }]} />;

  if (!permitida) {
    return (
      <SafeAreaView style={[styles.contenedor, { backgroundColor: theme.fondo }]}>
        <View style={styles.arriba}>{cerrar}</View>
        <PantallaVacia
          Icono={Camera}
          titulo="Permite usar la cámara"
          texto="La necesitamos para tomarle foto a los artículos y leer códigos de barras. Las fotos solo se usan para buscar precios."
        />
        <View style={styles.opcionesSinCamara}>
          <Boton texto={permitir.texto} Icono={Camera} onPress={permitir.onPress} />
          <Boton texto="Elegir foto de la galería" variante="secundario" Icono={Images} onPress={desdeGaleria} />
          <Boton texto="Registrar sin foto" variante="secundario" Icono={PencilLine} onPress={() => router.replace('/registrar')} />
        </View>
      </SafeAreaView>
    );
  }

  const ayuda = paraReverso || (modo === 'deportivas' && fotos.length)
    ? 'Ahora el reverso, de cerca: que se lean el número y el año'
    : paraEtiqueta
    ? 'Acércate a la etiqueta del modelo. Suele estar abajo o atrás.'
    : AYUDA[modo];

  return (
    <View style={[styles.contenedor, { backgroundColor: '#000' }]}>
      <CameraView
        ref={camara}
        style={StyleSheet.absoluteFill}
        facing={frontal ? 'front' : 'back'}
        barcodeScannerSettings={{ barcodeTypes: [...CODIGOS] }}
        onBarcodeScanned={modo === 'codigo' || modo === 'lote' ? alLeerCodigo : undefined}
      />

      {cuadricula ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {[1, 2].map((i) => (
            <View key={`v${i}`} style={[styles.lineaV, { left: `${(i * 100) / 3}%` }]} />
          ))}
          {[1, 2].map((i) => (
            <View key={`h${i}`} style={[styles.lineaH, { top: `${(i * 100) / 3}%` }]} />
          ))}
        </View>
      ) : null}

      <View pointerEvents="none" style={styles.guia}>
        <View style={[styles.esquina, styles.esqSI]} />
        <View style={[styles.esquina, styles.esqSD]} />
        <View style={[styles.esquina, styles.esqII]} />
        <View style={[styles.esquina, styles.esqID]} />
      </View>

      <SafeAreaView style={styles.capa} pointerEvents="box-none">
        <View style={styles.arriba}>
          {cerrar}
          <Pressable
            accessibilityRole="switch"
            accessibilityLabel="Mostrar cuadrícula"
            aria-checked={cuadricula}
            onPress={() => setCuadricula((v) => !v)}
            hitSlop={8}
            style={({ pressed }) => [styles.circular, cuadricula && styles.circularActivo, { opacity: pressed ? 0.6 : 1 }]}>
            <Grid3x3 size={IconSize.md} color={cuadricula ? '#000000' : '#FFFFFF'} />
          </Pressable>
          <View style={{ flex: 1 }} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Registrar sin foto"
            onPress={() => router.replace('/registrar')}
            style={({ pressed }) => [styles.pildoraOscura, { opacity: pressed ? 0.6 : 1 }]}>
            <PencilLine size={IconSize.sm} color="#FFFFFF" />
            <ThemedText type="chico" style={{ color: '#FFFFFF' }}>
              Sin foto
            </ThemedText>
          </Pressable>
        </View>

        <View style={styles.abajo}>
          <View style={styles.globo} aria-live="polite">
            <ThemedText type="cuerpoFuerte" style={styles.textoGlobo}>
              {agregado ?? ayuda}
            </ThemedText>
          </View>

          {(modo === 'identificar' || modo === 'deportivas') && fotos.length ? (
            <View style={styles.bandeja}>
              {fotos.map((uri, i) => (
                <Pressable
                  key={uri}
                  accessibilityRole="button"
                  accessibilityLabel={`Quitar foto ${i + 1}`}
                  onPress={() => setFotos((f) => f.filter((x) => x !== uri))}>
                  <Image source={{ uri }} style={[styles.miniatura, i === 0 && { borderColor: theme.primario }]} contentFit="cover" />
                  <View style={styles.quitar}>
                    <X size={12} color="#FFFFFF" />
                  </View>
                </Pressable>
              ))}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Buscar con ${fotos.length} ${fotos.length === 1 ? 'foto' : 'fotos'}`}
                onPress={identificar}
                style={({ pressed }) => [styles.identificar, { backgroundColor: modo === 'deportivas' ? 'rgba(0,0,0,0.7)' : theme.primario, opacity: pressed ? 0.8 : 1 }]}>
                <Search size={IconSize.sm} color="#FFFFFF" />
                <ThemedText type="cuerpoFuerte" style={{ color: '#FFFFFF' }}>
                  {modo === 'deportivas' ? 'Buscar sin reverso' : 'Identificar'}
                </ThemedText>
              </Pressable>
            </View>
          ) : null}

          {modo === 'lote' && lote.length ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Ver lote, ${lote.length} artículos`}
              onPress={() => router.replace('/lote')}
              style={({ pressed }) => [styles.verLote, { backgroundColor: theme.primario, opacity: pressed ? 0.8 : 1 }]}>
              <Layers size={IconSize.sm} color="#FFFFFF" />
              <ThemedText type="cuerpoFuerte" style={{ color: '#FFFFFF' }}>
                Ver lote ({lote.length})
              </ThemedText>
            </Pressable>
          ) : null}

          <View style={styles.controles}>
            <Pressable accessibilityRole="button" accessibilityLabel="Elegir de la galería" onPress={desdeGaleria} style={styles.circularGrande}>
              <Images size={IconSize.lg} color="#FFFFFF" />
            </Pressable>
            {modo !== 'codigo' ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Tomar foto"
                disabled={ocupado}
                onPress={tomarFoto}
                style={({ pressed }) => [styles.disparador, { transform: [{ scale: pressed ? 0.94 : 1 }], opacity: ocupado ? 0.5 : 1 }]}>
                <View style={styles.disparadorInterior} />
              </Pressable>
            ) : (
              <View style={styles.disparadorVacio} />
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cambiar de cámara"
              onPress={() => setFrontal((v) => !v)}
              style={styles.circularGrande}>
              <RefreshCw size={IconSize.lg} color="#FFFFFF" />
            </Pressable>
          </View>

          {paraEtiqueta ? null : (
            <ModosCamara actual={modo} onCambio={cambiarModo}>
              {USAR_DATOS_DE_EJEMPLO ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Simular un escaneo de ejemplo"
                  onPress={() => router.replace({ pathname: '/resultado', params: { consulta: 'Nintendo Switch Lite' } })}
                  style={styles.simular}>
                  <FlaskConical size={IconSize.sm} color={theme.destacado} />
                </Pressable>
              ) : null}
            </ModosCamara>
          )}
        </View>
      </SafeAreaView>
    </View>
  );
}

const BLANCO_TRANSLUCIDO = 'rgba(255,255,255,0.35)';
const NEGRO_TRANSLUCIDO = 'rgba(0,0,0,0.45)';

const styles = StyleSheet.create({
  contenedor: {
    flex: 1,
  },
  capa: {
    flex: 1,
    justifyContent: 'space-between',
  },
  arriba: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.lg,
  },
  circular: {
    width: TocableMinimo,
    height: TocableMinimo,
    borderRadius: Radius.pildora,
    backgroundColor: NEGRO_TRANSLUCIDO,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circularActivo: {
    backgroundColor: '#FFFFFF',
  },
  pildoraOscura: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    minHeight: 40,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.pildora,
    backgroundColor: NEGRO_TRANSLUCIDO,
  },
  guia: {
    position: 'absolute',
    top: '22%',
    left: '14%',
    right: '14%',
    bottom: '38%',
  },
  esquina: {
    position: 'absolute',
    width: 36,
    height: 36,
    borderColor: 'rgba(255,255,255,0.85)',
  },
  esqSI: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 14 },
  esqSD: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 14 },
  esqII: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 14 },
  esqID: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 14 },
  lineaV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: StyleSheet.hairlineWidth,
    backgroundColor: BLANCO_TRANSLUCIDO,
  },
  lineaH: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: BLANCO_TRANSLUCIDO,
  },
  abajo: {
    gap: Spacing.lg,
    paddingBottom: Spacing.lg,
  },
  globo: {
    alignSelf: 'center',
    maxWidth: '86%',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.lg,
    backgroundColor: 'rgba(245,247,251,0.92)',
  },
  textoGlobo: {
    color: '#0B1020',
    textAlign: 'center',
  },
  controles: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: Spacing.xl,
  },
  circularGrande: {
    width: 56,
    height: 56,
    borderRadius: Radius.pildora,
    backgroundColor: NEGRO_TRANSLUCIDO,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disparador: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  disparadorInterior: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: '#FFFFFF',
  },
  bandeja: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
  },
  miniatura: {
    width: 48,
    height: 48,
    borderRadius: Radius.sm,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.7)',
  },
  quitar: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  identificar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    minHeight: TocableMinimo,
    borderRadius: Radius.pildora,
  },
  verLote: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: TocableMinimo,
    paddingHorizontal: Spacing.xl,
    borderRadius: Radius.pildora,
  },
  disparadorVacio: {
    width: 84,
    height: 84,
  },
  simular: {
    minHeight: TocableMinimo,
    paddingHorizontal: Spacing.sm,
    justifyContent: 'center',
  },
  opcionesSinCamara: {
    padding: Spacing.lg,
    gap: Spacing.md,
  },
});
