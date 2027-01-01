/** Piezas de los formularios: etiqueta siempre visible, entrada de texto y el error cerca de lo que falta. */
import { useState, type ReactNode } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Boton } from '@/components/ui';
import { Fonts, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function Campo({ etiqueta, ayuda, children }: { etiqueta: string; ayuda?: string; children: ReactNode }) {
  return (
    <View style={{ gap: Spacing.sm }}>
      <View>
        <ThemedText type="cuerpoFuerte">{etiqueta}</ThemedText>
        {ayuda ? (
          <ThemedText type="chico" themeColor="textoSecundario">
            {ayuda}
          </ThemedText>
        ) : null}
      </View>
      {children}
    </View>
  );
}

type Entrada = Pick<TextInputProps, 'placeholder' | 'autoFocus' | 'autoCapitalize' | 'autoCorrect' | 'maxLength' | 'inputMode'> & {
  etiqueta: string;
  valor: string;
  onCambio: (v: string) => void;
  multilinea?: boolean;
  /** Alto de lo que se escribe en varios renglones. */
  alto?: number;
};

export function EntradaTexto({ etiqueta, valor, onCambio, multilinea, alto = 96, ...resto }: Entrada) {
  const theme = useTheme();
  return (
    <TextInput
      accessibilityLabel={etiqueta}
      value={valor}
      onChangeText={onCambio}
      placeholderTextColor={theme.textoTenue}
      multiline={multilinea}
      style={[
        styles.entrada,
        multilinea && [styles.multilinea, { minHeight: alto }],
        { color: theme.texto, backgroundColor: theme.superficie, borderColor: theme.borde },
      ]}
      {...resto}
    />
  );
}

export function MensajeError({ error }: { error: string | null }) {
  const theme = useTheme();
  if (!error) return null;
  return (
    <ThemedText type="chico" accessibilityRole="alert" style={{ color: theme.peligro }}>
      {error}
    </ThemedText>
  );
}

/** Guardar y, encima, lo que falta: sale al tocar el botón y se quita solo en cuanto se corrige. */
export function BotonGuardar({
  texto,
  falta,
  error,
  ocupado,
  onPress,
}: {
  texto: string;
  /** Lo que todavía no se ha llenado, o null si ya está completo. */
  falta: string | null;
  /** Lo que contestó el servidor la última vez. */
  error: string | null;
  ocupado: boolean;
  onPress: () => void;
}) {
  const [revisado, setRevisado] = useState(false);
  return (
    <>
      <MensajeError error={(revisado ? falta : null) ?? error} />
      <Boton
        texto={ocupado ? 'Guardando…' : texto}
        ocupado={ocupado}
        onPress={() => {
          setRevisado(true);
          if (!falta) onPress();
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  entrada: {
    minHeight: TocableMinimo,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    fontFamily: Fonts.regular,
    fontSize: 16,
  },
  multilinea: {
    paddingVertical: Spacing.md,
    textAlignVertical: 'top',
  },
});
