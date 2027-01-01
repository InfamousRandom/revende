import { TabTrigger, type TabTriggerSlotProps } from 'expo-router/ui';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Package, ReceiptText, ScanLine, type LucideIcon } from '@/components/iconos';
import { ThemedText } from '@/components/themed-text';
import { IconSize, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import { abrirCamara } from '@/datos/preferencias';
import { useTheme } from '@/hooks/use-theme';

/** Lo que tienes, lo que vendiste y, al centro, lo que más se usa: escanear. */
export function BarraInferior() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.barra, { backgroundColor: theme.fondo, borderTopColor: theme.borde, paddingBottom: Math.max(insets.bottom, Spacing.sm) }]}>
      <TabTrigger name="inventario" href="/" asChild>
        <BotonSeccion etiqueta="Inventario" Icono={Package} />
      </TabTrigger>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Escanear con la cámara"
        onPress={() => abrirCamara()}
        style={({ pressed }) => [styles.escanear, { backgroundColor: theme.primario, transform: [{ scale: pressed ? 0.96 : 1 }] }]}>
        <ScanLine size={IconSize.md} color={theme.sobrePrimario} strokeWidth={2.25} />
        <ThemedText type="cuerpoFuerte" style={{ color: theme.sobrePrimario }}>
          Escanear
        </ThemedText>
      </Pressable>

      <TabTrigger name="ventas" href="/ventas" asChild>
        <BotonSeccion etiqueta="Ventas" Icono={ReceiptText} />
      </TabTrigger>
    </View>
  );
}

// La ref que inyecta TabTrigger no hace falta aquí y su tipo no coincide con el de Pressable.
type BotonSeccionProps = Omit<TabTriggerSlotProps, 'ref'> & { etiqueta: string; Icono: LucideIcon };

function BotonSeccion({ etiqueta, Icono, isFocused, ref: _ref, ...props }: BotonSeccionProps & { ref?: unknown }) {
  const theme = useTheme();
  const color = isFocused ? theme.texto : theme.textoTenue;

  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      accessibilityLabel={etiqueta}
      aria-selected={isFocused}
      style={({ pressed }) => [styles.seccion, pressed && styles.presionado]}>
      <Icono size={IconSize.md} color={color} strokeWidth={isFocused ? 2.25 : 1.75} />
      <ThemedText type="etiqueta" numberOfLines={1} style={{ color }}>
        {etiqueta}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  barra: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.sm,
    paddingHorizontal: Spacing.sm,
  },
  seccion: {
    flex: 1,
    minHeight: TocableMinimo,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
  },
  presionado: {
    opacity: 0.6,
  },
  escanear: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.xl,
    borderRadius: Radius.pildora,
  },
});
