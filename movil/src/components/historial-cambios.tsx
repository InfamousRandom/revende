/** Qué le ha pasado a un artículo, cuándo y quién lo cambió. Se pide al servidor solo al abrirlo. */
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { MensajeError } from '@/components/formulario';
import { ThemedText } from '@/components/themed-text';
import { Tarjeta } from '@/components/ui';
import { IconSize, Spacing, TocableMinimo } from '@/constants/theme';
import * as api from '@/datos/api';
import { enPalabras } from '@/datos/cambios';
import { fechaYHora } from '@/datos/formato';
import type { Articulo } from '@/datos/tipos';
import { useTheme } from '@/hooks/use-theme';

export function HistorialCambios({ articulo, sonDeEjemplo }: { articulo: Articulo; sonDeEjemplo: boolean }) {
  const theme = useTheme();
  const [abierto, setAbierto] = useState(false);
  const [cambios, setCambios] = useState<api.CambioArticulo[] | null>(sonDeEjemplo ? [] : null);
  const [error, setError] = useState<string | null>(null);

  // Abierto, se vuelve a pedir cada vez que el artículo cambia.
  useEffect(() => {
    if (!abierto || sonDeEjemplo) return;
    let vigente = true;
    void api.leerCambios(articulo.id).then((r) => {
      if (!vigente) return;
      if (r.ok) setCambios(r.datos.cambios);
      setError(r.ok ? null : r.error);
    });
    return () => {
      vigente = false;
    };
  }, [abierto, sonDeEjemplo, articulo]);

  return (
    <Tarjeta style={{ paddingVertical: Spacing.xs }}>
      <Pressable accessibilityRole="button" aria-expanded={abierto} onPress={() => setAbierto((a) => !a)} style={styles.titulo}>
        <ThemedText type="cuerpoFuerte" style={{ flex: 1 }}>
          Historial de cambios
        </ThemedText>
        {abierto ? <ChevronUp size={IconSize.sm} color={theme.textoSecundario} /> : <ChevronDown size={IconSize.sm} color={theme.textoSecundario} />}
      </Pressable>
      {abierto ? (
        <View style={styles.lista}>
          <MensajeError error={error} />
          {!cambios && !error ? <ActivityIndicator color={theme.textoSecundario} /> : null}
          {cambios?.map((c) => {
            const { titulo, detalle } = enPalabras(c);
            return <Cambio key={c.id} titulo={titulo} fecha={`${fechaYHora(c.fecha)}${c.origen === 'muse' ? ' · Muse' : ''}`} detalle={detalle} />;
          })}
          {cambios ? <Cambio titulo="Registrado" fecha={fechaYHora(articulo.creadoEn)} detalle={[]} /> : null}
        </View>
      ) : null}
    </Tarjeta>
  );
}

function Cambio({ titulo, fecha, detalle }: { titulo: string; fecha: string; detalle: string[] }) {
  return (
    <View>
      <View style={styles.renglon}>
        <ThemedText type="chico" style={{ flex: 1 }}>
          {titulo}
        </ThemedText>
        <ThemedText type="chico" themeColor="textoTenue">
          {fecha}
        </ThemedText>
      </View>
      {detalle.map((d) => (
        <ThemedText key={d} type="chico" themeColor="textoSecundario">
          {d}
        </ThemedText>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  titulo: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TocableMinimo,
  },
  lista: {
    gap: Spacing.md,
    paddingBottom: Spacing.md,
  },
  renglon: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
});
