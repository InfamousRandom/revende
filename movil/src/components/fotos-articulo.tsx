/** Fotos de un artículo: la portada en grande y la tira para agregar, acomodar, editar y borrar. */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Camera, ImagePlus, Images, Pencil, Star, Trash2 } from '@/components/iconos';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { MensajeError } from '@/components/formulario';
import { FotosOrdenables } from '@/components/fotos-ordenables';
import { Hoja, OpcionMenu } from '@/components/hoja';
import { ThemedText } from '@/components/themed-text';
import { IconSize, Radius, Spacing } from '@/constants/theme';
import * as api from '@/datos/api';
import { useArticulos } from '@/datos/articulos';
import { guardarFotos, useCola } from '@/datos/cola';
import { useEmparejado } from '@/datos/emparejado';
import { pedirFotos, type Origen } from '@/datos/fotos';
import type { Articulo, Foto } from '@/datos/tipos';
import { useTheme } from '@/hooks/use-theme';

const NINGUNA: Foto[] = [];

export function useFotos({ id, portadaId, fotos: cuantas }: Articulo) {
  const { sonDeEjemplo } = useArticulos();
  const [fotos, setFotos] = useState(NINGUNA);
  const hay = !sonDeEjemplo && cuantas > 0;
  useEffect(() => {
    if (!hay) return;
    let vigente = true;
    void api.listarFotos(id).then((r) => {
      if (vigente && r.ok) setFotos(r.datos.fotos);
    });
    return () => {
      vigente = false;
    };
  }, [hay, id, portadaId, cuantas]);
  return [hay ? fotos : NINGUNA, setFotos] as const;
}

export function FotosArticulo({ articulo, fotos, onFotos }: { articulo: Articulo; fotos: Foto[]; onFotos: (fotos: Foto[]) => void }) {
  const theme = useTheme();
  const { codigo } = useEmparejado();
  const { sonDeEjemplo, refrescar } = useArticulos();
  const [hoja, setHoja] = useState<null | 'agregar' | Foto>(null);
  const [error, setError] = useState<string | null>(null);
  const porSubir = useCola().filter((x) => x.tipo === 'foto' && x.id === articulo.id && !x.error).length;
  if (sonDeEjemplo) return null;

  const agregar = async (origen: Origen) => {
    setHoja(null);
    const elegidas = await pedirFotos(origen, 10);
    setError(elegidas.error);
    if (!elegidas.uris.length) return;
    // Una foto: se abre en el editor (recortar, girar, quitar fondo). Varias: se guardan todas.
    if (elegidas.uris.length === 1) return router.push({ pathname: '/editor', params: { operacion: String(articulo.id), uri: elegidas.uris[0] } });
    await guardarFotos(articulo.id, elegidas.uris);
  };

  // Se ve el orden nuevo al instante; si el servidor falla, se regresa al anterior.
  const reordenar = async (ids: number[]) => {
    onFotos(ids.map((id) => fotos.find((f) => f.id === id)).filter((f) => f !== undefined));
    const r = await api.ordenarFotos(articulo.id, ids);
    onFotos(r.ok ? r.datos.fotos : fotos);
    if (!r.ok) return setError(r.error);
    await refrescar(articulo.id);
  };

  const cambiar = async (accion: 'portada' | 'borrar', foto: Foto) => {
    setHoja(null);
    const r = accion === 'portada' ? await api.hacerPortada(foto.id) : await api.borrarFoto(foto.id);
    if (!r.ok) return setError(r.error);
    onFotos(r.datos.fotos);
    await refrescar(articulo.id);
  };

  const foto = hoja && hoja !== 'agregar' ? hoja : null;
  const icono = <ImagePlus size={IconSize.md} color={theme.textoSecundario} />;

  return (
    <View style={{ gap: Spacing.md }}>
      {articulo.portadaId != null || articulo.fotoLocal ? (
        <>
          <Image
            source={articulo.portadaId != null ? api.fuenteFoto(articulo.portadaId, codigo) : { uri: articulo.fotoLocal! }}
            style={[styles.portada, { backgroundColor: theme.superficieAlta }]}
            contentFit="cover"
            transition={150}
            accessibilityLabel="Foto de portada"
            accessibilityIgnoresInvertColors
          />
          <FotosOrdenables fotos={fotos} codigo={codigo} onTocar={setHoja} onReordenar={reordenar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Agregar fotos"
              onPress={() => setHoja('agregar')}
              style={[styles.agregar, styles.cuadro, { borderColor: theme.borde }]}>
              {icono}
            </Pressable>
          </FotosOrdenables>
        </>
      ) : (
        <Pressable
          accessibilityRole="button"
          onPress={() => setHoja('agregar')}
          style={({ pressed }) => [styles.agregar, styles.ancho, { borderColor: theme.borde, opacity: pressed ? 0.6 : 1 }]}>
          {icono}
          <ThemedText type="cuerpoFuerte" themeColor="textoSecundario">
            Agregar fotos
          </ThemedText>
        </Pressable>
      )}
      {porSubir ? (
        <ThemedText type="chico" themeColor="textoSecundario" style={styles.margen} aria-live="polite">
          {porSubir === 1 ? 'Subiendo 1 foto' : `Subiendo ${porSubir} fotos`}; puedes salir, sigue sola.
        </ThemedText>
      ) : null}
      {error ? (
        <View style={styles.margen}>
          <MensajeError error={error} />
        </View>
      ) : null}

      <Hoja visible={hoja === 'agregar'} titulo="Agregar fotos" onCerrar={() => setHoja(null)}>
        <OpcionMenu texto="Tomar una foto" Icono={Camera} onPress={() => agregar('camara')} />
        <OpcionMenu texto="Elegir de la galería" Icono={Images} onPress={() => agregar('galeria')} />
      </Hoja>

      {foto ? (
        <Hoja visible titulo="Foto" onCerrar={() => setHoja(null)}>
          <OpcionMenu
            texto="Editar foto"
            Icono={Pencil}
            onPress={() => {
              setHoja(null);
              router.push({
                pathname: '/editor',
                params: { operacion: String(articulo.id), foto: String(foto.id), portada: fotos[0]?.id === foto.id ? '1' : '0' },
              });
            }}
          />
          {fotos[0]?.id !== foto.id ? <OpcionMenu texto="Usar como portada" Icono={Star} onPress={() => cambiar('portada', foto)} /> : null}
          <OpcionMenu texto="Borrar foto" Icono={Trash2} peligro onPress={() => cambiar('borrar', foto)} />
        </Hoja>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  margen: {
    marginHorizontal: Spacing.lg,
  },
  portada: {
    marginHorizontal: Spacing.lg,
    aspectRatio: 4 / 3,
    borderRadius: Radius.lg,
  },
  agregar: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cuadro: {
    width: 72,
    height: 72,
  },
  ancho: {
    flexDirection: 'row',
    gap: Spacing.sm,
    minHeight: 72,
    marginHorizontal: Spacing.lg,
  },
});
