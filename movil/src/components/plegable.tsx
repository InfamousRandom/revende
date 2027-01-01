/** Renglón con su dato a la derecha; si tiene más que mostrar, se abre al tocarlo. Así una pantalla enseña primero lo importante. */
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { ChevronDown, ChevronUp, type LucideIcon } from '@/components/iconos';
import { ThemedText } from '@/components/themed-text';
import { IconSize, Spacing, TocableMinimo, type ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function Plegable({
  titulo,
  detalle,
  valor,
  color = 'texto',
  Icono,
  cargando = false,
  primero = false,
  children,
}: {
  titulo: string;
  detalle?: string | null;
  /** Lo que se lee de un vistazo, a la derecha. */
  valor?: string | null;
  color?: ThemeColor;
  Icono?: LucideIcon;
  /** Todavía no contesta. */
  cargando?: boolean;
  /** El primero de una tarjeta no lleva línea arriba. */
  primero?: boolean;
  children?: ReactNode;
}) {
  const theme = useTheme();
  const [abierto, setAbierto] = useState(false);
  const Flecha = abierto ? ChevronUp : ChevronDown;

  return (
    <View style={!primero && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.borde }}>
      <Pressable
        accessibilityRole={children ? 'button' : 'text'}
        accessibilityLabel={[titulo, cargando ? 'buscando' : valor, detalle].filter(Boolean).join(', ')}
        aria-expanded={children ? abierto : undefined}
        disabled={!children}
        onPress={() => setAbierto((v) => !v)}
        style={({ pressed }) => [styles.renglon, { opacity: pressed ? 0.6 : 1 }]}>
        {Icono ? <Icono size={IconSize.sm} color={theme.textoSecundario} /> : null}
        <View style={{ flex: 1, gap: 2 }}>
          <ThemedText type="cuerpoFuerte">{titulo}</ThemedText>
          {detalle ? (
            <ThemedText type="chico" themeColor="textoSecundario">
              {detalle}
            </ThemedText>
          ) : null}
        </View>
        {cargando ? <ActivityIndicator size="small" color={theme.textoTenue} /> : null}
        {valor ? (
          <ThemedText type="precio" themeColor={color} aria-live="polite">
            {valor}
          </ThemedText>
        ) : null}
        {children ? <Flecha size={IconSize.sm} color={theme.textoTenue} /> : null}
      </Pressable>
      {abierto && children ? (
        <Animated.View entering={FadeIn.duration(180)} style={styles.contenido}>
          {children}
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  renglon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: TocableMinimo + 12,
    paddingVertical: Spacing.sm,
  },
  contenido: {
    gap: Spacing.md,
    paddingBottom: Spacing.lg,
  },
});
