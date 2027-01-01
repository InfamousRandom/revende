/** Lo que tienen igual las dos cámaras, para que al cambiar de una a otra todo quede en el mismo lugar. Siempre en oscuro. */
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Camera, CameraOff, Images, Keyboard, X, type LucideIcon } from '@/components/iconos';
import { PantallaVacia } from '@/components/pantalla-vacia';
import { Segmentos } from '@/components/segmentos';
import { ThemedText } from '@/components/themed-text';
import { Boton } from '@/components/ui';
import { Colors, IconSize, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import { preferir, type ModoCamara } from '@/datos/preferencias';
import { TIPOS_VIVO, type TipoVivo } from '@/datos/tarjetas-vivo';
import { useTheme } from '@/hooks/use-theme';

const C = Colors.dark;
const MODOS: { id: ModoCamara; nombre: string }[] = [
  { id: 'vivo', nombre: 'En vivo' },
  { id: 'foto', nombre: 'Foto' },
];

/** Arriba: cerrar y qué se busca. */
export function BarraCamara({ tipo, onTipo }: { tipo: TipoVivo; onTipo: ((t: TipoVivo) => void) | null }) {
  return (
    <View style={styles.barra}>
      <BotonCamara etiqueta="Cerrar" Icono={X} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <View style={{ flex: 1 }}>
        {onTipo ? (
          <Segmentos
            enCamara
            etiqueta="Qué buscas"
            opciones={TIPOS_VIVO}
            actual={tipo}
            onCambio={(t) => {
              preferir({ tipo: t });
              onTipo(t);
            }}
          />
        ) : null}
      </View>
    </View>
  );
}

/** Abajo: galería, tomar la foto y escribir; y entre qué cámaras cambiar. */
export function ControlesCamara({
  modo,
  onModo,
  tipo,
  onGaleria,
  onFoto,
  etiquetaFoto,
  lista,
}: {
  modo: ModoCamara;
  /** null = ahora no se puede cambiar. */
  onModo: ((m: ModoCamara) => void) | null;
  tipo: TipoVivo;
  onGaleria: () => void;
  onFoto: () => void;
  etiquetaFoto: string;
  /** Ya se puede tomar. */
  lista: boolean;
}) {
  return (
    <View style={{ gap: Spacing.sm }}>
      <View style={styles.controles}>
        <ConNombre nombre="Galería" Icono={Images} onPress={onGaleria} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={etiquetaFoto}
          aria-disabled={!lista}
          disabled={!lista}
          onPress={onFoto}
          style={({ pressed }) => [styles.disparador, { transform: [{ scale: pressed ? 0.94 : 1 }], opacity: lista ? 1 : 0.5 }]}>
          <View style={styles.disparadorInterior} />
        </Pressable>
        <ConNombre nombre="Escribir" Icono={Keyboard} onPress={() => router.replace({ pathname: '/buscar', params: { tipo } })} />
      </View>
      <View style={styles.modos}>
        {onModo ? (
          <Segmentos
            enCamara
            etiqueta="Cámara"
            opciones={MODOS}
            actual={modo}
            onCambio={(m) => {
              preferir({ camara: m });
              onModo(m);
            }}
          />
        ) : null}
      </View>
    </View>
  );
}

export function BotonCamara({ etiqueta, Icono, activo = false, onPress }: { etiqueta: string; Icono: LucideIcon; activo?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={etiqueta}
      aria-pressed={activo}
      onPress={onPress}
      style={({ pressed }) => [styles.redondo, { backgroundColor: activo ? C.texto : 'rgba(21,27,46,0.9)', opacity: pressed ? 0.6 : 1 }]}>
      <Icono size={IconSize.md} color={activo ? C.fondo : C.texto} />
    </Pressable>
  );
}

function ConNombre({ nombre, Icono, onPress }: { nombre: string; Icono: LucideIcon; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={nombre} onPress={onPress} style={({ pressed }) => [styles.conNombre, { opacity: pressed ? 0.6 : 1 }]}>
      <Icono size={IconSize.md} color={C.texto} />
      <ThemedText type="etiqueta" style={{ color: C.texto }}>
        {nombre}
      </ThemedText>
    </Pressable>
  );
}

/** Qué hacer ahora, sobre la imagen. */
export function Globo({ children }: { children: ReactNode }) {
  return (
    <View style={styles.globo} aria-live="polite">
      {children}
    </View>
  );
}

export function TextoGlobo({ texto }: { texto: string }) {
  return (
    <ThemedText type="chico" style={styles.textoGlobo}>
      {texto}
    </ThemedText>
  );
}

/** No hay permiso o no abrió: qué pasó y qué sí se puede hacer. */
export function SinCamara({
  titulo,
  texto,
  detalle,
  accion,
  otra,
}: {
  titulo: string;
  texto: string;
  detalle?: string;
  accion: { texto: string; onPress: () => void };
  otra?: { texto: string; onPress: () => void };
}) {
  const theme = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.fondo }}>
      <PantallaVacia Icono={CameraOff} titulo={titulo} texto={texto} />
      <View style={{ padding: Spacing.lg, gap: Spacing.md }}>
        <Boton texto={accion.texto} Icono={Camera} onPress={accion.onPress} />
        {otra ? <Boton texto={otra.texto} variante="secundario" onPress={otra.onPress} /> : null}
        <Boton texto="Escribir el nombre" variante="secundario" Icono={Keyboard} onPress={() => router.replace('/buscar')} />
        <Boton texto="Cerrar" variante="secundario" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        {detalle ? (
          <ThemedText type="etiqueta" selectable numberOfLines={6} themeColor="textoSecundario" style={{ textAlign: 'center' }}>
            Detalle: {detalle}
          </ThemedText>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  barra: {
    height: 56,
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
  controles: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
  },
  conNombre: {
    width: 72,
    minHeight: TocableMinimo + 8,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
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
  // Siempre del mismo alto, para que nada brinque.
  modos: {
    alignSelf: 'center',
    width: 220,
    height: TocableMinimo,
    marginBottom: Spacing.sm,
  },
  globo: {
    alignSelf: 'center',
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
});
