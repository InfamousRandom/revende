import { router } from 'expo-router';
import { ChevronLeft, X } from '@/components/iconos';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BotonGuardar } from '@/components/formulario';
import { ThemedText } from '@/components/themed-text';
import { BotonRedondo } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** A la pantalla de antes; si la app se abrió directo aquí, al inventario. */
export const regresar = () => (router.canGoBack() ? router.back() : router.replace('/'));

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

/** La barra de arriba de las pantallas interiores: cerrar o regresar, título y lo que se pueda hacer. */
export function BarraSuperior({
  titulo = '',
  cerrar = false,
  onSalir = regresar,
  children,
}: {
  titulo?: string;
  /** Con ✕ en vez de la flecha. */
  cerrar?: boolean;
  onSalir?: () => void;
  children?: ReactNode;
}) {
  return (
    <View style={styles.barra}>
      <BotonRedondo etiqueta={cerrar ? 'Cerrar' : 'Regresar'} Icono={cerrar ? X : ChevronLeft} onPress={onSalir} />
      <ThemedText type="subtitulo" accessibilityRole="header" numberOfLines={1} style={{ flex: 1 }}>
        {titulo}
      </ThemedText>
      {children}
    </View>
  );
}

/** Pantalla a la que se entra desde otra: botón de regresar y título chico. */
export function PantallaInterior({ titulo, accion, children }: { titulo: string; accion?: ReactNode; children: ReactNode }) {
  const theme = useTheme();

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.contenedor, { backgroundColor: theme.fondo }]}>
      <BarraSuperior titulo={titulo}>{accion}</BarraSuperior>
      {children}
    </SafeAreaView>
  );
}

/** Formulario: se cierra con la ✕ y se guarda con el botón de abajo, donde también sale lo que falte. */
export function PantallaFormulario({
  titulo,
  boton,
  ocupado,
  falta,
  error,
  onGuardar,
  children,
}: {
  titulo: string;
  boton: string;
  ocupado: boolean;
  falta: string | null;
  error: string | null;
  onGuardar: () => void;
  children: ReactNode;
}) {
  const theme = useTheme();

  return (
    <SafeAreaView edges={['top']} style={[styles.contenedor, { backgroundColor: theme.fondo }]}>
      <BarraSuperior titulo={titulo} cerrar />
      {/* También en Android: la pantalla ya no se encoge sola cuando sale el teclado. */}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.formulario} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
        <SafeAreaView edges={['bottom']} style={[styles.guardar, { borderTopColor: theme.borde, backgroundColor: theme.fondo }]}>
          <BotonGuardar texto={boton} falta={falta} error={error} ocupado={ocupado} onPress={onGuardar} />
        </SafeAreaView>
      </KeyboardAvoidingView>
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
  formulario: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xxl,
    gap: Spacing.xl,
  },
  guardar: {
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
