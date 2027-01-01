/** Lo que se hace con un artículo del inventario: publicarlo y venderlo. Cada hoja se pone solo mientras está abierta. */
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { CamposVenta, ventaVacia } from '@/components/campos-venta';
import { BotonGuardar, Campo, EntradaTexto, MensajeError } from '@/components/formulario';
import { CampoPesos, Hoja } from '@/components/hoja';
import { Check, ClipboardPaste, Copy, Send } from '@/components/iconos';
import { Plegable } from '@/components/plegable';
import { ThemedText } from '@/components/themed-text';
import { BarraDeAcciones, Boton, Pildora, Tarjeta } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import type { precioParaPublicar } from '@/datos/ajustes';
import { fuenteFoto } from '@/datos/api';
import { hoy, useArticulos, useGuardar } from '@/datos/articulos';
import { contestar, type Aviso } from '@/datos/avisos';
import { compartirAnuncio, MAX_COMPARTIR } from '@/datos/compartir';
import { useEmparejado } from '@/datos/emparejado';
import { pesos } from '@/datos/formato';
import { borradorAnuncio, textoDeAnuncio, textoParaMuse } from '@/datos/inventario';
import { usePreferencias } from '@/datos/preferencias';
import { codigoDe, type Articulo, type Foto } from '@/datos/tipos';
import { useTheme } from '@/hooks/use-theme';

type Comun = { articulo: Articulo; onCerrar: () => void };
/** Lo que propone Muse y falta que Pablo diga si sí. */
export type Propuesta = Extract<Aviso, { tipo: 'propuesta' }>;

/**
 * Publicar en un solo paso: el precio (llega con la regla y Pablo lo aprueba), las fotos y el texto van a Muse, y luego queda marcado
 * como publicado. Si ya lo está, aquí se cambia el precio o se vuelve a mandar.
 */
export function HojaPublicar({ articulo, regla, fotos, onCerrar }: Comun & { regla: ReturnType<typeof precioParaPublicar>; fotos: Foto[] }) {
  const theme = useTheme();
  const { codigo } = useEmparejado();
  const { muse } = usePreferencias();
  const { actualizar } = useArticulos();
  const [anuncio, setAnuncio] = useState(() => borradorAnuncio(articulo, articulo.precioPublicado ?? articulo.precioAprobado ?? regla?.precio ?? null));
  const [enlace, setEnlace] = useState(articulo.enlaceAnuncio ?? '');
  const [sinMandar, setSinMandar] = useState<number[]>([]);
  const [copiado, setCopiado] = useState(false);
  const [mandado, setMandado] = useState<number | null>(null);
  const [preparando, setPreparando] = useState(false);
  const { ocupado, error, setError, guardar } = useGuardar(articulo.id, onCerrar);
  const precio = Number(anuncio.precio);
  const publicado = articulo.fechaPublicado !== null;
  const otroPrecio = publicado && precio !== articulo.precioPublicado;
  const otroEnlace = enlace.trim() !== (articulo.enlaceAnuncio ?? '');
  const van = fotos.filter((f) => !sinMandar.includes(f.id)).slice(0, MAX_COMPARTIR);

  const conPrecio = (hacer: () => void) => () => {
    if (!(precio > 0)) return setError('Escribe en cuánto lo vendes.');
    setError(null);
    hacer();
  };
  const mandar = conPrecio(async () => {
    setPreparando(true);
    try {
      // Desde aquí el precio ya está decidido: es el que Muse ve en el inventario.
      if (!publicado && precio !== articulo.precioAprobado) void actualizar(articulo.id, { precio_aprobado: precio });
      setMandado(await compartirAnuncio(van, textoParaMuse(articulo, anuncio, muse), anuncio.titulo));
    } catch {
      setError('No se pudo abrir el menú para compartir. El texto quedó copiado: pégalo en Muse.');
    } finally {
      setPreparando(false);
    }
  });
  const copiar = conPrecio(() => void Clipboard.setStringAsync(textoDeAnuncio(articulo.id, anuncio)).then(() => setCopiado(true)));
  // Lo que estaba apartado sin publicarse, al publicarlo queda publicado. Cambiar el precio de lo ya publicado no lo mueve.
  const marcar = conPrecio(
    () =>
      void guardar({
        precio_publicado: precio,
        ...(otroEnlace && { enlace_anuncio: enlace.trim() || null }),
        ...(!publicado && { fecha_publicado: hoy(), fecha_apartado: null }),
      }),
  );

  const cambio = otroPrecio || (publicado && otroEnlace);
  const faltaMarcar = mandado !== null && (!publicado || otroPrecio);
  return (
    <Hoja visible titulo={publicado ? 'Anuncio' : 'Publicar'} onCerrar={onCerrar}>
      <View style={{ gap: Spacing.sm }}>
        <CampoPesos etiqueta="¿En cuánto lo vendes?" valor={anuncio.precio} onCambio={(p) => setAnuncio((a) => ({ ...a, precio: p }))} autoFocus={!anuncio.precio} />
        {regla && precio !== regla.precio ? (
          <View style={styles.pildoras}>
            <Pildora texto={`Con tu regla: ${pesos(regla.precio)}`} activa={false} onPress={() => setAnuncio((a) => ({ ...a, precio: String(regla.precio) }))} />
          </View>
        ) : null}
        <ThemedText type="chico" themeColor="textoSecundario">
          {regla ? regla.partes.join(' · ') : 'Todavía no hay precio medio de este modelo para sugerirte uno.'}
        </ThemedText>
      </View>

      {fotos.length ? (
        <View style={{ gap: Spacing.sm }}>
          <ThemedText type="cuerpoFuerte">
            {van.length === fotos.length ? `Van ${fotos.length === 1 ? 'su foto' : `sus ${fotos.length} fotos`}` : `Van ${van.length} de ${fotos.length} fotos`}
          </ThemedText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm }}>
            {fotos.map((f, i) => {
              const va = van.includes(f);
              return (
                <Pressable
                  key={f.id}
                  accessibilityRole="checkbox"
                  accessibilityLabel={`Foto ${i + 1}`}
                  aria-checked={va}
                  onPress={() => setSinMandar((s) => (s.includes(f.id) ? s.filter((x) => x !== f.id) : [...s, f.id]))}>
                  <Image source={fuenteFoto(f.id, codigo)} style={[styles.foto, { backgroundColor: theme.superficieAlta, opacity: va ? 1 : 0.35 }]} contentFit="cover" />
                  {va ? (
                    <View style={[styles.va, { backgroundColor: theme.primario }]}>
                      <Check size={12} color={theme.sobrePrimario} />
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : (
        <ThemedText type="chico" themeColor="textoSecundario">
          Todavía no tiene fotos: se manda solo el texto.
        </ThemedText>
      )}

      <Tarjeta style={{ paddingVertical: Spacing.xs }}>
        <Plegable primero titulo="Texto del anuncio" detalle={`${anuncio.titulo} · ${codigoDe(articulo.id)}`}>
          <Campo etiqueta="Título">
            <EntradaTexto etiqueta="Título" valor={anuncio.titulo} onCambio={(titulo) => setAnuncio((a) => ({ ...a, titulo }))} />
          </Campo>
          <Campo etiqueta="Descripción" ayuda={`Al final va solo el código ${codigoDe(articulo.id)}: con él se sabe cuál se vendió.`}>
            <EntradaTexto etiqueta="Descripción" valor={anuncio.descripcion} onCambio={(descripcion) => setAnuncio((a) => ({ ...a, descripcion }))} multilinea alto={120} />
          </Campo>
          <Boton texto={copiado ? 'Anuncio copiado' : 'Copiar el anuncio'} variante="secundario" Icono={copiado ? Check : Copy} onPress={copiar} />
        </Plegable>
        {publicado || mandado !== null ? (
          <Plegable titulo="Enlace del anuncio" detalle={articulo.enlaceAnuncio ? 'Guardado: se abre desde la ficha' : muse ? 'Lo guarda Muse, o pégalo tú' : 'Para abrirlo desde la ficha'}>
            <EntradaTexto etiqueta="Enlace del anuncio" valor={enlace} onCambio={setEnlace} placeholder="https://www.facebook.com/marketplace/item/…" inputMode="url" autoCapitalize="none" autoCorrect={false} />
            <Boton texto="Pegar lo que copié" variante="secundario" Icono={ClipboardPaste} onPress={() => void Clipboard.getStringAsync().then((t) => setEnlace(t.trim()))} />
          </Plegable>
        ) : null}
      </Tarjeta>

      <MensajeError error={error} />
      <BarraDeAcciones
        enHoja
        pregunta={
          mandado !== null
            ? `${mandado === 0 ? 'El texto' : mandado < van.length ? 'Solo se pudo mandar 1 foto. El texto' : 'El texto también'} quedó copiado, por si hay que pegarlo.`
            : undefined
        }>
        {!publicado || cambio ? (
          <Boton texto={ocupado ? 'Guardando…' : publicado ? (otroPrecio && !otroEnlace ? 'Guardar precio' : 'Guardar') : 'Ya lo publiqué'} variante={faltaMarcar ? 'primario' : 'secundario'} ocupado={ocupado} onPress={marcar} />
        ) : null}
        <Boton
          texto={preparando ? 'Preparando…' : mandado !== null ? 'Mandar otra vez' : 'Mandar a Muse'}
          variante={faltaMarcar ? 'secundario' : 'primario'}
          Icono={Send}
          ocupado={preparando}
          onPress={mandar}
        />
      </BarraDeAcciones>
    </Hoja>
  );
}

/** `propuesta`: la vio Muse en los chats; llega con lo que dijo y Pablo la corrige o la confirma. */
export function HojaVender({ articulo, propuesta, onCerrar }: Comun & { propuesta: Propuesta | null }) {
  const [venta, setVenta] = useState(() => {
    const { precio_venta, fecha_venta } = propuesta?.datos.cambios ?? {};
    return propuesta ? { precio: String(precio_venta ?? ''), fecha: fecha_venta ?? hoy(), canal: 'marketplace' as const } : ventaVacia();
  });
  const { ocupado, error, guardar } = useGuardar(articulo.id, onCerrar);
  const [contestando, setContestando] = useState(false);
  const [errorAviso, setErrorAviso] = useState<string | null>(null);
  const mandar = async () => {
    const datos = { precio_venta: Number(venta.precio), fecha_venta: venta.fecha, canal: venta.canal };
    if (!propuesta) return guardar(datos);
    setContestando(true);
    const fallo = await contestar(propuesta.id, 'si', datos);
    setContestando(false);
    setErrorAviso(fallo);
    if (!fallo) onCerrar();
  };
  return (
    <Hoja visible titulo="Lo vendí" onCerrar={onCerrar}>
      <CamposVenta valor={venta} onCambio={setVenta} publicado={propuesta?.datos.cambios.precio_venta ? null : articulo.precioPublicado} desde={articulo.fechaCompra} autoFocus={!venta.precio} />
      <BotonGuardar
        texto="Guardar venta"
        falta={Number(venta.precio) > 0 ? null : 'Escribe en cuánto se vendió.'}
        error={error ?? errorAviso}
        ocupado={ocupado || contestando}
        onPress={() => void mandar()}
      />
    </Hoja>
  );
}

const styles = StyleSheet.create({
  pildoras: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  foto: {
    width: 72,
    height: 72,
    borderRadius: Radius.md,
  },
  va: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: Radius.pildora,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
