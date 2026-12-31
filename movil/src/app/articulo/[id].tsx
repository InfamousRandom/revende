import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ArchiveX,
  BadgeCheck,
  Check,
  ChevronLeft,
  ClipboardCheck,
  Clock,
  Copy,
  EllipsisVertical,
  Pencil,
  RotateCcw,
  Trash2,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ElegirEstado } from '@/components/estado-articulo';
import { MensajeError } from '@/components/formulario';
import { FotosArticulo, useFotos } from '@/components/fotos-articulo';
import { HistorialCambios } from '@/components/historial-cambios';
import { Hoja, OpcionMenu } from '@/components/hoja';
import { HojaAnuncio, HojaPublicar, HojaVender } from '@/components/hojas-articulo';
import { regresar } from '@/components/pantalla';
import { PasosEstado, type Paso } from '@/components/pasos-estado';
import { PrecioArticulo } from '@/components/precio-articulo';
import { ThemedText } from '@/components/themed-text';
import { AvisoEjemplo, Boton, BotonRedondo, EtiquetaEstado, Tarjeta } from '@/components/ui';
import { IconSize, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import { SIN_ESTADO, comoEsta, estadoParaGuardar, precioParaPublicar, useAjustes } from '@/datos/ajustes';
import { hoy, useArticulo, useArticulos, useGuardar } from '@/datos/articulos';
import { fechaCorta, fechaYHora, haceCuanto, pesos, pesosConSigno } from '@/datos/formato';
import { diasSinVender, diasTipicosDeVenta, umbralEstancado, useValores } from '@/datos/inventario';
import {
  NOMBRE_CANAL,
  NOMBRE_CONDICION,
  NOMBRE_VERIFICADO,
  codigoDe,
  costoDe,
  diasEnVender,
  estadoDe,
  gananciaDe,
  gastosDe,
  loQueTrae,
  nombreCategoria,
  sinVender,
  type Articulo,
} from '@/datos/tipos';
import { useTheme } from '@/hooks/use-theme';

type HojaAbierta = null | 'publicar' | 'sinPublicar' | 'vender' | 'anuncio' | 'estado' | 'menu' | 'borrar';

export default function Ficha() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const articulo = useArticulo(Number(id));
  const { cargando } = useArticulos();
  const theme = useTheme();
  if (articulo) return <FichaArticulo key={articulo.id} articulo={articulo} />;
  return (
    <SafeAreaView style={[styles.contenedor, { backgroundColor: theme.fondo }]}>
      <View style={styles.barraSuperior}>
        <BotonRedondo etiqueta="Regresar" Icono={ChevronLeft} onPress={regresar} />
      </View>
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
  const { ocupado, error, setError, guardar } = useGuardar(articulo.id, () => setHoja(null));
  const [estadoNuevo, setEstadoNuevo] = useState(SIN_ESTADO);

  const abrir = (h: HojaAbierta) => {
    setError(null);
    setHoja(h);
  };
  const cerrar = () => abrir(null);

  const estado = estadoDe(articulo);
  const loTengo = sinVender(articulo);
  const regla = valor?.medio ? precioParaPublicar(valor.medio.precio, comoEsta(articulo), ajustes) : null;
  const ganancia = gananciaDe(articulo);
  const dias = diasSinVender(articulo);
  const estancado = dias != null && dias > umbralEstancado(articulos);
  const tipico = diasTipicosDeVenta(articulos);
  // Lo que se cambia aquí queda igual en el servidor en ese momento, sin esperar a la siguiente sincronización.
  const alDia = sincronizado && articulo.actualizadoEn > sincronizado ? articulo.actualizadoEn : sincronizado;

  const pasarA = (paso: Paso) => {
    if (paso === 'vendido') abrir('vender');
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

  return (
    <SafeAreaView edges={['top']} style={[styles.contenedor, { backgroundColor: theme.fondo }]}>
      <View style={styles.barraSuperior}>
        <BotonRedondo etiqueta="Regresar" Icono={ChevronLeft} onPress={regresar} />
        <BotonRedondo etiqueta="Más opciones" Icono={EllipsisVertical} onPress={() => abrir('menu')} />
      </View>

      <ScrollView contentContainerStyle={styles.contenido}>
        {sonDeEjemplo ? <AvisoEjemplo /> : null}
        <FotosArticulo articulo={articulo} fotos={fotos} onFotos={setFotos} />

        <View style={[styles.margen, { gap: Spacing.xs }]}>
          <View style={styles.renglon}>
            <CodigoArticulo id={articulo.id} />
            {loTengo ? null : (
              <View>
                <EtiquetaEstado estado={estado} />
              </View>
            )}
          </View>
          <ThemedText type="titulo" accessibilityRole="header">
            {articulo.nombre}
          </ThemedText>
          <ThemedText themeColor="textoSecundario">
            {[articulo.marca, nombreCategoria(articulo.categoria), articulo.condicion && NOMBRE_CONDICION[articulo.condicion], loQueTrae(articulo)]
              .filter(Boolean)
              .join(' · ')}
          </ThemedText>
          <View style={styles.renglon}>
            <BadgeCheck size={14} color={theme.textoTenue} />
            <ThemedText type="chico" themeColor="textoTenue">
              Modelo verificado: {NOMBRE_VERIFICADO[articulo.verificadoPor].toLowerCase()}
            </ThemedText>
          </View>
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

        {estancado ? (
          <Tarjeta style={[styles.margen, styles.aviso, { borderColor: theme.destacado }]}>
            <Clock size={IconSize.sm} color={theme.texto} />
            <ThemedText style={{ flex: 1 }}>
              Lleva {dias} días sin venderse{tipico != null ? `; normalmente vendes en ~${tipico}` : ''}. Considera bajarle el precio o publicarlo en otro lado.
            </ThemedText>
          </Tarjeta>
        ) : null}

        {estado === 'vendido' ? (
          <Tarjeta style={[styles.margen, { gap: 2 }]}>
            <ThemedText themeColor="textoSecundario">Ganancia</ThemedText>
            <ThemedText type="titulo" style={{ color: ganancia == null ? theme.textoTenue : ganancia >= 0 ? theme.dinero : theme.peligro }}>
              {ganancia == null ? 'Sin datos' : pesosConSigno(ganancia)}
            </ThemedText>
            <ThemedText type="chico" themeColor="textoSecundario">
              {ganancia == null ? 'Falta en cuánto lo compraste: agrégalo en «Corregir datos».' : `${enCuantosDias(diasEnVender(articulo))}Ya está en Mis ventas.`}
            </ThemedText>
          </Tarjeta>
        ) : null}

        {loTengo ? (
          <View style={styles.margen}>
            <PrecioArticulo articulo={articulo} valor={valor} regla={regla} onPublicar={estado === 'inventario' ? () => abrir('publicar') : undefined} />
          </View>
        ) : null}

        <Tarjeta style={[styles.margen, { gap: Spacing.lg }]}>
          {articulo.precioCompra != null ? (
            <Fila titulo="Compra" valor={pesos(articulo.precioCompra)} detalle={[articulo.fechaCompra && fechaCorta(articulo.fechaCompra), articulo.lugarCompra]} />
          ) : null}
          {gastosDe(articulo) ? (
            <Fila
              titulo="Gastos"
              valor={pesos(gastosDe(articulo))}
              detalle={[articulo.envio ? `Envío ${pesos(articulo.envio)}` : null, articulo.otrosGastos ? `Otros ${pesos(articulo.otrosGastos)}` : null]}
            />
          ) : null}
          {gastosDe(articulo) && costoDe(articulo) != null ? <Fila titulo="Te costó" valor={pesos(costoDe(articulo) ?? 0)} detalle={['Compra más gastos']} /> : null}
          {articulo.fechaPublicado || articulo.precioPublicado ? (
            <Fila
              titulo="Publicado"
              valor={articulo.precioPublicado ? pesos(articulo.precioPublicado) : 'Sin precio'}
              detalle={[articulo.fechaPublicado && fechaCorta(articulo.fechaPublicado)]}
              onCambiar={loTengo ? () => abrir('publicar') : undefined}
            />
          ) : null}
          {articulo.fechaApartado && loTengo ? <Fila titulo="Apartado" detalle={[fechaCorta(articulo.fechaApartado)]} /> : null}
          {articulo.precioVenta != null && articulo.fechaVenta ? (
            <Fila titulo="Venta" valor={pesos(articulo.precioVenta)} detalle={[fechaCorta(articulo.fechaVenta), articulo.canal && NOMBRE_CANAL[articulo.canal]]} />
          ) : null}
          {articulo.fechaDescartado ? <Fila titulo="Descartado" detalle={[fechaCorta(articulo.fechaDescartado)]} /> : null}
        </Tarjeta>

        {articulo.notas ? (
          <Tarjeta style={styles.margen}>
            <ThemedText type="chico" themeColor="textoTenue">
              Notas
            </ThemedText>
            <ThemedText>{articulo.notas}</ThemedText>
          </Tarjeta>
        ) : null}

        <View style={styles.margen}>
          <HistorialCambios articulo={articulo} sonDeEjemplo={sonDeEjemplo} />
        </View>
        {alDia ? (
          <ThemedText type="chico" themeColor="textoTenue" style={[styles.margen, { textAlign: 'center' }]}>
            Sincronizado {haceCuanto(alDia)} · {fechaYHora(alDia)}
          </ThemedText>
        ) : null}
      </ScrollView>

      {loTengo ? (
        <SafeAreaView edges={['bottom']} style={[styles.acciones, { borderTopColor: theme.borde, backgroundColor: theme.fondo }]}>
          <View style={{ flex: 1 }}>
            <Boton texto="Crear anuncio" variante={estado === 'inventario' ? 'primario' : 'secundario'} onPress={() => abrir('anuncio')} />
          </View>
          <View style={{ flex: 1 }}>
            <Boton texto="Lo vendí" variante={estado === 'inventario' ? 'secundario' : 'primario'} onPress={() => abrir('vender')} />
          </View>
        </SafeAreaView>
      ) : null}

      {hoja === 'publicar' ? <HojaPublicar articulo={articulo} regla={regla} onCerrar={cerrar} /> : null}
      {hoja === 'vender' ? <HojaVender articulo={articulo} onCerrar={cerrar} /> : null}
      {hoja === 'anuncio' ? <HojaAnuncio articulo={articulo} regla={regla} portada={fotos[0]} onCerrar={cerrar} /> : null}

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

      <Hoja visible={hoja === 'estado'} titulo="Cómo está y qué trae" onCerrar={cerrar}>
        <ElegirEstado titulo="¿Cómo está?" valor={estadoNuevo} onCambio={setEstadoNuevo} />
        <MensajeError error={error} />
        <Boton texto={ocupado ? 'Guardando…' : 'Guardar'} ocupado={ocupado} onPress={() => guardar(estadoParaGuardar(articulo, estadoNuevo))} />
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
        <OpcionMenu
          texto="Cambiar cómo está y qué trae"
          Icono={ClipboardCheck}
          onPress={() => {
            setEstadoNuevo(comoEsta(articulo));
            abrir('estado');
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

const enCuantosDias = (dias: number | null) =>
  dias == null ? '' : dias === 0 ? 'Se vendió el mismo día. ' : `Se vendió en ${dias} ${dias === 1 ? 'día' : 'días'}. `;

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

function Fila({ titulo, valor, detalle, onCambiar }: { titulo: string; valor?: string; detalle: (string | null)[]; onCambiar?: () => void }) {
  const theme = useTheme();
  const contenido = (
    <>
      <View style={{ flex: 1, gap: 2 }}>
        <ThemedText type="cuerpoFuerte">{titulo}</ThemedText>
        <ThemedText type="chico" themeColor="textoTenue">
          {detalle.filter(Boolean).join(' · ')}
        </ThemedText>
      </View>
      {valor ? <ThemedText type="precio">{valor}</ThemedText> : null}
      {onCambiar ? <Pencil size={IconSize.sm} color={theme.textoSecundario} /> : null}
    </>
  );
  if (!onCambiar) return <View style={styles.fila}>{contenido}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${titulo} ${valor ?? ''}. Toca para cambiarlo`}
      onPress={onCambiar}
      style={({ pressed }) => [styles.fila, styles.tocable, { opacity: pressed ? 0.6 : 1 }]}>
      {contenido}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    flex: 1,
  },
  barraSuperior: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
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
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  tocable: {
    minHeight: TocableMinimo,
  },
  aviso: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
  },
  acciones: {
    flexDirection: 'row',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
