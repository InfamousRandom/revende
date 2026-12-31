/** En cuánto, cuándo y dónde se vendió: lo mismo al marcarlo vendido, al apuntar una venta y al corregirla. */
import { StyleSheet, View } from 'react-native';

import { ElegirFecha } from '@/components/elegir-fecha';
import { Campo } from '@/components/formulario';
import { CampoPesos } from '@/components/hoja';
import { Pildora } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { hoy } from '@/datos/articulos';
import { pesos } from '@/datos/formato';
import { NOMBRE_CANAL, type Canal } from '@/datos/tipos';

const CANALES = Object.keys(NOMBRE_CANAL) as Canal[];

/** `canal` null: no se sabe dónde. */
export type Venta = { precio: string; fecha: string; canal: Canal | null };
export const ventaVacia = (): Venta => ({ precio: '', fecha: hoy(), canal: 'en_persona' });

export function CamposVenta({
  valor,
  onCambio,
  publicado,
  desde,
  autoFocus,
}: {
  valor: Venta;
  onCambio: (v: Venta) => void;
  /** En cuánto estaba publicado. No se da por bueno: pudo haber regateo. */
  publicado?: number | null;
  /** Fecha de compra: no se pudo vender antes. */
  desde?: string | null;
  autoFocus?: boolean;
}) {
  return (
    <>
      <View style={{ gap: Spacing.sm }}>
        <CampoPesos etiqueta="¿En cuánto se vendió?" valor={valor.precio} onCambio={(precio) => onCambio({ ...valor, precio })} autoFocus={autoFocus} />
        {publicado ? (
          <View style={styles.pildoras}>
            <Pildora
              texto={`En lo publicado: ${pesos(publicado)}`}
              activa={valor.precio === String(publicado)}
              onPress={() => onCambio({ ...valor, precio: String(publicado) })}
            />
          </View>
        ) : null}
      </View>
      <Campo etiqueta="¿Cuándo se vendió?">
        <ElegirFecha etiqueta="Fecha de venta" valor={valor.fecha} onCambio={(fecha) => onCambio({ ...valor, fecha })} desde={desde} />
      </Campo>
      <Campo etiqueta="¿Dónde se vendió?">
        <View style={styles.pildoras}>
          {CANALES.map((canal) => (
            <Pildora key={canal} texto={NOMBRE_CANAL[canal]} activa={valor.canal === canal} onPress={() => onCambio({ ...valor, canal })} />
          ))}
        </View>
      </Campo>
    </>
  );
}

const styles = StyleSheet.create({
  pildoras: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
});
