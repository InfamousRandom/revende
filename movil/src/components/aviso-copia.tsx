/** Sin señal se ve lo último guardado en el celular: aquí se dice de cuándo es. */
import { CloudOff } from '@/components/iconos';
import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { IconSize, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import { useArticulos } from '@/datos/articulos';
import { haceCuanto } from '@/datos/formato';
import { useTheme } from '@/hooks/use-theme';

export function AvisoCopia() {
  const theme = useTheme();
  const { error, sincronizado, cargando, recargar } = useArticulos();
  if (!error || !sincronizado) return null;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={cargando}
      onPress={recargar}
      style={({ pressed }) => [styles.aviso, { backgroundColor: theme.superficie, opacity: pressed || cargando ? 0.6 : 1 }]}>
      <CloudOff size={IconSize.sm} color={theme.textoSecundario} />
      <ThemedText type="chico" style={{ flex: 1 }}>
        No se pudo actualizar. Ves lo guardado {haceCuanto(sincronizado)}. <ThemedText type="chico" themeColor="enlace">Reintentar</ThemedText>
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  aviso: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: TocableMinimo,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
});
