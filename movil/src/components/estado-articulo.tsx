/** Cómo está el artículo y qué trae. Lo mismo al ver el precio, al registrar y en la ficha. */
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Pildora } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import type { EstadoArticulo } from '@/datos/ajustes';
import { NOMBRE_CONDICION, type Condicion } from '@/datos/tipos';

const CONDICIONES = Object.keys(NOMBRE_CONDICION) as Condicion[];

export function ElegirEstado({
  valor,
  onCambio,
  titulo = '¿Cómo está el tuyo?',
  opcional = false,
  enTarjeta = false,
}: {
  valor: EstadoArticulo;
  onCambio: (v: EstadoArticulo) => void;
  /** null = ya lo dice lo que lo rodea. */
  titulo?: string | null;
  /** Al tocar la condición elegida se quita. */
  opcional?: boolean;
  enTarjeta?: boolean;
}) {
  return (
    <View style={{ gap: Spacing.sm }}>
      {titulo ? <ThemedText type="cuerpoFuerte">{titulo}</ThemedText> : null}
      <View style={styles.pildoras}>
        {CONDICIONES.map((c) => (
          <Pildora
            key={c}
            enTarjeta={enTarjeta}
            texto={NOMBRE_CONDICION[c]}
            activa={valor.condicion === c}
            onPress={() => onCambio({ ...valor, condicion: opcional && valor.condicion === c ? null : c })}
          />
        ))}
      </View>
      <View style={styles.pildoras}>
        <Pildora enTarjeta={enTarjeta} texto="Trae cargador" activa={valor.cargador} onPress={() => onCambio({ ...valor, cargador: !valor.cargador })} />
        <Pildora enTarjeta={enTarjeta} texto="Trae caja" activa={valor.caja} onPress={() => onCambio({ ...valor, caja: !valor.caja })} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pildoras: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
});
