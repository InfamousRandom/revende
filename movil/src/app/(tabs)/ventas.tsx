import { router } from 'expo-router';
import { FileUp, Plus, ReceiptText } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, SectionList, StyleSheet, View } from 'react-native';

import { AvisoCopia } from '@/components/aviso-copia';
import { Filtro } from '@/components/filtro';
import { Pantalla } from '@/components/pantalla';
import { PantallaVacia } from '@/components/pantalla-vacia';
import { ThemedText } from '@/components/themed-text';
import { AvisoEjemplo, Boton, BotonRedondo, Miniatura, Pildora } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useArticulos } from '@/datos/articulos';
import { fechaCorta, mesDe, pesos, pesosConSigno } from '@/datos/formato';
import { coincide, gananciaTotal } from '@/datos/inventario';
import { NOMBRE_CANAL, diasEnVender, gananciaDe, type Articulo } from '@/datos/tipos';
import { useTheme } from '@/hooks/use-theme';

type Movimiento = { clave: string; esVenta: boolean; fecha: string; monto: number; articulo: Articulo };
type Mes = { mes: string; data: Movimiento[] };

/** Lo más reciente primero, por mes. */
function porMes(articulos: Articulo[], conCompras: boolean): Mes[] {
  const movimientos = articulos.flatMap((articulo) => {
    const { id, precioVenta, fechaVenta, precioCompra, fechaCompra } = articulo;
    const suyos: Movimiento[] = [];
    if (precioVenta != null && fechaVenta) suyos.push({ clave: `v${id}`, esVenta: true, fecha: fechaVenta, monto: precioVenta, articulo });
    if (conCompras && precioCompra != null && fechaCompra) suyos.push({ clave: `c${id}`, esVenta: false, fecha: fechaCompra, monto: precioCompra, articulo });
    return suyos;
  });
  const meses = new Map<string, Movimiento[]>();
  for (const m of movimientos.sort((x, y) => y.fecha.localeCompare(x.fecha) || y.articulo.id - x.articulo.id)) {
    const mes = m.fecha.slice(0, 7);
    if (!meses.has(mes)) meses.set(mes, []);
    meses.get(mes)!.push(m);
  }
  return [...meses].map(([mes, data]) => ({ mes, data }));
}

/** Todo lo vendido, lo marques en el inventario, lo apuntes a mano o venga de una lista. */
export default function Ventas() {
  const { articulos, sonDeEjemplo, cargando, error, recargar } = useArticulos();
  const [conCompras, setConCompras] = useState(false);
  const [buscado, setBuscado] = useState('');
  const theme = useTheme();
  const buscando = Boolean(buscado.trim());

  const meses = useMemo(() => porMes(buscando ? articulos.filter((a) => coincide(a, buscado)) : articulos, conCompras), [articulos, buscando, buscado, conCompras]);
  const hayVentas = articulos.some((a) => a.fechaVenta);

  const acciones = (
    <View style={styles.acciones}>
      <BotonRedondo etiqueta="Traer mis ventas de una lista" Icono={FileUp} onPress={() => router.push('/importar')} />
      <BotonRedondo etiqueta="Agregar una venta" Icono={Plus} onPress={() => router.push('/nueva-venta')} />
    </View>
  );

  if (!articulos.length && (cargando || error)) {
    return (
      <Pantalla titulo="Mis ventas" accion={acciones}>
        {cargando ? (
          <ActivityIndicator color={theme.primario} style={{ marginTop: Spacing.xxxl }} />
        ) : (
          <View style={styles.vacia}>
            <PantallaVacia Icono={ReceiptText} titulo="No se pudieron cargar tus ventas" texto={error ?? ''} />
            <Boton texto="Reintentar" onPress={recargar} />
          </View>
        )}
      </Pantalla>
    );
  }

  const encabezado = (
    <View style={{ gap: Spacing.md }}>
      <AvisoCopia />
      <Filtro etiqueta="Buscar por nombre o código" valor={buscado} onCambio={setBuscado} />
      <View style={styles.acciones}>
        <Pildora texto="Ventas" activa={!conCompras} onPress={() => setConCompras(false)} />
        <Pildora texto="Ventas y compras" activa={conCompras} onPress={() => setConCompras(true)} />
      </View>
    </View>
  );

  return (
    <Pantalla titulo="Mis ventas" accion={acciones}>
      {sonDeEjemplo ? <AvisoEjemplo /> : null}
      <SectionList
        sections={meses}
        keyExtractor={(m) => m.clave}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={sonDeEjemplo ? undefined : <RefreshControl refreshing={cargando} onRefresh={recargar} tintColor={theme.primario} />}
        contentContainerStyle={styles.lista}
        ListHeaderComponent={encabezado}
        renderSectionHeader={({ section }) => <TotalDelMes mes={section.mes} movimientos={section.data} />}
        renderItem={({ item }) => <Fila movimiento={item} />}
        ListEmptyComponent={
          buscando || hayVentas ? (
            <ThemedText themeColor="textoSecundario" style={styles.nada}>
              No hay ninguna venta así. Prueba con menos palabras.
            </ThemedText>
          ) : (
            <View style={styles.vacia}>
              <PantallaVacia
                Icono={ReceiptText}
                titulo="Aún no hay ventas"
                texto="Lo que marques como vendido en el inventario aparece aquí solo. También puedes traer lo que ya vendiste."
              />
              <Boton texto="Traer mis ventas de una lista" Icono={FileUp} onPress={() => router.push('/importar')} />
              <Boton texto="Agregar una venta" variante="secundario" Icono={Plus} onPress={() => router.push('/nueva-venta')} />
            </View>
          )
        }
      />
    </Pantalla>
  );
}

function TotalDelMes({ mes, movimientos }: { mes: string; movimientos: Movimiento[] }) {
  const ventas = movimientos.filter((m) => m.esVenta);
  const compras = movimientos.filter((m) => !m.esVenta);
  const ganancia = gananciaTotal(ventas.map((m) => m.articulo));
  const suma = (lista: Movimiento[]) => pesos(lista.reduce((s, m) => s + m.monto, 0));
  return (
    <View style={styles.mes}>
      <View style={styles.acciones}>
        <ThemedText type="subtitulo" accessibilityRole="header" style={{ flex: 1 }}>
          {mesDe(`${mes}-01`)}
        </ThemedText>
        {ganancia.de ? (
          <ThemedText type="cuerpoFuerte" themeColor={ganancia.total >= 0 ? 'dinero' : 'peligro'}>
            {pesosConSigno(ganancia.total)}
          </ThemedText>
        ) : null}
      </View>
      <ThemedText type="chico" themeColor="textoSecundario">
        {[
          ventas.length ? `${ventas.length} ${ventas.length === 1 ? 'venta' : 'ventas'} por ${suma(ventas)}` : null,
          compras.length ? `${compras.length} ${compras.length === 1 ? 'compra' : 'compras'} por ${suma(compras)}` : null,
          ganancia.de && ganancia.de < ventas.length ? `ganancia de ${ganancia.de}, las que dicen cuánto costaron` : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </ThemedText>
    </View>
  );
}

function Fila({ movimiento: { articulo, esVenta, fecha, monto } }: { movimiento: Movimiento }) {
  const ganancia = esVenta ? gananciaDe(articulo) : null;
  const dias = esVenta ? diasEnVender(articulo) : null;
  // Con espacios que no se parten: si no cabe, baja la parte completa.
  const detalle = [
    esVenta ? null : 'Compra',
    fechaCorta(fecha),
    esVenta && articulo.canal ? NOMBRE_CANAL[articulo.canal] : null,
    dias == null ? null : dias === 0 ? 'el mismo día' : `en ${dias} ${dias === 1 ? 'día' : 'días'}`,
  ]
    .flatMap((parte) => (parte ? [parte.replace(/ /g, '\u00a0')] : []))
    .join(' · ');

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${esVenta ? 'Venta' : 'Compra'} de ${articulo.nombre}, ${pesos(monto)}, ${detalle}${ganancia == null ? '' : `, ${pesosConSigno(ganancia)} de ganancia`}`}
      onPress={() => router.push({ pathname: '/articulo/[id]', params: { id: String(articulo.id) } })}
      style={({ pressed }) => [styles.fila, { opacity: pressed ? 0.7 : 1 }]}>
      <Miniatura categoria={articulo.categoria} portadaId={articulo.portadaId} tamano="chica" />
      <View style={{ flex: 1, gap: 2 }}>
        <ThemedText type="cuerpoFuerte" numberOfLines={2}>
          {articulo.nombre}
        </ThemedText>
        <ThemedText type="chico" themeColor="textoSecundario">
          {detalle}
        </ThemedText>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <ThemedText type="precio">{esVenta ? pesos(monto) : `−${pesos(monto)}`}</ThemedText>
        {ganancia == null ? null : (
          <ThemedText type="chico" themeColor={ganancia >= 0 ? 'dinero' : 'peligro'}>
            {pesosConSigno(ganancia)}
          </ThemedText>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  acciones: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  lista: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xxl,
  },
  vacia: {
    paddingHorizontal: Spacing.lg,
    gap: Spacing.md,
  },
  nada: {
    textAlign: 'center',
    paddingTop: Spacing.xxl,
  },
  mes: {
    paddingTop: Spacing.xl,
    paddingBottom: Spacing.sm,
  },
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 72,
    paddingVertical: Spacing.sm,
  },
});
