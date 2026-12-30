import { router } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { IconSize, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Marco de cada sección: fondo del tema, margen seguro arriba, título grande y una acción opcional. */
export function Pantalla({ titulo, accion, children }: { titulo: string; accion?: ReactNode; children: ReactNode }) {
  const theme = useTheme();

  return (
    <SafeAreaView edges={['top']} style={[styles.contenedor, { backgroundColor: theme.fondo }]}>
      <View style={styles.encabezado}>
        <ThemedText type="titulo" accessibilityRole="header" style={{ flex: 1 }}>
          {titulo}
        </ThemedText>
        {accion}
      </View>
      {children}
    </SafeAreaView>
  );
}

/** Pantalla a la que se entra desde otra: botón de regresar y título chico. */
export function PantallaInterior({ titulo, children }: { titulo: string; children: ReactNode }) {
  const theme = useTheme();

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.contenedor, { backgroundColor: theme.fondo }]}>
      <View style={styles.barra}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Regresar"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          style={({ pressed }) => [styles.regresar, { backgroundColor: theme.superficie, opacity: pressed ? 0.6 : 1 }]}>
          <ChevronLeft size={IconSize.md} color={theme.texto} />
        </Pressable>
        <ThemedText type="subtitulo" accessibilityRole="header" style={{ flex: 1 }}>
          {titulo}
        </ThemedText>
      </View>
      {children}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    flex: 1,
  },
  encabezado: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.sm,
    gap: Spacing.md,
  },
  barra: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
  },
  regresar: {
    width: TocableMinimo,
    height: TocableMinimo,
    borderRadius: Radius.pildora,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
