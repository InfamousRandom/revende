import { ChartColumn, Clock, TrendingUp, Wallet, type LucideIcon } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Pantalla } from '@/components/pantalla';
import { PantallaVacia } from '@/components/pantalla-vacia';
import { ThemedText } from '@/components/themed-text';
import { TarjetaGastos } from '@/components/gastos';
import { AvisoEjemplo, Tarjeta } from '@/components/ui';
import { IconSize, Radius, Spacing } from '@/constants/theme';
import { useArticulos } from '@/datos/articulos';
import { mesDe, pesos, pesosConSigno } from '@/datos/formato';
import { gananciaTotal } from '@/datos/inventario';
import { costoDe, diasEnVender, gananciaDe, nombreCategoria, sinVender } from '@/datos/tipos';
import { useHoy } from '@/hooks/use-hoy';
import { useTheme } from '@/hooks/use-theme';

export default function Estadisticas() {
  const { articulos, sonDeEjemplo } = useArticulos();
  const theme = useTheme();
  const dia = useHoy();
  const mes = dia.slice(0, 7);
  const nombreMes = mesDe(dia).toLowerCase();
  const [gastosMes, setGastosMes] = useState(0);

  const datos = useMemo(() => {
    const vendidos = articulos.filter((a) => a.fechaVenta);
    const delMes = vendidos.filter((a) => a.fechaVenta?.startsWith(mes));
    const ganancia = gananciaTotal(delMes);
    const invertido = articulos.filter(sinVender).reduce((s, a) => s + (costoDe(a) ?? 0), 0);
    const dias = vendidos.map(diasEnVender).filter((d) => d !== null);
    const diasPromedio = dias.length ? Math.round(dias.reduce((s, d) => s + d, 0) / dias.length) : null;

    const porCategoria = new Map<string | null, number>();
    for (const a of vendidos) {
      const g = gananciaDe(a);
      if (g != null) porCategoria.set(a.categoria, (porCategoria.get(a.categoria) ?? 0) + g);
    }
    const categorias = [...porCategoria].sort((x, y) => y[1] - x[1]);

    return {
      // Si ninguna venta dice cuánto costó, no hay ganancia que mostrar.
      gananciaMes: ganancia.de || !delMes.length ? ganancia.total : null,
      vendidosMes: delMes.length,
      conCosto: ganancia.de,
      invertido,
      diasPromedio,
      categorias,
      hayVentas: vendidos.length > 0,
    };
  }, [articulos, mes]);

  if (!datos.hayVentas) {
    return (
      <Pantalla titulo="Estadísticas">
        <PantallaVacia
          Icono={ChartColumn}
          titulo="Aún no hay números"
          texto="Cuando registres ventas verás tu ganancia del mes, lo invertido y cuánto tardas en vender."
        />
        <View style={styles.contenido}>
          <TarjetaGastos mes={mes} titulo={`Gastos de ${nombreMes}`} onTotal={setGastosMes} />
        </View>
      </Pantalla>
    );
  }

  const { gananciaMes, vendidosMes, conCosto } = datos;
  const maxCategoria = Math.max(...datos.categorias.map(([, g]) => Math.abs(g)), 1);

  return (
    <Pantalla titulo="Estadísticas">
      {sonDeEjemplo ? <AvisoEjemplo /> : null}
      <ScrollView contentContainerStyle={styles.contenido}>
        <Tarjeta>
          <ThemedText themeColor="textoSecundario">Ganancia de {nombreMes}</ThemedText>
          <ThemedText type="titulo" themeColor={gananciaMes === null ? 'textoSecundario' : gananciaMes >= 0 ? 'dinero' : 'peligro'}>
            {gananciaMes === null ? 'Sin datos' : pesosConSigno(gananciaMes)}
          </ThemedText>
          <ThemedText type="chico" themeColor="textoSecundario">
            {vendidosMes} {vendidosMes === 1 ? 'venta' : 'ventas'} este mes
            {conCosto === vendidosMes ? '' : conCosto ? ` · ganancia de ${conCosto}, las que dicen cuánto costaron` : ', sin saber cuánto costaron'}
          </ThemedText>
          {gastosMes && gananciaMes !== null ? (
            <ThemedText type="cuerpoFuerte" style={{ marginTop: Spacing.sm }}>
              Después de gastos:{' '}
              <ThemedText type="cuerpoFuerte" themeColor={gananciaMes - gastosMes >= 0 ? 'dinero' : 'peligro'}>
                {pesosConSigno(gananciaMes - gastosMes)}
              </ThemedText>
            </ThemedText>
          ) : null}
        </Tarjeta>

        <TarjetaGastos mes={mes} titulo={`Gastos de ${nombreMes}`} onTotal={setGastosMes} />

        <View style={styles.cuadros}>
          <Cuadro Icono={Wallet} titulo="Invertido ahora" valor={pesos(datos.invertido)} />
          <Cuadro
            Icono={Clock}
            titulo="Días para vender"
            valor={datos.diasPromedio != null ? `${datos.diasPromedio} días` : '—'}
          />
        </View>

        {datos.categorias.length ? (
          <Tarjeta style={styles.categorias}>
            <View style={styles.tituloSeccion}>
              <TrendingUp size={IconSize.sm} color={theme.textoSecundario} />
              <ThemedText type="cuerpoFuerte">Ganancia por categoría</ThemedText>
            </View>
            {datos.categorias.map(([categoria, ganancia]) => (
              <View key={categoria ?? 'sin'} style={styles.categoria}>
                <View style={styles.filaCategoria}>
                  <ThemedText>{nombreCategoria(categoria)}</ThemedText>
                  <ThemedText type="cuerpoFuerte" style={{ color: ganancia >= 0 ? theme.dinero : theme.peligro }}>
                    {pesosConSigno(ganancia)}
                  </ThemedText>
                </View>
                <View style={[styles.barraFondo, { backgroundColor: theme.superficieAlta }]}>
                  <View
                    style={[
                      styles.barra,
                      {
                        width: `${(Math.abs(ganancia) / maxCategoria) * 100}%`,
                        backgroundColor: ganancia >= 0 ? theme.dinero : theme.peligro,
                      },
                    ]}
                  />
                </View>
              </View>
            ))}
          </Tarjeta>
        ) : null}
      </ScrollView>
    </Pantalla>
  );
}

function Cuadro({ Icono, titulo, valor }: { Icono: LucideIcon; titulo: string; valor: string }) {
  const theme = useTheme();
  return (
    <Tarjeta style={styles.cuadro}>
      <Icono size={IconSize.sm} color={theme.textoSecundario} />
      <ThemedText type="chico" themeColor="textoSecundario">
        {titulo}
      </ThemedText>
      <ThemedText type="subtitulo">{valor}</ThemedText>
    </Tarjeta>
  );
}

const styles = StyleSheet.create({
  contenido: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xxl,
    gap: Spacing.lg,
  },
  cuadros: {
    flexDirection: 'row',
    gap: Spacing.lg,
  },
  cuadro: {
    flex: 1,
    gap: Spacing.xs,
  },
  categorias: {
    gap: Spacing.lg,
  },
  tituloSeccion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  categoria: {
    gap: Spacing.xs,
  },
  filaCategoria: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  barraFondo: {
    height: 8,
    borderRadius: Radius.pildora,
    overflow: 'hidden',
  },
  barra: {
    height: '100%',
    borderRadius: Radius.pildora,
  },
});
