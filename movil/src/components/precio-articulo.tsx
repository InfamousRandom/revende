/** Cuánto piden hoy por un artículo que tienes, con cada fuente aparte. */
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';

import { MensajeError } from '@/components/formulario';
import { Plegable } from '@/components/plegable';
import { DeMarketplace, DetalleMedio } from '@/components/precio-medio';
import { Boton, Tarjeta } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { ajusteDe, aplicarAjuste, comoEsta, estadoParaGuardar, useAjustes } from '@/datos/ajustes';
import type { EbayApi, ValorArticuloApi } from '@/datos/api';
import { useArticulos } from '@/datos/articulos';
import { fechaCorta, haceCuanto, pesos } from '@/datos/formato';
import { actualizarMedio } from '@/datos/inventario';
import type { Articulo } from '@/datos/tipos';
import { useTheme } from '@/hooks/use-theme';

export function PrecioArticulo({ articulo, valor }: { articulo: Articulo; valor: ValorArticuloApi | undefined }) {
  const ajustes = useAjustes();
  const { sonDeEjemplo } = useArticulos();
  const medio = valor?.medio ?? null;
  const precio = medio && aplicarAjuste(medio.precio, ajusteDe(comoEsta(articulo), ajustes)?.porcentaje ?? 0);

  return (
    <Tarjeta style={styles.fuentes}>
      <Plegable
        primero
        titulo="Usados en eBay"
        detalle={medio ? `${medio.cuentan} anuncios · ${haceCuanto(medio.fecha)}` : 'Se busca solo cada noche'}
        valor={precio ? pesos(precio) : 'Sin datos'}
        color={precio ? 'dinero' : 'textoTenue'}>
        {sonDeEjemplo ? null : <Anuncios articulo={articulo} />}
      </Plegable>
      <DeMarketplace datos={valor?.marketplace} />
      {valor?.fuente === 'google' && valor.precio ? (
        <Plegable titulo="Usados en Google" detalle={valor.fecha ? `La última vez que lo buscaste, el ${fechaCorta(valor.fecha)}` : null} valor={pesos(valor.precio)} color="dinero" />
      ) : null}
    </Tarjeta>
  );
}

/** Los anuncios de este momento. Se piden al abrir el renglón; no gasta búsquedas. */
function Anuncios({ articulo }: { articulo: Articulo }) {
  const theme = useTheme();
  const { actualizar } = useArticulos();
  const [ebay, setEbay] = useState<EbayApi | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vez, setVez] = useState(0);
  // Al cambiar cómo está no hace falta volver a pedirlos.
  const [deQuien] = useState(articulo);
  useEffect(() => {
    let vigente = true;
    void actualizarMedio(deQuien).then((r) => {
      if (!vigente) return;
      if (r.ok) setEbay(r.datos);
      setError(r.ok ? null : r.error);
    });
    return () => {
      vigente = false;
    };
  }, [deQuien, vez]);

  return (
    <>
      {ebay ? (
        <DetalleMedio
          ebay={ebay}
          estado={comoEsta(articulo)}
          onEstado={(e) => void actualizar(articulo.id, estadoParaGuardar(articulo, e)).then((r) => setError(r.ok ? null : r.error))}
        />
      ) : error ? (
        <Boton
          texto="Reintentar"
          variante="secundario"
          onPress={() => {
            setError(null);
            setVez((v) => v + 1);
          }}
        />
      ) : (
        <ActivityIndicator color={theme.textoSecundario} />
      )}
      <MensajeError error={error} />
    </>
  );
}

const styles = StyleSheet.create({
  fuentes: {
    paddingVertical: Spacing.xs,
  },
});
