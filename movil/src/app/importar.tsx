import * as Clipboard from 'expo-clipboard';
import { File } from 'expo-file-system';
import { router, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { Check, ChevronDown, ChevronRight, Circle, CircleCheck, ClipboardPaste, Copy, FileUp, LogOut, Undo2 } from '@/components/iconos';
import { useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, SectionList, StyleSheet, View } from 'react-native';

import { EntradaTexto, MensajeError } from '@/components/formulario';
import { CampoPesos, Hoja, OpcionMenu } from '@/components/hoja';
import { PantallaInterior, regresar } from '@/components/pantalla';
import { ThemedText } from '@/components/themed-text';
import { Boton, Pildora, Tarjeta, TituloTarjeta } from '@/components/ui';
import { IconSize, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import { importarLista, leerListaDeAviso, type ListaApi, type RenglonLista, type Respuestas } from '@/datos/api';
import { useArticulos } from '@/datos/articulos';
import { contestar as contestarAviso } from '@/datos/avisos';
import { normal, pesos } from '@/datos/formato';
import {
  enGrupos, faltaContestar, NOMBRE_DATO, opcionesDe, PARA_MUSE, preguntaDe, resumenDe, seGuarda, textoDeArchivo, yaGuardada, type Decision,
} from '@/datos/lista';
import { useTheme } from '@/hooks/use-theme';

const SIN_RESPUESTAS: Respuestas = { decisiones: {}, precios: {} };
const cuantas = (n: number, una: string, varias = `${una}s`) => `${n} ${n === 1 ? una : varias}`;

/** Traer ventas de una lista: se revisa, se contesta lo que no quedó claro y hasta entonces se guarda. `aviso`: la que mandó Muse. */
export default function Importar() {
  const { recargar } = useArticulos();
  const { aviso } = useLocalSearchParams<{ aviso?: string }>();
  const [trayendo, setTrayendo] = useState(Boolean(aviso));
  const [pegado, setPegado] = useState('');
  const [texto, setTexto] = useState('');
  const [lista, setLista] = useState<ListaApi | null>(null);
  const [respuestas, setRespuestas] = useState(SIN_RESPUESTAS);
  const [guardadas, setGuardadas] = useState<number | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sinGuardar, setSinGuardar] = useState(false);
  const [salir, setSalir] = useState<(() => void) | null>(null);
  usePreventRemove(sinGuardar, ({ repeat }) => setSalir(() => repeat));

  const mandar = async (t: string, r: Respuestas, guarda: boolean) => {
    setOcupado(true);
    setError(null);
    const contesto = await importarLista(t, r, guarda);
    setOcupado(false);
    if (!contesto.ok) return setError(contesto.error);
    setTexto(t);
    setRespuestas(r);
    if (!guarda) return setLista(contesto.datos);
    const quedo = yaGuardada(contesto.datos);
    setLista(quedo.lista);
    setGuardadas((n) => (n ?? 0) + quedo.guardadas);
    setSinGuardar(false);
    void recargar();
    // Con algo sin contestar, el aviso se queda para terminarla después.
    if (aviso && !quedo.lista.renglones.some((x) => faltaContestar(x, r))) void contestarAviso(Number(aviso), 'visto');
  };
  const abrirLaDeMuse = useEffectEvent(async (r: Awaited<ReturnType<typeof leerListaDeAviso>>) => {
    if (!r.ok) setError(r.error);
    else if (r.datos.aviso.cerrado_en) setError('Esa lista de Muse ya la revisaste.');
    else await mandar(r.datos.aviso.datos.texto, SIN_RESPUESTAS, false);
    setTrayendo(false);
  });
  useEffect(() => {
    if (aviso) void leerListaDeAviso(Number(aviso)).then((r) => abrirLaDeMuse(r));
  }, [aviso]);
  const descartarLista = async () => {
    setOcupado(true);
    const fallo = await contestarAviso(Number(aviso), 'no');
    setOcupado(false);
    setError(fallo);
    if (fallo) return;
    setSinGuardar(false);
    regresar();
  };
  const contestar = (cambios: Partial<Respuestas>) => {
    setRespuestas((r) => ({ ...r, ...cambios }));
    setSinGuardar(true);
  };

  return (
    <PantallaInterior titulo={aviso ? 'Ventas que mandó Muse' : 'Traer mis ventas'}>
      {/* También en Android: la pantalla ya no se encoge sola cuando sale el teclado. */}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        {trayendo ? (
          <ActivityIndicator />
        ) : lista ? (
          <Revision
            lista={lista}
            respuestas={respuestas}
            guardadas={guardadas}
            ocupado={ocupado}
            error={error}
            onContestar={contestar}
            onPrecioEs={(precioEs) => void mandar(texto, { ...SIN_RESPUESTAS, precioEs }, false)}
            onGuardar={() => void mandar(texto, respuestas, true)}
            deMuse={Boolean(aviso)}
            onDescartar={aviso && guardadas === null ? () => void descartarLista() : undefined}
            onOtra={() => {
              setLista(null);
              setGuardadas(null);
              setError(null);
            }}
          />
        ) : (
          <Traer
            pegado={pegado}
            onPegado={setPegado}
            ocupado={ocupado}
            error={error}
            onError={setError}
            // La misma lista conserva lo que ya se había contestado.
            onRevisar={(t) => void mandar(t, t === texto ? respuestas : SIN_RESPUESTAS, false)}
          />
        )}
      </KeyboardAvoidingView>

      <Hoja visible={salir !== null} titulo="¿Salir sin guardar?" onCerrar={() => setSalir(null)}>
        <ThemedText themeColor="textoSecundario">Lo que contestaste de esta lista se pierde.</ThemedText>
        <OpcionMenu texto="Seguir aquí" Icono={Undo2} onPress={() => setSalir(null)} />
        <OpcionMenu
          texto="Salir sin guardar"
          Icono={LogOut}
          peligro
          onPress={() => {
            setSinGuardar(false);
            setSalir(null);
            salir?.();
          }}
        />
      </Hoja>
    </PantallaInterior>
  );
}

// ---------- 1. Traer la lista ----------

function Traer({
  pegado,
  onPegado,
  ocupado,
  error,
  onError,
  onRevisar,
}: {
  pegado: string;
  onPegado: (t: string) => void;
  ocupado: boolean;
  error: string | null;
  onError: (e: string | null) => void;
  onRevisar: (texto: string) => void;
}) {
  const [copiado, setCopiado] = useState(false);

  const deArchivo = async () => {
    onError(null);
    try {
      const { result } = await File.pickFileAsync();
      if (result) onRevisar(textoDeArchivo(await result.bytes(), await result.text()));
    } catch (e) {
      onError(e instanceof Error ? e.message : 'No se pudo abrir ese archivo.');
    }
  };

  return (
    <>
      <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
        <Tarjeta style={{ gap: Spacing.md }}>
          <TituloTarjeta texto="Si la lista la tiene Muse" ayuda="Mándale este mensaje: pide justo los datos que la app necesita." />
          <Boton
            texto={copiado ? 'Mensaje copiado' : 'Copiar el mensaje para Muse'}
            variante="secundario"
            Icono={copiado ? Check : Copy}
            onPress={() => void Clipboard.setStringAsync(PARA_MUSE).then(() => setCopiado(true))}
          />
        </Tarjeta>

        <View style={{ gap: Spacing.md }}>
          <TituloTarjeta
            texto="Pega aquí la lista"
            ayuda="El primer renglón dice qué es cada columna. Hacen falta el nombre y la fecha de venta; el precio real, si no viene, te lo pregunto."
          />
          <EntradaTexto
            etiqueta="Lista de ventas"
            valor={pegado}
            onCambio={onPegado}
            placeholder={'producto, precio_venta, fecha_venta\nJBL Flip 6, 900, 2026-10-12'}
            multilinea
            alto={160}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Boton texto="Pegar lo que copié" variante="secundario" Icono={ClipboardPaste} onPress={() => void Clipboard.getStringAsync().then(onPegado)} />
          {/* En la vista previa no hay selector de archivos. */}
          {Platform.OS === 'web' ? null : <Boton texto="Elegir un archivo" variante="secundario" Icono={FileUp} ocupado={ocupado} onPress={() => void deArchivo()} />}
          <ThemedText type="chico" themeColor="textoSecundario">
            Sirven los archivos de Excel guardados como CSV y el respaldo de la app. Nada se guarda hasta que tú lo revises.
          </ThemedText>
        </View>
      </ScrollView>
      <Pie error={error}>
        <Boton
          texto={ocupado ? 'Revisando…' : 'Revisar la lista'}
          ocupado={ocupado}
          onPress={() => (pegado.trim() ? onRevisar(pegado) : onError('Pega la lista o elige un archivo.'))}
        />
      </Pie>
    </>
  );
}

// ---------- 2. Revisarla ----------

function Revision({
  lista,
  respuestas,
  guardadas,
  ocupado,
  error,
  onContestar,
  onPrecioEs,
  onGuardar,
  deMuse,
  onDescartar,
  onOtra,
}: {
  lista: ListaApi;
  respuestas: Respuestas;
  /** null: todavía no se guarda nada. */
  guardadas: number | null;
  ocupado: boolean;
  error: string | null;
  onContestar: (cambios: Partial<Respuestas>) => void;
  onPrecioEs: (que: NonNullable<Respuestas['precioEs']>) => void;
  onGuardar: () => void;
  /** Sus columnas ya vienen como las pide la app: no hay nada que explicar. */
  deMuse: boolean;
  /** Solo la que mandó Muse: no se guarda nada de ella. */
  onDescartar?: () => void;
  onOtra: () => void;
}) {
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({});
  const { renglones, precioDudoso } = lista;
  const { decisiones, precios, precioEs } = respuestas;
  const listos = renglones.filter((r) => seGuarda(r, respuestas));
  const faltan = renglones.filter((r) => faltaContestar(r, respuestas)).length;
  // Primero hay que saber qué es esa columna: de eso depende todo lo demás.
  const falta = Boolean(precioDudoso && !precioEs);

  const decidir = (nuevas: Record<number, Decision>) => onContestar({ decisiones: { ...decisiones, ...nuevas } });
  const ponerPrecios = (nuevos: Record<number, number>) => onContestar({ precios: { ...precios, ...nuevos } });

  const secciones = falta
    ? []
    : enGrupos(renglones).map((g) => {
        const abierta = abiertos[g.id] ?? g.abierto ?? false;
        return { ...g, abierta, todos: g.renglones, data: abierta ? g.renglones : [] };
      });

  const encabezado = (
    <View style={{ gap: Spacing.md }}>
      {guardadas === null ? null : (
        <Guardadas cuantas={guardadas} faltan={faltan} conErrores={renglones.some((r) => r.que === 'error')} />
      )}
      {precioDudoso && guardadas === null ? (
        <Tarjeta style={{ gap: Spacing.md }}>
          <TituloTarjeta texto={`La columna «${precioDudoso}», ¿qué precio es?`} ayuda="Si es el publicado, te pregunto en cuánto se vendió cada uno." />
          <View style={styles.pildoras}>
            <Pildora enTarjeta texto="En cuánto se vendió" activa={precioEs === 'venta'} onPress={() => onPrecioEs('venta')} />
            <Pildora enTarjeta texto="En cuánto estaba publicado" activa={precioEs === 'publicado'} onPress={() => onPrecioEs('publicado')} />
          </View>
        </Tarjeta>
      ) : null}
      {falta || deMuse ? null : <ComoSeLeyo lista={lista} />}
    </View>
  );

  return (
    <>
      <SectionList
        // Al guardar vuelve a empezar arriba, donde dice qué quedó.
        key={String(guardadas)}
        sections={secciones}
        keyExtractor={(r) => String(r.linea)}
        contentContainerStyle={styles.lista}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={encabezado}
        renderSectionHeader={({ section }) => (
          <Grupo
            titulo={section.titulo}
            ayuda={section.ayuda}
            cuantos={section.todos.length}
            abierta={section.abierta}
            onPress={() => setAbiertos((a) => ({ ...a, [section.id]: !section.abierta }))}>
            {section.abierta ? <TodasIguales renglones={section.todos.filter((r) => faltaContestar(r, respuestas))} decisiones={decisiones} onDecidir={decidir} onPrecios={ponerPrecios} /> : null}
          </Grupo>
        )}
        renderItem={({ item }) => (
          <Renglon
            r={item}
            decisiones={decisiones}
            precio={precios[item.linea]}
            onDecidir={(d) => decidir({ [item.linea]: d })}
            onPrecio={(p) => ponerPrecios({ [item.linea]: p })}
          />
        )}
        ListFooterComponent={
          <View style={{ paddingTop: Spacing.xl }}>
            <Boton
              texto={onDescartar ? 'Descartar la lista de Muse' : guardadas === null ? 'Cambiar la lista' : 'Traer otra lista'}
              variante="secundario"
              ocupado={ocupado}
              onPress={onDescartar ?? onOtra}
            />
          </View>
        }
      />
      {falta ? null : (
        <Pie error={error}>
          {faltan ? (
            <ThemedText type="chico" themeColor="textoSecundario">
              {faltan === 1 ? 'Te falta 1 por contestar. Si lo dejas así, no se guarda.' : `Te faltan ${faltan} por contestar. Si los dejas así, no se guardan.`}
            </ThemedText>
          ) : null}
          {listos.length || guardadas === null ? (
            <Boton
              texto={
                ocupado
                  ? 'Guardando…'
                  : listos.length
                    ? `Guardar ${cuantas(listos.length, listos.every((r) => r.tipo !== 'compra') ? 'venta' : 'artículo')}`
                    : faltan
                      ? 'Guardar'
                      : 'No hay nada nuevo que guardar'
              }
              ocupado={ocupado || !listos.length}
              onPress={onGuardar}
            />
          ) : (
            <Boton texto="Ver mis ventas" onPress={() => router.dismissTo('/ventas')} />
          )}
        </Pie>
      )}
    </>
  );
}

function Guardadas({ cuantas: n, faltan, conErrores }: { cuantas: number; faltan: number; conErrores: boolean }) {
  const theme = useTheme();
  return (
    <Tarjeta style={styles.fila}>
      <CircleCheck size={IconSize.md} color={theme.dinero} />
      <View style={{ flex: 1 }} aria-live="polite">
        <ThemedText type="cuerpoFuerte">{n === 0 ? 'Todavía no se guarda ninguna' : n === 1 ? 'Se guardó 1' : `Se guardaron ${n}`}</ThemedText>
        <ThemedText type="chico" themeColor="textoSecundario">
          {faltan ? 'Abajo están las que faltan por contestar.' : conErrores ? 'Abajo están las que traen algo mal.' : 'Ya están en Mis ventas.'}
        </ThemedText>
      </View>
    </Tarjeta>
  );
}

/** Qué entendió la app de cada columna: si se equivocó, se nota aquí antes de guardar. */
function ComoSeLeyo({ lista: { renglones, columnas, ignoradas, orden } }: { lista: ListaApi }) {
  // Las que ya se llaman igual no hace falta explicarlas.
  const leidas = columnas.map((c) => [c.columna, NOMBRE_DATO[c.dato] ?? c.dato]).filter(([columna, dato]) => normal(columna) !== normal(dato));
  return (
    <View style={{ gap: 2 }}>
      <ThemedText type="cuerpoFuerte">{cuantas(renglones.length, 'renglón', 'renglones')}</ThemedText>
      {leidas.length ? (
        <ThemedText type="chico" themeColor="textoSecundario">
          {leidas.map(([columna, dato]) => `${columna} → ${dato}`.replace(/ /g, '\u00a0')).join(' · ')}
        </ThemedText>
      ) : null}
      {ignoradas.length ? (
        <ThemedText type="chico" themeColor="textoSecundario">
          No usé: {ignoradas.join(', ')}
        </ThemedText>
      ) : null}
      {orden ? (
        <ThemedText type="chico" themeColor="textoSecundario">
          Las fechas con números las leí como {orden}/año.
        </ThemedText>
      ) : null}
    </View>
  );
}

function Grupo({
  titulo,
  ayuda,
  cuantos,
  abierta,
  onPress,
  children,
}: {
  titulo: string;
  ayuda?: string;
  cuantos: number;
  abierta: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const theme = useTheme();
  const Flecha = abierta ? ChevronDown : ChevronRight;
  return (
    <View style={styles.grupo}>
      <Pressable accessibilityRole="button" aria-expanded={abierta} onPress={onPress} style={({ pressed }) => [styles.fila, { minHeight: TocableMinimo, opacity: pressed ? 0.6 : 1 }]}>
        <View style={{ flex: 1 }}>
          <ThemedText type="subtitulo">
            {titulo} ({cuantos})
          </ThemedText>
          {ayuda ? (
            <ThemedText type="chico" themeColor="textoSecundario">
              {ayuda}
            </ThemedText>
          ) : null}
        </View>
        <Flecha size={IconSize.md} color={theme.textoSecundario} />
      </Pressable>
      {children}
    </View>
  );
}

/** Contestar de una vez las que faltan. */
function TodasIguales({
  renglones,
  decisiones,
  onDecidir,
  onPrecios,
}: {
  renglones: RenglonLista[];
  decisiones: Respuestas['decisiones'];
  onDecidir: (d: Record<number, Decision>) => void;
  onPrecios: (p: Record<number, number>) => void;
}) {
  if (renglones.length < 2) return null;
  const conPublicado = renglones.filter((r) => r.que === 'falta-precio' && r.publicado);
  const conOpcion = (valor: Decision) => renglones.filter((r) => r.que === 'decidir' && opcionesDe(r, decisiones).some((o) => o.valor === valor));
  const todas = (valor: Decision) => onDecidir(Object.fromEntries(conOpcion(valor).map((r) => [r.linea, valor])));
  return (
    <View style={styles.pildoras}>
      {conPublicado.length > 1 ? (
        <Pildora
          texto={`Las ${conPublicado.length} que faltan, en lo publicado`}
          activa={false}
          onPress={() => onPrecios(Object.fromEntries(conPublicado.map((r) => [r.linea, r.publicado!])))}
        />
      ) : null}
      {conOpcion('omitir').length > 1 ? <Pildora texto="No guardar las que faltan" activa={false} onPress={() => todas('omitir')} /> : null}
      {conOpcion('nueva').length > 1 ? <Pildora texto="Guardar aparte las que faltan" activa={false} onPress={() => todas('nueva')} /> : null}
    </View>
  );
}

function Renglon({
  r,
  decisiones,
  precio,
  onDecidir,
  onPrecio,
}: {
  r: RenglonLista;
  decisiones: Respuestas['decisiones'];
  precio: number | undefined;
  onDecidir: (d: Decision) => void;
  onPrecio: (p: number) => void;
}) {
  const theme = useTheme();
  const nombre = r.nombre || r.titulo || 'Sin nombre';
  const resumen = resumenDe(r);
  return (
    <View style={[styles.renglon, { borderTopColor: theme.borde }]}>
      <View>
        <ThemedText type="cuerpoFuerte">{nombre}</ThemedText>
        {r.titulo && normal(r.titulo) !== normal(nombre) ? (
          <ThemedText type="chico" themeColor="textoTenue">
            En la lista: {r.titulo}
          </ThemedText>
        ) : null}
        {resumen ? <ThemedText themeColor="textoSecundario">{resumen}</ThemedText> : null}
        {r.aviso ? <ThemedText type="chico">{r.aviso}.</ThemedText> : null}
        {r.error ? (
          <ThemedText type="chico" style={{ color: theme.peligro }}>
            Renglón {r.linea}: {r.error}
          </ThemedText>
        ) : null}
      </View>

      {r.que === 'decidir' ? (
        <View style={{ gap: Spacing.sm }} accessibilityRole="radiogroup">
          <ThemedText>{preguntaDe(r)}</ThemedText>
          {opcionesDe(r, decisiones).map((o) => (
            <OpcionUnica key={String(o.valor)} texto={o.texto} detalle={o.detalle} elegida={decisiones[r.linea] === o.valor} onPress={() => onDecidir(o.valor)} />
          ))}
        </View>
      ) : null}

      {r.que === 'falta-precio' ? (
        <View style={{ gap: Spacing.sm }}>
          <CampoPesos etiqueta="Se vendió en" valor={precio ? String(precio) : ''} onCambio={(v) => onPrecio(Number(v))} />
          {r.publicado && precio !== r.publicado ? (
            <View style={styles.pildoras}>
              <Pildora texto={`En lo publicado: ${pesos(r.publicado)}`} activa={false} onPress={() => onPrecio(r.publicado!)} />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function OpcionUnica({ texto, detalle, elegida, onPress }: { texto: string; detalle?: string; elegida: boolean; onPress: () => void }) {
  const theme = useTheme();
  const Icono = elegida ? CircleCheck : Circle;
  return (
    <Pressable
      accessibilityRole="radio"
      aria-checked={elegida}
      accessibilityLabel={[texto, detalle].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => [styles.opcion, { backgroundColor: theme.superficie, borderColor: elegida ? theme.primario : theme.superficie, opacity: pressed ? 0.7 : 1 }]}>
      <Icono size={IconSize.md} color={elegida ? theme.enlace : theme.textoTenue} />
      <View style={{ flex: 1 }}>
        <ThemedText type={elegida ? 'cuerpoFuerte' : 'cuerpo'}>{texto}</ThemedText>
        {detalle ? (
          <ThemedText type="chico" themeColor="textoSecundario">
            {detalle}
          </ThemedText>
        ) : null}
      </View>
    </Pressable>
  );
}

function Pie({ error, children }: { error: string | null; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={[styles.pie, { borderTopColor: theme.borde }]}>
      <MensajeError error={error} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  contenido: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xxl,
    gap: Spacing.xl,
  },
  lista: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xxl,
  },
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  pildoras: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  grupo: {
    gap: Spacing.sm,
    paddingTop: Spacing.xl,
    paddingBottom: Spacing.sm,
  },
  renglon: {
    gap: Spacing.md,
    paddingVertical: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  opcion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: TocableMinimo,
    borderWidth: 1.5,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  pie: {
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
