import { router } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, SectionList, StyleSheet, View } from 'react-native';

import { Fila } from '@/components/fila';
import { ChevronRight, FileUp, Plus, ReceiptText, Search } from '@/components/iconos';
import { Pantalla } from '@/components/pantalla';
import { PantallaVacia } from '@/components/pantalla-vacia';
import { ThemedText } from '@/components/themed-text';
import { AvisoEjemplo, Boton, BotonRedondo, Miniatura } from '@/components/ui';
import { IconSize, Spacing, TocableMinimo } from '@/constants/theme';
import { useArticulos } from '@/datos/articulos';
import { diaYMes, mesDe, pesos, pesosConSigno } from '@/datos/formato';
import { resumenDelMes, ventasPorMes } from '@/datos/reporte';
import { NOMBRE_CANAL, diasEnVender, gananciaDe, type Articulo } from '@/datos/tipos';
import { useHoy } from '@/hooks/use-hoy';
import { useTheme } from '@/hooks/use-theme';

/** Todo lo vendido por mes, lo marques en el inventario, lo apuntes a mano o venga de una lista. Cada mes abre su reporte. */
export default function Ventas() {
  const { articulos, sonDeEjemplo, cargando, error, recargar } = useArticulos();
  const theme = useTheme();
  const mes = useHoy().slice(0, 7);
  // El mes que corre siempre se ve, aunque todavía no venda nada.
  const meses = useMemo(() => ventasPorMes(articulos, mes), [articulos, mes]);
  const hayVentas = meses.some((m) => m.data.length);

  const acciones = (
    <View style={styles.acciones}>
      <BotonRedondo etiqueta="Buscar" Icono={Search} onPress={() => router.push('/buscar')} />
      <BotonRedondo etiqueta="Agregar una venta" Icono={Plus} onPress={() => router.push('/nueva-venta')} />
    </View>
  );

  if (!hayVentas) {
    return (
      <Pantalla titulo="Ventas" accion={acciones}>
        {cargando && !articulos.length ? (
          <ActivityIndicator color={theme.primario} style={{ marginTop: Spacing.xxxl }} />
        ) : error && !articulos.length ? (
          <View style={styles.vacia}>
            <PantallaVacia Icono={ReceiptText} titulo="No se pudieron cargar tus ventas" texto={error} />
            <Boton texto="Reintentar" onPress={recargar} />
          </View>
        ) : (
          <View style={styles.vacia}>
            <PantallaVacia Icono={ReceiptText} titulo="Aún no hay ventas" texto="Lo que marques como vendido en el inventario aparece aquí solo. También puedes traer lo que ya vendiste." />
            <Boton texto="Traer mis ventas de una lista" Icono={FileUp} onPress={() => router.push('/importar')} />
          </View>
        )}
      </Pantalla>
    );
  }

  return (
    <Pantalla titulo="Ventas" accion={acciones}>
      {sonDeEjemplo ? <AvisoEjemplo /> : null}
      <SectionList
        sections={meses}
        keyExtractor={(a) => String(a.id)}
        stickySectionHeadersEnabled={false}
        refreshControl={sonDeEjemplo ? undefined : <RefreshControl refreshing={cargando} onRefresh={recargar} tintColor={theme.primario} />}
        contentContainerStyle={styles.lista}
        renderSectionHeader={({ section }) => <Mes mes={section.mes} ventas={section.data} />}
        renderItem={({ item }) => <Venta a={item} />}
      />
    </Pantalla>
  );
}

/** Lo que dejó el mes. Al tocarlo se abre su reporte, con gastos y qué se vende más rápido. */
function Mes({ mes, ventas }: { mes: string; ventas: Articulo[] }) {
  const theme = useTheme();
  const { ganancia, conCosto, vendido, dias } = resumenDelMes(ventas);
  const nombre = mesDe(`${mes}-01`);
  const detalle = ventas.length
    ? [
        `${ventas.length} ${ventas.length === 1 ? 'venta' : 'ventas'} por ${pesos(vendido)}`,
        dias == null ? null : `en ~${dias} ${dias === 1 ? 'día' : 'días'}`,
        conCosto < ventas.length ? `ganancia de ${conCosto}` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : 'Todavía sin ventas';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Reporte de ${nombre}. ${ganancia == null ? '' : `Ganancia ${pesosConSigno(ganancia)}. `}${detalle}`}
      onPress={() => router.push({ pathname: '/reporte', params: { mes } })}
      style={({ pressed }) => [styles.mes, { opacity: pressed ? 0.6 : 1 }]}>
      <View style={{ flex: 1 }}>
        <ThemedText type="subtitulo" accessibilityRole="header">
          {nombre}
        </ThemedText>
        <ThemedText type="chico" themeColor="textoSecundario">
          {detalle}
        </ThemedText>
      </View>
      {ganancia == null ? null : (
        <ThemedText type="subtitulo" themeColor={ganancia >= 0 ? 'dinero' : 'peligro'}>
          {pesosConSigno(ganancia)}
        </ThemedText>
      )}
      <ChevronRight size={IconSize.sm} color={theme.textoTenue} />
    </Pressable>
  );
}

function Venta({ a }: { a: Articulo }) {
  const ganancia = gananciaDe(a);
  const dias = diasEnVender(a);
  return (
    <Fila
      imagen={<Miniatura categoria={a.categoria} portadaId={a.portadaId} fotoLocal={a.fotoLocal} tamano="chica" />}
      titulo={a.nombre}
      // Con espacios que no se parten: si no cabe, baja la parte completa.
      detalle={[diaYMes(a.fechaVenta!), a.canal ? NOMBRE_CANAL[a.canal] : null, dias == null ? null : dias === 0 ? 'el mismo día' : `en ${dias} ${dias === 1 ? 'día' : 'días'}`]
        .flatMap((parte) => (parte ? [parte.replace(/ /g, '\u00a0')] : []))
        .join(' · ')}
      valor={pesos(a.precioVenta!)}
      nota={ganancia == null ? null : pesosConSigno(ganancia)}
      colorNota={ganancia == null || ganancia >= 0 ? 'dinero' : 'peligro'}
      onPress={() => router.push({ pathname: '/articulo/[id]', params: { id: String(a.id) } })}
    />
  );
}

const styles = StyleSheet.create({
  acciones: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  lista: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xxl,
  },
  vacia: {
    paddingHorizontal: Spacing.lg,
    gap: Spacing.lg,
    paddingTop: Spacing.xxl,
  },
  mes: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: TocableMinimo,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.sm,
  },
});
