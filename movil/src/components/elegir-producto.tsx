/** Nombre de un artículo, con sugerencias de lo que ya tienes guardado en el celular: sin señal y sin gastar búsquedas. */
import { Check, Plus } from '@/components/iconos';
import { Pressable, StyleSheet, View } from 'react-native';

import { Campo, EntradaTexto } from '@/components/formulario';
import { ThemedText } from '@/components/themed-text';
import { IconSize, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type Sugerencia = { id: string; nombre: string; nota: string };

export function ElegirProducto({
  etiqueta,
  nombre,
  onNombre,
  elegida,
  onElegir,
  sugerencias,
  autoFocus,
}: {
  etiqueta: string;
  nombre: string;
  onNombre: (v: string) => void;
  elegida: Sugerencia | null;
  onElegir: (s: Sugerencia | null) => void;
  /** Las que van con lo escrito. */
  sugerencias: Sugerencia[];
  autoFocus?: boolean;
}) {
  const theme = useTheme();
  const escribe = nombre.trim().length >= 2;

  return (
    <Campo etiqueta={etiqueta}>
      {elegida ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${elegida.nombre}, ${elegida.nota}. Toca para cambiarlo`}
          onPress={() => onElegir(null)}
          style={({ pressed }) => [styles.elegida, { backgroundColor: theme.superficie, borderColor: theme.primario, opacity: pressed ? 0.7 : 1 }]}>
          <Check size={IconSize.sm} color={theme.enlace} />
          <View style={{ flex: 1 }}>
            <ThemedText type="cuerpoFuerte">{elegida.nombre}</ThemedText>
            <ThemedText type="chico" themeColor="textoSecundario">
              {elegida.nota} · toca para cambiarlo
            </ThemedText>
          </View>
        </Pressable>
      ) : (
        <>
          <EntradaTexto etiqueta="Nombre del artículo" valor={nombre} onCambio={onNombre} placeholder="Ej. PlayStation 5 Slim" autoFocus={autoFocus} maxLength={120} />
          {escribe
            ? sugerencias.map((s) => (
                <Pressable
                  key={s.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Usar ${s.nombre}, ${s.nota}`}
                  onPress={() => onElegir(s)}
                  style={({ pressed }) => [styles.sugerencia, { backgroundColor: theme.superficie, opacity: pressed ? 0.7 : 1 }]}>
                  <ThemedText numberOfLines={2}>{s.nombre}</ThemedText>
                  <ThemedText type="chico" themeColor="textoSecundario">
                    {s.nota}
                  </ThemedText>
                </Pressable>
              ))
            : null}
          {escribe && sugerencias.length ? (
            <View style={styles.nuevo}>
              <Plus size={14} color={theme.textoTenue} />
              <ThemedText type="chico" themeColor="textoTenue">
                Si no está en la lista, se guarda como nuevo.
              </ThemedText>
            </View>
          ) : null}
        </>
      )}
    </Campo>
  );
}

const styles = StyleSheet.create({
  elegida: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: TocableMinimo,
    borderWidth: 1.5,
    borderRadius: Radius.md,
    padding: Spacing.md,
  },
  sugerencia: {
    justifyContent: 'center',
    minHeight: TocableMinimo,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  nuevo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
});
