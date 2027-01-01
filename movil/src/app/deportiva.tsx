import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FilaDeportiva } from '@/components/buscar-deportivas';
import { Calculadora, useCuenta } from '@/components/calculadora';
import { FotoDeFila, TituloLista } from '@/components/fila';
import { PencilLine, RefreshCw, ScanLine, Trophy, WifiOff } from '@/components/iconos';
import { BarraSuperior } from '@/components/pantalla';
import { PantallaVacia } from '@/components/pantalla-vacia';
import { FormularioDeportiva, PreciosDeTarjeta } from '@/components/precios-deportiva';
import { ThemedText } from '@/components/themed-text';
import { BarraDeAcciones, Boton, BotonRedondo, Seguro, Tarjeta } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import * as api from '@/datos/api';
import type { PreciosDeportiva, TarjetaDeportiva } from '@/datos/api';
import { useArticulos } from '@/datos/articulos';
import { actualizarGuardada, coincidencias, guardarTarjeta, idDeTarjeta, leerGuardada, nombreDeTarjeta, sinAnunciosViejos, VIGENCIA_MS, type Guardada } from '@/datos/deportivas';
import { leerEtiqueta, reducirFoto } from '@/datos/escaneo';
import { fechaCorta, haceCuanto } from '@/datos/formato';
import { abrirCamara } from '@/datos/preferencias';
import { ultimaVenta } from '@/datos/ventas';
import { useTheme } from '@/hooks/use-theme';

type Vista = {
  tarjeta: TarjetaDeportiva;
  foto: string | null;
  verificada: boolean;
  precios: PreciosDeportiva | null;
  /** Se están pidiendo los de ahora. */
  cargando: boolean;
  error: string | null;
};
type Estado =
  | { paso: 'leyendo' }
  | { paso: 'falla'; error: string; parecidas: Guardada[] }
  | { paso: 'corrigiendo'; vista: Vista }
  | { paso: 'tarjeta'; vista: Vista };

const completa = (t: TarjetaDeportiva) => Boolean(t.jugador && t.anio && t.coleccion && t.numero);

/**
 * Una tarjeta deportiva con lo que piden por ella en eBay, por versión y calificación. Llega de la cámara (frente y reverso), de
 * sus datos escritos o de las ya buscadas, que se quedan en el celular para verlas sin conexión.
 */
export default function Deportiva() {
  const p = useLocalSearchParams<{ foto?: string; extra?: string; tarjeta?: string; guardada?: string }>();
  const theme = useTheme();
  const [estado, setEstado] = useState<Estado>({ paso: 'leyendo' });

  const buscar = useCallback(async (tarjeta: TarjetaDeportiva, foto: string | null, verificada: boolean) => {
    // Mientras contestan, los de la última vez.
    const antes = await leerGuardada(idDeTarjeta(tarjeta));
    const vista: Vista = { tarjeta, foto: foto ?? antes?.foto ?? null, verificada, precios: antes ? sinAnunciosViejos(antes.precios) : null, cargando: true, error: null };
    setEstado({ paso: 'tarjeta', vista });
    const r = await api.preciosDeportiva(tarjeta);
    // Si entre tanto se corrigió o se eligió otra versión, eso se respeta.
    setEstado((e) => {
      if (e.paso !== 'tarjeta' || idDeTarjeta(e.vista.tarjeta) !== idDeTarjeta(tarjeta)) return e;
      return { paso: 'tarjeta', vista: { ...e.vista, cargando: false, ...(r.ok ? { precios: r.datos } : { error: r.error }) } };
    });
    if (r.ok && r.datos.ofertas.length) void guardarTarjeta(tarjeta, r.datos, foto, verificada);
  }, []);

  const leer = useCallback(
    async (fotos: string[]) => {
      const reducidas = await Promise.all(fotos.map((f) => reducirFoto(f)));
      const r = await api.identificarDeportiva(reducidas);
      if (!r.ok) {
        const lineas = (await Promise.all(reducidas.map((f) => leerEtiqueta(f)))).flatMap((l) => l ?? []);
        const error = r.status === 0 ? 'No hay señal para identificar la tarjeta.' : r.error;
        return setEstado({ paso: 'falla', error, parecidas: await coincidencias(lineas) });
      }
      const tarjeta = r.datos.tarjeta;
      if (!tarjeta) {
        return setEstado({ paso: 'falla', error: 'No se reconoce una tarjeta deportiva en la foto. Tómala de frente, completa y sin reflejos.', parecidas: [] });
      }
      // Solo con el frente la IA se equivoca de año o de número: no se buscan precios de otra tarjeta.
      // Las calificadas sí traen todo en la etiqueta de la funda.
      if (completa(tarjeta) && (fotos.length > 1 || tarjeta.nota)) return buscar(tarjeta, fotos[0], false);
      setEstado({ paso: 'tarjeta', vista: { tarjeta, foto: fotos[0], verificada: false, precios: null, cargando: false, error: null } });
    },
    [buscar],
  );

  const empezar = useCallback(async () => {
    if (p.guardada) {
      const g = await leerGuardada(p.guardada);
      if (!g) return setEstado({ paso: 'falla', error: 'Ya no está en tu celular. Búscala otra vez.', parecidas: [] });
      // Ya son viejos: se ven mientras llegan los de ahora.
      if (Date.now() - Date.parse(g.precios.fecha) > VIGENCIA_MS) return buscar(g.tarjeta, g.foto, g.verificada);
      return setEstado({ paso: 'tarjeta', vista: { tarjeta: g.tarjeta, foto: g.foto, verificada: g.verificada, precios: g.precios, cargando: false, error: null } });
    }
    if (p.tarjeta) return buscar(JSON.parse(p.tarjeta) as TarjetaDeportiva, p.foto || null, true);
    return leer([p.foto, p.extra].filter((f): f is string => Boolean(f)));
  }, [p.guardada, p.tarjeta, p.foto, p.extra, buscar, leer]);

  // Tomar la foto o escribir los datos ya cuenta como confirmar la búsqueda.
  useEffect(() => {
    void Promise.resolve().then(empezar);
  }, [empezar]);

  const otraFoto = () => abrirCamara({ reemplazar: true, modo: 'foto', tipo: 'deportivas' });
  const escribir = () => router.replace({ pathname: '/buscar', params: { tipo: 'deportivas' } });
  const corregir = estado.paso === 'tarjeta' ? () => setEstado({ paso: 'corrigiendo', vista: estado.vista }) : null;

  return (
    <SafeAreaView edges={['top']} style={[styles.contenedor, { backgroundColor: theme.fondo }]}>
      <BarraSuperior titulo={estado.paso === 'corrigiendo' ? 'Corregir los datos' : ''} cerrar>
        {corregir ? <BotonRedondo etiqueta="Corregir los datos" Icono={PencilLine} onPress={corregir} /> : null}
      </BarraSuperior>

      {estado.paso === 'leyendo' ? (
        <View style={styles.centrado} aria-live="polite">
          {p.foto ? <Image source={{ uri: p.foto }} style={styles.fotoGrande} contentFit="contain" accessibilityLabel="Tu foto" /> : null}
          <ActivityIndicator color={theme.primario} />
          {p.foto ? <ThemedText themeColor="textoSecundario">Leyendo la tarjeta…</ThemedText> : null}
        </View>
      ) : null}

      {estado.paso === 'falla' ? (
        <>
          <ScrollView contentContainerStyle={styles.contenido}>
            <PantallaVacia Icono={estado.parecidas.length ? WifiOff : Trophy} titulo="No se pudo identificar" texto={estado.error} />
            {estado.parecidas.length ? <TituloLista texto="¿Es una de las que ya buscaste?" /> : null}
            {estado.parecidas.map((g) => (
              <FilaDeportiva key={g.id} g={g} reemplazar />
            ))}
            {p.foto ? (
              <Boton
                texto="Intentar de nuevo"
                variante="secundario"
                Icono={RefreshCw}
                onPress={() => {
                  setEstado({ paso: 'leyendo' });
                  void empezar();
                }}
              />
            ) : null}
          </ScrollView>
          <BarraDeAcciones>
            <Boton texto="Escribir los datos" variante="secundario" onPress={escribir} />
            <Boton texto="Otra foto" Icono={ScanLine} onPress={otraFoto} />
          </BarraDeAcciones>
        </>
      ) : null}

      {estado.paso === 'corrigiendo' ? (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
            <FormularioDeportiva inicial={estado.vista.tarjeta} onBuscar={(t) => void buscar(t, estado.vista.foto, true)} />
            <Boton texto="Cancelar" variante="secundario" onPress={() => setEstado({ paso: 'tarjeta', vista: estado.vista })} />
          </ScrollView>
        </KeyboardAvoidingView>
      ) : null}

      {estado.paso === 'tarjeta' ? (
        <Detalle
          vista={estado.vista}
          reverso={p.extra || null}
          onCambio={(vista) => {
            setEstado({ paso: 'tarjeta', vista });
            actualizarGuardada(idDeTarjeta(vista.tarjeta), { tarjeta: vista.tarjeta, verificada: vista.verificada });
          }}
          onCorregir={() => corregir?.()}
          onActualizar={() => void buscar(estado.vista.tarjeta, estado.vista.foto, estado.vista.verificada)}
          onReverso={() => abrirCamara({ reemplazar: true, modo: 'foto', tipo: 'deportivas', foto: estado.vista.foto ?? '' })}
          onOtra={otraFoto}
        />
      ) : null}
    </SafeAreaView>
  );
}

function Detalle({
  vista,
  reverso,
  onCambio,
  onCorregir,
  onActualizar,
  onReverso,
  onOtra,
}: {
  vista: Vista;
  reverso: string | null;
  onCambio: (v: Vista) => void;
  onCorregir: () => void;
  onActualizar: () => void;
  onReverso: () => void;
  onOtra: () => void;
}) {
  const theme = useTheme();
  const { articulos } = useArticulos();
  const { tarjeta: t, precios, verificada, cargando, error, foto } = vista;
  const faltaReverso = !cargando && !precios && !error && !verificada;
  const vendida = ultimaVenta(articulos, nombreDeTarjeta(t), true);
  const cuenta = useCuenta(vendida && { precio: vendida.precio, fuente: `Tu última venta, del ${fechaCorta(vendida.fecha)}` }, 'No has vendido una igual: escríbelo');

  const comprar = () =>
    router.push({
      pathname: '/registrar',
      params: {
        nombre: nombreDeTarjeta(t),
        marca: t.coleccion.split(' ')[0],
        categoria: 'tarjetas deportivas',
        precio: cuenta.piden,
        foto: foto ?? '',
        extra: reverso ? JSON.stringify([reverso]) : '',
      },
    });

  return (
    <>
      <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
        <View style={styles.encabezado}>
          {foto ? <Image source={{ uri: foto }} style={[styles.foto, { backgroundColor: theme.superficieAlta }]} contentFit="cover" /> : <FotoDeFila uri={null} Icono={Trophy} />}
          <View style={{ flex: 1, gap: Spacing.xs }}>
            <Seguro verificado={verificada} />
            <ThemedText type="subtitulo" accessibilityRole="header">
              {t.jugador}
            </ThemedText>
            <ThemedText type="chico" themeColor="textoSecundario">
              {[t.anio, t.coleccion, t.numero ? `#${t.numero}` : 'sin número', t.equipo, t.novato ? 'novato (RC)' : null].filter(Boolean).join(' · ')}
            </ThemedText>
          </View>
        </View>

        {faltaReverso ? (
          <Tarjeta style={{ gap: Spacing.xs }}>
            <ThemedText type="cuerpoFuerte">{reverso ? 'Faltan datos' : 'Falta el reverso'}</ThemedText>
            <ThemedText themeColor="textoSecundario">
              {reverso
                ? 'No se alcanzó a leer el año o el número. Toma el reverso más de cerca o escribe los datos.'
                : 'El número y el año vienen atrás. Sin ellos saldrían precios de otra tarjeta.'}
            </ThemedText>
          </Tarjeta>
        ) : (
          <Calculadora {...cuenta} />
        )}

        {cargando ? (
          <View style={styles.cargando} aria-live="polite">
            <ActivityIndicator size="small" color={theme.textoSecundario} />
            <ThemedText type="chico" themeColor="textoSecundario">
              {precios ? `Precios de ${haceCuanto(precios.fecha)}. Actualizando…` : 'Buscando lo que piden en eBay…'}
            </ThemedText>
          </View>
        ) : null}
        {error ? (
          <View style={{ gap: Spacing.sm }}>
            <ThemedText type="chico" accessibilityRole="alert" themeColor={precios ? 'textoSecundario' : 'peligro'}>
              {error}
              {precios ? ` Son los precios de ${haceCuanto(precios.fecha)}.` : ''}
            </ThemedText>
            <Boton texto="Intentar de nuevo" variante="secundario" Icono={RefreshCw} onPress={onActualizar} />
          </View>
        ) : null}
        {precios ? <PreciosDeTarjeta precios={precios} tarjeta={t} onElegir={(cambios) => onCambio({ ...vista, tarjeta: { ...t, ...cambios } })} /> : null}
      </ScrollView>

      {faltaReverso ? (
        <BarraDeAcciones>
          <Boton texto="Escribir datos" variante="secundario" onPress={onCorregir} />
          <Boton texto="Tomar reverso" Icono={ScanLine} onPress={onReverso} />
        </BarraDeAcciones>
      ) : verificada ? (
        <BarraDeAcciones>
          <Boton texto="Escanear otra" variante="secundario" Icono={ScanLine} onPress={onOtra} />
          <Boton texto="La compré" onPress={comprar} />
        </BarraDeAcciones>
      ) : (
        <BarraDeAcciones pregunta="Revisa el año, el número y la versión. ¿Es esta?">
          <Boton texto="No es esta" variante="secundario" onPress={onCorregir} />
          <Boton texto="Sí, es esta" onPress={() => onCambio({ ...vista, verificada: true })} />
        </BarraDeAcciones>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    flex: 1,
  },
  centrado: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.lg,
  },
  contenido: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xxl,
    gap: Spacing.lg,
  },
  cargando: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  encabezado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
  },
  foto: {
    width: 76,
    height: 106,
    borderRadius: Radius.sm,
  },
  fotoGrande: {
    width: 180,
    height: 252,
    borderRadius: Radius.md,
  },
});
