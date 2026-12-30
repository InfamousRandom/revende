/**
 * Precio medio de usados: la mediana de lo que piden en eBay por este mismo modelo, ajustada con los
 * porcentajes de Pablo. Va aparte de las demás fuentes y no entra a la calculadora.
 */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { ChevronRight, Globe } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { ElegirEstado } from '@/components/estado-articulo';
import { ThemedText } from '@/components/themed-text';
import { Boton, Tarjeta, VerAnuncio } from '@/components/ui';
import { IconSize, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import { ajusteDe, aplicarAjuste, useAjustes, type EstadoArticulo } from '@/datos/ajustes';
import type { EbayApi } from '@/datos/api';
import { haceCuanto, pesos } from '@/datos/formato';
import { useTheme } from '@/hooks/use-theme';

const POR_VEZ = 10;

export function PrecioMedio({ ebay, estado, onEstado }: { ebay: EbayApi | null; estado: EstadoArticulo; onEstado: (e: EstadoArticulo) => void }) {
  const theme = useTheme();
  const ajustes = useAjustes();
  const [visibles, setVisibles] = useState(0);
  const medio = ebay?.rango?.mediana ?? null;
  const ajuste = ajusteDe(estado, ajustes);
  const precio = medio != null && ajuste?.porcentaje ? aplicarAjuste(medio, ajuste.porcentaje) : medio;
  const ofertas = ebay?.ofertas ?? [];

  return (
    <Tarjeta style={{ gap: Spacing.lg }}>
      <View style={{ gap: 2 }}>
        <View style={styles.titulo}>
          <Globe size={IconSize.sm} color={theme.textoSecundario} />
          <ThemedText type="cuerpoFuerte" accessibilityRole="header">
            Precio medio de usados
          </ThemedText>
        </View>
        {medio == null ? (
          <>
            <ThemedText type="subtitulo" themeColor="textoTenue">
              Sin datos
            </ThemedText>
            <ThemedText type="chico" themeColor="textoSecundario">
              {porQueNoHay(ebay)}
            </ThemedText>
          </>
        ) : (
          <>
            <ThemedText type="titulo" aria-live="polite" style={{ color: precio == null ? theme.textoTenue : theme.dinero }}>
              {precio == null ? 'Sin datos' : pesos(precio)}
            </ThemedText>
            {ajuste?.partes.length ? (
              <ThemedText type="chico" themeColor="textoSecundario">
                {precio == null ? 'Tus porcentajes lo dejan en cero. ' : ''}
                Medio {pesos(medio)} · {ajuste.partes.join(' · ')}
              </ThemedText>
            ) : null}
            <ThemedText type="chico" themeColor="textoTenue">
              {ebay!.cuentan} anuncios de eBay, de {pesos(ebay!.rango!.min)} a {pesos(ebay!.rango!.max)}
              {ebay!.fecha ? ` · ${haceCuanto(ebay!.fecha)}` : ''}
            </ThemedText>
            {ebay!.guardado ? (
              <ThemedText type="chico" themeColor="textoSecundario">
                eBay no contesta en este momento. Es el último precio medio que se guardó.
              </ThemedText>
            ) : null}
          </>
        )}
      </View>

      {medio != null ? (
        <View style={{ gap: Spacing.sm }}>
          <ElegirEstado valor={estado} onCambio={onEstado} opcional enTarjeta />
          {ajuste && !ajuste.partes.length ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/ajustes')}
              style={({ pressed }) => [styles.irAjustes, { backgroundColor: theme.superficieAlta, opacity: pressed ? 0.7 : 1 }]}>
              <ThemedText type="chico" style={{ flex: 1 }}>
                {ajuste.sinDefinir ? 'El precio no cambia porque aún no pones tus porcentajes. Ponlos en Ajustes.' : 'En tus Ajustes, eso no cambia el precio.'}
              </ThemedText>
              <ChevronRight size={IconSize.sm} color={theme.textoSecundario} />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {ofertas.length ? (
        <View style={{ gap: Spacing.md }}>
          {ofertas.slice(0, visibles).map((o, i) => (
            <Pressable
              key={`${o.link}-${i}`}
              accessibilityRole="link"
              accessibilityLabel={`Ver anuncio: ${o.titulo}, ${pesos(o.precio)}${o.aviso ? `, no cuenta: ${o.aviso}` : ''}`}
              onPress={() => Linking.openURL(o.link)}
              style={({ pressed }) => [styles.oferta, { opacity: pressed ? 0.7 : o.aviso ? 0.6 : 1 }]}>
              {o.imagen ? <Image source={{ uri: o.imagen }} style={[styles.imagen, { backgroundColor: theme.superficieAlta }]} contentFit="cover" /> : null}
              <View style={{ flex: 1, gap: 2 }}>
                <ThemedText type="chico" numberOfLines={2}>
                  {o.titulo}
                </ThemedText>
                <ThemedText type="etiqueta" themeColor="textoTenue">
                  {[o.aviso, o.dolares ? `${o.dolares} USD` : null, o.pais ? `desde ${o.pais}` : null].filter(Boolean).join(' · ')}
                </ThemedText>
                <VerAnuncio />
              </View>
              <ThemedText type="cuerpoFuerte">{pesos(o.precio)}</ThemedText>
            </Pressable>
          ))}
          <Boton
            texto={textoVer(visibles, ebay!.cuentan, ofertas.length)}
            variante="secundario"
            onPress={() => setVisibles((v) => (v < ebay!.cuentan ? Math.min(v + POR_VEZ, ebay!.cuentan) : v < ofertas.length ? ofertas.length : 0))}
          />
        </View>
      ) : null}

      {ebay && (medio != null || ofertas.length) ? (
        <ThemedText type="etiqueta" themeColor="textoTenue">
          Es lo que piden en eBay, no en lo que se vendió.
          {ebay.tipoCambio ? ` En pesos a $${ebay.tipoCambio.toFixed(2)} por dólar, según eBay.` : ''} No incluye el envío ni se usa en la calculadora.
        </ThemedText>
      ) : null}
    </Tarjeta>
  );
}

function porQueNoHay(ebay: EbayApi | null) {
  if (!ebay) return 'No se pudo consultar eBay. Vuelve a buscarlo en un rato.';
  if (ebay.versiones?.length) return 'Los anuncios de eBay son de otras versiones, con otro precio. Elige cuál es la tuya.';
  if (!ebay.cuentan) return ebay.ofertas.length ? 'Ningún anuncio de eBay dice ser este modelo.' : 'No hay anuncios de este artículo en eBay.';
  return `Solo hay ${ebay.cuentan} ${ebay.cuentan === 1 ? 'anuncio' : 'anuncios'} de este modelo en eBay y hacen falta 3.`;
}

// Primero los que cuentan, de a pocos; los de otro modelo o refacciones quedan al final.
function textoVer(visibles: number, cuentan: number, total: number) {
  if (visibles >= total) return 'Ocultar anuncios';
  if (visibles >= cuentan) return `Ver ${total - cuentan} que no ${total - cuentan === 1 ? 'cuenta' : 'cuentan'}`;
  if (visibles) return 'Ver más';
  return cuentan === 1 ? 'Ver el anuncio' : `Ver los ${cuentan} anuncios`;
}

const styles = StyleSheet.create({
  titulo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  irAjustes: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: TocableMinimo,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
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
