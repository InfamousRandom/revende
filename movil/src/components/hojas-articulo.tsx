/** Lo que se hace con un artículo del inventario: publicarlo, venderlo y armar su anuncio. Cada hoja se pone solo mientras está abierta. */
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { Megaphone } from 'lucide-react-native';
import { useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';

import { CamposVenta, ventaVacia } from '@/components/campos-venta';
import { BotonGuardar, Campo, EntradaTexto, MensajeError } from '@/components/formulario';
import { CampoPesos, Hoja } from '@/components/hoja';
import { ThemedText } from '@/components/themed-text';
import { Boton, Pildora } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import type { precioParaPublicar } from '@/datos/ajustes';
import { useGuardar } from '@/datos/articulos';
import { descargarFoto } from '@/datos/editor';
import { pesos } from '@/datos/formato';
import { borradorAnuncio, textoDeAnuncio } from '@/datos/inventario';
import { codigoDe, type Articulo, type Foto } from '@/datos/tipos';
import { useTheme } from '@/hooks/use-theme';

type Regla = ReturnType<typeof precioParaPublicar>;
type Comun = { articulo: Articulo; onCerrar: () => void };

/** Lo que estaba apartado sin publicarse, al publicarlo queda publicado. Cambiar el precio de lo ya publicado no lo mueve. */
const publicadoEn = (a: Articulo, precio: number) => ({ precio_publicado: precio, ...(a.fechaPublicado ? {} : { fecha_apartado: null }) });

/** El precio llega lleno con la regla; Pablo lo aprueba o lo cambia. */
export function HojaPublicar({ articulo, regla, onCerrar }: Comun & { regla: Regla }) {
  const [precio, setPrecio] = useState(String(articulo.precioPublicado ?? regla?.precio ?? ''));
  const { ocupado, error, guardar } = useGuardar(articulo.id, onCerrar);
  const publicado = articulo.precioPublicado != null;
  return (
    <Hoja visible titulo={publicado ? 'Cambiar el precio publicado' : '¿En cuánto lo publicas?'} onCerrar={onCerrar}>
      <CampoPesos etiqueta="Precio publicado" valor={precio} onCambio={setPrecio} autoFocus={!precio} />
      {regla ? (
        <View style={{ gap: Spacing.sm }}>
          <View style={styles.pildoras}>
            <Pildora texto={`Con tu regla: ${pesos(regla.precio)}`} activa={precio === String(regla.precio)} onPress={() => setPrecio(String(regla.precio))} />
          </View>
          <ThemedText type="chico" themeColor="textoSecundario">
            {regla.partes.join(' · ')}
          </ThemedText>
        </View>
      ) : (
        <ThemedText type="chico" themeColor="textoSecundario">
          Todavía no hay precio medio de este modelo para sugerirte uno.
        </ThemedText>
      )}
      <BotonGuardar
        texto={publicado ? 'Guardar' : 'Marcar como publicado'}
        falta={Number(precio) > 0 ? null : 'Escribe el precio.'}
        error={error}
        ocupado={ocupado}
        onPress={() => guardar(publicadoEn(articulo, Number(precio)))}
      />
    </Hoja>
  );
}

export function HojaVender({ articulo, onCerrar }: Comun) {
  const [venta, setVenta] = useState(ventaVacia);
  const { ocupado, error, guardar } = useGuardar(articulo.id, onCerrar);
  return (
    <Hoja visible titulo="Lo vendí" onCerrar={onCerrar}>
      <CamposVenta valor={venta} onCambio={setVenta} publicado={articulo.precioPublicado} desde={articulo.fechaCompra} autoFocus />
      <BotonGuardar
        texto="Guardar venta"
        falta={Number(venta.precio) > 0 ? null : 'Escribe en cuánto se vendió.'}
        error={error}
        ocupado={ocupado}
        onPress={() => guardar({ precio_venta: Number(venta.precio), fecha_venta: venta.fecha, canal: venta.canal })}
      />
    </Hoja>
  );
}

/** Texto del anuncio para copiar o compartir. El código del artículo siempre va al final: así se sabe después cuál se vendió. */
export function HojaAnuncio({ articulo, regla, portada, onCerrar }: Comun & { regla: Regla; portada: Foto | undefined }) {
  const theme = useTheme();
  const [anuncio, setAnuncio] = useState(() => borradorAnuncio(articulo, articulo.precioPublicado ?? regla?.precio ?? null));
  const [copiado, setCopiado] = useState(false);
  const [compartido, setCompartido] = useState(false);
  const [preparando, setPreparando] = useState(false);
  const { ocupado, error, setError, guardar } = useGuardar(articulo.id, onCerrar);
  const texto = textoDeAnuncio(articulo.id, anuncio);
  const precio = Number(anuncio.precio);
  // Después de compartirlo: falta decir que ya se publicó.
  const faltaPublicar = (copiado || compartido) && (!articulo.fechaPublicado || precio !== articulo.precioPublicado);

  const copiar = async () => {
    setError(null);
    await Clipboard.setStringAsync(texto);
    setCopiado(true);
  };
  const compartirTexto = async () => {
    setError(null);
    try {
      await Share.share({ title: anuncio.titulo, message: texto });
      setCompartido(true);
    } catch {
      setError('No se pudo abrir el menú para compartir. Usa «Copiar texto».');
    }
  };
  // Android solo comparte un archivo a la vez: va la foto de portada y el texto queda copiado para pegarlo.
  const compartirConFoto = async (foto: Foto) => {
    setPreparando(true);
    try {
      await copiar();
      const archivo = await descargarFoto(foto.id, foto.tipo === 'image/png' ? '.png' : foto.tipo === 'image/webp' ? '.webp' : '.jpg');
      if (!(await Sharing.isAvailableAsync())) throw new Error('sin compartir');
      await Sharing.shareAsync(archivo, { mimeType: foto.tipo, dialogTitle: anuncio.titulo });
    } catch {
      setError('No se pudo compartir la foto. El texto quedó copiado.');
    } finally {
      setPreparando(false);
    }
  };

  return (
    <Hoja visible titulo="Anuncio" onCerrar={onCerrar}>
      <Campo etiqueta="Título">
        <EntradaTexto etiqueta="Título" valor={anuncio.titulo} onCambio={(titulo) => setAnuncio((a) => ({ ...a, titulo }))} />
      </Campo>
      <Campo etiqueta="Descripción">
        <EntradaTexto etiqueta="Descripción" valor={anuncio.descripcion} onCambio={(descripcion) => setAnuncio((a) => ({ ...a, descripcion }))} multilinea alto={120} />
      </Campo>
      <CampoPesos etiqueta="Precio" valor={anuncio.precio} onCambio={(p) => setAnuncio((a) => ({ ...a, precio: p }))} />
      <View style={[styles.codigo, { backgroundColor: theme.superficie }]}>
        <ThemedText type="cuerpoFuerte">{codigoDe(articulo.id)}</ThemedText>
        <ThemedText type="chico" themeColor="textoSecundario" style={{ flex: 1 }}>
          Va solo al final del anuncio. No lo borres: con él se sabe cuál se vendió.
        </ThemedText>
      </View>
      <ThemedText type="chico" themeColor={copiado ? 'dinero' : 'textoSecundario'} aria-live="polite">
        {copiado
          ? 'El texto quedó copiado. Pégalo en la descripción del anuncio.'
          : portada
            ? 'Se comparte la foto de portada y el texto queda copiado para pegarlo.'
            : 'Este artículo no tiene fotos: se comparte solo el texto.'}
      </ThemedText>
      <MensajeError error={error} />
      {faltaPublicar ? (
        <BotonGuardar
          texto={precio > 0 ? `Ya lo publiqué en ${pesos(precio)}` : 'Ya lo publiqué'}
          falta={precio > 0 ? null : 'Escribe en cuánto lo publicaste.'}
          error={null}
          ocupado={ocupado}
          onPress={() => guardar(publicadoEn(articulo, precio))}
        />
      ) : null}
      {portada ? (
        <Boton
          texto={preparando ? 'Preparando…' : 'Compartir con foto'}
          variante={faltaPublicar ? 'secundario' : 'primario'}
          Icono={Megaphone}
          ocupado={preparando}
          onPress={() => compartirConFoto(portada)}
        />
      ) : null}
      <View style={styles.dos}>
        <View style={{ flex: 1 }}>
          <Boton texto="Copiar texto" variante="secundario" onPress={copiar} />
        </View>
        <View style={{ flex: 1 }}>
          <Boton texto="Compartir texto" variante={portada || faltaPublicar ? 'secundario' : 'primario'} onPress={compartirTexto} />
        </View>
      </View>
    </Hoja>
  );
}

const styles = StyleSheet.create({
  pildoras: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  codigo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderRadius: Radius.md,
    padding: Spacing.md,
  },
  dos: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
});
