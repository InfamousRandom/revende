import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { ArchiveX, Check, Copy, EllipsisVertical, ExternalLink, Pencil, RotateCcw, Trash2 } from '@/components/iconos';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AvisosArticulo } from '@/components/avisos-articulo';
import { MensajeError } from '@/components/formulario';
import { FotosArticulo, useFotos } from '@/components/fotos-articulo';
import { HistorialCambios } from '@/components/historial-cambios';
import { Hoja, OpcionMenu } from '@/components/hoja';
import { HojaPublicar, HojaVender, type Propuesta } from '@/components/hojas-articulo';
import { BarraSuperior, regresar } from '@/components/pantalla';
import { PasosEstado, type Paso } from '@/components/pasos-estado';
import { Plegable } from '@/components/plegable';
import { PrecioArticulo } from '@/components/precio-articulo';
import { ThemedText } from '@/components/themed-text';
import { AvisoEjemplo, BarraDeAcciones, Boton, BotonRedondo, EtiquetaEstado, Tarjeta } from '@/components/ui';
import { Radius, Spacing, TocableMinimo, type ThemeColor } from '@/constants/theme';
import { comoEsta, precioParaPublicar, useAjustes } from '@/datos/ajustes';
import { hoy, useArticulo, useArticulos, useGuardar } from '@/datos/articulos';
import { useAvisos } from '@/datos/avisos';
import { useCola } from '@/datos/cola';
import { fechaCorta, haceCuanto, pesos, pesosConSigno } from '@/datos/formato';
import { diasTipicosDeVenta, useValores } from '@/datos/inventario';
import {
  NOMBRE_CANAL,
  NOMBRE_CONDICION,
  NOMBRE_VERIFICADO,
  codigoDe,
  costoDe,
  diasEnVender,
  estadoDe,
  gananciaDe,
  loQueTrae,
  nombreCategoria,
  sinCodigo,
  sinVender,
  type Articulo,
} from '@/datos/tipos';
import { useTheme } from '@/hooks/use-theme';

const SIN_SENAL = 'Quedó guardado en el celular. Al haber señal se manda solo y recibe su código para publicarlo.';

type HojaAbierta = null | 'publicar' | 'sinPublicar' | 'vender' | 'menu' | 'borrar';

export default function Ficha() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const articulo = useArticulo(Number(id));
  const { cargando } = useArticulos();
  const theme = useTheme();
  if (articulo) return <FichaArticulo key={id} articulo={articulo} />;
  return (
    <SafeAreaView style={[styles.contenedor, { backgroundColor: theme.fondo }]}>
      <BarraSuperior />
      {cargando ? <ActivityIndicator color={theme.primario} /> : <ThemedText style={styles.margen}>Este artículo ya no está en la app.</ThemedText>}
    </SafeAreaView>
  );
}

function FichaArticulo({ articulo }: { articulo: Articulo }) {
  const { articulos, sonDeEjemplo, sincronizado, borrar } = useArticulos();
  const valor = useValores().get(articulo.id);
  const ajustes = useAjustes();
  const theme = useTheme();
  const [fotos, setFotos] = useFotos(articulo);
  const [hoja, setHoja] = useState<HojaAbierta>(null);
  const [propuesta, setPropuesta] = useState<Propuesta | null>(null);
  // Primero se contesta lo que propone Muse; mientras, los botones de abajo estorban.
  const porContestar = useAvisos().some((a) => a.tipo === 'propuesta' && a.operacion_id === articulo.id);
  const porMandar = useCola().some((x) => x.id === articulo.id);
  const { ocupado, error, setError, guardar } = useGuardar(articulo.id, () => setHoja(null));

  const abrir = (h: HojaAbierta) => {
    setError(null);
    setHoja(h);
  };
  const cerrar = () => {
    abrir(null);
    setPropuesta(null);
  };

  const estado = estadoDe(articulo);
  const loTengo = sinVender(articulo);
  const regla = valor?.medio ? precioParaPublicar(valor.medio.precio, comoEsta(articulo), ajustes) : null;
  // Lo que se cambia aquí queda igual en el servidor en ese momento, sin esperar a la siguiente sincronización.
  const alDia = sincronizado && articulo.actualizadoEn > sincronizado ? articulo.actualizadoEn : sincronizado;

  const pasarA = (paso: Paso) => {
    if (paso === 'vendido') abrir('vender');
    else if (paso === 'publicado' && sinCodigo(articulo)) setError(SIN_SENAL);
    else if (paso === 'apartado') void guardar({ fecha_apartado: hoy() });
    else if (paso === 'publicado') {
      // Lo apartado que ya estaba publicado regresa a publicado con el mismo precio.
      if (articulo.fechaPublicado) void guardar({ fecha_apartado: null });
      else abrir('publicar');
    } else if (articulo.fechaPublicado) abrir('sinPublicar');
    else void guardar({ fecha_apartado: null });
  };

  const quitar = async () => {
    const r = await borrar(articulo.id);
    if (r.ok) regresar();
    else setError(r.error);
  };

  const datos = [articulo.marca, articulo.categoria && nombreCategoria(articulo.categoria), articulo.condicion && NOMBRE_CONDICION[articulo.condicion], loQueTrae(articulo)];

  return (
    <SafeAreaView edges={['top']} style={[styles.contenedor, { backgroundColor: theme.fondo }]}>
      <BarraSuperior>
        <BotonRedondo etiqueta="Más opciones" Icono={EllipsisVertical} onPress={() => abrir('menu')} />
      </BarraSuperior>

      <ScrollView contentContainerStyle={styles.contenido}>
        {sonDeEjemplo ? <AvisoEjemplo /> : null}
        <FotosArticulo articulo={articulo} fotos={fotos} onFotos={setFotos} />

        <View style={[styles.margen, { gap: Spacing.xs }]}>
          <View style={styles.renglon}>
            {sinCodigo(articulo) ? null : <CodigoArticulo id={articulo.id} />}
            {articulo.enlaceAnuncio ? <VerAnuncio enlace={articulo.enlaceAnuncio} /> : null}
            {loTengo ? null : <EtiquetaEstado estado={estado} />}
          </View>
          <ThemedText type="subtitulo" accessibilityRole="header">
            {articulo.nombre}
          </ThemedText>
          <ThemedText type="chico" themeColor="textoSecundario">
            {datos.filter(Boolean).join(' · ')}
          </ThemedText>
        </View>

        {loTengo ? (
          <View style={styles.margen}>
            <PasosEstado actual={estado} ocupado={ocupado} onElegir={pasarA} />
          </View>
        ) : null}
        {error && !hoja ? (
          <View style={styles.margen}>
            <MensajeError error={error} />
          </View>
        ) : null}
        <AvisosArticulo
          articulo={articulo}
          tipico={diasTipicosDeVenta(articulos)}
          onVenta={(p) => {
            setPropuesta(p);
            abrir('vender');
          }}
        />

        <Cuentas articulo={articulo} propuesta={regla?.precio ?? null} onPrecio={loTengo && !sinCodigo(articulo) ? () => abrir('publicar') : undefined} />

        {loTengo ? (
          <View style={styles.margen}>
            <PrecioArticulo articulo={articulo} valor={valor} />
          </View>
        ) : null}

        {articulo.notas ? (
          <Tarjeta style={styles.margen}>
            <ThemedText type="chico" themeColor="textoSecundario">
              Notas
            </ThemedText>
            <ThemedText>{articulo.notas}</ThemedText>
          </Tarjeta>
        ) : null}

        {sinCodigo(articulo) ? null : (
          <View style={styles.margen}>
            <HistorialCambios articulo={articulo} sonDeEjemplo={sonDeEjemplo} />
          </View>
        )}
        {porMandar || alDia ? (
          <ThemedText type="chico" themeColor="textoSecundario" style={[styles.margen, { textAlign: 'center' }]}>
            {sinCodigo(articulo) ? SIN_SENAL : porMandar ? 'Guardado en el celular; se manda solo al haber señal' : `Sincronizado ${haceCuanto(alDia!)}`}
          </ThemedText>
        ) : null}
      </ScrollView>

      {!loTengo || porContestar ? null : sinCodigo(articulo) ? (
        <BarraDeAcciones>
          <Boton texto="Lo vendí" onPress={() => abrir('vender')} />
        </BarraDeAcciones>
      ) : estado === 'inventario' ? (
        <BarraDeAcciones>
          <Boton texto="Publicar" onPress={() => abrir('publicar')} />
        </BarraDeAcciones>
      ) : (
        <BarraDeAcciones>
          <Boton texto="Anuncio" variante="secundario" onPress={() => abrir('publicar')} />
          <Boton texto="Lo vendí" onPress={() => abrir('vender')} />
        </BarraDeAcciones>
      )}

      {hoja === 'publicar' ? <HojaPublicar articulo={articulo} regla={regla} fotos={fotos} onCerrar={cerrar} /> : null}
      {hoja === 'vender' ? <HojaVender articulo={articulo} propuesta={propuesta} onCerrar={cerrar} /> : null}

      <Hoja visible={hoja === 'sinPublicar'} titulo="¿Quitarlo de publicado?" onCerrar={cerrar}>
        <ThemedText themeColor="textoSecundario">
          Vuelve a «Por publicar» y se borra su precio publicado{articulo.precioPublicado ? `, ${pesos(articulo.precioPublicado)}` : ''}. Si el anuncio sigue en Marketplace,
          quítalo también allá.
        </ThemedText>
        <MensajeError error={error} />
        <Boton
          texto={ocupado ? 'Guardando…' : 'Quitar de publicado'}
          ocupado={ocupado}
          onPress={() => guardar({ precio_publicado: null, fecha_publicado: null, fecha_apartado: null })}
        />
        <Boton texto="Cancelar" variante="secundario" onPress={cerrar} />
      </Hoja>

      <Hoja visible={hoja === 'menu'} titulo="Opciones" onCerrar={cerrar}>
        <OpcionMenu
          texto="Corregir datos"
          Icono={Pencil}
          onPress={() => {
            cerrar();
            router.push({ pathname: '/corregir/[id]', params: { id: String(articulo.id) } });
          }}
        />
        {estado === 'vendido' ? (
          <OpcionMenu texto="Quitar la venta" Icono={RotateCcw} onPress={() => guardar({ precio_venta: null, fecha_venta: null, canal: null })} />
        ) : null}
        {estado === 'descartado' ? <OpcionMenu texto="Regresar al inventario" Icono={RotateCcw} onPress={() => guardar({ fecha_descartado: null })} /> : null}
        {loTengo ? <OpcionMenu texto="Descartar (perdido o no se vende)" Icono={ArchiveX} onPress={() => guardar({ fecha_descartado: hoy() })} /> : null}
        <OpcionMenu texto="Borrar" Icono={Trash2} peligro onPress={() => abrir('borrar')} />
        <MensajeError error={error} />
      </Hoja>

      <Hoja visible={hoja === 'borrar'} titulo="¿Borrar este artículo?" onCerrar={cerrar}>
        <ThemedText themeColor="textoSecundario">
          Se borra con sus fotos y su historial, y no se puede deshacer. {loTengo ? 'Si solo ya no lo tienes, mejor usa «Descartar».' : ''}
        </ThemedText>
        <MensajeError error={error} />
        <OpcionMenu texto="Sí, borrar" Icono={Trash2} peligro onPress={quitar} />
        <Boton texto="Cancelar" variante="secundario" onPress={cerrar} />
      </Hoja>
    </SafeAreaView>
  );
}

/** Lo que costó, en cuánto está o se vendió, y lo que queda. Al abrirlo, de dónde sale cada número. */
function Cuentas({ articulo: a, propuesta, onPrecio }: { articulo: Articulo; /** Con la regla de Pablo. */ propuesta: number | null; onPrecio?: () => void }) {
  const costo = costoDe(a);
  const vendido = a.fechaVenta !== null;
  const precio = vendido ? a.precioVenta : (a.precioPublicado ?? a.precioAprobado ?? propuesta);
  const queda = vendido ? gananciaDe(a) : precio != null && costo != null ? precio - costo : null;
  const dias = diasEnVender(a);
  const pagos = [
    a.precioCompra != null ? ['Compra', pesos(a.precioCompra), [a.fechaCompra && fechaCorta(a.fechaCompra), a.lugarCompra]] : null,
    a.envio ? ['Envío', pesos(a.envio), []] : null,
    a.otrosGastos ? ['Otros gastos', pesos(a.otrosGastos), []] : null,
    a.fechaPublicado ? ['Publicado', a.precioPublicado ? pesos(a.precioPublicado) : '', [fechaCorta(a.fechaPublicado)]] : null,
    a.fechaApartado && !vendido ? ['Apartado', '', [fechaCorta(a.fechaApartado)]] : null,
    a.fechaVenta ? ['Venta', a.precioVenta != null ? pesos(a.precioVenta) : '', [fechaCorta(a.fechaVenta), a.canal && NOMBRE_CANAL[a.canal], dias != null ? (dias ? `en ${dias} ${dias === 1 ? 'día' : 'días'}` : 'el mismo día') : null]] : null,
    a.fechaDescartado ? ['Descartado', '', [fechaCorta(a.fechaDescartado)]] : null,
  ].filter((x) => x !== null) as [string, string, (string | null)[]][];

  return (
    <Tarjeta style={[styles.margen, { gap: Spacing.sm, paddingBottom: Spacing.xs }]}>
      <View style={styles.cuentas}>
        <Dato titulo="Te costó" valor={costo != null ? pesos(costo) : 'Sin datos'} />
        <Dato
          titulo={vendido ? 'Lo vendiste en' : a.precioPublicado ? 'Publicado en' : a.precioAprobado || precio == null ? 'Tu precio' : 'Con tu regla'}
          valor={precio != null ? pesos(precio) : onPrecio ? 'Ponlo' : 'Sin datos'}
          color={precio != null || !onPrecio ? 'texto' : 'enlace'}
          onPress={onPrecio}
        />
        <Dato
          titulo={queda != null && queda < 0 ? (vendido ? 'Perdiste' : 'Perderías') : vendido ? 'Ganaste' : 'Ganarías'}
          valor={queda != null ? (vendido ? pesosConSigno(queda) : pesos(Math.abs(queda))) : 'Sin datos'}
          color={queda == null ? 'textoTenue' : queda >= 0 ? 'dinero' : 'peligro'}
        />
      </View>
      <Plegable titulo="Detalle" detalle={`Modelo verificado: ${NOMBRE_VERIFICADO[a.verificadoPor].toLowerCase()}`}>
        {pagos.map(([titulo, valor, detalle]) => (
          <View key={titulo} style={styles.pago}>
            <View style={{ flex: 1 }}>
              <ThemedText>{titulo}</ThemedText>
              {detalle.some(Boolean) ? (
                <ThemedText type="chico" themeColor="textoSecundario">
                  {detalle.filter(Boolean).join(' · ')}
                </ThemedText>
              ) : null}
            </View>
            <ThemedText type="cuerpoFuerte">{valor}</ThemedText>
          </View>
        ))}
        {costo == null ? (
          <ThemedText type="chico" themeColor="textoSecundario">
            Falta en cuánto lo compraste: agrégalo en «Corregir datos».
          </ThemedText>
        ) : null}
      </Plegable>
    </Tarjeta>
  );
}

function Dato({ titulo, valor, color = 'texto', onPress }: { titulo: string; valor: string; color?: ThemeColor; onPress?: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`${titulo} ${valor}${onPress ? '. Toca para cambiarlo' : ''}`}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.dato, { opacity: pressed ? 0.6 : 1 }]}>
      <ThemedText type="chico" themeColor="textoSecundario" numberOfLines={1}>
        {titulo}
      </ThemedText>
      <View style={styles.renglon}>
        <ThemedText type="precio" themeColor={color} numberOfLines={1}>
          {valor}
        </ThemedText>
        {onPress ? <Pencil size={14} color={theme.enlace} /> : null}
      </View>
    </Pressable>
  );
}

/** El código que relaciona anuncio, venta e inventario. Al tocarlo se copia. */
function CodigoArticulo({ id }: { id: number }) {
  const theme = useTheme();
  const [copiado, setCopiado] = useState(false);
  useEffect(() => {
    if (!copiado) return;
    const t = setTimeout(() => setCopiado(false), 2000);
    return () => clearTimeout(t);
  }, [copiado]);
  const Icono = copiado ? Check : Copy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Copiar el código ${codigoDe(id)}`}
      hitSlop={8}
      onPress={async () => {
        await Clipboard.setStringAsync(codigoDe(id));
        setCopiado(true);
      }}
      style={({ pressed }) => [styles.codigo, { backgroundColor: theme.superficie, opacity: pressed ? 0.6 : 1 }]}>
      <ThemedText type="cuerpoFuerte">{codigoDe(id)}</ThemedText>
      <Icono size={14} color={copiado ? theme.dinero : theme.textoSecundario} />
      {copiado ? (
        <ThemedText type="chico" themeColor="dinero" aria-live="polite">
          Copiado
        </ThemedText>
      ) : null}
    </Pressable>
  );
}

function VerAnuncio({ enlace }: { enlace: string }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      hitSlop={8}
      onPress={() => void Linking.openURL(enlace)}
      style={({ pressed }) => [styles.codigo, { backgroundColor: theme.superficie, opacity: pressed ? 0.6 : 1 }]}>
      <ThemedText type="cuerpoFuerte">Ver anuncio</ThemedText>
      <ExternalLink size={14} color={theme.textoSecundario} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    flex: 1,
  },
  contenido: {
    gap: Spacing.lg,
    paddingBottom: Spacing.xxl,
  },
  margen: {
    marginHorizontal: Spacing.lg,
  },
  renglon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  codigo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 32,
    borderRadius: Radius.pildora,
    paddingHorizontal: Spacing.md,
  },
  cuentas: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  dato: {
    flex: 1,
    minHeight: TocableMinimo,
    justifyContent: 'center',
  },
  pago: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
});
