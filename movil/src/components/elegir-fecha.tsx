/** Fecha en uno o dos toques: hoy, ayer o en el calendario. No deja elegir días que todavía no llegan. */
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Pildora } from '@/components/ui';
import { IconSize, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import { hoy } from '@/datos/articulos';
import { fechaCorta, mesDe } from '@/datos/formato';
import { useTheme } from '@/hooks/use-theme';

const DIAS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];

function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}
/** 'AAAA-MM' más o menos unos meses. */
const moverMes = (mes: string, n: number) => new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5)) - 1 + n, 1)).toISOString().slice(0, 7);

/** Los días de un mes acomodados en semanas de domingo a sábado; null donde no hay día. */
function semanasDe(mes: string): (string | null)[][] {
  const primero = new Date(`${mes}-01T12:00:00Z`);
  const dias: (string | null)[] = Array.from({ length: primero.getUTCDay() }, () => null);
  for (let f = `${mes}-01`; f.startsWith(mes); f = sumarDias(f, 1)) dias.push(f);
  while (dias.length % 7) dias.push(null);
  return Array.from({ length: dias.length / 7 }, (_, i) => dias.slice(i * 7, i * 7 + 7));
}

export function ElegirFecha({
  etiqueta,
  valor,
  onCambio,
  desde,
  hasta,
}: {
  etiqueta: string;
  /** Vacío = todavía no se elige. */
  valor: string;
  onCambio: (fecha: string) => void;
  /** Entre qué días se puede elegir: una venta no puede ser antes de su compra. */
  desde?: string | null;
  hasta?: string | null;
}) {
  const theme = useTheme();
  const deHoy = hoy();
  const ultimo = hasta ?? deHoy;
  const ayer = sumarDias(deHoy, -1);
  const [abierto, setAbierto] = useState(false);
  const [mes, setMes] = useState((valor || ultimo).slice(0, 7));
  const otra = Boolean(valor) && valor !== deHoy && valor !== ayer;
  const sePuede = (f: string) => f <= ultimo && !(desde && f < desde);

  const elegir = (f: string) => {
    onCambio(f);
    setAbierto(false);
  };

  return (
    <View style={{ gap: Spacing.sm }}>
      <View style={styles.pildoras} accessibilityLabel={etiqueta}>
        {sePuede(deHoy) ? <Pildora texto="Hoy" activa={valor === deHoy && !abierto} onPress={() => elegir(deHoy)} /> : null}
        {sePuede(ayer) ? <Pildora texto="Ayer" activa={valor === ayer && !abierto} onPress={() => elegir(ayer)} /> : null}
        <Pildora
          texto={otra ? fechaCorta(valor) : 'Otra fecha'}
          activa={otra || abierto}
          onPress={() => {
            setMes((valor || ultimo).slice(0, 7));
            setAbierto((a) => !a);
          }}
        />
      </View>
      {abierto ? (
        <View style={[styles.calendario, { backgroundColor: theme.superficie, borderColor: theme.borde }]}>
          <View style={styles.mes}>
            <Mover etiqueta="Mes anterior" Icono={ChevronLeft} apagado={Boolean(desde && mes <= desde.slice(0, 7))} onPress={() => setMes(moverMes(mes, -1))} />
            <ThemedText type="cuerpoFuerte" aria-live="polite">
              {mesDe(`${mes}-01`)}
            </ThemedText>
            <Mover etiqueta="Mes siguiente" Icono={ChevronRight} apagado={mes >= ultimo.slice(0, 7)} onPress={() => setMes(moverMes(mes, 1))} />
          </View>
          <View style={styles.semana} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {DIAS.map((d, i) => (
              <ThemedText key={i} type="etiqueta" themeColor="textoTenue" style={styles.titulo}>
                {d}
              </ThemedText>
            ))}
          </View>
          {semanasDe(mes).map((semana, i) => (
            <View key={i} style={styles.semana}>
              {semana.map((f, j) =>
                f ? (
                  <Pressable
                    key={f}
                    accessibilityRole="button"
                    accessibilityLabel={fechaCorta(f)}
                    aria-selected={f === valor}
                    disabled={!sePuede(f)}
                    onPress={() => elegir(f)}
                    style={({ pressed }) => [
                      styles.dia,
                      { backgroundColor: f === valor ? theme.primario : pressed ? theme.superficieAlta : 'transparent', opacity: sePuede(f) ? 1 : 0.35 },
                    ]}>
                    <ThemedText type={f === deHoy ? 'cuerpoFuerte' : 'cuerpo'} style={f === valor ? { color: theme.sobrePrimario } : undefined}>
                      {Number(f.slice(8))}
                    </ThemedText>
                  </Pressable>
                ) : (
                  <View key={j} style={styles.dia} />
                ),
              )}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Mover({ etiqueta, Icono, apagado = false, onPress }: { etiqueta: string; Icono: typeof ChevronLeft; apagado?: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={etiqueta}
      disabled={apagado}
      onPress={onPress}
      style={({ pressed }) => [styles.mover, { opacity: apagado ? 0.3 : pressed ? 0.6 : 1 }]}>
      <Icono size={IconSize.md} color={theme.texto} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pildoras: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  calendario: {
    borderWidth: 1,
    borderRadius: Radius.lg,
    padding: Spacing.sm,
  },
  mes: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  mover: {
    width: TocableMinimo,
    height: TocableMinimo,
    alignItems: 'center',
    justifyContent: 'center',
  },
  semana: {
    flexDirection: 'row',
  },
  titulo: {
    flex: 1,
    textAlign: 'center',
    paddingVertical: Spacing.xs,
  },
  dia: {
    flex: 1,
    height: 44,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
