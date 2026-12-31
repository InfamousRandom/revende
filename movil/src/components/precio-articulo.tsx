/** Cuánto piden por un artículo que tienes, y en cuánto publicarlo según la regla de Pablo. */
import { Globe, Tag } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { MensajeError } from '@/components/formulario';
import { Hoja } from '@/components/hoja';
import { PrecioMedio } from '@/components/precio-medio';
import { ThemedText } from '@/components/themed-text';
import { Boton, Tarjeta } from '@/components/ui';
import { IconSize, Spacing } from '@/constants/theme';
import { ajusteDe, aplicarAjuste, comoEsta, estadoParaGuardar, useAjustes, type EstadoArticulo, type precioParaPublicar } from '@/datos/ajustes';
import type { EbayApi, ValorArticuloApi } from '@/datos/api';
import { useArticulos } from '@/datos/articulos';
import { fechaCorta, haceCuanto, pesos } from '@/datos/formato';
import { actualizarMedio } from '@/datos/inventario';
import type { Articulo } from '@/datos/tipos';
import { useTheme } from '@/hooks/use-theme';

export function PrecioArticulo({
  articulo,
  valor,
  regla,
  onPublicar,
}: {
  articulo: Articulo;
  valor: ValorArticuloApi | undefined;
  regla: ReturnType<typeof precioParaPublicar>;
  /** Falta publicarlo: se ofrece hacerlo con el precio de la regla. */
  onPublicar?: () => void;
}) {
  const theme = useTheme();
  const ajustes = useAjustes();
  const { sonDeEjemplo, actualizar } = useArticulos();
  const [abierta, setAbierta] = useState(false);
  const [ebay, setEbay] = useState<EbayApi | null>(null);
  const [consultando, setConsultando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const estado = comoEsta(articulo);
  const medio = valor?.medio ?? null;
  const ajuste = ajusteDe(estado, ajustes);
  const precio = medio && aplicarAjuste(medio.precio, ajuste?.porcentaje ?? 0);

  const consultar = async () => {
    setAbierta(true);
    setError(null);
    setConsultando(true);
    const r = await actualizarMedio(articulo);
    setConsultando(false);
    if (r.ok) setEbay(r.datos);
    else setError(r.error);
  };
  const cambiarEstado = async (e: EstadoArticulo) => {
    const r = await actualizar(articulo.id, estadoParaGuardar(articulo, e));
    if (!r.ok) setError(r.error);
  };

  return (
    <Tarjeta style={{ gap: Spacing.md }}>
      <View style={{ gap: 2 }}>
        <View style={styles.titulo}>
          <Globe size={IconSize.sm} color={theme.textoSecundario} />
          <ThemedText type="cuerpoFuerte" accessibilityRole="header">
            Precio medio de usados
          </ThemedText>
        </View>
        <ThemedText type="titulo" themeColor={precio ? 'dinero' : 'textoTenue'}>
          {precio ? pesos(precio) : 'Sin datos'}
        </ThemedText>
        {medio && ajuste?.partes.length ? (
          <ThemedText type="chico" themeColor="textoSecundario">
            Medio {pesos(medio.precio)} · {ajuste.partes.join(' · ')}
          </ThemedText>
        ) : null}
        <ThemedText type="chico" themeColor="textoTenue">
          {medio
            ? `Lo que piden en ${medio.cuentan} anuncios de eBay, de ${pesos(medio.min)} a ${pesos(medio.max)} · ${haceCuanto(medio.fecha)}`
            : 'Se busca solo cada noche. Si sigue sin datos, es que no hay suficientes anuncios de este modelo.'}
        </ThemedText>
        {valor?.fuente === 'google' && valor.precio ? (
          <ThemedText type="chico" themeColor="textoTenue">
            Usados en Google Shopping: {pesos(valor.precio)}
            {valor.fecha ? `, el ${fechaCorta(valor.fecha)}` : ''}
          </ThemedText>
        ) : null}
      </View>

      {regla && precio && onPublicar ? (
        <View style={{ gap: Spacing.xs }}>
          <Boton texto={`Publicar en ${pesos(regla.precio)}`} variante="secundario" Icono={Tag} onPress={onPublicar} />
          {ajustes.regla_publicar ? (
            <ThemedText type="chico" themeColor="textoSecundario" style={{ textAlign: 'center' }}>
              {pesos(precio)} · {regla.partes.at(-1)}
            </ThemedText>
          ) : null}
        </View>
      ) : null}
      {sonDeEjemplo ? null : <Boton texto={medio ? 'Ver los anuncios' : 'Buscar en eBay ahora'} variante="secundario" onPress={consultar} />}

      <Hoja visible={abierta} titulo="Lo que piden" onCerrar={() => setAbierta(false)}>
        {consultando ? (
          <View style={styles.espera}>
            <ActivityIndicator color={theme.primario} />
            <ThemedText themeColor="textoSecundario">Buscando en eBay…</ThemedText>
          </View>
        ) : ebay ? (
          <PrecioMedio ebay={ebay} estado={estado} onEstado={cambiarEstado} />
        ) : null}
        <MensajeError error={error} />
        {error && !consultando ? <Boton texto="Reintentar" variante="secundario" onPress={consultar} /> : null}
      </Hoja>
    </Tarjeta>
  );
}

const styles = StyleSheet.create({
  titulo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  espera: {
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.xxl,
  },
});
