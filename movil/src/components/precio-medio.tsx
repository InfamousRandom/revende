/**
 * Precio medio de usados: la mediana de lo que piden en eBay por este mismo modelo, ajustada con los
 * porcentajes de Pablo. Va aparte de las demás fuentes y no entra a la calculadora.
 */
import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { ElegirEstado } from '@/components/estado-articulo';
import { ChevronRight } from '@/components/iconos';
import { deEbay, ListaOfertas } from '@/components/ofertas';
import { Plegable } from '@/components/plegable';
import { ThemedText } from '@/components/themed-text';
import { IconSize, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import { ajusteDe, aplicarAjuste, useAjustes, type EstadoArticulo } from '@/datos/ajustes';
import type { EbayApi, MarketplaceApi } from '@/datos/api';
import { haceCuanto, pesos } from '@/datos/formato';
import { NOMBRE_CONDICION } from '@/datos/tipos';
import { useTheme } from '@/hooks/use-theme';

type Props = { ebay: EbayApi | null; estado: EstadoArticulo; onEstado: (e: EstadoArticulo) => void };

/** El precio ya ajustado a cómo está el artículo, y de cuántos anuncios sale. */
export function useMedio(ebay: EbayApi | null, estado: EstadoArticulo) {
  const ajustes = useAjustes();
  const medio = ebay?.rango?.mediana ?? null;
  const ajuste = ajusteDe(estado, ajustes);
  const precio = medio != null && ajuste?.porcentaje ? aplicarAjuste(medio, ajuste.porcentaje) : medio;
  const deCuantos = ebay?.rango ? `${ebay.cuentan} anuncios${ebay.fecha ? ` · ${haceCuanto(ebay.fecha)}` : ''}` : porQueNoHay(ebay);
  return { medio, ajuste, precio, deCuantos };
}

/** Lo que explica ese precio: el ajuste, cómo está el suyo y los anuncios. */
export function DetalleMedio({ ebay, estado, onEstado }: Props) {
  const theme = useTheme();
  const { medio, ajuste, precio } = useMedio(ebay, estado);
  if (!ebay) return null;
  return (
    <>
      {ebay.guardado ? (
        <ThemedText type="chico" themeColor="textoSecundario">
          eBay no contesta en este momento. Es el último precio medio que se guardó.
        </ThemedText>
      ) : null}
      {medio != null ? (
        <>
          <ThemedText type="chico" themeColor="textoSecundario">
            {ajuste?.partes.length ? `${precio == null ? 'Tus porcentajes lo dejan en cero. ' : ''}Medio ${pesos(medio)} · ${ajuste.partes.join(' · ')}. ` : ''}
            Piden de {pesos(ebay.rango!.min)} a {pesos(ebay.rango!.max)}.
          </ThemedText>
          <Plegable titulo="¿Cómo está el tuyo?" detalle={comoEstaEnPalabras(estado) ?? 'Ajusta el precio con tus porcentajes'}>
            <ElegirEstado valor={estado} onCambio={onEstado} titulo={null} opcional enTarjeta />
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
          </Plegable>
        </>
      ) : null}
      {ebay.ofertas.length ? <ListaOfertas ofertas={ebay.ofertas.map(deEbay)} /> : null}
      <ThemedText type="etiqueta" themeColor="textoSecundario">
        Es lo que piden en eBay, no en lo que se vendió.
        {ebay.tipoCambio ? ` En pesos a $${ebay.tipoCambio.toFixed(2)} por dólar, según eBay.` : ''} No incluye el envío ni se usa en la calculadora.
      </ThemedText>
    </>
  );
}

/** Lo que piden cerca por ese mismo modelo. Lo busca Muse, así que sale solo de lo que ya revisó. */
export function DeMarketplace({ datos, primero = false }: { datos: MarketplaceApi | null | undefined; primero?: boolean }) {
  if (!datos) return null;
  return (
    <Plegable
      primero={primero}
      titulo="Usados en Marketplace"
      detalle={`Muse vio ${datos.cuantos} anuncios · ${haceCuanto(datos.fecha)}`}
      valor={pesos(datos.precio)}
      color="dinero">
      <ThemedText type="chico" themeColor="textoSecundario">
        Piden de {pesos(datos.minimo)} a {pesos(datos.maximo)}. No se usa en la calculadora.
      </ThemedText>
    </Plegable>
  );
}

function comoEstaEnPalabras({ condicion, cargador, caja }: EstadoArticulo) {
  const partes = [condicion && NOMBRE_CONDICION[condicion], cargador && 'trae cargador', caja && 'trae caja'].filter(Boolean);
  return partes.length ? partes.join(', ') : null;
}

function porQueNoHay(ebay: EbayApi | null) {
  if (!ebay) return 'No se pudo consultar eBay. Vuelve a buscarlo en un rato.';
  if (ebay.versiones?.length) return 'Los anuncios son de otras versiones, con otro precio. Elige cuál es la tuya.';
  if (!ebay.cuentan) return ebay.ofertas.length ? 'Ningún anuncio dice ser este modelo.' : 'No hay anuncios de este artículo.';
  return `Solo hay ${ebay.cuentan} ${ebay.cuentan === 1 ? 'anuncio' : 'anuncios'} de este modelo y hacen falta 3.`;
}

const styles = StyleSheet.create({
  irAjustes: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: TocableMinimo,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
});
