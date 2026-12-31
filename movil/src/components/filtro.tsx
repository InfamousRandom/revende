/** Buscar entre lo que ya está en el celular: filtra mientras se escribe, sin señal y sin gastar búsquedas de precios. */
import { Search, X } from 'lucide-react-native';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Fonts, IconSize, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function Filtro({ etiqueta, valor, onCambio }: { etiqueta: string; valor: string; onCambio: (v: string) => void }) {
  const theme = useTheme();
  return (
    <View style={[styles.campo, { backgroundColor: theme.superficie }]}>
      <Search size={IconSize.sm} color={theme.textoTenue} />
      <TextInput
        accessibilityLabel={etiqueta}
        value={valor}
        onChangeText={onCambio}
        placeholder={etiqueta}
        placeholderTextColor={theme.textoTenue}
        returnKeyType="search"
        autoCorrect={false}
        style={[styles.entrada, { color: theme.texto }]}
      />
      {valor ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Borrar lo que buscaste" onPress={() => onCambio('')} style={styles.borrar}>
          <X size={IconSize.sm} color={theme.textoSecundario} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  campo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: TocableMinimo,
    borderRadius: Radius.pildora,
    paddingLeft: Spacing.lg,
  },
  entrada: {
    flex: 1,
    minHeight: TocableMinimo,
    fontFamily: Fonts.regular,
    fontSize: 16,
  },
  borrar: {
    width: TocableMinimo,
    height: TocableMinimo,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
