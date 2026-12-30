import { router } from 'expo-router';
import { Activity, ChevronRight, Minus, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';

import { PantallaInterior } from '@/components/pantalla';
import { ThemedText } from '@/components/themed-text';
import { Tarjeta } from '@/components/ui';
import { Fonts, IconSize, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import { aplicarAjuste, cambiarAjuste, mandar, useAjustes, useGuardadoDeAjustes } from '@/datos/ajustes';
import type { AjustesApi } from '@/datos/api';
import { pesos } from '@/datos/formato';
import { NOMBRE_CONDICION } from '@/datos/tipos';
import { useTheme } from '@/hooks/use-theme';

type ClavePorcentaje = Exclude<keyof AjustesApi, 'dias_cache' | 'captura_automatica'>;
const ESTADOS: [ClavePorcentaje, string][] = [
  ['porcentaje_sellado', NOMBRE_CONDICION.sellado],
  ['porcentaje_como_nuevo', NOMBRE_CONDICION.como_nuevo],
  ['porcentaje_usado_bueno', NOMBRE_CONDICION.usado_bueno],
  ['porcentaje_con_detalles', NOMBRE_CONDICION.con_detalles],
];
const INCLUYE: [ClavePorcentaje, string][] = [
  ['porcentaje_cargador', 'Trae cargador'],
  ['porcentaje_caja', 'Trae caja'],
];
// Los mismos límites que revisa el servidor.
const PORCENTAJE = { minimo: -90, maximo: 200, paso: 5 };
const DIAS = { minimo: 1, maximo: 30, paso: 1 };
const EJEMPLO = 1000;

/** Los cambios se guardan solos. */
export default function Ajustes() {
  const theme = useTheme();
  const ajustes = useAjustes();
  const guardado = useGuardadoDeAjustes();

  const porcentaje = ([clave, nombre]: [ClavePorcentaje, string]) => {
    const queda = aplicarAjuste(EJEMPLO, ajustes[clave]);
    return (
      <Contador
        key={clave}
        nombre={nombre}
        unidad="%"
        valor={ajustes[clave]}
        limites={PORCENTAJE}
        detalle={ajustes[clave] ? `${pesos(EJEMPLO)} → ${pesos(queda ?? 0)}` : 'No cambia'}
        onCambio={(n) => cambiarAjuste(clave, n)}
      />
    );
  };

  return (
    <PantallaInterior titulo="Ajustes">
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
          <Tarjeta style={{ gap: Spacing.md }}>
            <View style={{ gap: Spacing.xs }}>
              <ThemedText type="cuerpoFuerte" accessibilityRole="header">
                Cuánto cambia el precio medio
              </ThemedText>
              <ThemedText type="chico" themeColor="textoSecundario">
                Según cómo está el artículo y qué trae. Los porcentajes se suman.
              </ThemedText>
            </View>
            {ESTADOS.map(porcentaje)}
            <View style={[styles.linea, { backgroundColor: theme.borde }]} />
            {INCLUYE.map(porcentaje)}
          </Tarjeta>

          <Tarjeta style={{ gap: Spacing.md }}>
            <View style={{ gap: Spacing.xs }}>
              <ThemedText type="cuerpoFuerte" accessibilityRole="header">
                Si eBay no contesta
              </ThemedText>
              <ThemedText type="chico" themeColor="textoSecundario">
                Se usa el último precio medio guardado, si no es más viejo que esto.
              </ThemedText>
            </View>
            <Contador
              nombre="Días que sirve"
              unidad={ajustes.dias_cache === 1 ? 'día' : 'días'}
              valor={ajustes.dias_cache}
              limites={DIAS}
              onCambio={(n) => cambiarAjuste('dias_cache', n)}
            />
          </Tarjeta>

          <Tarjeta style={styles.enlace}>
            <View style={{ flex: 1, gap: Spacing.xs }}>
              <ThemedText type="cuerpoFuerte">Captura automática</ThemedText>
              <ThemedText type="chico" themeColor="textoSecundario">
                En la cámara en vivo, toma la foto sola cuando la imagen está quieta y nítida. Apagada, solo con el botón.
              </ThemedText>
            </View>
            <Switch
              accessibilityLabel="Captura automática"
              value={ajustes.captura_automatica === 1}
              onValueChange={(si) => cambiarAjuste('captura_automatica', si ? 1 : 0)}
              trackColor={{ true: theme.primario, false: theme.borde }}
              thumbColor="#FFFFFF"
            />
          </Tarjeta>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Estado de las fuentes"
            onPress={() => router.push('/estado')}
            style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
            <Tarjeta style={styles.enlace}>
              <Activity size={IconSize.md} color={theme.textoSecundario} />
              <View style={{ flex: 1 }}>
                <ThemedText type="cuerpoFuerte">Estado de las fuentes</ThemedText>
                <ThemedText type="chico" themeColor="textoSecundario">
                  Qué está fallando y cuántas búsquedas quedan
                </ThemedText>
              </View>
              <ChevronRight size={IconSize.md} color={theme.textoTenue} />
            </Tarjeta>
          </Pressable>

          <View aria-live="polite">
            {guardado === 'pendiente' ? (
              <Pressable accessibilityRole="button" onPress={() => void mandar()} style={styles.guardado}>
                <ThemedText type="chico" style={{ textAlign: 'center' }}>
                  Quedó guardado en el celular, pero no se pudo mandar al servidor. <ThemedText type="chico" themeColor="enlace">Reintentar</ThemedText>
                </ThemedText>
              </Pressable>
            ) : (
              <ThemedText type="chico" themeColor="textoTenue" style={[styles.guardado, { textAlign: 'center' }]}>
                {guardado === 'guardando' ? 'Guardando…' : 'Los cambios se guardan solos.'}
              </ThemedText>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </PantallaInterior>
  );
}

/** Número con botones de − y +; también se puede escribir. */
function Contador({
  nombre,
  unidad,
  valor,
  limites,
  detalle,
  onCambio,
}: {
  nombre: string;
  unidad: string;
  valor: number;
  limites: { minimo: number; maximo: number; paso: number };
  detalle?: string;
  onCambio: (n: number) => void;
}) {
  const theme = useTheme();
  // Mientras se escribe se respeta lo tecleado ("-" o "1" antes de terminar "-15").
  const [texto, setTexto] = useState<string | null>(null);
  const { minimo, maximo, paso } = limites;
  const valido = (t: string) => /^-?\d{1,3}$/.test(t) && Number(t) >= minimo && Number(t) <= maximo;
  const mal = texto !== null && !valido(texto);

  const escribir = (t: string) => {
    const limpio = t.replace(/[−–]/g, '-').replace(/[^\d-]/g, '');
    setTexto(limpio);
    if (valido(limpio)) onCambio(Number(limpio));
  };
  const mover = (d: number) => {
    setTexto(null);
    onCambio(Math.min(maximo, Math.max(minimo, valor + d)));
  };

  return (
    <View style={{ gap: Spacing.xs }}>
      <View style={styles.contador}>
        <View style={{ flex: 1 }}>
          <ThemedText>{nombre}</ThemedText>
          {detalle ? (
            <ThemedText type="chico" themeColor="textoTenue">
              {detalle}
            </ThemedText>
          ) : null}
        </View>
        <Mover etiqueta={`Bajar ${nombre}`} Icono={Minus} apagado={valor <= minimo} onPress={() => mover(-paso)} />
        <View style={[styles.numero, { borderColor: mal ? theme.peligro : theme.borde, backgroundColor: theme.fondo }]}>
          <TextInput
            accessibilityLabel={`${nombre}, en ${unidad === '%' ? 'porcentaje' : 'días'}`}
            value={texto ?? String(valor)}
            onChangeText={escribir}
            onBlur={() => setTexto(null)}
            keyboardType="numeric"
            selectTextOnFocus
            maxLength={4}
            style={[styles.entrada, { color: theme.texto }]}
          />
          <ThemedText type="chico" themeColor="textoTenue">
            {unidad}
          </ThemedText>
        </View>
        <Mover etiqueta={`Subir ${nombre}`} Icono={Plus} apagado={valor >= maximo} onPress={() => mover(paso)} />
      </View>
      {mal ? (
        <ThemedText type="chico" accessibilityRole="alert" style={{ color: theme.peligro }}>
          Escribe un número de {minimo} a {maximo}.
        </ThemedText>
      ) : null}
    </View>
  );
}

function Mover({ etiqueta, Icono, apagado, onPress }: { etiqueta: string; Icono: typeof Plus; apagado: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={etiqueta}
      disabled={apagado}
      onPress={onPress}
      style={({ pressed }) => [styles.mover, { backgroundColor: theme.superficieAlta, opacity: apagado ? 0.4 : pressed ? 0.6 : 1 }]}>
      <Icono size={IconSize.sm} color={theme.texto} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  contenido: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xxl,
    gap: Spacing.lg,
  },
  linea: {
    height: StyleSheet.hairlineWidth,
  },
  contador: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  mover: {
    width: TocableMinimo,
    height: TocableMinimo,
    borderRadius: Radius.pildora,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numero: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: TocableMinimo,
    minWidth: 76,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm,
  },
  entrada: {
    width: 40,
    minHeight: TocableMinimo,
    padding: 0,
    textAlign: 'center',
    fontFamily: Fonts.seminegrita,
    fontSize: 16,
  },
  enlace: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  guardado: {
    minHeight: TocableMinimo,
    justifyContent: 'center',
  },
});
