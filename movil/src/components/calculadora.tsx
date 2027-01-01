/** Para decidir en el momento: cuánto te quedaría y cuánto pagar como máximo. Solo hace la cuenta; la app no dice si conviene. */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { CampoPesos } from '@/components/hoja';
import { Pencil } from '@/components/iconos';
import { ThemedText } from '@/components/themed-text';
import { Tarjeta } from '@/components/ui';
import { Radius, Spacing, TocableMinimo } from '@/constants/theme';
import { pesos } from '@/datos/formato';
import { preferir, usePreferencias } from '@/datos/preferencias';
import { useTheme } from '@/hooks/use-theme';

/**
 * Lo que se escribe en la calculadora. El precio de venta viene puesto si hay de dónde sacarlo, y se actualiza solo mientras
 * llegan los datos, hasta que Pablo escriba otro.
 */
export function useCuenta(propuesta: { precio: number; fuente: string } | null, sinPropuesta: string) {
  const [escrita, onVenta] = useState<string | null>(null);
  const [piden, onPiden] = useState('');
  const deFuente = propuesta ? String(propuesta.precio) : '';
  const venta = escrita ?? deFuente;
  const fuente = venta && venta !== deFuente ? 'El precio que escribiste' : (propuesta?.fuente ?? sinPropuesta);
  return { venta, onVenta, fuente, piden, onPiden };
}

export function Calculadora({
  venta,
  onVenta,
  fuente,
  piden,
  onPiden,
  deLote = false,
}: {
  venta: string;
  onVenta: (v: string) => void;
  /** De dónde sale el precio de venta que ya viene puesto. */
  fuente: string;
  piden: string;
  onPiden: (v: string) => void;
  /** Varios artículos juntos: lo que se quiere ganar es por todos. */
  deLote?: boolean;
}) {
  const theme = useTheme();
  const meta = deLote ? 'gananciaLote' : 'ganancia';
  const ganancia = usePreferencias()[meta];
  const [cambiando, setCambiando] = useState(false);
  const vendo = Number(venta) || 0;
  const pago = Number(piden) || 0;
  const maximo = vendo - (Number(ganancia) || 0);
  const queda = vendo - pago;
  const hayCuenta = vendo > 0 && pago > 0;
  const textoMaximo = vendo <= 0 ? '—' : maximo > 0 ? pesos(maximo) : 'No alcanza';

  return (
    <Tarjeta style={{ gap: Spacing.md }}>
      <View style={styles.dos}>
        <View style={styles.columna}>
          <CampoPesos etiqueta={deLote ? '¿Cuánto piden por todo?' : '¿Cuánto piden?'} valor={piden} onCambio={onPiden} enTarjeta />
        </View>
        <View style={styles.columna}>
          <CampoPesos etiqueta="Lo venderías en" valor={venta} onCambio={onVenta} enTarjeta />
        </View>
      </View>
      <ThemedText type="chico" themeColor="textoSecundario" style={{ textAlign: 'right' }}>
        {fuente}
      </ThemedText>

      <View style={[styles.cuenta, { backgroundColor: theme.superficieAlta }]} aria-live="polite">
        <View style={{ flex: 1 }}>
          <ThemedText type="chico" themeColor="textoSecundario">
            {hayCuenta ? (queda >= 0 ? 'Te quedarían' : 'Perderías') : 'Paga como máximo'}
          </ThemedText>
          <ThemedText type="titulo" themeColor={hayCuenta ? (queda >= 0 ? 'dinero' : 'peligro') : vendo <= 0 ? 'textoTenue' : maximo > 0 ? 'dinero' : 'peligro'}>
            {hayCuenta ? pesos(Math.abs(queda)) : textoMaximo}
          </ThemedText>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Quieres ganar ${pesos(Number(ganancia) || 0)}. Toca para cambiarlo`}
          aria-expanded={cambiando}
          onPress={() => setCambiando((v) => !v)}
          style={({ pressed }) => [styles.meta, { opacity: pressed ? 0.6 : 1 }]}>
          {hayCuenta ? (
            <ThemedText type="chico" themeColor="textoSecundario">
              Máximo <ThemedText type="chico">{textoMaximo}</ThemedText>
            </ThemedText>
          ) : null}
          <View style={styles.ganar}>
            <ThemedText type="chico" themeColor="enlace">
              para ganar {pesos(Number(ganancia) || 0)}
            </ThemedText>
            <Pencil size={14} color={theme.enlace} />
          </View>
        </Pressable>
      </View>
      {cambiando ? <CampoPesos etiqueta="¿Cuánto quieres ganar?" valor={ganancia} onCambio={(v) => preferir({ [meta]: v })} enTarjeta /> : null}
    </Tarjeta>
  );
}

const styles = StyleSheet.create({
  dos: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  columna: {
    flex: 1,
    minWidth: 0,
  },
  cuenta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderRadius: Radius.md,
    padding: Spacing.md,
  },
  meta: {
    minHeight: TocableMinimo,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  ganar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
});
