import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Gastos } from '@/components/gastos';
import { ChevronLeft, ChevronRight } from '@/components/iconos';
import { PantallaInterior } from '@/components/pantalla';
import { ThemedText } from '@/components/themed-text';
import { AvisoEjemplo, BotonRedondo, Tarjeta, TituloTarjeta } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useArticulos } from '@/datos/articulos';
import { mesDe, pesos, pesosConSigno } from '@/datos/formato';
import { masRapidos, otroMes, porCategoria, resumenDelMes } from '@/datos/reporte';
import { nombreCategoria } from '@/datos/tipos';
import { useHoy } from '@/hooks/use-hoy';
import { useTheme } from '@/hooks/use-theme';

/** Cómo te fue en un mes: lo que ganaste ya sin gastos, cuánto tardaste en vender y qué se vendió más rápido. */
export default function Reporte() {
  const esteMes = useHoy().slice(0, 7);
  const { mes = esteMes } = useLocalSearchParams<{ mes?: string }>();
  const { articulos, sonDeEjemplo } = useArticulos();
  const [gastos, setGastos] = useState(0);

  const { ventas, resumen, antes, rapidos, categorias } = useMemo(() => {
    const de = (m: string) => articulos.filter((a) => a.fechaVenta?.startsWith(m) && a.precioVenta != null);
    const suyas = de(mes);
    return { ventas: suyas, resumen: resumenDelMes(suyas), antes: resumenDelMes(de(otroMes(mes, -1))), rapidos: masRapidos(suyas), categorias: porCategoria(suyas) };
  }, [articulos, mes]);

  const { ganancia, conCosto, vendido, dias } = resumen;
  const neta = ganancia == null ? null : ganancia - gastos;
  const cambio = ganancia != null && antes.ganancia != null ? ganancia - antes.ganancia : null;
  const mayor = Math.max(...categorias.map(([, g]) => Math.abs(g)), 1);
  const ir = (mover: number) => router.setParams({ mes: otroMes(mes, mover) });
  const nombreDe = (m: string) => mesDe(`${m}-01`);

  return (
    <PantallaInterior
      titulo={nombreDe(mes).replace(' de ', ' ')}
      accion={
        <View style={styles.meses}>
          <BotonRedondo etiqueta="Mes anterior" Icono={ChevronLeft} onPress={() => ir(-1)} />
          <BotonRedondo etiqueta="Mes siguiente" Icono={ChevronRight} apagado={mes >= esteMes} onPress={() => ir(1)} />
        </View>
      }>
      {sonDeEjemplo ? <AvisoEjemplo /> : null}
      <ScrollView contentContainerStyle={styles.contenido}>
        <Tarjeta>
          <ThemedText type="chico" themeColor="textoSecundario">
            {gastos ? 'Ganancia, ya sin gastos' : 'Ganancia'}
          </ThemedText>
          <ThemedText type="titulo" themeColor={neta == null ? 'textoTenue' : neta >= 0 ? 'dinero' : 'peligro'}>
            {neta == null ? 'Sin datos' : pesosConSigno(neta)}
          </ThemedText>
          <ThemedText type="chico" themeColor="textoSecundario">
            {!ventas.length
              ? 'No hay ventas este mes.'
              : `${ventas.length} ${ventas.length === 1 ? 'venta' : 'ventas'} por ${pesos(vendido)}${conCosto === ventas.length ? '' : conCosto ? `. Es la ganancia de ${conCosto}, las que dicen cuánto costaron` : ', sin saber cuánto costaron'}.`}
            {cambio ? ` ${pesos(Math.abs(cambio))} ${cambio > 0 ? 'más' : 'menos'} que en ${nombreDe(otroMes(mes, -1)).split(' ')[0].toLowerCase()}, sin contar gastos.` : ''}
          </ThemedText>
        </Tarjeta>

        {rapidos.length ? (
          <Tarjeta style={{ gap: Spacing.md }}>
            <TituloTarjeta texto="Lo que se vendió más rápido" ayuda={dias == null ? '' : `En general tardaste ${dias === 0 ? 'menos de un día' : `~${dias} ${dias === 1 ? 'día' : 'días'}`} en vender.`} />
            {rapidos.map((m) => (
              <View key={m.nombre} style={styles.renglon}>
                <View style={{ flex: 1 }}>
                  <ThemedText numberOfLines={2}>{m.nombre}</ThemedText>
                  <ThemedText type="chico" themeColor="textoSecundario">
                    {[m.ventas > 1 ? `${m.ventas} ventas` : null, m.ganancia == null ? null : `${pesosConSigno(m.ganancia)}${m.ventas > 1 ? ' cada uno' : ''}`].filter(Boolean).join(' · ')}
                  </ThemedText>
                </View>
                <ThemedText type="cuerpoFuerte">{m.dias === 0 ? 'mismo día' : `${m.dias} ${m.dias === 1 ? 'día' : 'días'}`}</ThemedText>
              </View>
            ))}
          </Tarjeta>
        ) : null}

        {categorias.length > 1 ? (
          <Tarjeta style={{ gap: Spacing.md }}>
            <ThemedText type="cuerpoFuerte" accessibilityRole="header">
              Ganancia por categoría
            </ThemedText>
            {categorias.map(([categoria, g]) => (
              <View key={categoria ?? 'sin'} style={{ gap: Spacing.xs }}>
                <View style={styles.renglon}>
                  <ThemedText style={{ flex: 1 }}>{nombreCategoria(categoria)}</ThemedText>
                  <ThemedText type="cuerpoFuerte" themeColor={g >= 0 ? 'dinero' : 'peligro'}>
                    {pesosConSigno(g)}
                  </ThemedText>
                </View>
                <Barra parte={Math.abs(g) / mayor} pierde={g < 0} />
              </View>
            ))}
          </Tarjeta>
        ) : null}

        <Gastos key={mes} mes={mes} onTotal={setGastos} />
      </ScrollView>
    </PantallaInterior>
  );
}

function Barra({ parte, pierde }: { parte: number; pierde: boolean }) {
  const theme = useTheme();
  return (
    <View style={[styles.barra, { backgroundColor: theme.superficieAlta }]}>
      <View style={{ height: '100%', borderRadius: Radius.pildora, width: `${parte * 100}%`, backgroundColor: pierde ? theme.peligro : theme.dinero }} />
    </View>
  );
}

const styles = StyleSheet.create({
  meses: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  contenido: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xxl,
    gap: Spacing.lg,
  },
  renglon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  barra: {
    height: 8,
    borderRadius: Radius.pildora,
    overflow: 'hidden',
  },
});
