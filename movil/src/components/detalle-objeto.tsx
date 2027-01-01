/** Detalle de un objeto de la cámara en vivo: qué tan seguro es el modelo, la cuenta, su precio con fuente y registrarlo. */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Calculadora, useCuenta } from '@/components/calculadora';
import { ElegirModelo } from '@/components/elegir-modelo';
import { IrA } from '@/components/fila';
import { RefreshCw, Search, Trash2 } from '@/components/iconos';
import { Plegable } from '@/components/plegable';
import { DetalleMedio, useMedio } from '@/components/precio-medio';
import { ThemedText } from '@/components/themed-text';
import { BarraDeAcciones, Boton, Seguro, Tarjeta } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { fechaCorta, pesos } from '@/datos/formato';
import { NOMBRE_VERIFICADO } from '@/datos/tipos';
import { cambiarObjeto, elegirModelo, quitarObjeto, reintentarPrecio, type Objeto } from '@/datos/toma';
import type { ultimaVenta } from '@/datos/ventas';
import { useTheme } from '@/hooks/use-theme';

type Venta = ReturnType<typeof ultimaVenta>;

/** La cuenta empieza con lo último en que Pablo vendió uno igual. Lo que piden en eBay nunca se pone solo. */
export const useCuentaDe = (venta: Venta, sinVenta: string) =>
  useCuenta(venta && { precio: venta.precio, fuente: `Tu última venta, del ${fechaCorta(venta.fecha)}${venta.veces > 1 ? ` (van ${venta.veces})` : ''}` }, sinVenta);

export function DetalleObjeto({
  o,
  venta,
  onEtiqueta,
  onCerrar,
}: {
  o: Objeto;
  venta: Venta;
  /** Apuntar la cámara a su etiqueta o código. */
  onEtiqueta: () => void;
  onCerrar: () => void;
}) {
  const [corrigiendo, setCorrigiendo] = useState(false);
  const cuenta = useCuentaDe(venta, 'No has vendido uno igual: escríbelo');
  const medio = useMedio(o.ebay, o.estado);
  const porElegir = !o.verificado && (o.familia || o.sinModelo);

  const comprar = () =>
    router.push({
      pathname: '/registrar',
      params: {
        nombre: o.nombre,
        marca: o.marca ?? '',
        codigo: o.codigo ?? '',
        precio: cuenta.piden,
        foto: o.imagen ?? '',
        verificado: o.verificado ?? '',
        condicion: o.estado.condicion ?? '',
        cargador: o.estado.cargador ? '1' : '',
        caja: o.estado.caja ? '1' : '',
        vivo: String(o.id),
      },
    });
  const verTodos = () =>
    router.push({ pathname: '/resultado', params: { ...(o.codigo ? { codigo: o.codigo } : { consulta: o.nombre }), foto: o.imagen ?? undefined, desde: 'vivo' } });
  const elegir = (nombre: string) => {
    setCorrigiendo(false);
    elegirModelo(o.id, nombre);
  };

  return (
    <View style={{ gap: Spacing.lg }}>
      <EncabezadoVivo verificado={o.verificado !== null} imagenes={o.imagen ? [{ uri: o.imagen, nombre: 'Tu foto' }] : []}>
        {o.verificado ? `${NOMBRE_VERIFICADO[o.verificado]}${o.nombreLargo ? `. ${o.nombreLargo}` : ''}` : 'Lo reconocimos solo por cómo se ve.'}
      </EncabezadoVivo>

      {porElegir || corrigiendo ? (
        <ElegirModelo r={o} onElegir={elegir} onEtiqueta={onEtiqueta} otro={corrigiendo} />
      ) : (
        <>
          <Calculadora {...cuenta} />
          <Tarjeta style={styles.fuentes}>
            <Plegable
              primero
              titulo="Usados en eBay"
              detalle={o.precio === 'buscando' ? 'Precio medio' : o.precio === 'sin-respuesta' ? 'No contestó. Revisa tu señal' : medio.deCuantos}
              valor={medio.precio != null ? pesos(medio.precio) : o.precio === 'listo' ? 'Sin datos' : null}
              color={medio.precio != null ? 'dinero' : 'textoTenue'}
              cargando={o.precio === 'buscando'}>
              {o.ebay ? <DetalleMedio ebay={o.ebay} estado={o.estado} onEstado={(estado) => cambiarObjeto(o.id, { estado })} /> : null}
            </Plegable>
            {o.precio === 'sin-respuesta' ? <IrA Icono={RefreshCw} texto="Intentar de nuevo" onPress={() => void reintentarPrecio(o.id)} /> : null}
            {o.verificado ? <IrA Icono={Search} texto="Ver Google y Mercado Libre" detalle="Gasta 1 búsqueda" onPress={verTodos} /> : null}
          </Tarjeta>
        </>
      )}

      <AccionesVivo o={o} este="este" porElegir={porElegir} corrigiendo={corrigiendo} onCorregir={setCorrigiendo} onSi={() => elegir(o.nombre)} onComprar={comprar} onCerrar={onCerrar} />
    </View>
  );
}

/** Tu foto, la del catálogo si hay, y qué tan seguro es. */
export function EncabezadoVivo({ verificado, imagenes, altas = false, children }: { verificado: boolean; imagenes: { uri: string; nombre: string }[]; /** Con la forma de una tarjeta. */ altas?: boolean; children: string }) {
  const theme = useTheme();
  return (
    <View style={styles.encabezado}>
      {imagenes.map(({ uri, nombre }) => (
        <Image key={nombre} source={{ uri }} style={[altas ? styles.alta : styles.imagen, { backgroundColor: theme.superficieAlta }]} contentFit={altas ? 'contain' : 'cover'} accessibilityLabel={nombre} />
      ))}
      <View style={{ flex: 1, gap: Spacing.xs }}>
        <Seguro verificado={verificado} />
        {children ? (
          <ThemedText type="chico" themeColor="textoSecundario" numberOfLines={4}>
            {children}
          </ThemedText>
        ) : null}
      </View>
    </View>
  );
}

/** Los mismos botones para todo lo de la cámara: primero decir si es, luego registrar la compra. */
export function AccionesVivo({
  o,
  este,
  porElegir,
  corrigiendo,
  onCorregir,
  onSi,
  onComprar,
  onCerrar,
}: {
  o: Objeto;
  este: 'este' | 'esta';
  /** Falta elegir cuál es: todavía no hay nada que confirmar. */
  porElegir: boolean;
  corrigiendo: boolean;
  onCorregir: (v: boolean) => void;
  onSi: () => void;
  onComprar: () => void;
  onCerrar: () => void;
}): ReactNode {
  if (corrigiendo) return <Boton texto="Cancelar" variante="secundario" onPress={() => onCorregir(false)} />;
  const lo = este === 'este' ? 'Lo' : 'La';
  return (
    <>
      {porElegir ? null : o.verificado ? (
        <BarraDeAcciones enHoja pregunta={o.comprado ? 'Ya registraste esta compra.' : undefined}>
          <Boton texto={`No es ${este}`} variante="secundario" onPress={() => onCorregir(true)} />
          <Boton texto={o.comprado ? 'Compré otro igual' : `${lo} compré`} onPress={onComprar} />
        </BarraDeAcciones>
      ) : (
        <BarraDeAcciones enHoja pregunta={`¿Es ${este}? Confírmalo para registrarlo.`}>
          <Boton texto={`No es ${este}`} variante="secundario" onPress={() => onCorregir(true)} />
          <Boton texto={`Sí, es ${este}`} onPress={onSi} />
        </BarraDeAcciones>
      )}
      <IrA
        primero
        Icono={Trash2}
        texto="Quitar de la lista"
        color="peligro"
        onPress={() => {
          onCerrar();
          quitarObjeto(o.id);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  encabezado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  imagen: {
    width: 76,
    height: 76,
    borderRadius: Radius.md,
  },
  alta: {
    width: 76,
    height: 106,
    borderRadius: Radius.sm,
  },
  fuentes: {
    paddingVertical: Spacing.xs,
  },
});
