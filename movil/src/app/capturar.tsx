import { CameraView, type BarcodeScanningResult } from 'expo-camera';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BarraCamara, ControlesCamara, Globo, SinCamara, TextoGlobo } from '@/components/camara-comun';
import { X } from '@/components/iconos';
import { ThemedText } from '@/components/themed-text';
import { Colors, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import { avisarDelCelular } from '@/datos/api';
import { codigoDesconocido } from '@/datos/busqueda';
import { pedirFotos } from '@/datos/fotos';
import { agregarAlLote, useLote } from '@/datos/lote';
import { usePreferencias } from '@/datos/preferencias';
import { esTipoVivo, type TipoVivo } from '@/datos/tarjetas-vivo';
import { usePermisoCamara } from '@/hooks/use-permiso-camara';

const C = Colors.dark;
const CODIGOS = ['ean13', 'ean8', 'upc_a', 'upc_e'] as const;
/** Cuántas fotos ayudan: de un aparato, varios lados; de una tarjeta deportiva, frente y reverso; de una carta, una. */
const MAXIMO: Record<TipoVivo, number> = { aparatos: 5, pokemon: 1, deportivas: 2 };
/** Las que se pueden traer de la galería de una vez, si son de varios artículos. */
const MAX_GALERIA = 10;

const leerLista = (texto?: string): string[] => {
  try {
    return texto ? (JSON.parse(texto) as string[]) : [];
  } catch {
    return [];
  }
};

type Parametros = {
  tipo?: string;
  /** Ya se sabe (casi) qué es y falta una foto más: de su etiqueta, o del reverso de la tarjeta. */
  foto?: string;
  extra?: string;
  /** Cada foto o código es un artículo distinto. */
  lote?: string;
  /** Las que se eligieron en la galería desde la cámara en vivo. */
  elegidas?: string;
};

/** Cámara de una foto a la vez. El código de barras se lee solo; con una foto basta, y con más se identifica mejor. */
export default function Capturar() {
  const p = useLocalSearchParams<Parametros>();
  const preferencias = usePreferencias();
  const { permitida, boton: permitir } = usePermisoCamara();
  const camara = useRef<CameraView>(null);
  const [tipo, setTipo] = useState<TipoVivo>(esTipoVivo(p.tipo) ? p.tipo : preferencias.tipo);
  const [saliendo, setSaliendo] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [fotos, setFotos] = useState<string[]>(() => leerLista(p.elegidas));
  const lote = useLote();
  const leido = useRef(false);

  const falta = p.foto ? (tipo === 'deportivas' ? 'reverso' : 'etiqueta') : null;
  const enLote = p.lote === '1' && !falta;

  useEffect(() => {
    if (!aviso) return;
    const reloj = setTimeout(() => setAviso(null), 1500);
    return () => clearTimeout(reloj);
  }, [aviso]);

  const verResultado = (uris: string[]) => {
    const [foto, ...otras] = uris;
    if (tipo === 'pokemon') return router.replace({ pathname: '/buscar', params: { tipo, foto } });
    if (tipo === 'deportivas') return router.replace({ pathname: '/deportiva', params: { foto, extra: otras[0] ?? '' } });
    router.replace({ pathname: '/resultado', params: { foto, extra: otras.length ? JSON.stringify(otras) : undefined } });
  };
  const alLote = (uris: string[]) => uris.forEach((uri) => agregarAlLote({ tipo: 'foto', uri }));

  const conFotos = (uris: string[]) => {
    if (!uris.length) return;
    if (p.foto) return verResultado([p.foto, ...leerLista(tipo === 'aparatos' ? p.extra : undefined), ...uris].slice(0, MAXIMO[tipo]));
    if (enLote) {
      alLote(uris);
      return setAviso(uris.length === 1 ? 'Agregado al lote' : `${uris.length} agregados al lote`);
    }
    const todas = [...fotos, ...uris].slice(0, tipo === 'aparatos' ? MAX_GALERIA : MAXIMO[tipo]);
    // Ya no hace falta ninguna otra: se busca sola.
    if (tipo !== 'aparatos' && todas.length === MAXIMO[tipo]) return verResultado(todas);
    setFotos(todas);
  };

  const tomarFoto = async () => {
    if (ocupado || !camara.current) return;
    setOcupado(true);
    try {
      const foto = await camara.current.takePictureAsync({ quality: 0.8 });
      if (foto?.uri) conFotos([foto.uri]);
    } catch {
      setAviso('No se pudo tomar la foto. Intenta otra vez.');
    } finally {
      setOcupado(false);
    }
  };
  const deGaleria = async () => {
    const { uris } = await pedirFotos('galeria', tipo === 'aparatos' ? MAX_GALERIA : MAXIMO[tipo]);
    // Sin permiso de cámara no se ve la bandeja: se busca de una vez.
    if (uris.length && !permitida && !enLote && !p.foto) return verResultado(uris.slice(0, MAXIMO[tipo]));
    conFotos(uris);
  };

  const alLeerCodigo = ({ data }: BarcodeScanningResult) => {
    // Con fotos ya tomadas, el código sale de ellas. Uno que no se encontró no se vuelve a buscar.
    if (leido.current || fotos.length || !/^\d{8,14}$/.test(data) || codigoDesconocido(data)) return;
    avisarDelCelular('lector-codigos', null);
    if (enLote) {
      if (agregarAlLote({ tipo: 'codigo', codigo: data })) setAviso(`Código ${data} agregado`);
      return;
    }
    leido.current = true;
    router.replace({ pathname: '/resultado', params: { codigo: data, foto: p.foto, extra: p.extra } });
  };

  const enVivo = () => {
    // La cámara en vivo es otra y no pueden estar abiertas las dos: primero se cierra esta.
    setSaliendo(true);
    setTimeout(() => router.replace({ pathname: '/en-vivo', params: { tipo } }), 300);
  };

  if (permitida === null || saliendo) return <View style={styles.pantalla} />;
  if (!permitida) {
    return (
      <SinCamara
        titulo="Permite usar la cámara"
        texto="La necesitamos para tomarle foto a los artículos y leer códigos de barras. Las fotos solo se usan para buscar precios."
        accion={permitir}
        otra={{ texto: 'Elegir de la galería', onPress: () => void deGaleria() }}
      />
    );
  }

  const ayuda =
    falta === 'reverso' || (tipo === 'deportivas' && fotos.length)
      ? 'Ahora el reverso, de cerca: que se lean el número y el año'
      : falta
        ? 'Acércate a la etiqueta o al código. Suelen estar abajo o atrás'
        : enLote
          ? 'Toma una foto o lee el código de cada artículo'
          : tipo === 'pokemon'
            ? 'La carta completa, con el nombre y el número a la vista'
            : tipo === 'deportivas'
              ? 'Primero el frente de la tarjeta'
              : fotos.length
                ? 'Si le tomas también la etiqueta, es más seguro'
                : 'Tómale foto o apunta al código de barras';

  return (
    <View style={styles.pantalla}>
      <CameraView
        ref={camara}
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: [...CODIGOS] }}
        onBarcodeScanned={tipo === 'aparatos' ? alLeerCodigo : undefined}
      />
      <View pointerEvents="none" style={styles.guia}>
        {ESQUINAS.map((e, i) => (
          <View key={i} style={[styles.esquina, e]} />
        ))}
      </View>

      <SafeAreaView style={styles.capa} pointerEvents="box-none">
        <BarraCamara
          tipo={tipo}
          onTipo={
            falta || enLote
              ? null
              : (t) => {
                  // Las fotos son de una cosa o de la otra, no se mezclan.
                  setFotos([]);
                  setTipo(t);
                }
          }
        />
        <View style={styles.abajo}>
          <Globo>
            <TextoGlobo texto={aviso ?? ayuda} />
          </Globo>
          {fotos.length ? (
            <View style={styles.bandeja}>
              <View style={styles.miniaturas}>
                {fotos.map((uri, i) => (
                  <Pressable key={uri} accessibilityRole="button" accessibilityLabel={`Quitar foto ${i + 1}`} hitSlop={2} onPress={() => setFotos((f) => f.filter((x) => x !== uri))}>
                    <Image source={{ uri }} style={styles.miniatura} contentFit="cover" />
                    <View style={styles.quitar}>
                      <X size={12} color="#FFFFFF" />
                    </View>
                  </Pressable>
                ))}
              </View>
              <View style={styles.botones}>
                {tipo === 'aparatos' && fotos.length > 1 ? (
                  <BotonBandeja
                    texto={`Son ${fotos.length} distintos`}
                    onPress={() => {
                      alLote(fotos);
                      router.replace('/lote');
                    }}
                  />
                ) : null}
                <BotonBandeja principal texto={tipo === 'deportivas' ? 'Buscar sin reverso' : fotos.length > 1 ? 'Es el mismo' : 'Ver precios'} onPress={() => verResultado(fotos.slice(0, MAXIMO[tipo]))} />
              </View>
            </View>
          ) : lote.length && tipo === 'aparatos' && !falta ? (
            <View style={[styles.bandeja, styles.botones]}>
              <BotonBandeja principal={enLote} texto={`Ver el lote (${lote.length})`} onPress={() => router.replace('/lote')} />
            </View>
          ) : null}
          <ControlesCamara
            modo="foto"
            onModo={falta || enLote ? null : enVivo}
            tipo={tipo}
            onGaleria={() => void deGaleria()}
            onFoto={() => void tomarFoto()}
            etiquetaFoto="Tomar foto"
            lista={!ocupado}
          />
        </View>
      </SafeAreaView>
    </View>
  );
}

function BotonBandeja({ texto, principal = false, onPress }: { texto: string; principal?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.boton, { backgroundColor: principal ? C.primario : C.superficieAlta, opacity: pressed ? 0.8 : 1 }]}>
      <ThemedText type="cuerpoFuerte" style={{ color: C.texto }}>
        {texto}
      </ThemedText>
    </Pressable>
  );
}

const ESQUINAS = [
  { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 14 },
  { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 14 },
  { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 14 },
  { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 14 },
];

const styles = StyleSheet.create({
  pantalla: {
    flex: 1,
    backgroundColor: '#000000',
  },
  capa: {
    flex: 1,
    justifyContent: 'space-between',
  },
  guia: {
    position: 'absolute',
    top: '20%',
    left: '12%',
    right: '12%',
    bottom: '42%',
  },
  esquina: {
    position: 'absolute',
    width: 36,
    height: 36,
    borderColor: 'rgba(255,255,255,0.85)',
  },
  // Sobre una imagen clara el texto blanco no se leía.
  abajo: {
    gap: Spacing.md,
    paddingTop: Spacing.md,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  bandeja: {
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
  },
  miniaturas: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  miniatura: {
    width: TocableMinimo,
    height: TocableMinimo,
    borderRadius: Radius.sm,
  },
  quitar: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  botones: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  boton: {
    flex: 1,
    minHeight: TocableMinimo,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.pildora,
    paddingHorizontal: Spacing.md,
  },
});
