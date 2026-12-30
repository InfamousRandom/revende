import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { Camera, ExternalLink, Layers, RefreshCw, Search, X } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PantallaVacia } from '@/components/pantalla-vacia';
import { ThemedText } from '@/components/themed-text';
import { Boton, Destacado, Tarjeta } from '@/components/ui';
import { Fonts, IconSize, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import type { CambioApi } from '@/datos/api';
import { fechaCorta, pesos } from '@/datos/formato';
import { actualizarGuia, buscarCartas, leerCartaDeFoto, refrescarGuia, useGuia, type Hallazgo } from '@/datos/guia-pokemon';
import { esDudoso, type CartaPokemon } from '@/datos/pokemon';
import { useTheme } from '@/hooks/use-theme';

const DOLARES = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MILES = new Intl.NumberFormat('es-MX');

type Estado = { paso: 'inicio' } | { paso: 'buscando' } | { paso: 'listo'; hallazgo: Hallazgo };

/**
 * Cartas Pokémon, por foto o por nombre y número. Los precios salen de la guía guardada en el celular, así
 * que se ven sin conexión; siempre con la fecha en que se actualizaron.
 */
export default function Cartas() {
  const { foto } = useLocalSearchParams<{ foto?: string }>();
  const theme = useTheme();
  const guia = useGuia();
  const [nombre, setNombre] = useState('');
  const [numero, setNumero] = useState('');
  const [estado, setEstado] = useState<Estado>(foto ? { paso: 'buscando' } : { paso: 'inicio' });

  useEffect(() => {
    void refrescarGuia();
  }, []);

  const buscar = async () => {
    if (nombre.trim().length < 2 && !numero.trim()) return;
    setEstado({ paso: 'buscando' });
    setEstado({ paso: 'listo', hallazgo: await buscarCartas(nombre.trim(), numero.trim()) });
  };

  const leer = useCallback(async (uri: string) => {
    const r = await leerCartaDeFoto(uri);
    setNombre(r.nombre);
    setNumero(r.numero);
    setEstado({ paso: 'listo', hallazgo: r });
  }, []);

  // Si viene de la cámara, se lee al abrir.
  useEffect(() => {
    if (foto) void Promise.resolve(foto).then(leer);
  }, [foto, leer]);

  const tomarFoto = () => router.replace({ pathname: '/capturar', params: { modo: 'cartas' } });
  const hallazgo = estado.paso === 'listo' ? estado.hallazgo : null;

  return (
    <SafeAreaView style={[styles.contenedor, { backgroundColor: theme.fondo }]}>
      <View style={styles.barraSuperior}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cerrar"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/buscar'))}
          style={({ pressed }) => [styles.circular, { backgroundColor: theme.superficie, opacity: pressed ? 0.6 : 1 }]}>
          <X size={IconSize.md} color={theme.texto} />
        </Pressable>
        <ThemedText type="cuerpoFuerte">Cartas Pokémon</ThemedText>
        <View style={styles.circular} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
          <Boton texto={foto ? 'Tomar otra foto' : 'Tomar foto de la carta'} Icono={Camera} onPress={tomarFoto} />

          {foto ? (
            <Tarjeta style={styles.tuFoto}>
              <Image source={{ uri: foto }} style={styles.imagen} contentFit="cover" accessibilityLabel="Tu foto" />
              <View style={{ flex: 1, gap: Spacing.xs }}>
                {estado.paso === 'buscando' ? (
                  <View style={{ gap: Spacing.sm }} accessibilityLiveRegion="polite">
                    <ActivityIndicator color={theme.primario} style={{ alignSelf: 'flex-start' }} />
                    <ThemedText themeColor="textoSecundario">Leyendo la carta…</ThemedText>
                  </View>
                ) : hallazgo?.cartas.length ? (
                  <>
                    <View style={{ alignSelf: 'flex-start' }}>
                      <Destacado texto="APROXIMADO" />
                    </View>
                    <ThemedText type="cuerpoFuerte">{[nombre, numero].filter(Boolean).join(' · ')}</ThemedText>
                    <ThemedText type="chico" themeColor="textoSecundario">
                      Compara tu carta con las imágenes de abajo. Si no es, corrige el nombre o el número.
                    </ThemedText>
                  </>
                ) : (
                  <ThemedText themeColor="textoSecundario">No se encontró la carta de esta foto.</ThemedText>
                )}
              </View>
            </Tarjeta>
          ) : null}

          <View style={styles.formulario}>
            <Campo etiqueta="Nombre" valor={nombre} onCambio={setNombre} ejemplo="Ej. Charizard ex" onEnviar={buscar} ancho={2} />
            <Campo etiqueta="Número" valor={numero} onCambio={(t) => setNumero(t.replace(/[^0-9a-zA-Z/]/g, ''))} ejemplo="199/165" onEnviar={buscar} ancho={1} />
          </View>
          <Boton texto="Buscar carta" variante="secundario" Icono={Search} onPress={buscar} />

          <AvisoGuia guia={guia} />

          {estado.paso === 'buscando' && !foto ? <ActivityIndicator color={theme.primario} /> : null}
          {hallazgo?.error ? (
            <ThemedText accessibilityRole="alert" style={{ color: theme.peligro }}>
              {hallazgo.error}
            </ThemedText>
          ) : null}
          {hallazgo && !hallazgo.error && !hallazgo.cartas.length ? (
            <PantallaVacia Icono={Layers} titulo="No encontramos esa carta" texto="Revisa el nombre en inglés y el número de la esquina, por ejemplo 199/165." />
          ) : null}

          {hallazgo?.cartas.map((c) => (
            <Carta key={c.id} carta={c} cambio={hallazgo.cambio} foto={foto} />
          ))}

          {hallazgo && hallazgo.total > hallazgo.cartas.length ? (
            <ThemedText type="chico" themeColor="textoSecundario">
              Se muestran {hallazgo.cartas.length} de {MILES.format(hallazgo.total)}. Escribe el número para encontrar la tuya.
            </ThemedText>
          ) : null}
          {hallazgo?.cartas.length ? (
            <ThemedText type="etiqueta" themeColor="textoTenue">
              Precio de mercado en TCGplayer (Estados Unidos) de la carta en inglés, sin calificar
              {hallazgo.fecha ? `, del ${fechaCorta(hallazgo.fecha.slice(0, 10))}` : ''}.
              {hallazgo.cambio
                ? ` En pesos a $${hallazgo.cambio.usd_mxn.toFixed(2)} por dólar, del ${fechaCorta(hallazgo.cambio.fecha)}, según ${hallazgo.cambio.fuente}.`
                : ' Sin tipo de cambio disponible.'}
            </ThemedText>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Campo({ etiqueta, valor, onCambio, ejemplo, onEnviar, ancho }: { etiqueta: string; valor: string; onCambio: (t: string) => void; ejemplo: string; onEnviar: () => void; ancho: number }) {
  const theme = useTheme();
  return (
    <View style={{ flex: ancho, gap: Spacing.xs }}>
      <ThemedText type="chico" themeColor="textoSecundario">
        {etiqueta}
      </ThemedText>
      <TextInput
        accessibilityLabel={`${etiqueta} de la carta`}
        value={valor}
        onChangeText={onCambio}
        placeholder={ejemplo}
        placeholderTextColor={theme.textoTenue}
        autoCorrect={false}
        returnKeyType="search"
        onSubmitEditing={onEnviar}
        style={[styles.entrada, { color: theme.texto, backgroundColor: theme.superficie, borderColor: theme.borde }]}
      />
    </View>
  );
}

/** De cuándo son los precios guardados, y el botón para bajarlos otra vez. */
function AvisoGuia({ guia }: { guia: ReturnType<typeof useGuia> }) {
  const theme = useTheme();
  if (guia.abriendo) return null;
  return (
    <View style={styles.guia}>
      <View style={{ flex: 1, gap: 2 }} accessibilityLiveRegion="polite">
        <ThemedText type="chico" themeColor="textoSecundario">
          {guia.fecha
            ? `${MILES.format(guia.cartas)} cartas guardadas para ver sin conexión. Precios del ${fechaCorta(guia.fecha.slice(0, 10))}${guia.dias > 1 ? `, hace ${guia.dias} días` : ''}.`
            : guia.bajando
              ? 'Bajando los precios de todas las cartas para verlos sin conexión…'
              : 'Todavía no tienes los precios guardados para verlos sin conexión.'}
        </ThemedText>
        {guia.error ? (
          <ThemedText type="chico" accessibilityRole="alert" style={{ color: theme.peligro }}>
            {guia.error}
          </ThemedText>
        ) : null}
      </View>
      {guia.bajando ? (
        <View style={styles.circular}>
          <ActivityIndicator color={theme.primario} />
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={guia.fecha ? 'Actualizar precios guardados' : 'Bajar precios'}
          onPress={() => void actualizarGuia()}
          style={({ pressed }) => [styles.circular, { backgroundColor: theme.superficie, opacity: pressed ? 0.6 : 1 }]}>
          <RefreshCw size={IconSize.sm} color={theme.texto} />
        </Pressable>
      )}
    </View>
  );
}

function Carta({ carta: c, cambio, foto }: { carta: CartaPokemon; cambio: CambioApi; foto?: string }) {
  const theme = useTheme();
  const link = c.link;
  const enPesos = (dolares: number) => (cambio ? pesos(Math.round(dolares * cambio.usd_mxn)) : `${DOLARES.format(dolares)} USD`);
  return (
    <Tarjeta style={styles.carta}>
      <View style={[styles.imagen, styles.sinImagen, { backgroundColor: theme.superficieAlta }]}>
        <Layers size={IconSize.md} color={theme.textoTenue} strokeWidth={1.5} />
        {c.imagen ? <Image source={{ uri: c.imagen }} style={StyleSheet.absoluteFill} contentFit="contain" accessibilityLabel={`Carta ${c.nombre}`} /> : null}
      </View>
      <View style={{ flex: 1, gap: Spacing.xs }}>
        <ThemedText type="cuerpoFuerte">{c.nombre}</ThemedText>
        <ThemedText type="chico" themeColor="textoTenue">
          {[c.numero, c.expansion, c.anio, c.rareza].filter(Boolean).join(' · ')}
        </ThemedText>
        {c.precios.map((p) => {
          const dolares = p.mercado ?? p.bajo;
          if (dolares == null) return null;
          return (
            <View key={p.variante}>
              <ThemedText type="chico" themeColor="textoSecundario">
                {p.variante}
                {p.mercado == null ? ', lo más bajo que piden' : ''}
              </ThemedText>
              <ThemedText type="precio" style={{ color: esDudoso(p) ? theme.textoSecundario : theme.dinero }}>
                {enPesos(dolares)}
                {cambio ? <ThemedText type="chico" themeColor="textoTenue">{`  ${DOLARES.format(dolares)} USD`}</ThemedText> : null}
              </ThemedText>
              {esDudoso(p) ? (
                <ThemedText type="chico" style={{ color: theme.peligro }}>
                  No te fíes: se vende poco. Hoy la más barata en venta pide {enPesos(p.bajo!)}.
                </ThemedText>
              ) : null}
            </View>
          );
        })}
        {c.precios.length ? null : (
          <ThemedText type="chico" themeColor="textoTenue">
            Sin precio en TCGplayer
          </ThemedText>
        )}
        <View style={styles.acciones}>
          {link ? (
            <Pressable accessibilityRole="link" accessibilityLabel={`Ver ${c.nombre} en TCGplayer`} onPress={() => Linking.openURL(link)} style={styles.enlace}>
              <ThemedText type="chico" style={{ color: theme.primario }}>
                TCGplayer
              </ThemedText>
              <ExternalLink size={14} color={theme.primario} />
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Registrar compra de ${c.nombre}`}
            onPress={() =>
              router.push({
                pathname: '/registrar',
                params: {
                  nombre: `${c.nombre} ${c.numero}${c.expansion ? ` (${c.expansion})` : ''}`,
                  marca: 'Pokémon TCG',
                  categoria: 'Cartas',
                  foto: foto ?? '',
                },
              })
            }
            style={styles.enlace}>
            <ThemedText type="chico" style={{ color: theme.primario }}>
              Lo compré
            </ThemedText>
          </Pressable>
        </View>
      </View>
    </Tarjeta>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    flex: 1,
  },
  barraSuperior: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
  },
  circular: {
    width: TocableMinimo,
    height: TocableMinimo,
    borderRadius: Radius.pildora,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contenido: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xxl,
    gap: Spacing.lg,
  },
  formulario: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  entrada: {
    minHeight: TocableMinimo,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    fontFamily: Fonts.regular,
    fontSize: 16,
  },
  guia: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  tuFoto: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  carta: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  imagen: {
    width: 96,
    height: 134,
    borderRadius: Radius.sm,
  },
  sinImagen: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  acciones: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: Spacing.lg,
    marginTop: Spacing.xs,
  },
  enlace: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    minHeight: TocableMinimo,
  },
});
