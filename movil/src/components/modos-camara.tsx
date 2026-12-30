/** Fila de modos de la cámara, en un solo renglón que se desliza. */
import { useCallback, useRef, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, type ScrollViewInstance } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing, TocableMinimo } from '@/constants/theme';

export type ModoCamara = 'vivo' | 'identificar' | 'codigo' | 'lote' | 'cartas' | 'deportivas';

const MODOS: { id: ModoCamara; nombre: string }[] = [
  { id: 'vivo', nombre: 'EN VIVO' },
  { id: 'identificar', nombre: 'IDENTIFICAR' },
  { id: 'codigo', nombre: 'CÓDIGO' },
  { id: 'lote', nombre: 'LOTE' },
  { id: 'cartas', nombre: 'POKÉMON' },
  { id: 'deportivas', nombre: 'DEPORTIVAS' },
];

export const esModo = (m: string | undefined): m is ModoCamara => MODOS.some((x) => x.id === m);

export function ModosCamara({ actual, onCambio, children }: { actual: ModoCamara; onCambio: (m: ModoCamara) => void; children?: ReactNode }) {
  const fila = useRef<ScrollViewInstance>(null);
  const ancho = useRef(0);
  const lugares = useRef<Partial<Record<ModoCamara, { x: number; ancho: number }>>>({});

  // El modo elegido siempre a la vista, al centro si se puede.
  const centrar = useCallback((m: ModoCamara, animated: boolean) => {
    const l = lugares.current[m];
    if (l && ancho.current) fila.current?.scrollTo({ x: Math.max(0, l.x + l.ancho / 2 - ancho.current / 2), animated });
  }, []);

  return (
    <ScrollView
      ref={fila}
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="tablist"
      onLayout={({ nativeEvent }) => {
        ancho.current = nativeEvent.layout.width;
        centrar(actual, false);
      }}
      style={styles.fila}
      contentContainerStyle={styles.contenido}>
      {MODOS.map((m) => (
        <Pressable
          key={m.id}
          accessibilityRole="tab"
          accessibilityLabel={m.nombre}
          aria-selected={actual === m.id}
          onLayout={({ nativeEvent: { layout } }) => {
            lugares.current[m.id] = { x: layout.x, ancho: layout.width };
            if (m.id === actual) centrar(m.id, false);
          }}
          onPress={() => {
            centrar(m.id, true);
            if (m.id !== actual) onCambio(m.id);
          }}
          style={({ pressed }) => [styles.modo, { opacity: pressed ? 0.6 : 1 }]}>
          <ThemedText type="cuerpoFuerte" style={{ color: actual === m.id ? '#FFFFFF' : 'rgba(255,255,255,0.6)' }}>
            {m.nombre}
          </ThemedText>
        </Pressable>
      ))}
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fila: {
    flexGrow: 0,
    // Sobre una imagen clara el texto blanco no se leía.
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  contenido: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.sm,
  },
  modo: {
    minHeight: TocableMinimo,
    paddingHorizontal: Spacing.md,
    justifyContent: 'center',
  },
});
