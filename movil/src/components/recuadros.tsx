/**
 * Lo que se dibuja sobre la cámara en vivo: el recuadro de cada objeto, "Vendí" en la esquina izquierda, "Medio" en la
 * derecha y el nombre abajo. Se mueven con la imagen sin volver a pintar la pantalla.
 */
import { BadgeCheck } from '@/components/iconos';
import type { ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { Easing, useAnimatedReaction, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { pesos } from '@/datos/formato';
import { faltaDe } from '@/datos/tarjetas-vivo';
import { valorDe, type Objeto } from '@/datos/toma';
import type { Posiciones } from '@/vivo/lector';
import { ANCHO } from '@/vivo/motor';

// Encima de la imagen siempre se usan los colores del modo oscuro.
const C = Colors.dark;
const SUAVE = { duration: 90, easing: Easing.linear };
const APARTE = 3; // px entre el recuadro y sus letreros
const SALTO = 4; // el tamaño cambia de 4 en 4 px: moverlo es barato, volver a medirlo no

type Medida = { ancho: number; alto: number };
const SIN_MEDIDA: Medida = { ancho: 0, alto: 0 };

function useMedida() {
  const medida = useSharedValue(SIN_MEDIDA);
  const onLayout = ({ nativeEvent: { layout } }: LayoutChangeEvent) => medida.set({ ancho: layout.width, alto: layout.height });
  return [medida, onLayout] as const;
}

export function Recuadro({
  o,
  posiciones,
  ancho,
  alto,
  vendi,
  compacto,
}: {
  o: Objeto;
  posiciones: SharedValue<Posiciones>;
  ancho: number;
  alto: number;
  vendi: number | null;
  /** Hay poco espacio para cada objeto: letreros cortos. */
  compacto: boolean;
}) {
  const { id } = o;
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const w = useSharedValue(0);
  const h = useSharedValue(0);
  const seVe = useSharedValue(0);
  const [mideVendi, alMedirVendi] = useMedida();
  const [mideMedio, alMedirMedio] = useMedida();
  const [mideNombre, alMedirNombre] = useMedida();
  const hayVendi = vendi !== null;

  useAnimatedReaction(
    () => {
      const { ids, datos } = posiciones.get();
      const i = ids.indexOf(id);
      return i < 0 ? null : datos.slice(i * 5, i * 5 + 5);
    },
    (d) => {
      if (!d || !d[4]) {
        seVe.set(withTiming(0, { duration: 150 }));
        return;
      }
      // Si estaba oculto aparece directo en su lugar; si no, se desliza.
      const directo = seVe.get() < 0.05;
      const poner = (v: SharedValue<number>, meta: number) => v.set(directo ? meta : withTiming(meta, SUAVE));
      poner(x, d[0] * ancho);
      poner(y, d[1] * alto);
      poner(w, d[2] * ancho);
      poner(h, d[3] * alto);
      seVe.set(withTiming(1, { duration: 120 }));
    },
    [id, ancho, alto],
  );

  /** Dónde va cada letrero para que no se salga de la imagen ni tape a los otros. */
  const letreros = useDerivedValue(() => {
    const dentro = (v: number, largo: number) => Math.max(2, Math.min(ancho - largo - 2, v));
    const v = mideVendi.get();
    const m = mideMedio.get();
    const n = mideNombre.get();
    const arriba = y.get();
    const derecha = x.get() + w.get();
    let vx = dentro(x.get(), v.ancho);
    let mx = dentro(derecha - m.ancho, m.ancho);
    if (hayVendi && mx < vx + v.ancho + APARTE) {
      // El objeto es más angosto que los dos letreros: van uno junto al otro, centrados sobre él.
      const juntos = v.ancho + APARTE + m.ancho;
      vx = dentro((x.get() + derecha - juntos) / 2, juntos);
      mx = vx + v.ancho + APARTE;
    }
    // Encima del recuadro; pegado a la orilla de la imagen, lo tapa solo lo necesario.
    const altura = (l: Medida) => Math.max(2, arriba - l.alto - APARTE);
    const my = altura(m);
    const abajo = Math.max(arriba + h.get(), my + m.alto) + APARTE;
    const ny = abajo + n.alto + 2 <= alto ? abajo : arriba + h.get() - n.alto - APARTE;
    // Más ancho que su objeto: centrado, para invadir por igual los dos lados.
    const nx = n.ancho > w.get() ? (x.get() + derecha - n.ancho) / 2 : x.get();
    return { vx, vy: altura(v), mx, my, nx: dentro(nx, n.ancho), ny: Math.min(ny, alto - n.alto - 2) };
  });

  const caja = useAnimatedStyle(() => ({
    opacity: seVe.get(),
    width: Math.round(w.get() / SALTO) * SALTO,
    height: Math.round(h.get() / SALTO) * SALTO,
    transform: [{ translateX: x.get() }, { translateY: y.get() }],
  }));
  const dondeVendi = useAnimatedStyle(() => ({ opacity: seVe.get(), transform: [{ translateX: letreros.get().vx }, { translateY: letreros.get().vy }] }));
  const dondeMedio = useAnimatedStyle(() => ({ opacity: seVe.get(), transform: [{ translateX: letreros.get().mx }, { translateY: letreros.get().my }] }));
  const dondeNombre = useAnimatedStyle(() => ({ opacity: seVe.get(), transform: [{ translateX: letreros.get().nx }, { translateY: letreros.get().ny }] }));

  const { principal, corto, rango, nota, hay } = precioCorto(o);
  // Que los letreros no se extiendan mucho más que su objeto: al lado suele haber otro.
  const suAncho = (o.ancho / ANCHO) * ancho;
  const juntas = [rango, nota].filter((n) => n !== undefined);
  const notas = compacto ? [] : suAncho < 150 ? juntas : juntas.length ? [juntas.join(' · ')] : [];
  return (
    <>
      <Animated.View style={[styles.caja, { borderColor: o.verificado ? C.dinero : C.destacado }, caja]} />
      {hayVendi ? (
        <Animated.View onLayout={alMedirVendi} style={[styles.letrero, { backgroundColor: C.dinero }, dondeVendi]}>
          <ThemedText type="etiqueta" style={{ color: C.sobreDinero }}>
            Vendí {pesos(vendi)}
          </ThemedText>
        </Animated.View>
      ) : null}
      <Animated.View onLayout={alMedirMedio} style={[styles.letrero, styles.oscuro, dondeMedio]}>
        <ThemedText type="etiqueta" style={{ color: hay ? C.texto : C.destacado, textAlign: 'right' }}>
          {compacto ? corto : principal}
        </ThemedText>
        {notas.map((n) => (
          <ThemedText key={n} type="etiqueta" style={styles.nota}>
            {n}
          </ThemedText>
        ))}
      </Animated.View>
      {/* Pegadas unas a otras, el nombre taparía a la de abajo; en la carta ya viene impreso. */}
      {compacto && o.tipo !== 'aparatos' ? null : (
        <Animated.View onLayout={alMedirNombre} style={[styles.letrero, styles.oscuro, styles.nombre, { maxWidth: Math.max(compacto ? 104 : 160, suAncho + 8) }, dondeNombre]}>
          {/* Sin espacio, lo aproximado se nota en el "prov." del precio y en el color del recuadro. */}
          {compacto && !o.verificado ? null : <MarcaSeguro verificado={o.verificado !== null} />}
          <ThemedText type="etiqueta" numberOfLines={2} style={{ color: C.texto, flexShrink: 1 }}>
            {o.nombre}
          </ThemedText>
        </Animated.View>
      )}
    </>
  );
}

/** Marca de verificado, o "Aprox." si solo se reconoció por cómo se ve. */
export function MarcaSeguro({ verificado }: { verificado: boolean }): ReactNode {
  if (verificado) return <BadgeCheck size={14} color={C.dinero} />;
  return (
    <View style={styles.aprox}>
      <ThemedText type="etiqueta" style={{ color: C.sobreDestacado, fontSize: 11, lineHeight: 14 }}>
        Aprox.
      </ThemedText>
    </View>
  );
}

/** El precio medio en pocas palabras, y en menos si no hay espacio. Sin datos se dice; nunca se inventa. */
export function precioCorto(o: Objeto): { principal: string; corto: string; rango?: string; nota?: string; hay?: boolean } {
  if (o.precio === 'sin-modelo') return queFalta(o);
  if (o.precio === 'buscando') return { principal: 'Buscando precio…', corto: 'Buscando…' };
  if (o.precio === 'sin-respuesta' && o.carta) return { principal: 'Faltan los precios', corto: 'Sin precios' };
  if (o.precio === 'sin-respuesta') return { principal: 'Precio: sin respuesta', corto: 'Sin respuesta' };
  const v = valorDe(o);
  if (!v && !o.verificado && o.ebay?.versiones?.length) return { principal: '¿Cuál versión es?', corto: '¿Cuál es?' };
  if (!v) return { principal: 'Medio: sin datos', corto: 'Sin datos' };
  const medio = pesos(v.medio);
  return {
    // Mientras no se sepa el modelo exacto, el precio es provisional.
    principal: `${o.verificado ? 'Medio' : 'Medio prov.'} ${medio}`,
    corto: o.verificado ? `Medio ${medio}` : `${medio} prov.`,
    rango: v.min < v.max ? `${pesos(v.min)}–${pesos(v.max)}` : undefined,
    nota: v.nota,
    hay: true,
  };
}

/** Qué hace falta para saber cuál es. */
function queFalta({ carta, deportiva }: Objeto): { principal: string; corto: string } {
  if (carta) return carta.opciones.length ? { principal: '¿Cuál carta es?', corto: '¿Cuál es?' } : { principal: 'Acércate al número', corto: 'Acércate' };
  const falta = deportiva && faltaDe(deportiva);
  if (falta === 'reverso') return { principal: 'Voltéala: falta el número', corto: 'Voltéala' };
  if (falta === 'calificacion') return { principal: 'Falta ver la calificación', corto: '¿Cuánto sacó?' };
  if (falta === 'datos') return { principal: 'Acércate: faltan datos', corto: 'Acércate' };
  return { principal: '¿Cuál modelo es?', corto: '¿Cuál es?' };
}

const styles = StyleSheet.create({
  caja: {
    position: 'absolute',
    left: 0,
    top: 0,
    borderWidth: 2,
    borderRadius: Radius.sm,
  },
  letrero: {
    position: 'absolute',
    left: 0,
    top: 0,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  oscuro: {
    backgroundColor: 'rgba(11,16,32,0.88)',
  },
  nota: {
    color: C.textoSecundario,
    fontSize: 11,
    lineHeight: 14,
    textAlign: 'right',
  },
  nombre: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  aprox: {
    backgroundColor: C.destacado,
    borderRadius: 4,
    paddingHorizontal: 4,
  },
});
