import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { Activity, ChevronRight, FileDown, Minus, Plus } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';

import { MensajeError } from '@/components/formulario';
import { PantallaInterior } from '@/components/pantalla';
import { ThemedText } from '@/components/themed-text';
import { Boton, Tarjeta, TituloTarjeta } from '@/components/ui';
import { Fonts, IconSize, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import { aplicarAjuste, cambiarAjuste, mandar, precioParaPublicar, SIN_ESTADO, useAjustes, useGuardadoDeAjustes } from '@/datos/ajustes';
import { descargar, leerEstado, type AjustesApi, type FuenteApi } from '@/datos/api';
import { hoy, useArticulos } from '@/datos/articulos';
import { haceCuanto, pesos } from '@/datos/formato';
import { NOMBRE_CONDICION } from '@/datos/tipos';
import { useTheme } from '@/hooks/use-theme';

type ClavePorcentaje = Exclude<keyof AjustesApi, 'regla_publicar' | 'dias_cache' | 'captura_automatica'>;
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
const REGLA = { minimo: -50, maximo: 50, paso: 5 };
const DIAS = { minimo: 1, maximo: 30, paso: 1 };
const EJEMPLO = 1000;

/** Los cambios se guardan solos. */
export default function Ajustes() {
  const theme = useTheme();
  const ajustes = useAjustes();
  const guardado = useGuardadoDeAjustes();
  const { sonDeEjemplo } = useArticulos();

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
      {/* También en Android: la pantalla ya no se encoge sola cuando sale el teclado. */}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
          <Tarjeta style={{ gap: Spacing.md }}>
            <TituloTarjeta texto="Cuánto cambia el precio medio" ayuda="Según cómo está el artículo y qué trae. Los porcentajes se suman." />
            {ESTADOS.map(porcentaje)}
            <View style={[styles.linea, { backgroundColor: theme.borde }]} />
            {INCLUYE.map(porcentaje)}
          </Tarjeta>

          <Tarjeta style={{ gap: Spacing.md }}>
            <TituloTarjeta
              texto="En cuánto publicar"
              ayuda="Al publicar, la app ya trae este precio puesto y tú lo apruebas o lo cambias. Sale del precio medio, ajustado a cómo está el artículo."
            />
            <Contador
              nombre="Precio medio"
              unidad="%"
              valor={ajustes.regla_publicar}
              limites={REGLA}
              detalle={ajustes.regla_publicar ? `${pesos(EJEMPLO)} → ${pesos(precioParaPublicar(EJEMPLO, SIN_ESTADO, ajustes)?.precio ?? 0)}` : 'Igual al precio medio'}
              onCambio={(n) => cambiarAjuste('regla_publicar', n)}
            />
          </Tarjeta>

          <Tarjeta style={{ gap: Spacing.md }}>
            <TituloTarjeta texto="Si eBay no contesta" ayuda="Se usa el último precio medio guardado, si no es más viejo que esto." />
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

          {sonDeEjemplo ? null : <Respaldo />}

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

/** Cuándo fue la última copia automática y, si Pablo quiere una suya, el archivo para guardarlo donde quiera. */
function Respaldo() {
  const [ultimo, setUltimo] = useState<FuenteApi | null>(null);
  const [preparando, setPreparando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let vigente = true;
    void leerEstado().then((r) => {
      if (vigente && r.ok) setUltimo(r.datos.fuentes.find((f) => f.id === 'respaldo-inventario') ?? null);
    });
    return () => {
      vigente = false;
    };
  }, []);

  const guardarCopia = async () => {
    setPreparando(true);
    setError(null);
    try {
      const archivo = await descargar('/api/exportar', `mis-articulos-${hoy()}.csv`);
      await Sharing.shareAsync(archivo, { mimeType: 'text/csv', dialogTitle: 'Guardar la copia' });
    } catch {
      setError('No se pudo preparar la copia. Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      setPreparando(false);
    }
  };

  return (
    <Tarjeta style={{ gap: Spacing.md }}>
      <TituloTarjeta texto="Respaldo" ayuda="Cada noche se guarda sola una copia de todos tus datos en tu servidor." />
      {ultimo ? (
        <ThemedText type="chico" themeColor={ultimo.situacion === 'falla' ? 'peligro' : 'texto'}>
          {ultimo.bien ? `La última: ${haceCuanto(ultimo.bien)}` : 'Todavía no se hace la primera'}
          {ultimo.situacion === 'falla' && ultimo.falla ? `. Falló ${haceCuanto(ultimo.falla)}: ${ultimo.error}` : ''}.
        </ThemedText>
      ) : null}
      <Boton
        texto={preparando ? 'Preparando…' : 'Guardar una copia en el celular'}
        variante="secundario"
        Icono={FileDown}
        ocupado={preparando}
        onPress={() => void guardarCopia()}
      />
      <MensajeError error={error} />
    </Tarjeta>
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
