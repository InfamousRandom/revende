/** Lo que hay que saber de un artículo: lo que propone Muse, para decidirlo aquí mismo, y lo que ya avisó la app. */
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { MensajeError } from '@/components/formulario';
import type { Propuesta } from '@/components/hojas-articulo';
import { Clock, TrendingDown, TrendingUp } from '@/components/iconos';
import { ThemedText } from '@/components/themed-text';
import { BarraDeAcciones, Boton, Tarjeta } from '@/components/ui';
import { IconSize, Spacing } from '@/constants/theme';
import { contestar, enPalabras, marcarVisto, useAvisos } from '@/datos/avisos';
import { pesos } from '@/datos/formato';
import type { Articulo } from '@/datos/tipos';
import { useTheme } from '@/hooks/use-theme';

export function AvisosArticulo({ articulo, tipico, onVenta }: { articulo: Articulo; /** Días que suele tardar en vender. */ tipico: number | null; onVenta: (p: Propuesta) => void }) {
  const theme = useTheme();
  const suyos = useAvisos().filter((a) => a.operacion_id === articulo.id);
  const porVer = suyos.filter((a) => a.tipo !== 'propuesta' && !a.visto).map((a) => a.id);
  const cuales = porVer.join();
  // Con abrir la ficha ya se enteró.
  useEffect(() => {
    if (cuales) cuales.split(',').forEach((id) => marcarVisto(Number(id)));
  }, [cuales]);

  return suyos.map((a) => {
    if (a.tipo === 'propuesta') return <DeMuse key={a.id} aviso={a} articulo={articulo} onVenta={onVenta} />;
    const Icono = a.tipo === 'dias' ? Clock : a.tipo === 'precio' && a.datos.ahora > a.datos.antes ? TrendingUp : TrendingDown;
    return (
      <View key={a.id} style={styles.renglon}>
        <Icono size={IconSize.sm} color={theme.textoSecundario} />
        <ThemedText type="chico" themeColor="textoSecundario" style={{ flex: 1 }}>
          {enPalabras(a).detalle}
          {a.tipo === 'dias' && tipico != null ? `; sueles tardar ${tipico}` : ''}.
        </ThemedText>
      </View>
    );
  });
}

/** Muse no cambia nada por su cuenta: aquí Pablo dice si sí o si no. */
function DeMuse({ aviso, articulo: a, onVenta }: { aviso: Propuesta; articulo: Articulo; onVenta: (p: Propuesta) => void }) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { que, cambios, nota } = aviso.datos;
  const mio = a.precioPublicado ?? a.precioAprobado;
  // Lo que ya está vendido con otro monto: se ven los dos y Pablo elige.
  const otroMonto = que === 'vendido' && a.precioVenta != null && cambios.precio_venta;

  const textos: [pregunta: string, no: string, si: string] = otroMonto
    ? [`Muse vio que se vendió en ${pesos(cambios.precio_venta!)} y tú pusiste ${pesos(a.precioVenta!)}.`, `Dejar ${pesos(a.precioVenta!)}`, `Poner ${pesos(cambios.precio_venta!)}`]
    : que === 'vendido'
      ? [`Muse vio que se vendió${cambios.precio_venta ? ` en ${pesos(cambios.precio_venta)}` : ''}. ¿Es cierto?`, 'No', 'Sí, se vendió']
      : que === 'apartado'
        ? ['Muse vio que lo apartaron. ¿Es cierto?', 'No', 'Sí, apartado']
        : que === 'modelo'
          ? [`Muse cree que es ${cambios.producto?.nombre}. ¿Lo cambiamos?`, 'No, está bien', 'Sí, cambiarlo']
          : [`En el anuncio dice ${pesos(cambios.precio_publicado ?? 0)}${mio ? ` y tú pusiste ${pesos(mio)}` : ''}.`, mio ? `Dejar ${pesos(mio)}` : 'No', `Poner ${pesos(cambios.precio_publicado ?? 0)}`];

  const responder = async (r: 'si' | 'no') => {
    setOcupado(true);
    setError(await contestar(aviso.id, r));
    setOcupado(false);
  };
  return (
    <Tarjeta style={styles.propuesta}>
      <ThemedText type="cuerpoFuerte">{textos[0]}</ThemedText>
      {nota ? (
        <ThemedText type="chico" themeColor="textoSecundario">
          «{nota}»
        </ThemedText>
      ) : null}
      <MensajeError error={error} />
      <BarraDeAcciones enHoja>
        <Boton texto={textos[1]} variante="secundario" ocupado={ocupado} onPress={() => void responder('no')} />
        {/* El monto de una venta siempre lo confirma Pablo. */}
        <Boton texto={textos[2]} ocupado={ocupado} onPress={() => (que === 'vendido' && !otroMonto ? onVenta(aviso) : void responder('si'))} />
      </BarraDeAcciones>
    </Tarjeta>
  );
}

const styles = StyleSheet.create({
  renglon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginHorizontal: Spacing.lg,
  },
  propuesta: {
    marginHorizontal: Spacing.lg,
    gap: Spacing.md,
  },
});
