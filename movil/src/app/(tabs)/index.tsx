import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { Package, Plus, Search, Settings } from '@/components/iconos';
import { Pantalla } from '@/components/pantalla';
import { PantallaVacia } from '@/components/pantalla-vacia';
import { PorAtender } from '@/components/por-atender';
import { ThemedText } from '@/components/themed-text';
import { AvisoEjemplo, Boton, BotonRedondo, Miniatura, Pildora, Tarjeta } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAjustes } from '@/datos/ajustes';
import { useArticulos } from '@/datos/articulos';
import { pesos } from '@/datos/formato';
import { useValores, valorDe, type ValorHoy } from '@/datos/inventario';
import { NOMBRE_ESTADO, codigoDe, costoDe, estadoDe, sinVender, type Articulo, type Estado } from '@/datos/tipos';
import { useTheme } from '@/hooks/use-theme';

// Lo vendido pasa solo a «Ventas».
const ESTADOS: Estado[] = ['inventario', 'publicado', 'apartado', 'descartado'];

const VACIO: Partial<Record<Estado, string>> = {
  inventario: 'No tienes nada por publicar.',
  publicado: 'No tienes nada publicado.',
  apartado: 'No tienes nada apartado.',
  descartado: 'No has descartado nada.',
};

/** Lo que tienes sin vender. */
export default function Inventario() {
  const { articulos, sonDeEjemplo, cargando, error, recargar } = useArticulos();
  const [elegido, setEstado] = useState<Estado | null>(null);
  const valores = useValores();
  const ajustes = useAjustes();
  const theme = useTheme();

  const cuantos = (e: Estado) => articulos.filter((a) => estadoDe(a) === e).length;
  // Se abre en la primera sección que tiene algo.
  const estado = elegido ?? ESTADOS.find(cuantos) ?? 'inventario';

  const acciones = (
    <View style={styles.acciones}>
      <BotonRedondo etiqueta="Buscar" Icono={Search} onPress={() => router.push('/buscar')} />
      <BotonRedondo etiqueta="Registrar una compra a mano" Icono={Plus} onPress={() => router.push('/registrar')} />
      <BotonRedondo etiqueta="Ajustes" Icono={Settings} onPress={() => router.push('/ajustes')} />
    </View>
  );

  if (!articulos.length) {
    return (
      <Pantalla titulo="Inventario" accion={acciones}>
        {cargando ? (
          <ActivityIndicator color={theme.primario} style={{ marginTop: Spacing.xxxl }} />
        ) : error ? (
          <View style={styles.vacia}>
            <PantallaVacia Icono={Package} titulo="No se pudo cargar tu inventario" texto={error} />
            <Boton texto="Reintentar" onPress={recargar} />
          </View>
        ) : (
          <View style={styles.vacia}>
            <PorAtender />
            <PantallaVacia Icono={Package} titulo="Todavía no tienes artículos" texto="Toca «Escanear», apunta a algo y mira cuánto vale. Si lo compras, aquí se queda." />
          </View>
        )}
      </Pantalla>
    );
  }

  return (
    <Pantalla titulo="Inventario" accion={acciones}>
      {sonDeEjemplo ? <AvisoEjemplo /> : null}
      <FlatList
        data={articulos.filter((a) => estadoDe(a) === estado)}
        keyExtractor={(a) => String(a.id)}
        numColumns={2}
        columnWrapperStyle={styles.fila}
        contentContainerStyle={styles.lista}
        refreshControl={sonDeEjemplo ? undefined : <RefreshControl refreshing={cargando} onRefresh={recargar} tintColor={theme.primario} />}
        ListHeaderComponent={
          <View style={styles.encabezado}>
            <Resumen articulos={articulos} valorDeUno={(a) => valorDe(a, valores.get(a.id), ajustes)} />
            <PorAtender />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tira} contentContainerStyle={styles.pildoras}>
              {ESTADOS.map((e) => (
                <Pildora key={e} texto={NOMBRE_ESTADO[e]} cuenta={cuantos(e)} activa={estado === e} onPress={() => setEstado(e)} />
              ))}
            </ScrollView>
          </View>
        }
        renderItem={({ item }) => <TarjetaArticulo articulo={item} valor={valorDe(item, valores.get(item.id), ajustes)} />}
        ListEmptyComponent={
          <ThemedText themeColor="textoSecundario" style={styles.nada}>
            {VACIO[estado]}
          </ThemedText>
        }
      />
    </Pantalla>
  );
}

function Resumen({ articulos, valorDeUno }: { articulos: Articulo[]; valorDeUno: (a: Articulo) => ValorHoy | null }) {
  const tengo = articulos.filter(sinVender);
  const invertido = tengo.reduce((s, a) => s + (costoDe(a) ?? 0), 0);
  const conPrecio = tengo.map(valorDeUno).filter((v) => v !== null);
  return (
    <Tarjeta style={styles.resumen}>
      <Dato titulo="Invertido" valor={pesos(invertido)} detalle={`en ${tengo.length} ${tengo.length === 1 ? 'artículo' : 'artículos'}`} />
      <Dato
        titulo="Valen hoy"
        valor={conPrecio.length ? pesos(conPrecio.reduce((s, v) => s + v.precio, 0)) : 'Sin datos'}
        dinero={conPrecio.length > 0}
        detalle={!conPrecio.length ? 'aún sin precio' : conPrecio.length < tengo.length ? `${conPrecio.length} con precio` : 'publicado, eBay o Google'}
      />
    </Tarjeta>
  );
}

function Dato({ titulo, valor, detalle, dinero = false }: { titulo: string; valor: string; detalle: string; dinero?: boolean }) {
  return (
    <View style={{ flex: 1 }}>
      <ThemedText type="chico" themeColor="textoSecundario">
        {titulo}
      </ThemedText>
      <ThemedText type="subtitulo" themeColor={dinero ? 'dinero' : 'texto'}>
        {valor}
      </ThemedText>
      <ThemedText type="chico" themeColor="textoSecundario">
        {detalle}
      </ThemedText>
    </View>
  );
}

/** El precio que manda en la tarjeta y qué es: en cuánto está publicado o lo que te costó. */
function precioDe(a: Articulo, valor: ValorHoy | null): [precio: string, queEs: string] {
  const costo = costoDe(a);
  const teCosto = costo == null ? null : pesos(costo);
  if (a.precioPublicado) return [pesos(a.precioPublicado), teCosto ? `te costó ${teCosto}` : 'publicado'];
  return [teCosto ?? 'Sin costo', valor ? `vale ${pesos(valor.precio)}` : 'te costó'];
}

function TarjetaArticulo({ articulo: a, valor }: { articulo: Articulo; valor: ValorHoy | null }) {
  const [precio, queEs] = precioDe(a, valor);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${a.nombre}, ${codigoDe(a.id)}, ${precio}, ${queEs}`}
      onPress={() => router.push({ pathname: '/articulo/[id]', params: { id: String(a.id) } })}
      style={({ pressed }) => [styles.tarjeta, { opacity: pressed ? 0.75 : 1 }]}>
      <Miniatura categoria={a.categoria} portadaId={a.portadaId} fotoLocal={a.fotoLocal} />
      <View>
        <ThemedText type="cuerpoFuerte" numberOfLines={2}>
          {a.nombre}
        </ThemedText>
        <ThemedText type="chico" themeColor="textoSecundario" numberOfLines={1}>
          {codigoDe(a.id)}
        </ThemedText>
        <ThemedText type="precio" style={{ marginTop: Spacing.xs }}>
          {precio}
        </ThemedText>
        <ThemedText type="chico" themeColor={valor && !a.precioPublicado ? 'dinero' : 'textoSecundario'}>
          {queEs}
        </ThemedText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  acciones: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  encabezado: {
    gap: Spacing.md,
  },
  resumen: {
    flexDirection: 'row',
    gap: Spacing.lg,
  },
  // Se sale del margen de la lista para que las pastillas lleguen a la orilla.
  tira: {
    marginHorizontal: -Spacing.lg,
  },
  pildoras: {
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
  },
  lista: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xxl,
    gap: Spacing.lg,
  },
  // Media fila cada una, con la mitad del espacio de cada lado: así la última, si queda sola, mide lo mismo.
  fila: {
    marginHorizontal: -Spacing.sm,
  },
  tarjeta: {
    width: '50%',
    paddingHorizontal: Spacing.sm,
    gap: Spacing.sm,
  },
  vacia: {
    paddingHorizontal: Spacing.lg,
    gap: Spacing.lg,
  },
  nada: {
    textAlign: 'center',
    paddingTop: Spacing.xxl,
  },
});
