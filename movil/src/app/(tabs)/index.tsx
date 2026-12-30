import { router } from 'expo-router';
import { Clock, Package, Plus, Settings, TriangleAlert } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { Pantalla } from '@/components/pantalla';
import { PantallaVacia } from '@/components/pantalla-vacia';
import { ThemedText } from '@/components/themed-text';
import { AvisoEjemplo, Boton, EtiquetaEstado, Miniatura, Pildora } from '@/components/ui';
import { IconSize, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import * as api from '@/datos/api';
import { useArticulos } from '@/datos/articulos';
import { estancados, umbralEstancado, useValorInventario } from '@/datos/inventario';
import { fechaCorta, pesos, pesosConSigno } from '@/datos/formato';
import { NOMBRE_CONDICION, NOMBRE_ESTADO, estadoDe, gananciaDe, loQueTrae, type Articulo, type Estado } from '@/datos/tipos';
import { useTheme } from '@/hooks/use-theme';

const ESTADOS: Estado[] = ['inventario', 'publicado', 'vendido', 'descartado'];

export default function Inventario() {
  const { articulos, sonDeEjemplo, cargando, error, recargar } = useArticulos();
  const [estado, setEstado] = useState<Estado>('inventario');
  const theme = useTheme();

  const porEstado = useMemo(() => {
    const grupos: Record<Estado, Articulo[]> = { inventario: [], publicado: [], vendido: [], descartado: [] };
    for (const a of articulos) grupos[estadoDe(a)].push(a);
    return grupos;
  }, [articulos]);

  const sinVender = [...porEstado.inventario, ...porEstado.publicado];
  const invertido = sinVender.reduce((s, a) => s + (a.precioCompra ?? 0), 0);
  const valores = useValorInventario();
  const [servidor, setServidor] = useState<api.EstadoApi | null>(null);
  // Cuántas búsquedas quedan y qué está fallando. Consultarlo no gasta búsquedas. Se actualiza al cambiar los artículos (después de buscar y registrar).
  useEffect(() => {
    if (sonDeEjemplo) return;
    let vigente = true;
    void api.leerEstado().then((r) => {
      if (vigente && r.ok) setServidor(r.datos);
    });
    return () => {
      vigente = false;
    };
  }, [sonDeEjemplo, articulos.length]);
  const conValor = sinVender.filter((a) => valores.has(a.id));
  const valorHoy = conValor.reduce((s, a) => s + (valores.get(a.id)?.precio ?? 0), 0);
  const parados = useMemo(() => estancados(articulos), [articulos]);
  const umbral = umbralEstancado(articulos);
  const visibles = porEstado[estado];

  const acciones = (
    <View style={styles.acciones}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Ajustes"
        onPress={() => router.push('/ajustes')}
        style={({ pressed }) => [styles.redondo, { backgroundColor: theme.superficie, opacity: pressed ? 0.6 : 1 }]}>
        <Settings size={IconSize.md} color={theme.texto} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Registrar una compra"
        onPress={() => router.push('/registrar')}
        style={({ pressed }) => [styles.redondo, { backgroundColor: theme.superficie, opacity: pressed ? 0.6 : 1 }]}>
        <Plus size={IconSize.md} color={theme.texto} />
      </Pressable>
    </View>
  );
  const avisoServidor = servidor ? <AvisoServidor estado={servidor} /> : null;

  if (cargando && !articulos.length) {
    return (
      <Pantalla titulo="Inventario" accion={acciones}>
        <ActivityIndicator color={theme.primario} style={{ marginTop: Spacing.xxxl }} />
      </Pantalla>
    );
  }

  if (error && !articulos.length) {
    return (
      <Pantalla titulo="Inventario" accion={acciones}>
        <PantallaVacia Icono={Package} titulo="No se pudo cargar tu inventario" texto={error} />
        <View style={styles.reintentar}>
          <Boton texto="Reintentar" onPress={recargar} />
        </View>
      </Pantalla>
    );
  }

  if (articulos.length === 0) {
    return (
      <Pantalla titulo="Inventario" accion={acciones}>
        {avisoServidor}
        <PantallaVacia
          Icono={Package}
          titulo="Todavía no tienes artículos"
          texto="Toca el botón + para tomarle foto a algo, ver cuánto vale y guardarlo aquí."
        />
      </Pantalla>
    );
  }

  return (
    <Pantalla titulo="Inventario" accion={acciones}>
      {sonDeEjemplo ? <AvisoEjemplo /> : null}

      <View style={styles.resumen}>
        <ThemedText themeColor="textoSecundario">Tienes invertido</ThemedText>
        <ThemedText type="subtitulo">{pesos(invertido)}</ThemedText>
        <ThemedText type="chico" themeColor="textoTenue">
          en {sinVender.length} {sinVender.length === 1 ? 'artículo' : 'artículos'} sin vender
        </ThemedText>
        {conValor.length ? (
          <ThemedText type="chico" themeColor="textoSecundario">
            Vale hoy <ThemedText type="chico" style={{ color: theme.dinero }}>{pesos(valorHoy)}</ThemedText>
            {conValor.length < sinVender.length ? ` (${conValor.length} de ${sinVender.length} con precio)` : ''} · precio
            publicado o usados en Google Shopping
          </ThemedText>
        ) : null}
      </View>

      {avisoServidor}

      {parados.length ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${parados.length} artículos llevan más de ${umbral} días sin venderse. Ver el primero`}
          onPress={() => router.push({ pathname: '/articulo/[id]', params: { id: String(parados[0].articulo.id) } })}
          style={({ pressed }) => [styles.estancados, { borderColor: theme.destacado, opacity: pressed ? 0.7 : 1 }]}>
          <Clock size={IconSize.sm} color={theme.texto} />
          <View style={{ flex: 1 }}>
            <ThemedText type="cuerpoFuerte">
              {parados.length === 1 ? '1 artículo lleva' : `${parados.length} artículos llevan`} más de {umbral} días sin venderse
            </ThemedText>
            <ThemedText type="chico" themeColor="textoSecundario" numberOfLines={1}>
              {parados
                .slice(0, 3)
                .map((p) => `${p.articulo.nombre} (${p.dias} d)`)
                .join(' · ')}
            </ThemedText>
          </View>
        </Pressable>
      ) : null}

      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pildoras}>
          {ESTADOS.map((e) => (
            <Pildora
              key={e}
              texto={NOMBRE_ESTADO[e]}
              cuenta={porEstado[e].length}
              activa={estado === e}
              onPress={() => setEstado(e)}
            />
          ))}
        </ScrollView>
      </View>

      <FlatList
        data={visibles}
        keyExtractor={(a) => String(a.id)}
        numColumns={2}
        columnWrapperStyle={styles.fila}
        contentContainerStyle={styles.lista}
        refreshControl={
          sonDeEjemplo ? undefined : <RefreshControl refreshing={cargando} onRefresh={recargar} tintColor={theme.primario} />
        }
        renderItem={({ item }) => <TarjetaArticulo articulo={item} />}
        ListEmptyComponent={
          <ThemedText themeColor="textoSecundario" style={styles.vacio}>
            No hay artículos en «{NOMBRE_ESTADO[estado]}».
          </ThemedText>
        }
      />
    </Pantalla>
  );
}

/** Las que siguen fallando y son recientes; una falla vieja solo se ve en la pantalla de estado. */
const RECIENTE = 24 * 60 * 60 * 1000;
const fallandoAhora = (e: api.EstadoApi) => e.fuentes.filter((f) => f.situacion === 'falla' && f.falla && Date.now() - Date.parse(f.falla) < RECIENTE);

/** Búsquedas que quedan y, si algo está fallando, qué. Lleva a la pantalla de estado. */
function AvisoServidor({ estado }: { estado: api.EstadoApi }) {
  const theme = useTheme();
  const b = estado.busquedas;
  const fallas = fallandoAhora(estado);
  if (!b && !fallas.length) return null;
  const pocas = Boolean(b && b.restantes <= 20);
  const cuota = !b
    ? null
    : b.restantes > 0
      ? `Te quedan ${b.restantes} de ${b.mensuales} búsquedas de precios este mes`
      : `Se acabaron las búsquedas de precios en Google${b.renovacion ? ` hasta el ${fechaCorta(b.renovacion.slice(0, 10))}` : ''}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Abre el estado de las fuentes"
      onPress={() => router.push('/estado')}
      style={({ pressed }) => [styles.servidor, { opacity: pressed ? 0.6 : 1 }]}>
      {cuota ? (
        <ThemedText type="chico" themeColor={pocas ? undefined : 'textoTenue'} style={pocas ? { color: theme.peligro } : undefined}>
          {cuota}
        </ThemedText>
      ) : null}
      {fallas.length ? (
        <View style={styles.falla}>
          <TriangleAlert size={IconSize.sm} color={theme.peligro} />
          <ThemedText type="chico" style={{ flex: 1 }}>
            {fallas.length === 1 ? 'Está fallando' : 'Están fallando'}: {fallas.map((f) => f.nombre).join(', ')}. Ver detalle
          </ThemedText>
        </View>
      ) : null}
    </Pressable>
  );
}

function TarjetaArticulo({ articulo }: { articulo: Articulo }) {
  const theme = useTheme();
  const estado = estadoDe(articulo);
  const ganancia = gananciaDe(articulo);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${articulo.nombre}, ${NOMBRE_ESTADO[estado]}`}
      onPress={() => router.push({ pathname: '/articulo/[id]', params: { id: String(articulo.id) } })}
      style={({ pressed }) => [styles.tarjeta, { opacity: pressed ? 0.75 : 1 }]}>
      <Miniatura categoria={articulo.categoria} portadaId={articulo.portadaId} />
      <View style={styles.textos}>
        <ThemedText type="cuerpoFuerte" numberOfLines={2}>
          {articulo.nombre}
        </ThemedText>
        {articulo.condicion ? (
          <ThemedText type="chico" themeColor="textoTenue" numberOfLines={2}>
            {[NOMBRE_CONDICION[articulo.condicion], loQueTrae(articulo)].filter(Boolean).join(' · ')}
          </ThemedText>
        ) : null}
        {estado === 'vendido' ? (
          <>
            <ThemedText type="precio">{pesos(articulo.precioVenta ?? 0)}</ThemedText>
            {ganancia != null ? (
              <ThemedText type="chico" style={{ color: ganancia >= 0 ? theme.dinero : theme.peligro }}>
                {pesosConSigno(ganancia)} de ganancia
              </ThemedText>
            ) : null}
          </>
        ) : (
          <>
            <ThemedText type="precio">{articulo.precioCompra != null ? pesos(articulo.precioCompra) : '—'}</ThemedText>
            <ThemedText type="chico" themeColor="textoTenue">
              {estado === 'publicado' && articulo.precioPublicado
                ? `Publicado en ${pesos(articulo.precioPublicado)}`
                : 'Precio de compra'}
            </ThemedText>
          </>
        )}
        {estado === 'publicado' ? <EtiquetaEstado estado={estado} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  acciones: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  redondo: {
    width: TocableMinimo,
    height: TocableMinimo,
    borderRadius: Radius.pildora,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reintentar: {
    padding: Spacing.lg,
  },
  resumen: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.md,
    gap: 2,
  },
  servidor: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.md,
    gap: Spacing.xs,
  },
  falla: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  estancados: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  pildoras: {
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.md,
  },
  lista: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xxl,
    gap: Spacing.xl,
  },
  fila: {
    gap: Spacing.lg,
  },
  tarjeta: {
    flex: 1,
    maxWidth: '50%',
    gap: Spacing.sm,
  },
  textos: {
    gap: 2,
  },
  vacio: {
    textAlign: 'center',
    paddingTop: Spacing.xxl,
  },
});
