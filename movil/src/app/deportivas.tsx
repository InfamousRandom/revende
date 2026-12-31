import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { BadgeCheck, Camera, PencilLine, RefreshCw, Search, Trophy, WifiOff, X } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PantallaVacia } from '@/components/pantalla-vacia';
import { ThemedText } from '@/components/themed-text';
import { Boton, Destacado, Pildora, Tarjeta, VerAnuncio } from '@/components/ui';
import { Fonts, IconSize, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import * as api from '@/datos/api';
import type { PreciosDeportiva, TarjetaDeportiva } from '@/datos/api';
import {
  actualizarGuardada,
  coincidencias,
  filtrar,
  guardarTarjeta,
  idDeTarjeta,
  leerGuardada,
  nombreDeTarjeta,
  quitarGuardada,
  useGuardadas,
  type Guardada,
} from '@/datos/deportivas';
import { leerEtiqueta, reducirFoto } from '@/datos/escaneo';
import { fechaYHora, pesos } from '@/datos/formato';
import { useTheme } from '@/hooks/use-theme';

type Vista = {
  tarjeta: TarjetaDeportiva;
  foto: string | null;
  verificada: boolean;
  precios: PreciosDeportiva | null;
  cargando: boolean;
  /** Son los precios guardados en el celular, no los de este momento. */
  guardada: boolean;
  error: string | null;
};
type Estado =
  | { paso: 'inicio' }
  | { paso: 'leyendo' }
  | { paso: 'falla'; error: string; parecidas: Guardada[] }
  | { paso: 'corrigiendo'; vista: Vista }
  | { paso: 'tarjeta'; vista: Vista };

const VISIBLES = 4;
const MAX_VERSIONES = 8;
const MAX_LISTA = 60;
const NUEVA: TarjetaDeportiva = { jugador: '', anio: '', coleccion: '', numero: '', autografo: false, reliquia: false, nota: null, version: '' };
const completa = (t: TarjetaDeportiva) => Boolean(t.jugador && t.anio && t.coleccion && t.numero);

/**
 * Tarjetas deportivas: por foto (frente y reverso) o escribiendo los datos. Los precios son lo que piden
 * hoy en eBay, por versión y calificación; lo ya buscado se queda en el celular para verlo sin conexión.
 */
export default function Deportivas() {
  const p = useLocalSearchParams<{ foto?: string; extra?: string }>();
  const theme = useTheme();
  const [estado, setEstado] = useState<Estado>(p.foto ? { paso: 'leyendo' } : { paso: 'inicio' });

  const buscar = useCallback(async (tarjeta: TarjetaDeportiva, foto: string | null, verificada: boolean) => {
    const vista: Vista = { tarjeta, foto, verificada, precios: null, cargando: true, guardada: false, error: null };
    setEstado({ paso: 'tarjeta', vista });
    const r = await api.preciosDeportiva(tarjeta);
    if (r.ok) {
      setEstado({ paso: 'tarjeta', vista: { ...vista, cargando: false, precios: r.datos } });
      if (r.datos.ofertas.length) void guardarTarjeta(tarjeta, r.datos, foto, verificada);
      return;
    }
    const antes = await leerGuardada(idDeTarjeta(tarjeta));
    setEstado({
      paso: 'tarjeta',
      vista: { ...vista, cargando: false, precios: antes?.precios ?? null, guardada: Boolean(antes), error: r.error },
    });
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
      setEstado({ paso: 'tarjeta', vista: { tarjeta, foto: fotos[0], verificada: false, precios: null, cargando: false, guardada: false, error: null } });
    },
    [buscar],
  );

  // Si viene de la cámara, se lee al abrir. Tomar la foto cuenta como confirmación.
  useEffect(() => {
    if (p.foto) void Promise.resolve([p.foto, p.extra].filter((f): f is string => Boolean(f))).then(leer);
  }, [p.foto, p.extra, leer]);

  const reintentar = () => {
    setEstado({ paso: 'leyendo' });
    void leer([p.foto, p.extra].filter((f): f is string => Boolean(f)));
  };
  const abrir = (g: Guardada) =>
    setEstado({
      paso: 'tarjeta',
      vista: { tarjeta: g.tarjeta, foto: g.foto, verificada: g.verificada, precios: g.precios, cargando: false, guardada: true, error: null },
    });
  const tomarFoto = () => router.replace({ pathname: '/capturar', params: { modo: 'deportivas' } });
  const alInicio = () => setEstado({ paso: 'inicio' });

  return (
    <SafeAreaView style={[styles.contenedor, { backgroundColor: theme.fondo }]}>
      <View style={styles.barraSuperior}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cerrar"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/buscar'))}
          style={({ pressed }) => [styles.circular, { backgroundColor: theme.superficie, opacity: pressed ? 0.6 : 1 }]}>
          <X size={IconSize.md} color={theme.texto} />
        </Pressable>
        <ThemedText type="cuerpoFuerte">Tarjetas deportivas</ThemedText>
        <View style={styles.circular} />
      </View>

      {estado.paso === 'inicio' ? <Inicio onFoto={tomarFoto} onAbrir={abrir} onBuscar={(t) => buscar(t, null, true)} /> : null}

      {estado.paso === 'leyendo' ? (
        <View style={styles.centrado} accessibilityLiveRegion="polite">
          {p.foto ? <Image source={{ uri: p.foto }} style={styles.fotoGrande} contentFit="contain" accessibilityLabel="Tu foto" /> : null}
          <ActivityIndicator color={theme.primario} />
          <ThemedText themeColor="textoSecundario">Leyendo la tarjeta…</ThemedText>
        </View>
      ) : null}

      {estado.paso === 'falla' ? (
        <ScrollView contentContainerStyle={styles.contenido}>
          <PantallaVacia Icono={estado.parecidas.length ? WifiOff : Trophy} titulo="No se pudo identificar" texto={estado.error} />
          {estado.parecidas.length ? (
            <View style={{ gap: Spacing.sm }}>
              <ThemedText type="cuerpoFuerte">¿Es una de tus guardadas?</ThemedText>
              {estado.parecidas.map((g) => (
                <FilaGuardada key={g.id} g={g} onAbrir={() => abrir(g)} />
              ))}
            </View>
          ) : null}
          <Boton texto="Intentar de nuevo" Icono={RefreshCw} onPress={reintentar} />
          <Boton texto="Tomar otra foto" variante="secundario" Icono={Camera} onPress={tomarFoto} />
          <Boton texto="Escribir los datos" variante="secundario" Icono={PencilLine} onPress={alInicio} />
        </ScrollView>
      ) : null}

      {estado.paso === 'corrigiendo' ? (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
            <Formulario inicial={estado.vista.tarjeta} onBuscar={(t) => buscar(t, estado.vista.foto, true)} />
            <Boton texto="Cancelar" variante="secundario" onPress={() => setEstado({ paso: 'tarjeta', vista: estado.vista })} />
          </ScrollView>
        </KeyboardAvoidingView>
      ) : null}

      {estado.paso === 'tarjeta' ? (
        <Detalle
          vista={estado.vista}
          onCambio={(vista) => {
            setEstado({ paso: 'tarjeta', vista });
            actualizarGuardada(idDeTarjeta(vista.tarjeta), { tarjeta: vista.tarjeta, verificada: vista.verificada });
          }}
          onCorregir={() => setEstado({ paso: 'corrigiendo', vista: estado.vista })}
          onActualizar={() => buscar(estado.vista.tarjeta, estado.vista.foto, estado.vista.verificada)}
          onReverso={() =>
            router.replace({ pathname: '/capturar', params: { modo: 'deportivas', foto: estado.vista.foto ?? '' } })
          }
          reverso={p.extra || null}
        />
      ) : null}
    </SafeAreaView>
  );
}

function Inicio({ onFoto, onAbrir, onBuscar }: { onFoto: () => void; onAbrir: (g: Guardada) => void; onBuscar: (t: TarjetaDeportiva) => void }) {
  const theme = useTheme();
  const guardadas = useGuardadas();
  const [filtro, setFiltro] = useState('');
  const visibles = filtrar(guardadas, filtro);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
        <Boton texto="Tomar foto (frente y reverso)" Icono={Camera} onPress={onFoto} />
        <Formulario inicial={NUEVA} onBuscar={onBuscar} />

        {guardadas.length ? (
          <View style={{ gap: Spacing.sm }}>
            <ThemedText type="cuerpoFuerte">Guardadas ({guardadas.length})</ThemedText>
            <ThemedText type="chico" themeColor="textoTenue">
              Se ven sin conexión, con el precio del día en que las buscaste.
            </ThemedText>
            {guardadas.length > 5 ? (
              <TextInput
                accessibilityLabel="Filtrar guardadas"
                value={filtro}
                onChangeText={setFiltro}
                placeholder="Filtrar por jugador, año o colección"
                placeholderTextColor={theme.textoTenue}
                autoCorrect={false}
                style={[styles.entrada, { color: theme.texto, backgroundColor: theme.superficie, borderColor: theme.borde }]}
              />
            ) : null}
            {visibles.slice(0, MAX_LISTA).map((g) => (
              <FilaGuardada key={g.id} g={g} onAbrir={() => onAbrir(g)} onQuitar={() => quitarGuardada(g.id)} />
            ))}
            {visibles.length > MAX_LISTA ? (
              <ThemedText type="chico" themeColor="textoTenue">
                Hay {visibles.length - MAX_LISTA} más. Escribe arriba para encontrarlas.
              </ThemedText>
            ) : null}
            {filtro && !visibles.length ? <ThemedText themeColor="textoSecundario">Ninguna guardada coincide.</ThemedText> : null}
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function FilaGuardada({ g, onAbrir, onQuitar }: { g: Guardada; onAbrir: () => void; onQuitar?: () => void }) {
  const theme = useTheme();
  const grupo = g.precios.grupos.find((x) => x.version === g.tarjeta.version && x.nota === g.tarjeta.nota);
  const precio = grupo?.rango ? pesos(grupo.rango.mediana) : 'Sin precio';
  return (
    <View style={[styles.fila, { backgroundColor: theme.superficie }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${nombreDeTarjeta(g.tarjeta)}, ${precio}`}
        onPress={onAbrir}
        style={({ pressed }) => [styles.filaDatos, { opacity: pressed ? 0.7 : 1 }]}>
        <Foto uri={g.foto} chica />
        <View style={{ flex: 1, gap: 2 }}>
          <ThemedText type="cuerpoFuerte" numberOfLines={1}>
            {g.tarjeta.jugador}
          </ThemedText>
          <ThemedText type="chico" themeColor="textoTenue" numberOfLines={2}>
            {[g.tarjeta.anio, g.tarjeta.coleccion, `#${g.tarjeta.numero}`, g.tarjeta.version, g.tarjeta.nota].filter(Boolean).join(' · ')}
          </ThemedText>
          <ThemedText type="etiqueta" themeColor="textoTenue">
            {fechaYHora(g.precios.fecha)}
          </ThemedText>
        </View>
        <ThemedText type="cuerpoFuerte" style={{ color: grupo?.rango ? theme.dinero : theme.textoTenue }}>
          {precio}
        </ThemedText>
      </Pressable>
      {onQuitar ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Quitar ${g.tarjeta.jugador} de guardadas`}
          onPress={onQuitar}
          style={({ pressed }) => [styles.quitar, { opacity: pressed ? 0.6 : 1 }]}>
          <X size={IconSize.sm} color={theme.textoTenue} />
        </Pressable>
      ) : null}
    </View>
  );
}

function Foto({ uri, chica }: { uri: string | null; chica?: boolean }) {
  const theme = useTheme();
  const estilo = [chica ? styles.fotoChica : styles.foto, { backgroundColor: theme.superficieAlta }];
  return uri ? (
    <Image source={{ uri }} style={estilo} contentFit="cover" />
  ) : (
    <View style={[estilo, styles.fotoVacia]}>
      <Trophy size={IconSize.md} color={theme.textoTenue} strokeWidth={1.5} />
    </View>
  );
}

const CAMPOS: { id: 'jugador' | 'anio' | 'coleccion' | 'numero'; etiqueta: string; ejemplo: string; error: string }[] = [
  { id: 'jugador', etiqueta: 'Jugador', ejemplo: 'Ej. Lionel Messi', error: 'Escribe el nombre del jugador' },
  { id: 'coleccion', etiqueta: 'Colección', ejemplo: 'Ej. Panini Prizm', error: 'Escribe la colección, como Panini Prizm o Topps Chrome' },
  { id: 'anio', etiqueta: 'Año', ejemplo: 'Ej. 2019-20', error: 'Escribe el año, como 2022 o 2019-20' },
  { id: 'numero', etiqueta: 'Número', ejemplo: 'Ej. 7 o US250', error: 'Escribe el número; casi siempre viene en el reverso' },
];

function Formulario({ inicial, onBuscar }: { inicial: TarjetaDeportiva; onBuscar: (t: TarjetaDeportiva) => void }) {
  const theme = useTheme();
  const [datos, setDatos] = useState(inicial);
  const [revisado, setRevisado] = useState(false);
  const falta = (id: (typeof CAMPOS)[number]['id']) => (id === 'anio' ? !/^(19|20)\d{2}([-/]\d{2,4})?$/.test(datos.anio.trim()) : !datos[id].trim());

  const enviar = () => {
    setRevisado(true);
    if (CAMPOS.some((c) => falta(c.id))) return;
    onBuscar({ ...datos, jugador: datos.jugador.trim(), coleccion: datos.coleccion.trim(), anio: datos.anio.trim(), numero: datos.numero.replace(/^#\s*/, '').trim() });
  };
  const campo = (c: (typeof CAMPOS)[number]) => (
    <View key={c.id} style={{ flex: 1, gap: Spacing.xs }}>
      <ThemedText type="chico" themeColor="textoSecundario">
        {c.etiqueta}
      </ThemedText>
      <TextInput
        accessibilityLabel={c.etiqueta}
        value={datos[c.id]}
        onChangeText={(t) => setDatos((d) => ({ ...d, [c.id]: t }))}
        placeholder={c.ejemplo}
        placeholderTextColor={theme.textoTenue}
        autoCorrect={false}
        autoCapitalize={c.id === 'numero' ? 'characters' : 'words'}
        maxLength={c.id === 'numero' ? 12 : 60}
        returnKeyType="search"
        onSubmitEditing={enviar}
        style={[
          styles.entrada,
          { color: theme.texto, backgroundColor: theme.superficie, borderColor: revisado && falta(c.id) ? theme.peligro : theme.borde },
        ]}
      />
      {revisado && falta(c.id) ? (
        <ThemedText type="etiqueta" accessibilityRole="alert" style={{ color: theme.peligro }}>
          {c.error}
        </ThemedText>
      ) : null}
    </View>
  );

  return (
    <View style={{ gap: Spacing.md }}>
      {CAMPOS.slice(0, 2).map(campo)}
      <View style={{ flexDirection: 'row', gap: Spacing.md }}>{CAMPOS.slice(2).map(campo)}</View>
      <Boton texto="Buscar precios" variante="secundario" Icono={Search} onPress={enviar} />
    </View>
  );
}

function Detalle({
  vista,
  onCambio,
  onCorregir,
  onActualizar,
  onReverso,
  reverso,
}: {
  vista: Vista;
  onCambio: (v: Vista) => void;
  onCorregir: () => void;
  onActualizar: () => void;
  onReverso: () => void;
  reverso: string | null;
}) {
  const theme = useTheme();
  const { tarjeta: t, precios, verificada, cargando, error, guardada, foto } = vista;
  const faltaReverso = !cargando && !precios && !error && !verificada;

  const comprar = () =>
    router.push({
      pathname: '/registrar',
      params: {
        nombre: nombreDeTarjeta(t),
        marca: t.coleccion.split(' ')[0],
        categoria: 'tarjetas deportivas',
        foto: foto ?? '',
        extra: reverso ? JSON.stringify([reverso]) : '',
      },
    });

  return (
    <>
      <ScrollView contentContainerStyle={styles.contenido}>
        <Tarjeta style={styles.encabezado}>
          <Foto uri={foto} />
          <View style={{ flex: 1, gap: Spacing.xs }}>
            {verificada ? (
              <View style={styles.verificada}>
                <BadgeCheck size={IconSize.sm} color={theme.dinero} />
                <ThemedText type="etiqueta" style={{ color: theme.dinero }}>
                  CONFIRMADA
                </ThemedText>
              </View>
            ) : (
              <Destacado texto="APROXIMADO" />
            )}
            <ThemedText type="subtitulo">{t.jugador}</ThemedText>
            <ThemedText themeColor="textoSecundario">{[t.anio, t.coleccion].filter(Boolean).join(' · ')}</ThemedText>
            <ThemedText type="chico" themeColor="textoTenue">
              {[t.numero ? `Número ${t.numero}` : 'Sin número', t.equipo, t.novato ? 'Novato (RC)' : null, t.nota].filter(Boolean).join(' · ')}
            </ThemedText>
          </View>
        </Tarjeta>

        {faltaReverso ? (
          <Tarjeta style={{ gap: Spacing.sm }}>
            <ThemedText type="cuerpoFuerte">{reverso ? 'Faltan datos' : 'Falta el reverso'}</ThemedText>
            <ThemedText themeColor="textoSecundario">
              {reverso
                ? 'No se alcanzó a leer el año o el número. Toma el reverso más de cerca o escribe los datos.'
                : 'El número y el año vienen atrás. Sin ellos saldrían precios de otra tarjeta.'}
            </ThemedText>
          </Tarjeta>
        ) : null}

        {cargando ? (
          <View style={styles.cargando} accessibilityLiveRegion="polite">
            <ActivityIndicator color={theme.primario} />
            <ThemedText themeColor="textoSecundario">Buscando precios en eBay…</ThemedText>
          </View>
        ) : null}

        {error ? (
          <Tarjeta style={{ gap: Spacing.sm }}>
            <ThemedText accessibilityRole="alert" style={{ color: theme.peligro }}>
              {error}
            </ThemedText>
            <Boton texto="Intentar de nuevo" variante="secundario" Icono={RefreshCw} onPress={onActualizar} />
          </Tarjeta>
        ) : null}

        {precios ? (
          <Precios
            key={precios.fecha}
            precios={precios}
            tarjeta={t}
            guardada={guardada}
            onElegir={(cambios) => onCambio({ ...vista, tarjeta: { ...t, ...cambios } })}
            onActualizar={error ? undefined : onActualizar}
          />
        ) : null}
      </ScrollView>

      {cargando ? null : (
        <View style={[styles.barraInferior, { borderTopColor: theme.borde, backgroundColor: theme.fondo }]}>
          <View style={{ flex: 1 }}>
            <Boton texto={faltaReverso ? 'Escribir datos' : 'Corregir'} variante="secundario" onPress={onCorregir} />
          </View>
          <View style={{ flex: 1 }}>
            {faltaReverso ? (
              <Boton texto="Tomar reverso" onPress={onReverso} />
            ) : verificada ? (
              <Boton texto="Lo compré" onPress={comprar} />
            ) : (
              <Boton texto="Sí, es esta" onPress={() => onCambio({ ...vista, verificada: true })} />
            )}
          </View>
        </View>
      )}
    </>
  );
}

function Precios({
  precios,
  tarjeta,
  guardada,
  onElegir,
  onActualizar,
}: {
  precios: PreciosDeportiva;
  tarjeta: TarjetaDeportiva;
  guardada: boolean;
  onElegir: (cambios: Partial<Pick<TarjetaDeportiva, 'version' | 'nota'>>) => void;
  onActualizar?: () => void;
}) {
  const theme = useTheme();
  const [masVersiones, setMasVersiones] = useState(false);
  const [todas, setTodas] = useState(false);
  const { version, nota } = tarjeta;

  // La versión y la calificación de la tuya siempre se ven, aunque hoy nadie la anuncie.
  const versiones = precios.versiones.some((v) => v.nombre === version) ? precios.versiones : [...precios.versiones, { nombre: version, n: 0 }];
  const cerradas = versiones.filter((v, i) => i < MAX_VERSIONES || v.nombre === version);
  const grupos = precios.grupos.filter((g) => g.version === version && g.n > 0).sort((a, b) => (a.nota ? 1 : 0) - (b.nota ? 1 : 0) || b.n - a.n);
  const notas = grupos.some((g) => g.nota === nota) ? grupos : [{ version, nota, n: 0, rango: null }, ...grupos];
  const grupo = notas.find((g) => g.nota === nota)!;

  const suyas = precios.ofertas.filter((o) => !o.aviso && o.version === version && o.nota === nota);
  const noCuentan = precios.ofertas.filter((o) => o.aviso);
  const visibles = todas ? [...suyas, ...noCuentan].slice(0, MAX_LISTA) : suyas.slice(0, VISIBLES);
  const hayMas = suyas.length > VISIBLES || noCuentan.length > 0;

  return (
    <>
      <Tarjeta style={{ gap: Spacing.xs }}>
        <ThemedText type="chico" themeColor="textoSecundario">
          {version || 'Normal'} · {nota ?? 'suelta'}, precio típico
        </ThemedText>
        {grupo.rango ? (
          <>
            <ThemedText type="titulo" style={{ color: theme.dinero }}>
              {pesos(grupo.rango.mediana)}
            </ThemedText>
            <ThemedText themeColor="textoSecundario">
              De {pesos(grupo.rango.min)} a {pesos(grupo.rango.max)} · {grupo.n} anuncios
            </ThemedText>
          </>
        ) : (
          <>
            <ThemedText type="subtitulo" themeColor="textoTenue">
              Sin datos suficientes
            </ThemedText>
            <ThemedText themeColor="textoSecundario">
              {grupo.n === 0 ? 'Hoy nadie anuncia una igual.' : `Solo hay ${grupo.n} ${grupo.n === 1 ? 'anuncio' : 'anuncios'}; se necesitan 3 para dar un precio típico.`}
            </ThemedText>
          </>
        )}
        <ThemedText type="etiqueta" themeColor="textoTenue">
          Es lo que piden en eBay, no lo que se vendió. Sin envío ni impuestos
          {precios.tipoCambio ? `; convertido por eBay (≈ $${precios.tipoCambio.toFixed(2)} por dólar)` : ''}.
        </ThemedText>
        <View style={styles.actualizado}>
          {guardada ? <WifiOff size={14} color={theme.textoTenue} /> : null}
          <ThemedText type="etiqueta" themeColor="textoTenue" style={{ flex: 1 }}>
            {guardada ? 'Guardado en tu celular el ' : 'Consultado el '}
            {fechaYHora(precios.fecha)}
          </ThemedText>
        </View>
        {guardada && onActualizar ? <Boton texto="Actualizar precios" variante="secundario" Icono={RefreshCw} onPress={onActualizar} /> : null}
      </Tarjeta>

      <View style={{ gap: Spacing.sm }}>
        <ThemedText type="cuerpoFuerte">¿Qué versión es?</ThemedText>
        <ThemedText type="chico" themeColor="textoSecundario">
          El color o acabado cambia mucho el precio. Compárala con las fotos de los anuncios.
        </ThemedText>
        <View style={styles.pildoras}>
          {(masVersiones ? versiones : cerradas).map((v) => (
            <Pildora key={v.nombre || 'normal'} texto={`${v.nombre || 'Normal'} (${v.n})`} activa={v.nombre === version} onPress={() => onElegir({ version: v.nombre })} />
          ))}
          {versiones.length > cerradas.length ? (
            <Pildora texto={masVersiones ? 'Ver menos' : `Ver ${versiones.length - cerradas.length} más`} activa={false} onPress={() => setMasVersiones((v) => !v)} />
          ) : null}
        </View>
      </View>

      <View style={{ gap: Spacing.sm }}>
        <ThemedText type="cuerpoFuerte">¿Está calificada?</ThemedText>
        <View style={styles.pildoras}>
          {notas.map((g) => (
            <Pildora key={g.nota ?? 'suelta'} texto={`${g.nota ?? 'No, suelta'} (${g.n})`} activa={g.nota === nota} onPress={() => onElegir({ nota: g.nota })} />
          ))}
        </View>
      </View>

      <View style={{ gap: Spacing.sm }}>
        <ThemedText type="cuerpoFuerte">Anuncios ({grupo.n})</ThemedText>
        {visibles.map((o, i) => (
          <Pressable
            key={`${o.link}-${i}`}
            accessibilityRole="link"
            accessibilityLabel={`Ver anuncio: ${o.titulo}, ${pesos(o.precio)}${o.aviso ? `, no cuenta: ${o.aviso}` : ''}`}
            onPress={() => Linking.openURL(o.link)}
            style={({ pressed }) => [styles.oferta, { backgroundColor: theme.superficie, opacity: pressed ? 0.7 : o.aviso ? 0.6 : 1 }]}>
            {o.imagen ? <Image source={{ uri: o.imagen }} style={[styles.fotoOferta, { backgroundColor: theme.superficieAlta }]} contentFit="cover" /> : null}
            <View style={{ flex: 1, gap: 2 }}>
              <ThemedText type="chico" numberOfLines={2}>
                {o.titulo}
              </ThemedText>
              <ThemedText type="etiqueta" themeColor="textoTenue">
                {[o.aviso, o.dolares ? `${o.dolares} USD` : null, o.envio ? `envío ${pesos(o.envio)}` : null].filter(Boolean).join(' · ')}
              </ThemedText>
              <VerAnuncio />
            </View>
            <ThemedText type="cuerpoFuerte">{pesos(o.precio)}</ThemedText>
          </Pressable>
        ))}
        {hayMas ? (
          <Boton
            texto={todas ? 'Ver menos' : noCuentan.length ? `Ver todos, con ${noCuentan.length} que no ${noCuentan.length === 1 ? 'cuenta' : 'cuentan'}` : `Ver los ${suyas.length}`}
            variante="secundario"
            onPress={() => setTodas((v) => !v)}
          />
        ) : null}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    flex: 1,
  },
  barraSuperior: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
  },
  circular: {
    width: TocableMinimo,
    height: TocableMinimo,
    borderRadius: Radius.pildora,
    alignItems: 'center',
    justifyContent: 'center',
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
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.xl,
  },
  encabezado: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  verificada: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  foto: {
    width: 84,
    height: 118,
    borderRadius: Radius.sm,
  },
  fotoChica: {
    width: 44,
    height: 62,
    borderRadius: Radius.sm,
  },
  fotoGrande: {
    width: 180,
    height: 252,
    borderRadius: Radius.md,
  },
  fotoVacia: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radius.md,
  },
  filaDatos: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
  },
  quitar: {
    width: TocableMinimo,
    height: TocableMinimo,
    alignItems: 'center',
    justifyContent: 'center',
  },
  entrada: {
    minHeight: TocableMinimo,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    fontFamily: Fonts.regular,
    fontSize: 16,
  },
  pildoras: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  actualizado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  oferta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.md,
  },
  fotoOferta: {
    width: 48,
    height: 67,
    borderRadius: Radius.sm,
  },
  barraInferior: {
    flexDirection: 'row',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
