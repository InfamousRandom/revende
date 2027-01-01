/** Confirmar o corregir el modelo que la app reconoció por la foto. */
import { ChevronRight, PencilLine, ScanText } from '@/components/iconos';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Boton } from '@/components/ui';
import { Fonts, IconSize, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import type { Resultado } from '@/datos/busqueda';
import { mismoModelo } from '@/datos/ventas';
import { useTheme } from '@/hooks/use-theme';

export function ElegirModelo({
  r,
  onElegir,
  onEtiqueta,
  otro = false,
}: {
  r: Pick<Resultado, 'nombre' | 'familia' | 'sinModelo' | 'opciones' | 'ebay'>;
  onElegir: (nombre: string) => void;
  onEtiqueta?: () => void;
  /** Ya se sabe que no es el que se propuso: no se vuelve a ofrecer. */
  otro?: boolean;
}) {
  const theme = useTheme();
  const nada = !r.opciones.length && !(r.ebay?.versiones ?? []).length;
  const [escribiendo, setEscribiendo] = useState(otro && nada);
  const [texto, setTexto] = useState(otro ? r.nombre : '');
  const escrito = texto.replace(/\s+/g, ' ').trim();
  // Otras versiones que se anuncian con el mismo nombre, si la IA no las propuso ya.
  const versiones = (r.ebay?.versiones ?? []).filter((v) => ![r.nombre, ...r.opciones.map((o) => o.nombre)].some((n) => mismoModelo(n, v.nombre))).slice(0, 3);

  return (
    <View style={{ gap: Spacing.sm }}>
      <ThemedText type="chico" themeColor="textoSecundario">
        {otro
          ? nada
            ? 'Escribe la marca y el modelo.'
            : 'Elige cuál es o escríbelo.'
          : r.sinModelo
          ? 'En las fotos no se alcanza a ver el modelo. Toma de cerca la etiqueta de abajo o de atrás, o escríbelo.'
          : r.familia
          ? 'Por la foto no se distingue la versión. ¿Cuál es? Si no sabes, búscala en la etiqueta.'
          : versiones.length
          ? 'Lo reconocimos solo por cómo se ve, y hay versiones con otro precio. ¿Cuál es?'
          : 'Lo reconocimos solo por cómo se ve. Confírmalo antes de guardarlo.'}
      </ThemedText>

      {r.familia || r.sinModelo || otro ? null : <Opcion texto={r.nombre} nota="Sí, es este" onPress={() => onElegir(r.nombre)} />}
      {r.opciones.map((o) => (
        <Opcion key={o.nombre} texto={o.nombre} nota={o.nota} onPress={() => onElegir(o.nombre)} />
      ))}
      {versiones.map((v) => (
        <Opcion key={v.nombre} texto={v.nombre} nota={`Otra versión: ${v.anuncios} anuncios en eBay`} onPress={() => onElegir(v.nombre)} />
      ))}

      {escribiendo ? (
        <View style={{ gap: Spacing.sm }}>
          <TextInput
            accessibilityLabel="Marca y modelo correctos"
            placeholder="Marca y modelo, ej. Dell D6000"
            placeholderTextColor={theme.textoTenue}
            value={texto}
            onChangeText={setTexto}
            maxLength={120}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={() => escrito.length >= 2 && onElegir(escrito)}
            style={[styles.entrada, { color: theme.texto, borderColor: theme.borde, backgroundColor: theme.fondo }]}
          />
          {escrito.length >= 2 ? <Boton texto="Usar este modelo" onPress={() => onElegir(escrito)} /> : null}
        </View>
      ) : (
        <Boton texto={r.sinModelo && !r.opciones.length ? 'Escribir el modelo' : 'Ninguno de estos'} variante="secundario" Icono={PencilLine} onPress={() => setEscribiendo(true)} />
      )}
      {onEtiqueta ? <Boton texto="Leer la etiqueta" variante="secundario" Icono={ScanText} onPress={onEtiqueta} /> : null}
    </View>
  );
}

function Opcion({ texto, nota, onPress }: { texto: string; nota: string | null; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={nota ? `${texto}, ${nota}` : texto}
      onPress={onPress}
      style={({ pressed }) => [styles.opcion, { backgroundColor: theme.superficieAlta, opacity: pressed ? 0.7 : 1 }]}>
      <View style={{ flex: 1 }}>
        <ThemedText type="cuerpoFuerte">{texto}</ThemedText>
        {nota ? (
          <ThemedText type="chico" themeColor="textoSecundario">
            {nota}
          </ThemedText>
        ) : null}
      </View>
      <ChevronRight size={IconSize.sm} color={theme.textoTenue} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  opcion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: TocableMinimo,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  entrada: {
    minHeight: TocableMinimo,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    fontFamily: Fonts.regular,
    fontSize: 16,
  },
});
