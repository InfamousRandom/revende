import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';

import { IrA } from '@/components/fila';
import { MensajeError } from '@/components/formulario';
import { Activity, FileDown, FileUp, Link2, Minus, Plus } from '@/components/iconos';
import { PantallaInterior } from '@/components/pantalla';
import { Plegable } from '@/components/plegable';
import { ThemedText } from '@/components/themed-text';
import { Tarjeta } from '@/components/ui';
import { Fonts, IconSize, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import { aplicarAjuste, cambiarAjuste, mandar, useAjustes, useGuardadoDeAjustes } from '@/datos/ajustes';
import { descargar, leerEstado, type AjustesApi, type FuenteApi } from '@/datos/api';
import { hoy, useArticulos } from '@/datos/articulos';
import { haceCuanto, pesos } from '@/datos/formato';
import { usePreferencias } from '@/datos/preferencias';
import { activarAvisos, HAY_AVISOS } from '@/datos/tarea-avisos';
import { NOMBRE_CONDICION } from '@/datos/tipos';
import { useTheme } from '@/hooks/use-theme';

type ClavePorcentaje = Extract<keyof AjustesApi, `porcentaje_${string}`>;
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
const DIAS_PARADO = { minimo: 1, maximo: 180, paso: 5 };
const CAMBIO = { minimo: 5, maximo: 90, paso: 5 };
const EJEMPLO = 1000;
const ejemplo = (porcentaje: number) => `${pesos(EJEMPLO)} → ${pesos(aplicarAjuste(EJEMPLO, porcentaje) ?? 0)}`;

/** Los cambios se guardan solos. */
export default function Ajustes() {
  const ajustes = useAjustes();
  const guardado = useGuardadoDeAjustes();
  const { avisos } = usePreferencias();
  const { sonDeEjemplo } = useArticulos();
  const [sinPermiso, setSinPermiso] = useState(false);

  const porcentaje = ([clave, nombre]: [ClavePorcentaje, string]) => (
    <Contador
      key={clave}
      nombre={nombre}
      unidad="%"
      valor={ajustes[clave]}
      limites={PORCENTAJE}
      detalle={ajustes[clave] ? ejemplo(ajustes[clave]) : 'No cambia'}
      onCambio={(n) => cambiarAjuste(clave, n)}
    />
  );
  const puestos = [...ESTADOS, ...INCLUYE].filter(([clave]) => ajustes[clave]).length;

  return (
    <PantallaInterior titulo="Ajustes">
      {/* También en Android: la pantalla ya no se encoge sola cuando sale el teclado. */}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
          <Tarjeta style={styles.tarjeta}>
            <Contador
              nombre="Precio para publicar"
              unidad="%"
              valor={ajustes.regla_publicar}
              limites={REGLA}
              detalle={ajustes.regla_publicar ? `Medio ${ejemplo(ajustes.regla_publicar)}` : 'Igual al precio medio'}
              onCambio={(n) => cambiarAjuste('regla_publicar', n)}
            />
            <Plegable titulo="Según cómo está" detalle={puestos ? `${puestos} de ${ESTADOS.length + INCLUYE.length} cambian el precio medio` : 'Hoy no cambia el precio medio'}>
              {ESTADOS.map(porcentaje)}
              {INCLUYE.map(porcentaje)}
              <ThemedText type="chico" themeColor="textoSecundario">
                Si aplican varios, se suman.
              </ThemedText>
            </Plegable>
            <Plegable titulo="Si eBay no contesta" detalle={`Sirve el precio guardado de hasta ${ajustes.dias_cache} ${ajustes.dias_cache === 1 ? 'día' : 'días'}`}>
              <Contador
                nombre="Días que sirve"
                unidad={ajustes.dias_cache === 1 ? 'día' : 'días'}
                valor={ajustes.dias_cache}
                limites={DIAS}
                onCambio={(n) => cambiarAjuste('dias_cache', n)}
              />
            </Plegable>
          </Tarjeta>

          <Tarjeta style={styles.tarjeta}>
            <Interruptor
              nombre="Captura automática"
              detalle="En la cámara en vivo, toma la foto sola cuando la imagen está nítida."
              valor={ajustes.captura_automatica === 1}
              onCambio={(si) => cambiarAjuste('captura_automatica', si ? 1 : 0)}
            />
          </Tarjeta>

          <Tarjeta style={styles.tarjeta}>
            <Interruptor
              nombre="Avisos en el celular"
              detalle={HAY_AVISOS ? 'Lo que lleva mucho publicado, cambió de precio o Muse te propone.' : 'Solo en el celular.'}
              valor={avisos && HAY_AVISOS}
              apagado={!HAY_AVISOS}
              onCambio={(si) => void activarAvisos(si).then((listo) => setSinPermiso(!listo))}
            />
            {sinPermiso ? <MensajeError error="Para avisarte, permite las notificaciones de Revende en los ajustes del celular." /> : null}
            <Contador
              nombre="Lleva publicado"
              unidad={ajustes.avisar_dias === 1 ? 'día' : 'días'}
              valor={ajustes.avisar_dias}
              limites={DIAS_PARADO}
              onCambio={(n) => cambiarAjuste('avisar_dias', n)}
            />
            <Contador
              nombre="Cambia de precio"
              unidad="%"
              valor={ajustes.avisar_cambio}
              limites={CAMBIO}
              detalle="Hacia arriba o abajo"
              onCambio={(n) => cambiarAjuste('avisar_cambio', n)}
            />
          </Tarjeta>

          {sonDeEjemplo ? null : <TusDatos />}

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

/** Muse, traer ventas, el respaldo y cómo están las fuentes. */
function TusDatos() {
  const { muse } = usePreferencias();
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
    if (preparando) return;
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
  const respaldo = !ultimo
    ? 'También se guarda sola cada noche en tu servidor'
    : ultimo.situacion === 'falla'
      ? `La automática falló${ultimo.falla ? ` ${haceCuanto(ultimo.falla)}` : ''}`
      : ultimo.bien
        ? `La automática de cada noche: ${haceCuanto(ultimo.bien)}`
        : 'La automática de cada noche todavía no se hace';

  return (
    <Tarjeta style={styles.tarjeta}>
      <IrA primero Icono={Link2} texto={muse ? 'Muse' : 'Conectar con Muse'} detalle={muse ? 'Conectado' : 'Para que lleve tus anuncios al día'} onPress={() => router.push('/muse')} />
      <IrA Icono={FileUp} texto="Traer ventas de una lista" detalle="De Excel, de Muse o de una copia" onPress={() => router.push('/importar')} />
      <IrA Icono={FileDown} texto={preparando ? 'Preparando…' : 'Guardar una copia en el celular'} detalle={respaldo} onPress={() => void guardarCopia()} />
      <MensajeError error={error} />
      <IrA Icono={Activity} texto="Estado de las fuentes" detalle="Qué está fallando y cuántas búsquedas quedan" onPress={() => router.push('/estado')} />
    </Tarjeta>
  );
}

function Interruptor({ nombre, detalle, valor, apagado = false, onCambio }: { nombre: string; detalle: string; valor: boolean; apagado?: boolean; onCambio: (si: boolean) => void }) {
  const theme = useTheme();
  return (
    <View style={styles.contador}>
      <View style={{ flex: 1 }}>
        <ThemedText type="cuerpoFuerte">{nombre}</ThemedText>
        <ThemedText type="chico" themeColor="textoSecundario">
          {detalle}
        </ThemedText>
      </View>
      <Switch
        accessibilityLabel={nombre}
        disabled={apagado}
        value={valor}
        onValueChange={onCambio}
        trackColor={{ true: theme.primario, false: theme.borde }}
        thumbColor="#FFFFFF"
      />
    </View>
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
          <ThemedText type="cuerpoFuerte">{nombre}</ThemedText>
          {detalle ? (
            <ThemedText type="chico" themeColor="textoSecundario">
              {detalle}
            </ThemedText>
          ) : null}
        </View>
        <View style={[styles.numero, { borderColor: mal ? theme.peligro : theme.superficieAlta, backgroundColor: theme.superficieAlta }]}>
          <Mover etiqueta={`Bajar ${nombre}`} Icono={Minus} apagado={valor <= minimo} onPress={() => mover(-paso)} />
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
          <Mover etiqueta={`Subir ${nombre}`} Icono={Plus} apagado={valor >= maximo} onPress={() => mover(paso)} />
        </View>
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
      style={({ pressed }) => [styles.mover, { opacity: apagado ? 0.3 : pressed ? 0.5 : 1 }]}>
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
  tarjeta: {
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
  },
  contador: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: TocableMinimo + 12,
  },
  mover: {
    width: 44,
    height: TocableMinimo,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numero: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: TocableMinimo,
    borderWidth: 1,
    borderRadius: Radius.pildora,
  },
  entrada: {
    width: 32,
    minHeight: TocableMinimo,
    padding: 0,
    textAlign: 'center',
    fontFamily: Fonts.seminegrita,
    fontSize: 16,
  },
  guardado: {
    minHeight: TocableMinimo,
    justifyContent: 'center',
  },
});
