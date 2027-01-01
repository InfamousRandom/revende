import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Calculadora, useCuenta } from '@/components/calculadora';
import { CampoBusqueda } from '@/components/campo-busqueda';
import { ElegirModelo } from '@/components/elegir-modelo';
import { Hoja } from '@/components/hoja';
import { TarjetaAutenticidad, TarjetaInsight } from '@/components/ia';
import { Camera, PencilLine, RefreshCw, ScanLine, Search, WifiOff } from '@/components/iconos';
import { deGoogle, ListaOfertas } from '@/components/ofertas';
import { BarraSuperior } from '@/components/pantalla';
import { PantallaVacia } from '@/components/pantalla-vacia';
import { Plegable } from '@/components/plegable';
import { DeMarketplace, DetalleMedio, useMedio } from '@/components/precio-medio';
import { PreciosVistos } from '@/components/precios-vistos';
import { ThemedText } from '@/components/themed-text';
import { AvisoEjemplo, BarraDeAcciones, Boton, BotonRedondo, Pildora, Seguro, Tarjeta } from '@/components/ui';
import { FUNCIONES } from '@/constants/funciones';
import { IconSize, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import { SIN_ESTADO, type EstadoArticulo } from '@/datos/ajustes';
import type { CapturaApi, PrecioVisto } from '@/datos/api';
import { useArticulos } from '@/datos/articulos';
import { completarResultado, PASOS, recordarModelo, useBusqueda, type Entrada, type FuentePrecio, type Resultado as DatosResultado } from '@/datos/busqueda';
import { precioDeReventa } from '@/datos/decision';
import { fechaCorta, haceCuanto, pesos } from '@/datos/formato';
import { leerElemento } from '@/datos/lote';
import { guardarPendiente, leerPendiente } from '@/datos/pendientes';
import { abrirCamara } from '@/datos/preferencias';
import { confirmarReciente, leerReciente } from '@/datos/recientes';
import { NOMBRE_VERIFICADO } from '@/datos/tipos';
import { useTheme } from '@/hooks/use-theme';

type Parametros = {
  consulta?: string;
  codigo?: string;
  foto?: string;
  extra?: string;
  /** Cuál aparato de la foto, si se ven varios. */
  objeto?: string;
  /** Lo que ya se buscó: hecho sin señal, de un lote o de las búsquedas recientes. */
  pendiente?: string;
  lote?: string;
  reciente?: string;
  /** 'vivo': se abrió desde la cámara en vivo, y al cerrar se regresa a ella. */
  desde?: string;
};

const NADA = { consulta: undefined, codigo: undefined, foto: undefined, extra: undefined, objeto: undefined, pendiente: undefined, reciente: undefined };
// Buscar otro nombre sin perder las fotos ya tomadas (se guardan con el artículo si se compra).
function corregirNombre(consulta: string, foto?: string | null, extra?: string) {
  router.setParams({ ...NADA, consulta, foto: foto ?? undefined, extra });
}

/**
 * Resultado de una búsqueda por foto (`foto`), código de barras (`codigo`) o texto (`consulta`).
 * Nunca muestra un precio sin su fuente.
 */
export default function Resultado() {
  const p = useLocalSearchParams<Parametros>();
  // Artículo del lote: se ve lo que ya se buscó; el modelo se confirma en la lista del lote.
  const delLote = p.lote ? leerElemento(p.lote)?.resultado : undefined;
  if (delLote) return <VistaResultado r={delLote} entrada={{ tipo: 'texto', consulta: delLote.nombre }} soloVer />;
  const reciente = p.reciente ? leerReciente(p.reciente) : undefined;
  if (reciente) {
    const r = reciente.resultado;
    // Lo que solo se reconoció por la foto se vuelve a reconocer; su nombre todavía no es seguro.
    const actualizar = () =>
      router.setParams({ ...NADA, ...(!r.verificado && r.foto ? { foto: r.foto } : r.codigo ? { codigo: r.codigo, foto: r.foto ?? undefined } : { consulta: r.nombre, foto: r.foto ?? undefined }) });
    return <VistaResultado key={reciente.id} r={r} entrada={{ tipo: 'texto', consulta: r.nombre }} deAntes={reciente.fecha} onActualizar={actualizar} />;
  }
  const guardada = p.pendiente ? leerPendiente(p.pendiente) : undefined;
  if (guardada?.resultado) {
    const extraGuardado = guardada.entrada.tipo === 'foto' ? JSON.stringify(guardada.entrada.extra ?? []) : undefined;
    return <VistaResultado r={completarResultado(guardada.resultado)} entrada={guardada.entrada} extra={extraGuardado} />;
  }
  const entrada: Entrada = p.consulta
    ? { tipo: 'texto', consulta: p.consulta }
    : p.codigo
      ? { tipo: 'codigo', codigo: p.codigo }
      : { tipo: 'foto', uri: p.foto ?? '', extra: leerExtra(p.extra), objeto: Number(p.objeto) || 0 };
  const clave = p.consulta ?? p.codigo ?? p.foto ?? '';
  return <Flujo key={`${entrada.tipo}:${clave}:${p.objeto ?? ''}:${p.consulta ? '' : (p.extra ?? '')}`} entrada={entrada} foto={p.foto} extra={p.extra} />;
}

function leerExtra(extra?: string): string[] {
  try {
    return extra ? (JSON.parse(extra) as string[]) : [];
  } catch {
    return [];
  }
}

function Flujo({ entrada, foto, extra }: { entrada: Entrada; foto?: string; extra?: string }) {
  const { sonDeEjemplo } = useArticulos();
  const { paso, resultado, deAntes, error, sinConexion } = useBusqueda(entrada, sonDeEjemplo);

  if (!resultado) return error ? <Falla error={error} entrada={entrada} foto={foto} extra={extra} sinConexion={sinConexion} /> : <Esperando entrada={entrada} paso={paso} foto={foto} />;
  // Al corregir el nombre se busca por texto, pero la foto sigue siendo la del artículo.
  return <VistaResultado r={foto ? { ...resultado, foto: entrada.tipo === 'foto' ? resultado.foto : foto } : resultado} entrada={entrada} extra={extra} deAntes={deAntes} sinSenal={sinConexion} />;
}

/** Cerrar regresa a la cámara en vivo si de ahí se abrió; si no, al principio. */
function Cerrar({ children }: { children?: React.ReactNode }) {
  const { desde } = useLocalSearchParams<Parametros>();
  return (
    <BarraSuperior cerrar onSalir={() => (desde === 'vivo' || !router.canDismiss() ? (router.canGoBack() ? router.back() : router.replace('/')) : router.dismissAll())}>
      {children}
    </BarraSuperior>
  );
}

/** Mientras se sabe qué es: la misma forma del resultado, para que no brinque al llegar. */
function Esperando({ entrada, paso, foto }: { entrada: Entrada; paso: number; foto?: string }) {
  const theme = useTheme();
  const pasos = PASOS[entrada.tipo];
  const uri = entrada.tipo === 'foto' ? entrada.uri : foto;
  return (
    <SafeAreaView edges={['top']} style={[styles.contenedor, { backgroundColor: theme.fondo }]}>
      <Cerrar />
      <View style={styles.contenido}>
        <View style={styles.encabezado}>
          {uri ? <Image source={{ uri }} style={[styles.foto, { backgroundColor: theme.superficie }]} contentFit="cover" /> : null}
          <View style={{ flex: 1, gap: Spacing.sm }}>
            <ThemedText type="subtitulo" aria-live="polite">
              {pasos[Math.min(paso, pasos.length - 1)]}…
            </ThemedText>
            <View style={styles.pasos} accessibilityRole="progressbar" aria-valuenow={paso + 1} aria-valuemax={pasos.length}>
              {pasos.map((nombre, i) => (
                <View key={nombre} style={[styles.paso, { backgroundColor: i <= paso ? theme.primario : theme.superficieAlta }]} />
              ))}
            </View>
          </View>
        </View>
        <View style={[styles.hueco, { height: 190, backgroundColor: theme.superficie }]} />
        <View style={[styles.hueco, { height: 260, backgroundColor: theme.superficie }]} />
      </View>
    </SafeAreaView>
  );
}

function Falla({ error, entrada, foto, extra, sinConexion }: { error: string; entrada: Entrada; foto?: string; extra?: string; sinConexion: boolean }) {
  const theme = useTheme();
  const [guardando, setGuardando] = useState(false);
  const [nombre, setNombre] = useState(entrada.tipo === 'texto' ? entrada.consulta : '');
  const guardar = async () => {
    setGuardando(true);
    await guardarPendiente(entrada);
    router.dismissAll();
    router.push('/buscar');
  };
  const deFoto = entrada.tipo === 'foto';
  const uri = deFoto ? entrada.uri : foto;
  const mas = deFoto ? JSON.stringify(entrada.extra ?? []) : extra;
  return (
    <SafeAreaView style={[styles.contenedor, { backgroundColor: theme.fondo }]}>
      <Cerrar />
      <PantallaVacia Icono={sinConexion ? WifiOff : Search} titulo={sinConexion ? 'Sin señal' : 'No encontramos el artículo'} texto={error} />
      <View style={styles.falla}>
        {sinConexion ? <Boton texto={guardando ? 'Guardando…' : 'Buscar cuando vuelva la señal'} ocupado={guardando} onPress={guardar} /> : null}
        <CampoBusqueda
          etiqueta="Escribir el nombre o modelo"
          placeholder="Escribe el nombre o modelo"
          valor={nombre}
          onValor={setNombre}
          onBuscar={(consulta) => corregirNombre(consulta, uri, mas)}
        />
        {sinConexion ? null : (
          <Boton
            texto={deFoto ? 'Tomar otra foto' : 'Tomarle foto'}
            variante="secundario"
            Icono={Camera}
            onPress={() => abrirCamara({ reemplazar: true, modo: 'foto', tipo: 'aparatos', foto: uri, extra: mas })}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

function VistaResultado({
  r,
  entrada,
  extra,
  soloVer = false,
  deAntes = null,
  sinSenal = false,
  onActualizar,
}: {
  r: DatosResultado;
  entrada: Entrada;
  extra?: string;
  soloVer?: boolean;
  /** De cuándo son los precios, si no son de ahora. */
  deAntes?: string | null;
  sinSenal?: boolean;
  onActualizar?: () => void;
}) {
  const theme = useTheme();
  const { sonDeEjemplo } = useArticulos();
  const { desde } = useLocalSearchParams<Parametros>();

  // Lo que se anota aquí mismo se suma a lo que ya se sabía y cuenta para la calculadora.
  const [anotados, setAnotados] = useState<CapturaApi[]>([]);
  const [productoNuevo, setProductoNuevo] = useState<DatosResultado['producto']>(null);
  const capturas = [...anotados, ...r.capturas];
  const [confirmado, setConfirmado] = useState(false);
  const verificado = confirmado ? 'confirmado' : r.verificado;
  const [eligiendo, setEligiendo] = useState(false);
  const [estado, setEstado] = useState<EstadoArticulo>(SIN_ESTADO);
  const medio = useMedio(r.ebay, estado);
  const falta = (f: FuentePrecio) => r.faltan.includes(f);

  // En cuánto lo vendería: tus ventas, lo que viste publicado o usados en Google, hasta que escriba otra cosa.
  const cuenta = useCuenta(
    precioDeReventa({ ...r, capturas }),
    falta('google') || falta('tuyo') ? 'Buscando tus ventas y usados en Google…' : 'Sin ventas tuyas ni usados en Google: escríbelo',
  );

  const fotoOriginal = entrada.tipo === 'foto' ? entrada.uri : r.foto;
  // El mismo nombre solo se confirma; otro distinto recalcula los precios y se recuerda para la próxima.
  const elegirModelo = (nombre: string) => {
    setEligiendo(false);
    if (!sonDeEjemplo) recordarModelo(r, nombre);
    if (nombre.toLowerCase() !== r.nombre.toLowerCase()) return corregirNombre(nombre, r.foto, extra);
    setConfirmado(true);
    confirmarReciente(nombre);
  };
  const leerLaEtiqueta = r.foto
    ? () => {
        setEligiendo(false);
        abrirCamara({ reemplazar: true, modo: 'foto', tipo: 'aparatos', foto: fotoOriginal ?? '', extra: extra ?? '' });
      }
    : undefined;

  const comprar = () =>
    router.push({
      pathname: '/registrar',
      params: {
        nombre: r.nombre,
        marca: r.marca ?? '',
        codigo: r.codigo ?? '',
        categoria: r.categoria ?? '',
        precio: cuenta.piden,
        foto: r.foto ?? '',
        extra: extra ?? '',
        verificado: verificado ?? '',
        condicion: estado.condicion ?? '',
        cargador: estado.cargador ? '1' : '',
        caja: estado.caja ? '1' : '',
      },
    });

  const porElegir = r.sinPrecios && !verificado;
  const detalles = [verificado && (r.foto || r.origen !== 'texto') ? NOMBRE_VERIFICADO[verificado] : null, r.marca, r.lanzamiento ? `Lanzado en ${r.lanzamiento}` : null];
  const ml = r.mercadoLibre?.precios;

  return (
    <SafeAreaView edges={['top']} style={[styles.contenedor, { backgroundColor: theme.fondo }]}>
      <Cerrar>{verificado && !soloVer ? <BotonRedondo etiqueta="No es este: cambiar el artículo" Icono={PencilLine} onPress={() => setEligiendo(true)} /> : null}</Cerrar>

      <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
        {sonDeEjemplo ? <AvisoEjemplo /> : null}

        <View style={styles.encabezado}>
          {r.foto ? <Image source={{ uri: r.foto }} style={[styles.foto, { backgroundColor: theme.superficie }]} contentFit="cover" /> : null}
          <View style={{ flex: 1, gap: Spacing.xs }}>
            {r.foto || r.origen !== 'texto' ? <Seguro verificado={Boolean(verificado)} /> : null}
            <ThemedText type="subtitulo" accessibilityRole="header">
              {r.nombre}
            </ThemedText>
            {detalles.some(Boolean) ? (
              <ThemedText type="chico" themeColor="textoSecundario">
                {detalles.filter(Boolean).join(' · ')}
              </ThemedText>
            ) : null}
          </View>
        </View>

        {deAntes ? <DeCuando fecha={deAntes} actualizando={r.faltan.length > 0} sinSenal={sinSenal} onActualizar={onActualizar} /> : null}
        {r.avisos.map((a) => (
          <ThemedText key={a} type="chico" themeColor="textoSecundario">
            {a}
          </ThemedText>
        ))}

        {r.otrosObjetos.length && !soloVer ? (
          <View style={{ gap: Spacing.sm }}>
            <ThemedText type="chico" themeColor="textoSecundario">
              También se ve en la foto:
            </ThemedText>
            <View style={styles.pildoras}>
              {r.otrosObjetos.map((o) => (
                <Pildora
                  key={o.objeto}
                  texto={o.nombre}
                  activa={false}
                  onPress={() => router.setParams({ ...NADA, foto: fotoOriginal ?? undefined, extra, objeto: String(o.objeto) })}
                />
              ))}
            </View>
          </View>
        ) : null}

        {porElegir ? (
          <Tarjeta style={{ gap: Spacing.md }}>
            <ThemedText type="cuerpoFuerte">{r.sinModelo ? '¿Qué modelo es?' : '¿Cuál es exactamente?'}</ThemedText>
            <ElegirModelo r={r} onElegir={elegirModelo} onEtiqueta={leerLaEtiqueta} />
            <ThemedText type="chico" themeColor="textoSecundario">
              Buscamos precios en cuanto lo elijas. Sin el modelo saldrían los de otros aparatos.
            </ThemedText>
          </Tarjeta>
        ) : null}

        {r.sinPrecios ? null : (
          <>
            <Calculadora {...cuenta} />

            <Tarjeta style={styles.fuentes}>
              {r.tusVentas ? (
                <Plegable
                  primero
                  titulo="Tus ventas"
                  detalle={[
                    `${r.tusVentas.rango.n} ${r.tusVentas.rango.n === 1 ? 'venta' : 'ventas'}`,
                    r.tusVentas.rango.n > 1 ? `de ${pesos(r.tusVentas.rango.min)} a ${pesos(r.tusVentas.rango.max)}` : null,
                    r.tusVentas.diasMediana != null ? `se vende en ~${r.tusVentas.diasMediana} días` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  valor={pesos(r.tusVentas.rango.mediana)}
                  color="dinero"
                  cargando={falta('tuyo')}
                />
              ) : null}
              <Plegable
                primero={!r.tusVentas}
                titulo="Usados en eBay"
                detalle={falta('ebay') && !r.ebay ? 'Precio medio' : medio.deCuantos}
                valor={medio.precio != null ? pesos(medio.precio) : falta('ebay') ? null : 'Sin datos'}
                color={medio.precio != null ? 'dinero' : 'textoTenue'}
                cargando={falta('ebay')}>
                {r.ebay ? <DetalleMedio ebay={r.ebay} estado={estado} onEstado={setEstado} /> : null}
              </Plegable>
              <DeMarketplace datos={r.marketplace} />
              <DeGoogle titulo="Usados en Google" datos={r.usados} falta={falta('google')} cambio={cambioDe(r.historial, 'usado')} />
              <DeGoogle titulo="Nuevos en Google" datos={r.nuevos} falta={falta('google')} cambio={cambioDe(r.historial, 'nuevo')} />
              {ml?.length ? (
                <Plegable titulo="Nuevos en Mercado Libre" detalle={`${r.mercadoLibre!.total} ${r.mercadoLibre!.total === 1 ? 'publicación' : 'publicaciones'} del catálogo`} valor={pesos(ml[0].precio)} color="dinero">
                  <ThemedText type="chico" themeColor="textoSecundario">
                    De {pesos(ml[0].precio)} a {pesos(ml[ml.length - 1].precio)}.
                  </ThemedText>
                  <Boton texto="Ver anuncio" variante="secundario" onPress={() => void Linking.openURL(r.mercadoLibre!.link)} />
                </Plegable>
              ) : null}
              {/* Un precio visto se liga a tu catálogo, así que primero hay que saber el modelo exacto. */}
              {verificado && !soloVer ? (
                <PreciosVistos
                  nombre={r.nombre}
                  marca={r.marca}
                  capturas={capturas}
                  producto={productoNuevo ?? r.producto}
                  cargando={falta('tuyo')}
                  primero={false}
                  deEjemplo={sonDeEjemplo}
                  onGuardada={(c, producto) => {
                    setAnotados((lista) => [c, ...lista]);
                    setProductoNuevo(producto);
                  }}
                />
              ) : null}
              {r.lens.length ? (
                <Plegable titulo="Vistos por Google Lens" detalle={`${r.lens.length} ${r.lens.length === 1 ? 'anuncio' : 'anuncios'}, no cuentan para el precio`}>
                  <ListaOfertas ofertas={r.lens.map(deGoogle)} />
                </Plegable>
              ) : null}
            </Tarjeta>

            {FUNCIONES.insight ? (
              <TarjetaInsight nombre={r.nombre} nuevo={r.nuevos?.rango?.mediana} usado={r.usados?.rango?.mediana} tus_ventas={r.tusVentas?.rango.mediana} />
            ) : null}
            {FUNCIONES.autenticidad && r.foto ? <TarjetaAutenticidad foto={r.foto} /> : null}
          </>
        )}
      </ScrollView>

      {soloVer || porElegir ? null : verificado ? (
        <BarraDeAcciones>
          <Boton texto="Escanear otro" variante="secundario" Icono={ScanLine} onPress={() => (desde === 'vivo' ? router.back() : abrirCamara({ reemplazar: true }))} />
          <Boton texto="Lo compré" onPress={comprar} />
        </BarraDeAcciones>
      ) : (
        <BarraDeAcciones pregunta="Lo reconocimos solo por cómo se ve. ¿Es este?">
          <Boton texto="No es este" variante="secundario" onPress={() => setEligiendo(true)} />
          <Boton texto="Sí, es este" onPress={() => elegirModelo(r.nombre)} />
        </BarraDeAcciones>
      )}

      <Hoja visible={eligiendo} titulo="¿Cuál es?" onCerrar={() => setEligiendo(false)}>
        <ElegirModelo
          otro
          // El código o la etiqueta ya dicen cuál es: sugerir otros solo confunde.
          r={verificado && verificado !== 'confirmado' ? { ...r, opciones: [], ebay: null } : { ...r, opciones: conAlternativas(r) }}
          onElegir={elegirModelo}
          onEtiqueta={leerLaEtiqueta}
        />
      </Hoja>
    </SafeAreaView>
  );
}

const conAlternativas = (r: DatosResultado): DatosResultado['opciones'] => [
  ...r.opciones,
  ...r.alternativas.filter((a) => !r.opciones.some((o) => o.nombre === a) && !r.ebay?.versiones?.some((v) => v.nombre === a)).map((nombre) => ({ nombre, nota: 'En el catálogo de Mercado Libre' })),
];

/** De cuándo son los precios que se ven, y cómo tener los de hoy. */
function DeCuando({ fecha, actualizando, sinSenal, onActualizar }: { fecha: string; actualizando: boolean; sinSenal: boolean; onActualizar?: () => void }) {
  const theme = useTheme();
  const texto = `${sinSenal ? 'Sin señal. ' : ''}Precios de ${haceCuanto(fecha)}${actualizando ? '. Actualizando…' : '.'}`;
  return (
    <Pressable
      accessibilityRole={onActualizar ? 'button' : 'text'}
      accessibilityLabel={onActualizar ? `${texto} Toca para actualizarlos` : texto}
      disabled={!onActualizar}
      onPress={onActualizar}
      style={({ pressed }) => [styles.deCuando, onActualizar && { minHeight: TocableMinimo }, { opacity: pressed ? 0.6 : 1 }]}>
      {sinSenal ? <WifiOff size={IconSize.sm} color={theme.textoSecundario} /> : null}
      <ThemedText type="chico" themeColor="textoSecundario" aria-live="polite" style={{ flex: 1 }}>
        {texto}
      </ThemedText>
      {onActualizar ? (
        <>
          <ThemedText type="chico" themeColor="enlace">
            Actualizar
          </ThemedText>
          <RefreshCw size={14} color={theme.enlace} />
        </>
      ) : null}
    </Pressable>
  );
}

function DeGoogle({ titulo, datos, falta, cambio }: { titulo: string; datos: DatosResultado['nuevos']; falta: boolean; cambio: string | null }) {
  const rango = datos?.rango;
  const detalle = rango ? [`De ${pesos(rango.min)} a ${pesos(rango.max)}`, cambio].filter(Boolean).join(' · ') : falta ? 'Google Shopping' : datos ? 'No hay de este modelo' : 'No se pudo consultar';
  return (
    <Plegable titulo={titulo} detalle={detalle} valor={rango ? pesos(Math.round(rango.mediana)) : falta ? null : 'Sin datos'} color={rango ? 'dinero' : 'textoTenue'} cargando={falta}>
      {datos?.ofertas.length ? <ListaOfertas ofertas={datos.ofertas.map(deGoogle)} /> : null}
    </Plegable>
  );
}

/** "bajó $150 desde el 18 sep", contra la búsqueda anterior de Google que sí tenía precio. */
function cambioDe(historial: PrecioVisto[], cual: 'nuevo' | 'usado'): string | null {
  const [hoy, ...antes] = historial;
  const otro = antes.find((h) => h[cual]);
  const d = hoy?.[cual] && otro ? hoy[cual] - otro[cual]! : 0;
  return d ? `${d > 0 ? 'subió' : 'bajó'} ${pesos(Math.abs(d))} desde el ${fechaCorta(otro!.fecha)}` : null;
}

const styles = StyleSheet.create({
  contenedor: {
    flex: 1,
  },
  contenido: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xxl,
    gap: Spacing.lg,
  },
  encabezado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
  },
  foto: {
    width: 88,
    height: 88,
    borderRadius: Radius.lg,
  },
  pasos: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  paso: {
    flex: 1,
    height: 6,
    borderRadius: Radius.pildora,
  },
  hueco: {
    borderRadius: Radius.lg,
  },
  falla: {
    padding: Spacing.lg,
    gap: Spacing.lg,
  },
  pildoras: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  fuentes: {
    paddingVertical: Spacing.xs,
  },
  deCuando: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
});
