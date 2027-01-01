/**
 * Cartas Pokémon, por foto o por nombre y número. Los precios salen de la guía guardada en el celular: aparecen mientras se
 * escribe y se ven sin conexión, siempre con la fecha en que se actualizaron.
 */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';

import { CampoBusqueda } from '@/components/campo-busqueda';
import { FotoDeFila } from '@/components/fila';
import { Layers, RefreshCw } from '@/components/iconos';
import { PantallaVacia } from '@/components/pantalla-vacia';
import { ThemedText } from '@/components/themed-text';
import { Boton, Destacado, Tarjeta } from '@/components/ui';
import { IconSize, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import type { CambioApi } from '@/datos/api';
import { fechaCorta, pesos } from '@/datos/formato';
import { actualizarGuia, buscarCartas, leerCartaDeFoto, refrescarGuia, useGuia, type Hallazgo } from '@/datos/guia-pokemon';
import { esDudoso, partirCarta, type CartaPokemon } from '@/datos/pokemon';
import { useTheme } from '@/hooks/use-theme';

const DOLARES = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MILES = new Intl.NumberFormat('es-MX');
/** Lo que se espera después de la última letra para buscar. */
const PAUSA_MS = 200;

export function BuscarPokemon({ foto }: { foto?: string }) {
  const theme = useTheme();
  const guia = useGuia();
  const [texto, setTexto] = useState('');
  const [buscando, setBuscando] = useState(Boolean(foto));
  const [hallazgo, setHallazgo] = useState<Hallazgo | null>(null);
  const turno = useRef(0);

  useEffect(() => {
    void refrescarGuia();
  }, []);

  // Si viene de la cámara, se lee al abrir.
  useEffect(() => {
    if (!foto) return;
    const mio = ++turno.current;
    void leerCartaDeFoto(foto).then((r) => {
      if (mio !== turno.current) return;
      setTexto([r.nombre, r.numero].filter(Boolean).join(' '));
      setHallazgo(r);
      setBuscando(false);
    });
  }, [foto]);

  const buscar = async (t: string) => {
    const mio = ++turno.current;
    const { nombre, numero } = partirCarta(t);
    if (nombre.length < 2 && !numero) {
      setBuscando(false);
      return setHallazgo(null);
    }
    setBuscando(true);
    const r = await buscarCartas(nombre, numero);
    if (mio !== turno.current) return;
    setHallazgo(r);
    setBuscando(false);
  };
  // Con la guía en el celular no se gasta nada: se busca al escribir. Sin ella, solo al tocar la lupa.
  const pausa = useRef<ReturnType<typeof setTimeout>>(undefined);
  const escribir = (t: string) => {
    setTexto(t);
    clearTimeout(pausa.current);
    if (guia.fecha) pausa.current = setTimeout(() => void buscar(t), PAUSA_MS);
  };
  useEffect(() => () => clearTimeout(pausa.current), []);

  const hay = Boolean(hallazgo?.cartas.length);
  return (
    <>
      <CampoBusqueda etiqueta="Nombre y número de la carta" placeholder="Nombre y número, ej. Charizard ex 199/165" valor={texto} onValor={escribir} autoFocus={!foto} onBuscar={(t) => void buscar(t)} />

      {foto ? (
        <View style={styles.tuFoto} aria-live="polite">
          <FotoDeFila uri={foto} />
          <View style={{ flex: 1, gap: Spacing.xs }}>
            {hay && !buscando ? <Destacado texto="APROXIMADO" /> : null}
            <ThemedText type="chico" themeColor="textoSecundario">
              {buscando ? 'Leyendo la carta…' : hay ? 'Compara tu carta con las imágenes. Si no es, corrige el nombre o el número.' : 'No se encontró la carta de esta foto.'}
            </ThemedText>
          </View>
        </View>
      ) : null}
      {buscando && !hay ? <ActivityIndicator color={theme.primario} style={{ paddingTop: Spacing.lg }} /> : null}
      {hallazgo?.error ? (
        <ThemedText accessibilityRole="alert" themeColor="peligro">
          {hallazgo.error}
        </ThemedText>
      ) : null}
      {hallazgo && !hallazgo.error && !hay && !buscando ? (
        <PantallaVacia Icono={Layers} titulo="No encontramos esa carta" texto="Revisa el nombre en inglés y el número de la esquina, por ejemplo 199/165." />
      ) : null}

      {hallazgo?.cartas.map((c) => (
        <Carta key={c.id} carta={c} cambio={hallazgo.cambio} foto={foto} sola={hallazgo.cartas.length === 1} />
      ))}
      {hallazgo && hallazgo.total > hallazgo.cartas.length ? (
        <ThemedText type="chico" themeColor="textoSecundario">
          Se muestran {hallazgo.cartas.length} de {MILES.format(hallazgo.total)}. Escribe el número para encontrar la tuya.
        </ThemedText>
      ) : null}
      {hay ? (
        <ThemedText type="etiqueta" themeColor="textoTenue">
          Precio de mercado en TCGplayer (Estados Unidos) de la carta en inglés, sin calificar
          {hallazgo!.cambio ? `, a $${hallazgo!.cambio.usd_mxn.toFixed(2)} por dólar del ${fechaCorta(hallazgo!.cambio.fecha)}, según ${hallazgo!.cambio.fuente}` : ''}.
        </ThemedText>
      ) : null}
      <AvisoGuia guia={guia} />
    </>
  );
}

/** De cuándo son los precios guardados, y el botón para bajarlos otra vez. */
function AvisoGuia({ guia }: { guia: ReturnType<typeof useGuia> }) {
  const theme = useTheme();
  if (guia.abriendo) return null;
  return (
    <View style={styles.guia}>
      <View style={{ flex: 1, gap: 2 }} aria-live="polite">
        <ThemedText type="chico" themeColor="textoSecundario">
          {guia.fecha
            ? `${MILES.format(guia.cartas)} cartas en tu celular, con precios del ${fechaCorta(guia.fecha.slice(0, 10))}${guia.dias > 1 ? `, hace ${guia.dias} días` : ''}.`
            : guia.bajando
              ? 'Bajando los precios de todas las cartas, para verlos sin señal…'
              : 'Todavía no tienes los precios guardados para verlos sin señal.'}
        </ThemedText>
        {guia.error ? (
          <ThemedText type="chico" accessibilityRole="alert" themeColor="peligro">
            {guia.error}
          </ThemedText>
        ) : null}
      </View>
      {guia.bajando ? (
        <View style={styles.actualizar}>
          <ActivityIndicator color={theme.primario} />
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={guia.fecha ? 'Actualizar precios guardados' : 'Bajar precios'}
          onPress={() => void actualizarGuia()}
          style={({ pressed }) => [styles.actualizar, { opacity: pressed ? 0.6 : 1 }]}>
          <RefreshCw size={IconSize.sm} color={theme.texto} />
        </Pressable>
      )}
    </View>
  );
}

/** Una carta con su precio. Al tocarla salen el anuncio y el registro. */
function Carta({ carta: c, cambio, foto, sola }: { carta: CartaPokemon; cambio: CambioApi; foto?: string; sola: boolean }) {
  const theme = useTheme();
  const [tocada, setTocada] = useState<boolean | null>(null);
  const abierta = tocada ?? sola;
  const enPesos = (dolares: number) => (cambio ? pesos(Math.round(dolares * cambio.usd_mxn)) : `${DOLARES.format(dolares)} USD`);
  const precios = c.precios.filter((p) => p.mercado != null || p.bajo != null);
  const comprar = () =>
    router.push({
      pathname: '/registrar',
      params: { nombre: `${c.nombre} ${c.numero}${c.expansion ? ` (${c.expansion})` : ''}`, marca: 'Pokémon TCG', categoria: 'Cartas', foto: foto ?? '' },
    });

  return (
    <Tarjeta style={styles.carta}>
      <Pressable accessibilityRole="button" aria-expanded={abierta} onPress={() => setTocada(!abierta)} style={({ pressed }) => [styles.datos, { opacity: pressed ? 0.7 : 1 }]}>
        <View style={[styles.imagen, { backgroundColor: theme.superficieAlta }]}>
          <Layers size={IconSize.md} color={theme.textoTenue} strokeWidth={1.5} />
          {c.imagen ? <Image source={{ uri: c.imagen }} style={StyleSheet.absoluteFill} contentFit="contain" accessibilityLabel={`Carta ${c.nombre}`} /> : null}
        </View>
        <View style={{ flex: 1, gap: Spacing.xs }}>
          <ThemedText type="cuerpoFuerte">{c.nombre}</ThemedText>
          <ThemedText type="chico" themeColor="textoSecundario">
            {[c.numero, c.expansion, c.anio, c.rareza].filter(Boolean).join(' · ')}
          </ThemedText>
          {precios.map((p) => (
            <View key={p.variante}>
              <View style={styles.precio}>
                <ThemedText type="chico" themeColor="textoSecundario" style={{ flex: 1 }}>
                  {p.variante}
                  {p.mercado == null ? ', lo más bajo que piden' : ''}
                </ThemedText>
                <ThemedText type="precio" themeColor={esDudoso(p) ? 'textoSecundario' : 'dinero'}>
                  {enPesos((p.mercado ?? p.bajo)!)}
                </ThemedText>
              </View>
              {esDudoso(p) ? (
                <ThemedText type="chico" themeColor="peligro">
                  No te fíes: se vende poco. Hoy la más barata pide {enPesos(p.bajo!)}.
                </ThemedText>
              ) : null}
            </View>
          ))}
          {precios.length ? null : (
            <ThemedText type="chico" themeColor="textoTenue">
              Sin datos en TCGplayer
            </ThemedText>
          )}
        </View>
      </Pressable>
      {abierta ? (
        <View style={styles.acciones}>
          {c.link ? (
            <View style={{ flex: 1 }}>
              <Boton texto="Ver anuncio" variante="secundario" onPress={() => void Linking.openURL(c.link!)} />
            </View>
          ) : null}
          <View style={{ flex: 1 }}>
            <Boton texto="La compré" onPress={comprar} />
          </View>
        </View>
      ) : null}
    </Tarjeta>
  );
}

const styles = StyleSheet.create({
  tuFoto: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  guia: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  actualizar: {
    width: TocableMinimo,
    height: TocableMinimo,
    alignItems: 'center',
    justifyContent: 'center',
  },
  carta: {
    gap: Spacing.md,
    padding: Spacing.md,
  },
  datos: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  imagen: {
    width: 76,
    height: 106,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  precio: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  acciones: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
});
