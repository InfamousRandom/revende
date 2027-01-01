/** Elegir una de pocas opciones, todas a la vista. El mismo en la cámara y al buscar. */
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Colors, Radius, TocableMinimo } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function Segmentos<T extends string>({
  opciones,
  actual,
  onCambio,
  etiqueta,
  enCamara = false,
}: {
  opciones: readonly { id: T; nombre: string }[];
  actual: T;
  onCambio: (id: T) => void;
  /** Qué se está eligiendo, para el lector de pantalla. */
  etiqueta: string;
  /** Sobre la cámara siempre va en oscuro. */
  enCamara?: boolean;
}) {
  const delTema = useTheme();
  const theme = enCamara ? Colors.dark : delTema;
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={etiqueta} style={[styles.fondo, { backgroundColor: enCamara ? 'rgba(21,27,46,0.9)' : theme.superficie }]}>
      {opciones.map((o) => {
        const es = o.id === actual;
        return (
          <Pressable
            key={o.id}
            accessibilityRole="radio"
            accessibilityLabel={o.nombre}
            aria-checked={es}
            onPress={() => (es ? undefined : onCambio(o.id))}
            style={({ pressed }) => [styles.opcion, { opacity: pressed ? 0.7 : 1 }]}>
            <View style={[styles.pastilla, { backgroundColor: es ? theme.texto : 'transparent' }]}>
              <ThemedText type="chico" numberOfLines={1} style={{ color: es ? theme.fondo : theme.textoSecundario }}>
                {o.nombre}
              </ThemedText>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  fondo: {
    flexDirection: 'row',
    borderRadius: Radius.pildora,
    paddingHorizontal: 4,
  },
  // Se toca en todo el alto, aunque lo pintado sea más bajo.
  opcion: {
    flex: 1,
    minHeight: TocableMinimo,
    justifyContent: 'center',
  },
  pastilla: {
    minHeight: 40,
    borderRadius: Radius.pildora,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
});
