/** Detalle de un objeto de la cámara en vivo: qué tan seguro es el modelo, corregirlo, su precio con fuentes y registrar. */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { BadgeCheck, HandCoins, ListChecks, PencilLine, RefreshCw, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { ElegirModelo } from '@/components/elegir-modelo';
import { OpcionMenu } from '@/components/hoja';
import { PrecioMedio } from '@/components/precio-medio';
import { ThemedText } from '@/components/themed-text';
import { Boton, Destacado, Tarjeta } from '@/components/ui';
import { IconSize, Radius, Spacing } from '@/constants/theme';
import { fechaCorta, pesos } from '@/datos/formato';
import { NOMBRE_VERIFICADO } from '@/datos/tipos';
import { cambiarObjeto, elegirModelo, quitarObjeto, reintentarPrecio, type Objeto } from '@/datos/toma';
import type { ultimaVenta } from '@/datos/ventas';
import { useTheme } from '@/hooks/use-theme';

export function DetalleObjeto({
  o,
  venta,
  onEtiqueta,
  onCerrar,
}: {
  o: Objeto;
  venta: ReturnType<typeof ultimaVenta>;
  /** Apuntar la cámara a su etiqueta o código. */
  onEtiqueta: () => void;
  onCerrar: () => void;
}) {
  const theme = useTheme();
  const { height } = useWindowDimensions();
  const [corrigiendo, setCorrigiendo] = useState(false);

  const registrar = () =>
    router.push({
      pathname: '/registrar',
      params: {
        nombre: o.nombre,
        marca: o.marca ?? '',
        foto: o.imagen ?? '',
        verificado: o.verificado ?? '',
        condicion: o.estado.condicion ?? '',
        cargador: o.estado.cargador ? '1' : '',
        caja: o.estado.caja ? '1' : '',
        vivo: String(o.id),
      },
    });
  const verTodos = () =>
    router.push({
      pathname: '/resultado',
      params: { ...(o.codigo ? { codigo: o.codigo } : { consulta: o.nombre }), foto: o.imagen ?? undefined, desde: 'vivo' },
    });

  return (
    <ScrollView style={{ maxHeight: height * 0.72 }} contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
      <View style={styles.encabezado}>
        {o.imagen ? <Image source={{ uri: o.imagen }} style={[styles.imagen, { backgroundColor: theme.superficieAlta }]} contentFit="cover" /> : null}
        <View style={{ flex: 1, gap: Spacing.xs }}>
          {o.verificado ? (
            <View style={styles.renglon}>
              <BadgeCheck size={IconSize.sm} color={theme.dinero} />
              <ThemedText type="chico" style={{ flex: 1 }}>
                Verificado. {NOMBRE_VERIFICADO[o.verificado]}
              </ThemedText>
            </View>
          ) : (
            <>
              <Destacado texto="APROXIMADO" />
              <ThemedText type="chico" themeColor="textoSecundario">
                Reconocido solo por cómo se ve.{o.ebay?.rango ? ' El precio es provisional.' : ''}
              </ThemedText>
            </>
          )}
          {o.nombreLargo ? (
            <ThemedText type="chico" themeColor="textoSecundario" numberOfLines={3}>
              {o.nombreLargo}
            </ThemedText>
          ) : null}
        </View>
      </View>

      {venta ? (
        <Tarjeta style={{ gap: 2 }}>
          <ThemedText type="chico" themeColor="textoSecundario">
            Tu última venta de este modelo
          </ThemedText>
          <ThemedText type="subtitulo" themeColor="dinero">
            Vendí {pesos(venta.precio)}
          </ThemedText>
          <ThemedText type="chico" themeColor="textoTenue">
            {fechaCorta(venta.fecha)}
            {venta.veces > 1 ? ` · ${venta.veces} ventas en total` : ''}
          </ThemedText>
        </Tarjeta>
      ) : null}

      {!o.verificado || corrigiendo ? (
        <Tarjeta style={{ gap: Spacing.md }}>
          <ThemedText type="cuerpoFuerte" accessibilityRole="header">
            {corrigiendo ? 'Corregir el modelo' : '¿Es este?'}
          </ThemedText>
          <ElegirModelo
            r={o}
            onElegir={(nombre) => {
              setCorrigiendo(false);
              elegirModelo(o.id, nombre);
            }}
            onEtiqueta={onEtiqueta}
          />
        </Tarjeta>
      ) : null}

      {o.precio === 'buscando' ? (
        <Tarjeta style={styles.renglon}>
          <ActivityIndicator color={theme.textoSecundario} />
          <ThemedText themeColor="textoSecundario">Buscando el precio medio…</ThemedText>
        </Tarjeta>
      ) : o.precio === 'sin-respuesta' ? (
        <Tarjeta style={{ gap: Spacing.md }}>
          <ThemedText themeColor="textoSecundario">No se pudo consultar el precio. Revisa tu señal.</ThemedText>
          <Boton texto="Reintentar" variante="secundario" Icono={RefreshCw} onPress={() => reintentarPrecio(o.id)} />
        </Tarjeta>
      ) : o.precio === 'listo' ? (
        <PrecioMedio ebay={o.ebay} estado={o.estado} onEstado={(estado) => cambiarObjeto(o.id, { estado })} />
      ) : null}

      {o.verificado ? (
        <View style={{ gap: Spacing.sm }}>
          {o.comprado ? (
            <ThemedText type="chico" themeColor="dinero" style={{ textAlign: 'center' }}>
              Ya registraste esta compra.
            </ThemedText>
          ) : null}
          <Boton texto={o.comprado ? 'Registrar otro igual' : 'Registrar compra'} Icono={HandCoins} onPress={registrar} />
          <Boton texto="Ver todos los precios" variante="secundario" Icono={ListChecks} onPress={verTodos} />
          <ThemedText type="chico" themeColor="textoTenue" style={{ textAlign: 'center' }}>
            Ver todos los precios usa 1 búsqueda de Google.
          </ThemedText>
          {corrigiendo ? null : <Boton texto="Corregir el modelo" variante="secundario" Icono={PencilLine} onPress={() => setCorrigiendo(true)} />}
        </View>
      ) : null}

      <OpcionMenu
        texto="Quitar de la lista"
        Icono={Trash2}
        peligro
        onPress={() => {
          onCerrar();
          quitarObjeto(o.id);
        }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  contenido: {
    gap: Spacing.lg,
    paddingBottom: Spacing.sm,
  },
  encabezado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  imagen: {
    width: 88,
    height: 88,
    borderRadius: Radius.md,
  },
  renglon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
});
