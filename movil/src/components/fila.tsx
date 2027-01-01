/** El renglón de todas las listas: qué es, el detalle y, a la derecha, el precio. */
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ChevronRight, Package, X, type LucideIcon } from '@/components/iconos';
import { ThemedText } from '@/components/themed-text';
import { IconSize, Radius, Spacing, TocableMinimo, type ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function Fila({
  imagen,
  titulo,
  detalle,
  colorDetalle = 'textoSecundario',
  valor,
  nota,
  colorNota = 'textoSecundario',
  cargando = false,
  onPress,
  onQuitar,
}: {
  imagen: ReactNode;
  titulo: string;
  detalle?: string | null;
  colorDetalle?: ThemeColor;
  valor?: string | null;
  /** Debajo del precio: ganancia, de dónde sale… */
  nota?: string | null;
  colorNota?: ThemeColor;
  cargando?: boolean;
  onPress?: () => void;
  onQuitar?: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.fila}>
      <Pressable
        accessibilityRole={onPress ? 'button' : 'text'}
        accessibilityLabel={[titulo, valor, nota, detalle].filter(Boolean).join(', ')}
        disabled={!onPress}
        onPress={onPress}
        style={({ pressed }) => [styles.datos, { opacity: pressed ? 0.7 : 1 }]}>
        {imagen}
        <View style={{ flex: 1, gap: 2 }}>
          <ThemedText type="cuerpoFuerte" numberOfLines={2}>
            {titulo}
          </ThemedText>
          {detalle ? (
            <ThemedText type="chico" themeColor={colorDetalle} numberOfLines={2}>
              {detalle}
            </ThemedText>
          ) : null}
        </View>
        {cargando ? <ActivityIndicator size="small" color={theme.textoTenue} /> : null}
        {valor || nota ? (
          <View style={{ alignItems: 'flex-end' }}>
            {valor ? <ThemedText type="precio">{valor}</ThemedText> : null}
            {nota ? (
              <ThemedText type="chico" themeColor={colorNota}>
                {nota}
              </ThemedText>
            ) : null}
          </View>
        ) : null}
      </Pressable>
      {onQuitar ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Quitar ${titulo}`} onPress={onQuitar} style={({ pressed }) => [styles.quitar, { opacity: pressed ? 0.6 : 1 }]}>
          <X size={IconSize.sm} color={theme.textoTenue} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Foto del celular, o un ícono si no tiene. */
export function FotoDeFila({ uri, Icono = Package }: { uri: string | null; Icono?: LucideIcon }) {
  const theme = useTheme();
  const estilo = [styles.foto, { backgroundColor: theme.superficieAlta }];
  return uri ? (
    <Image source={{ uri }} style={estilo} contentFit="cover" />
  ) : (
    <View style={estilo}>
      <Icono size={IconSize.md} color={theme.textoTenue} strokeWidth={1.5} />
    </View>
  );
}

/** Renglón de una tarjeta que lleva a otra pantalla o abre algo. `primero`: no lleva línea arriba. */
export function IrA({
  Icono,
  texto,
  detalle,
  color = 'texto',
  primero = false,
  onPress,
}: {
  Icono: LucideIcon;
  texto: string;
  detalle?: string | null;
  color?: ThemeColor;
  primero?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[texto, detalle].filter(Boolean).join('. ')}
      onPress={onPress}
      style={({ pressed }) => [styles.irA, !primero && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.borde }, { opacity: pressed ? 0.6 : 1 }]}>
      <Icono size={IconSize.sm} color={color === 'texto' ? theme.textoSecundario : theme[color]} />
      <View style={{ flex: 1 }}>
        <ThemedText type="cuerpoFuerte" themeColor={color}>
          {texto}
        </ThemedText>
        {detalle ? (
          <ThemedText type="chico" themeColor="textoSecundario" numberOfLines={2}>
            {detalle}
          </ThemedText>
        ) : null}
      </View>
      <ChevronRight size={IconSize.sm} color={theme.textoTenue} />
    </Pressable>
  );
}

/** Título de un grupo de renglones. */
export function TituloLista({ texto, ayuda }: { texto: string; ayuda?: string }) {
  return (
    <View style={styles.titulo}>
      <ThemedText type="cuerpoFuerte" accessibilityRole="header">
        {texto}
      </ThemedText>
      {ayuda ? (
        <ThemedText type="chico" themeColor="textoSecundario">
          {ayuda}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  datos: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 72,
    paddingVertical: Spacing.sm,
  },
  foto: {
    width: 56,
    height: 56,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quitar: {
    width: TocableMinimo,
    height: TocableMinimo,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -Spacing.md,
  },
  irA: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: TocableMinimo + 8,
    paddingVertical: Spacing.sm,
  },
  titulo: {
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.xs,
  },
});
