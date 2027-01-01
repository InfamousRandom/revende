/** Anuncios de una fuente, iguales para todas. Primero pocos; los que no cuentan para el precio van al final, marcados y en gris. */
import { Image } from 'expo-image';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Boton, VerAnuncio } from '@/components/ui';
import { Radius, Spacing, TocableMinimo } from '@/constants/theme';
import type { EbayApi, OfertaApi } from '@/datos/api';
import { pesos } from '@/datos/formato';
import { useTheme } from '@/hooks/use-theme';

type Oferta = { titulo: string; detalle: string | null; precio: number; link: string; imagen: string | null; aviso?: string | null };

export const deGoogle = (o: Pick<OfertaApi, 'titulo' | 'tienda' | 'precio' | 'link' | 'aviso'> & { miniatura?: string | null }): Oferta => ({ ...o, detalle: o.tienda, imagen: o.miniatura ?? null });
export const deEbay = (o: EbayApi['ofertas'][number]): Oferta => ({
  ...o,
  detalle: [o.dolares ? `${o.dolares} USD` : null, o.pais ? `desde ${o.pais}` : null].filter(Boolean).join(' · ') || null,
});

const POCOS = 3;
const POR_VEZ = 10;

export function ListaOfertas({ ofertas }: { ofertas: Oferta[] }) {
  const theme = useTheme();
  const [pedidos, setPedidos] = useState<number | 'todos'>(POCOS);
  const lista = [...ofertas].sort((a, b) => Number(Boolean(a.aviso)) - Number(Boolean(b.aviso)));
  const cuentan = lista.filter((o) => !o.aviso).length;
  const aLaVista = pedidos === 'todos' ? lista.length : Math.min(pedidos, cuentan);
  const sobran = lista.length - cuentan;

  return (
    <View style={{ gap: Spacing.sm }}>
      {cuentan ? null : (
        <ThemedText type="chico" themeColor="textoSecundario">
          Ninguno dice ser este modelo.
        </ThemedText>
      )}
      {lista.slice(0, aLaVista).map((o, i) => (
        <Pressable
          key={`${o.link}-${i}`}
          accessibilityRole="link"
          accessibilityLabel={`Ver anuncio: ${o.titulo}, ${[o.detalle, pesos(o.precio), o.aviso ? `no cuenta: ${o.aviso}` : null].filter(Boolean).join(', ')}`}
          onPress={() => Linking.openURL(o.link)}
          style={({ pressed }) => [styles.oferta, { opacity: pressed ? 0.7 : o.aviso ? 0.6 : 1 }]}>
          {o.imagen ? <Image source={{ uri: o.imagen }} style={[styles.imagen, { backgroundColor: theme.superficieAlta }]} contentFit="cover" /> : null}
          <View style={{ flex: 1, gap: 2 }}>
            <ThemedText type="chico" numberOfLines={2}>
              {o.titulo}
            </ThemedText>
            <ThemedText type="etiqueta" themeColor="textoSecundario" numberOfLines={2}>
              {[o.aviso, o.detalle].filter(Boolean).join(' · ')}
            </ThemedText>
            <VerAnuncio />
          </View>
          <ThemedText type="cuerpoFuerte">{pesos(o.precio)}</ThemedText>
        </Pressable>
      ))}
      {aLaVista < lista.length ? (
        <Boton
          texto={aLaVista < cuentan ? `Ver más (${cuentan - aLaVista})` : `Ver ${sobran} que no ${sobran === 1 ? 'cuenta' : 'cuentan'}`}
          variante="secundario"
          onPress={() => setPedidos(aLaVista < cuentan ? aLaVista + POR_VEZ : 'todos')}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  oferta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: TocableMinimo,
  },
  imagen: {
    width: 56,
    height: 56,
    borderRadius: Radius.sm,
  },
});
