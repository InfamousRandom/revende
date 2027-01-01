/** Hoja que sube desde abajo (como en SellRaze) para capturas rápidas y menús de acciones. Si lo de adentro no cabe, se desliza. */
import { X } from '@/components/iconos';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Campo } from '@/components/formulario';
import { ThemedText } from '@/components/themed-text';
import { Fonts, IconSize, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function Hoja({
  visible,
  titulo,
  onCerrar,
  children,
}: {
  visible: boolean;
  titulo: string;
  onCerrar: () => void;
  children: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCerrar} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.fondo}>
        <Pressable accessibilityLabel="Cerrar" style={[StyleSheet.absoluteFill, { backgroundColor: theme.velo }]} onPress={onCerrar} />
        <View
          style={[styles.hoja, { backgroundColor: theme.fondo, paddingBottom: Math.max(insets.bottom, Spacing.lg) }]}
          accessibilityViewIsModal>
          <View style={[styles.agarradera, { backgroundColor: theme.borde }]} />
          <View style={styles.encabezado}>
            <ThemedText type="subtitulo" accessibilityRole="header" style={{ flex: 1 }}>
              {titulo}
            </ThemedText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cerrar"
              onPress={onCerrar}
              hitSlop={8}
              style={({ pressed }) => [styles.cerrar, { backgroundColor: theme.superficie, opacity: pressed ? 0.6 : 1 }]}>
              <X size={IconSize.sm} color={theme.texto} />
            </Pressable>
          </View>
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: Spacing.lg }} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Campo de pesos con etiqueta visible (solo dígitos). */
export function CampoPesos({
  etiqueta,
  valor,
  onCambio,
  autoFocus,
  enTarjeta = false,
}: {
  etiqueta: string;
  valor: string;
  onCambio: (v: string) => void;
  autoFocus?: boolean;
  /** Dentro de una tarjeta se perdería: usa el fondo de la pantalla. */
  enTarjeta?: boolean;
}) {
  const theme = useTheme();
  return (
    <Campo etiqueta={etiqueta}>
      <View style={[styles.campo, { borderColor: theme.borde, backgroundColor: enTarjeta ? theme.fondo : theme.superficie }]}>
        <ThemedText themeColor="textoTenue">$</ThemedText>
        <TextInput
          accessibilityLabel={etiqueta}
          value={valor}
          onChangeText={(t) => onCambio(t.replace(/\D/g, ''))}
          keyboardType="number-pad"
          inputMode="numeric"
          autoFocus={autoFocus}
          style={[styles.entrada, { color: theme.texto }]}
        />
      </View>
    </Campo>
  );
}

/** Fila tocable de un menú de acciones; `peligro` la pinta en rojo (borrar). */
export function OpcionMenu({
  texto,
  Icono,
  onPress,
  peligro,
}: {
  texto: string;
  Icono: React.ComponentType<{ size?: number; color?: string }>;
  onPress: () => void;
  peligro?: boolean;
}) {
  const theme = useTheme();
  const color = peligro ? theme.peligro : theme.texto;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={texto}
      onPress={onPress}
      style={({ pressed }) => [styles.opcion, { backgroundColor: theme.superficie, opacity: pressed ? 0.7 : 1 }]}>
      <Icono size={IconSize.md} color={color} />
      <ThemedText type="cuerpoFuerte" style={{ color }}>
        {texto}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fondo: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  hoja: {
    maxHeight: '92%',
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    gap: Spacing.lg,
  },
  agarradera: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: Radius.pildora,
  },
  encabezado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  cerrar: {
    width: 40,
    height: 40,
    borderRadius: Radius.pildora,
    alignItems: 'center',
    justifyContent: 'center',
  },
  campo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    minHeight: TocableMinimo,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
  },
  entrada: {
    flex: 1,
    minWidth: 0,
    fontFamily: Fonts.seminegrita,
    fontSize: 18,
    minHeight: TocableMinimo,
  },
  opcion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: TocableMinimo + 8,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.lg,
  },
});
