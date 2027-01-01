/** Unas cuantas fotos que todavía no se guardan: se agregan de la cámara o la galería y se quitan con la ✕. */
import { Image } from 'expo-image';
import { Camera, ImagePlus, Images, X } from '@/components/iconos';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Campo, MensajeError } from '@/components/formulario';
import { Hoja, OpcionMenu } from '@/components/hoja';
import { ThemedText } from '@/components/themed-text';
import { IconSize, Radius, Spacing } from '@/constants/theme';
import { pedirFotos, type Origen } from '@/datos/fotos';
import { useTheme } from '@/hooks/use-theme';

export function ElegirFotos({ uris, onCambio, maximo }: { uris: string[]; onCambio: (uris: string[]) => void; maximo: number }) {
  const theme = useTheme();
  const [abierta, setAbierta] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const agregar = async (origen: Origen) => {
    setAbierta(false);
    const elegidas = await pedirFotos(origen, maximo - uris.length);
    setError(elegidas.error);
    if (elegidas.uris.length) onCambio([...uris, ...elegidas.uris]);
  };

  return (
    <Campo etiqueta="Fotos" ayuda={`Hasta ${maximo}. La primera es la portada.`}>
      <View style={styles.tira}>
        {uris.map((uri, i) => (
          <View key={uri}>
            <Image source={{ uri }} style={[styles.foto, { backgroundColor: theme.superficieAlta }]} contentFit="cover" accessibilityLabel={`Foto ${i + 1}`} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Quitar la foto ${i + 1}`}
              hitSlop={12}
              onPress={() => onCambio(uris.filter((u) => u !== uri))}
              style={[styles.quitar, { backgroundColor: theme.texto }]}>
              <X size={14} color={theme.fondo} />
            </Pressable>
          </View>
        ))}
        {uris.length < maximo ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Agregar fotos"
            onPress={() => setAbierta(true)}
            style={({ pressed }) => [styles.foto, styles.agregar, { borderColor: theme.borde, opacity: pressed ? 0.6 : 1 }]}>
            <ImagePlus size={IconSize.md} color={theme.textoSecundario} />
            <ThemedText type="etiqueta" themeColor="textoSecundario">
              Agregar
            </ThemedText>
          </Pressable>
        ) : null}
      </View>
      <MensajeError error={error} />

      <Hoja visible={abierta} titulo="Agregar fotos" onCerrar={() => setAbierta(false)}>
        <OpcionMenu texto="Tomar una foto" Icono={Camera} onPress={() => agregar('camara')} />
        <OpcionMenu texto="Elegir de la galería" Icono={Images} onPress={() => agregar('galeria')} />
      </Hoja>
    </Campo>
  );
}

const styles = StyleSheet.create({
  tira: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  foto: {
    width: 88,
    height: 88,
    borderRadius: Radius.md,
  },
  agregar: {
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
  },
  quitar: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 24,
    height: 24,
    borderRadius: Radius.pildora,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
