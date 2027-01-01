/** En qué va un artículo que tienes. Se toca el paso al que pasa. */
import { CircleCheck, Handshake, Megaphone, Package, type LucideIcon } from '@/components/iconos';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { IconSize, Radius, Spacing } from '@/constants/theme';
import { NOMBRE_ESTADO, type Estado } from '@/datos/tipos';
import { useTheme } from '@/hooks/use-theme';

export type Paso = Exclude<Estado, 'descartado'>;
const PASOS: [Paso, LucideIcon][] = [
  ['inventario', Package],
  ['publicado', Megaphone],
  ['apartado', Handshake],
  ['vendido', CircleCheck],
];

export function PasosEstado({ actual, ocupado, onElegir }: { actual: Estado; ocupado: boolean; onElegir: (p: Paso) => void }) {
  const theme = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="En qué va" style={[styles.pasos, { backgroundColor: theme.superficie }]}>
      {PASOS.map(([paso, Icono]) => {
        const es = paso === actual;
        const color = es ? theme.fondo : theme.textoSecundario;
        return (
          <Pressable
            key={paso}
            accessibilityRole="radio"
            accessibilityLabel={NOMBRE_ESTADO[paso]}
            aria-checked={es}
            disabled={es || ocupado}
            onPress={() => onElegir(paso)}
            style={({ pressed }) => [styles.paso, { backgroundColor: es ? theme.texto : 'transparent', opacity: pressed || (ocupado && !es) ? 0.6 : 1 }]}>
            <Icono size={IconSize.sm} color={color} />
            <ThemedText type="etiqueta" numberOfLines={1} style={{ color }}>
              {NOMBRE_ESTADO[paso]}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  pasos: {
    flexDirection: 'row',
    gap: Spacing.xs,
    padding: Spacing.xs,
    borderRadius: Radius.lg,
  },
  paso: {
    flex: 1,
    minHeight: 56,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
});
