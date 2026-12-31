import { CircleCheck, CircleDashed, Hourglass, KeyRound, TriangleAlert, type LucideIcon } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { PantallaInterior } from '@/components/pantalla';
import { ThemedText } from '@/components/themed-text';
import { AvisoEjemplo, Boton, Tarjeta } from '@/components/ui';
import { IconSize, Radius, Spacing } from '@/constants/theme';
import * as api from '@/datos/api';
import type { EstadoApi, FuenteApi } from '@/datos/api';
import { useArticulos } from '@/datos/articulos';
import { fechaCorta, fechaYHora, haceCuanto } from '@/datos/formato';
import { useTheme } from '@/hooks/use-theme';

const POCAS = 20;
const ORDEN: Record<FuenteApi['situacion'], number> = { falla: 0, 'sin-llave': 1, bien: 2, 'sin-uso': 3 };

/** Qué fuente, IA o tarea falló y cuándo, y cuánto queda de lo que tiene límite. */
export default function Estado() {
  const theme = useTheme();
  const { sonDeEjemplo } = useArticulos();
  const [datos, setDatos] = useState<EstadoApi | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  const recibir = useCallback((r: Awaited<ReturnType<typeof api.leerEstado>>) => {
    setCargando(false);
    if (r.ok) setDatos(r.datos);
    setError(r.ok ? null : r.error);
  }, []);
  useEffect(() => {
    if (sonDeEjemplo) return;
    let vigente = true;
    void api.leerEstado().then((r) => vigente && recibir(r));
    return () => {
      vigente = false;
    };
  }, [sonDeEjemplo, recibir]);
  const recargar = async () => {
    setCargando(true);
    recibir(await api.leerEstado());
  };

  const fallando = datos?.fuentes.filter((f) => f.situacion === 'falla' || f.situacion === 'sin-llave') ?? [];
  const fuentes = [...(datos?.fuentes ?? [])].sort((a, b) => ORDEN[a.situacion] - ORDEN[b.situacion]);

  return (
    <PantallaInterior titulo="Estado de las fuentes">
      <ScrollView
        contentContainerStyle={styles.contenido}
        refreshControl={sonDeEjemplo ? undefined : <RefreshControl refreshing={cargando} onRefresh={recargar} tintColor={theme.primario} />}>
        {sonDeEjemplo ? (
          <>
            <AvisoEjemplo />
            <ThemedText themeColor="textoSecundario">Aquí se ve el estado de las fuentes cuando la app está conectada a tu servidor.</ThemedText>
          </>
        ) : null}
        {error ? (
          <Tarjeta style={{ gap: Spacing.md }}>
            <ThemedText accessibilityRole="alert">{error}</ThemedText>
            <Boton texto={cargando ? 'Consultando…' : 'Reintentar'} variante="secundario" onPress={recargar} />
          </Tarjeta>
        ) : null}
        {!datos && !error && !sonDeEjemplo ? <ActivityIndicator color={theme.primario} style={{ marginTop: Spacing.xxl }} /> : null}

        {datos ? (
          <>
            <Tarjeta style={styles.resumen}>
              {fallando.length ? <TriangleAlert size={IconSize.lg} color={theme.peligro} /> : <CircleCheck size={IconSize.lg} color={theme.dinero} />}
              <View style={{ flex: 1 }}>
                <ThemedText type="subtitulo">{fallando.length ? (fallando.length === 1 ? '1 fuente falló' : `${fallando.length} fuentes fallaron`) : 'Todo funciona'}</ThemedText>
                <ThemedText type="chico" themeColor="textoSecundario">
                  {fallando.length ? fallando.map((f) => f.nombre).join(', ') : 'Ninguna fuente tiene una falla pendiente.'}
                </ThemedText>
              </View>
            </Tarjeta>

            <Tarjeta style={{ gap: Spacing.lg }}>
              <Limite
                titulo="Búsquedas de precios en Google"
                texto={
                  !datos.busquedas
                    ? 'No se pudo saber cuántas quedan.'
                    : datos.busquedas.restantes <= 0
                      ? `Se acabaron las ${datos.busquedas.mensuales} de este mes.`
                      : `Quedan ${datos.busquedas.restantes} de ${datos.busquedas.mensuales}.`
                }
                detalle={datos.busquedas?.renovacion ? `Se renuevan el ${fechaCorta(datos.busquedas.renovacion.slice(0, 10))}. eBay no gasta de estas.` : undefined}
                queda={datos.busquedas ? datos.busquedas.restantes / datos.busquedas.mensuales : undefined}
                pocas={datos.busquedas ? datos.busquedas.restantes <= POCAS : false}
              />
              {datos.ia ? (
                <Limite
                  titulo="IA de respaldo, hoy"
                  texto={datos.ia.respaldoPorcentaje >= 100 ? 'Se acabó lo gratis de hoy.' : `Queda ${100 - Math.round(datos.ia.respaldoPorcentaje)} % de lo gratis.`}
                  detalle={`Hoy se identificaron ${datos.ia.fotosHoy} ${datos.ia.fotosHoy === 1 ? 'foto' : 'fotos'}; ${datos.ia.respaldoHoy} con la de respaldo.`}
                  queda={1 - datos.ia.respaldoPorcentaje / 100}
                  pocas={datos.ia.respaldoPorcentaje >= 90}
                />
              ) : null}
            </Tarjeta>

            <Tarjeta style={{ gap: Spacing.lg }}>
              {fuentes.map((f) => (
                <Fuente key={f.id} f={f} extra={f.aviso ?? f.detalle ?? (f.id === 'guia-pokemon' && datos.guia ? `${datos.guia.cartas.toLocaleString('es-MX')} cartas con precios del ${fechaCorta(datos.guia.fecha.slice(0, 10))}` : null)} />
              ))}
            </Tarjeta>
          </>
        ) : null}
      </ScrollView>
    </PantallaInterior>
  );
}

function Limite({ titulo, texto, detalle, queda, pocas }: { titulo: string; texto: string; detalle?: string; queda?: number; pocas: boolean }) {
  const theme = useTheme();
  const parte = Math.min(1, Math.max(0, queda ?? 0));
  return (
    <View style={{ gap: Spacing.xs }}>
      <ThemedText type="chico" themeColor="textoSecundario">
        {titulo}
      </ThemedText>
      <ThemedText type="cuerpoFuerte" style={pocas ? { color: theme.peligro } : undefined}>
        {texto}
      </ThemedText>
      {queda !== undefined ? (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.barra, { backgroundColor: theme.superficieAlta }]}>
          <View style={[styles.barra, { width: `${parte * 100}%`, backgroundColor: pocas ? theme.peligro : theme.primario }]} />
        </View>
      ) : null}
      {detalle ? (
        <ThemedText type="chico" themeColor="textoTenue">
          {detalle}
        </ThemedText>
      ) : null}
    </View>
  );
}

const CON_AVISO = { Icono: Hourglass, color: 'textoSecundario' } as const;
const SITUACION: Record<FuenteApi['situacion'], { Icono: LucideIcon; color: 'dinero' | 'peligro' | 'textoTenue' }> = {
  bien: { Icono: CircleCheck, color: 'dinero' },
  falla: { Icono: TriangleAlert, color: 'peligro' },
  'sin-llave': { Icono: KeyRound, color: 'peligro' },
  'sin-uso': { Icono: CircleDashed, color: 'textoTenue' },
};

function Fuente({ f, extra }: { f: FuenteApi; extra: string | null }) {
  const theme = useTheme();
  const { Icono, color } = f.aviso ? CON_AVISO : SITUACION[f.situacion];
  return (
    <View style={styles.fuente}>
      <Icono size={IconSize.md} color={theme[color]} />
      <View style={{ flex: 1, gap: 2 }}>
        <ThemedText type="cuerpoFuerte">{f.nombre}</ThemedText>
        <ThemedText type="chico" themeColor="textoSecundario">
          {f.uso}
        </ThemedText>
        {f.situacion === 'falla' && f.falla ? (
          <>
            <ThemedText type="chico" style={{ color: theme.peligro }}>
              Falló el {fechaYHora(f.falla)}
              {f.error ? `: ${f.error}` : ''}
            </ThemedText>
            <ThemedText type="chico" themeColor="textoTenue">
              {f.bien ? `Antes funcionó el ${fechaYHora(f.bien)}` : 'Todavía no ha funcionado'}
            </ThemedText>
          </>
        ) : (
          <ThemedText type="chico" themeColor="textoTenue">
            {f.situacion === 'bien' && f.bien ? `Funcionó ${haceCuanto(f.bien)}` : f.situacion === 'sin-llave' ? 'Falta su llave en Cloudflare' : 'Sin uso registrado'}
            {f.situacion === 'bien' && f.falla ? ` · la última falla fue el ${fechaYHora(f.falla)}` : ''}
          </ThemedText>
        )}
        {extra ? (
          <ThemedText type="chico" themeColor="textoTenue">
            {extra}
          </ThemedText>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  contenido: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xxl,
    gap: Spacing.lg,
  },
  resumen: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  barra: {
    height: 8,
    borderRadius: Radius.pildora,
  },
  fuente: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
});
