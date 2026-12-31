import { router } from 'expo-router';
import { Clock, Package, Plus, Settings, TriangleAlert } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { AvisoCopia } from '@/components/aviso-copia';
import { Filtro } from '@/components/filtro';
import { Pantalla } from '@/components/pantalla';
import { PantallaVacia } from '@/components/pantalla-vacia';
import { ThemedText } from '@/components/themed-text';
import { AvisoEjemplo, Boton, BotonRedondo, EtiquetaEstado, Miniatura, Pildora } from '@/components/ui';
import { IconSize, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import { useAjustes } from '@/datos/ajustes';
import * as api from '@/datos/api';
import { useArticulos } from '@/datos/articulos';
import { fechaCorta, pesos, pesosConSigno } from '@/datos/formato';
import { coincide, estancados, umbralEstancado, useValores, valorDe, type ValorHoy } from '@/datos/inventario';
import { NOMBRE_CONDICION, NOMBRE_ESTADO, codigoDe, costoDe, estadoDe, gananciaDe, loQueTrae, sinVender, type Articulo, type Estado } from '@/datos/tipos';
import { useTheme } from '@/hooks/use-theme';

// Lo vendido pasa solo a «Mis ventas».
const ESTADOS: Estado[] = ['inventario', 'publicado', 'apartado', 'descartado'];

const abrirArticulo = (a: Articulo) => router.push({ pathname: '/articulo/[id]', params: { id: String(a.id) } });

export default function Inventario() {
  const { articulos, sonDeEjemplo, cargando, error, recargar } = useArticulos();
  const [estado, setEstado] = useState<Estado>('inventario');
  const [buscado, setBuscado] = useState('');
  const valores = useValores();
  const ajustes = useAjustes();
  const theme = useTheme();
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

  const buscando = Boolean(buscado.trim());
  const visibles = articulos.filter((a) => (buscando ? coincide(a, buscado) : estadoDe(a) === estado));

  const acciones = (
    <View style={styles.acciones}>
      <BotonRedondo etiqueta="Ajustes" Icono={Settings} onPress={() => router.push('/ajustes')} />
      <BotonRedondo etiqueta="Registrar una compra" Icono={Plus} onPress={() => router.push('/registrar')} />
    </View>
  );

  if (!articulos.length) {
    return (
      <Pantalla titulo="Inventario" accion={acciones}>
        {cargando ? (
          <ActivityIndicator color={theme.primario} style={{ marginTop: Spacing.xxxl }} />
        ) : error ? (
          <>
            <PantallaVacia Icono={Package} titulo="No se pudo cargar tu inventario" texto={error} />
            <View style={{ padding: Spacing.lg }}>
              <Boton texto="Reintentar" onPress={recargar} />
            </View>
          </>
        ) : (
          <>
            <View style={{ paddingHorizontal: Spacing.lg }}>{servidor ? <AvisoServidor estado={servidor} /> : null}</View>
            <PantallaVacia
              Icono={Package}
              titulo="Todavía no tienes artículos"
              texto="Toca el botón + para tomarle foto a algo, ver cuánto vale y guardarlo aquí."
            />
          </>
        )}
      </Pantalla>
    );
  }

  // Todo va dentro de la lista, para que lo de arriba no le quite espacio a los artículos. Es un elemento y no una función:
  // así el buscador no pierde el teclado con cada letra.
  const encabezado = (
    <View style={styles.encabezado}>
      {buscando ? null : (
        <>
          <Resumen articulos={articulos} valorDeUno={(a) => valorDe(a, valores.get(a.id), ajustes)} />
          {servidor ? <AvisoServidor estado={servidor} /> : null}
          <AvisoCopia />
          <Estancados articulos={articulos} />
        </>
      )}
      <Filtro etiqueta="Buscar por nombre o código" valor={buscado} onCambio={setBuscado} />
      {buscando ? (
        <ThemedText type="chico" themeColor="textoSecundario" aria-live="polite">
          {visibles.length === 1 ? '1 artículo' : `${visibles.length} artículos`}, contando los que ya vendiste
        </ThemedText>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tira} contentContainerStyle={styles.pildoras}>
          {ESTADOS.map((e) => (
            <Pildora key={e} texto={NOMBRE_ESTADO[e]} cuenta={articulos.filter((a) => estadoDe(a) === e).length} activa={estado === e} onPress={() => setEstado(e)} />
          ))}
        </ScrollView>
      )}
    </View>
  );

  return (
    <Pantalla titulo="Inventario" accion={acciones}>
      {sonDeEjemplo ? <AvisoEjemplo /> : null}
      <FlatList
        data={visibles}
        keyExtractor={(a) => String(a.id)}
        numColumns={2}
        columnWrapperStyle={styles.fila}
        contentContainerStyle={styles.lista}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={sonDeEjemplo ? undefined : <RefreshControl refreshing={cargando} onRefresh={recargar} tintColor={theme.primario} />}
        ListHeaderComponent={encabezado}
        renderItem={({ item }) => <TarjetaArticulo articulo={item} valor={valorDe(item, valores.get(item.id), ajustes)} conEstado={buscando} />}
        ListEmptyComponent={
          <ThemedText themeColor="textoSecundario" style={styles.vacio}>
            {buscando ? 'No tienes ningún artículo así. Prueba con menos palabras.' : VACIO[estado]}
          </ThemedText>
        }
      />
    </Pantalla>
  );
}

const VACIO: Partial<Record<Estado, string>> = {
  inventario: 'No tienes nada por publicar.',
  publicado: 'No tienes nada publicado.',
  apartado: 'No tienes nada apartado.',
  descartado: 'No has descartado nada.',
};

function Resumen({ articulos, valorDeUno }: { articulos: Articulo[]; valorDeUno: (a: Articulo) => ValorHoy | null }) {
  const tengo = articulos.filter(sinVender);
  const invertido = tengo.reduce((s, a) => s + (costoDe(a) ?? 0), 0);
  const conPrecio = tengo.map(valorDeUno).filter((v) => v !== null);
  const valen = conPrecio.reduce((s, v) => s + v.precio, 0);
  return (
    <View style={{ gap: 2 }}>
      <ThemedText themeColor="textoSecundario">Tienes invertido</ThemedText>
      <ThemedText type="titulo">{pesos(invertido)}</ThemedText>
      <ThemedText type="chico" themeColor="textoSecundario">
        en {tengo.length} {tengo.length === 1 ? 'artículo' : 'artículos'} sin vender
      </ThemedText>
      {conPrecio.length ? (
        <ThemedText type="chico" themeColor="textoSecundario">
          Valen hoy{' '}
          <ThemedText type="chico" themeColor="dinero">
            {pesos(valen)}
          </ThemedText>
          {conPrecio.length < tengo.length ? ` (${conPrecio.length} de ${tengo.length} con precio)` : ''}, según lo publicado, eBay o Google
        </ThemedText>
      ) : null}
    </View>
  );
}

function Estancados({ articulos }: { articulos: Articulo[] }) {
  const theme = useTheme();
  const parados = estancados(articulos);
  if (!parados.length) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Abre el que lleva más tiempo"
      onPress={() => abrirArticulo(parados[0].articulo)}
      style={({ pressed }) => [styles.estancados, { borderColor: theme.destacado, opacity: pressed ? 0.7 : 1 }]}>
      <Clock size={IconSize.sm} color={theme.texto} />
      <View style={{ flex: 1 }}>
        <ThemedText type="cuerpoFuerte">
          {parados.length === 1 ? '1 artículo lleva' : `${parados.length} artículos llevan`} más de {umbralEstancado(articulos)} días sin venderse
        </ThemedText>
        <ThemedText type="chico" themeColor="textoSecundario" numberOfLines={1}>
          {parados
            .slice(0, 3)
            .map((p) => `${p.articulo.nombre} (${p.dias} d)`)
            .join(' · ')}
        </ThemedText>
      </View>
    </Pressable>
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
      style={({ pressed }) => ({ gap: Spacing.xs, opacity: pressed ? 0.6 : 1 })}>
      {cuota ? (
        <ThemedText type="chico" themeColor={pocas ? 'peligro' : 'textoTenue'}>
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

/** El precio que manda en la tarjeta y qué es: en cuánto lo vendiste, en cuánto está publicado o lo que te costó. */
function precioDe(a: Articulo, valor: ValorHoy | null): [precio: string, queEs: string] {
  const costo = costoDe(a);
  const teCosto = costo == null ? null : pesos(costo);
  if (a.precioVenta != null) {
    const ganancia = gananciaDe(a);
    return [pesos(a.precioVenta), ganancia == null ? `Vendido el ${fechaCorta(a.fechaVenta ?? '')}` : `${pesosConSigno(ganancia)} de ganancia`];
  }
  if (a.precioPublicado) return [pesos(a.precioPublicado), teCosto ? `Publicado · te costó ${teCosto}` : 'Publicado'];
  return [teCosto ?? 'Sin costo', valor ? `Te costó · vale ${pesos(valor.precio)}` : 'Te costó'];
}

function TarjetaArticulo({ articulo, valor, conEstado }: { articulo: Articulo; valor: ValorHoy | null; conEstado: boolean }) {
  const estado = estadoDe(articulo);
  const [precio, queEs] = precioDe(articulo, valor);
  const ganancia = gananciaDe(articulo);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${articulo.nombre}, ${codigoDe(articulo.id)}, ${NOMBRE_ESTADO[estado]}, ${precio}, ${queEs}`}
      onPress={() => abrirArticulo(articulo)}
      style={({ pressed }) => [styles.tarjeta, { opacity: pressed ? 0.75 : 1 }]}>
      <Miniatura categoria={articulo.categoria} portadaId={articulo.portadaId} />
      <View style={{ gap: 2 }}>
        {conEstado ? <EtiquetaEstado estado={estado} /> : null}
        <ThemedText type="cuerpoFuerte" numberOfLines={2}>
          {articulo.nombre}
        </ThemedText>
        <ThemedText type="chico" themeColor="textoTenue" numberOfLines={2}>
          {[codigoDe(articulo.id), articulo.condicion && NOMBRE_CONDICION[articulo.condicion], loQueTrae(articulo)].filter(Boolean).join(' · ')}
        </ThemedText>
        <ThemedText type="precio">{precio}</ThemedText>
        <ThemedText type="chico" themeColor={ganancia == null ? 'textoSecundario' : ganancia >= 0 ? 'dinero' : 'peligro'}>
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
  falla: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  estancados: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: TocableMinimo,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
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
    gap: Spacing.xl,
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
  vacio: {
    textAlign: 'center',
    paddingTop: Spacing.xxl,
  },
});
