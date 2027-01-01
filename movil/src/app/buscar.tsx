import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BuscarDeportivas } from '@/components/buscar-deportivas';
import { BuscarPokemon } from '@/components/buscar-pokemon';
import { CampoBusqueda } from '@/components/campo-busqueda';
import { Fila, FotoDeFila, TituloLista } from '@/components/fila';
import { ScanLine, Search } from '@/components/iconos';
import { ListaPendientes } from '@/components/lista-pendientes';
import { BarraSuperior } from '@/components/pantalla';
import { PantallaVacia } from '@/components/pantalla-vacia';
import { Segmentos } from '@/components/segmentos';
import { AvisoEjemplo, BotonRedondo, Miniatura } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useArticulos } from '@/datos/articulos';
import { haceCuanto, pesos } from '@/datos/formato';
import { coincide, dice } from '@/datos/inventario';
import { usePendientes } from '@/datos/pendientes';
import { abrirCamara, preferir, usePreferencias } from '@/datos/preferencias';
import { precioDeReciente, quitarReciente, useRecientes } from '@/datos/recientes';
import { TIPOS_VIVO, type TipoVivo } from '@/datos/tarjetas-vivo';
import { codigoDe, costoDe, estadoDe, NOMBRE_ESTADO } from '@/datos/tipos';
import { useTheme } from '@/hooks/use-theme';

const MAX_TUYOS = 6;

/** El único buscador: lo tuyo, lo que ya buscaste y precios nuevos, de aparatos o de tarjetas. */
export default function Buscar() {
  const p = useLocalSearchParams<{ tipo?: TipoVivo; foto?: string }>();
  const theme = useTheme();
  const preferencias = usePreferencias();
  const { sonDeEjemplo } = useArticulos();
  const tipo = p.tipo ?? preferencias.tipo;

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.contenedor, { backgroundColor: theme.fondo }]}>
      <BarraSuperior titulo="Buscar">
        <BotonRedondo etiqueta="Usar la cámara" Icono={ScanLine} onPress={() => abrirCamara({ reemplazar: true, tipo })} />
      </BarraSuperior>
      {/* También en Android: la pantalla ya no se encoge sola cuando sale el teclado. */}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          {sonDeEjemplo ? <AvisoEjemplo /> : null}
          <Segmentos
            etiqueta="Qué buscas"
            opciones={TIPOS_VIVO}
            actual={tipo}
            onCambio={(id) => {
              preferir({ tipo: id });
              router.setParams({ tipo: id, foto: undefined });
            }}
          />
          {tipo === 'pokemon' ? <BuscarPokemon key={p.foto ?? ''} foto={p.foto} /> : tipo === 'deportivas' ? <BuscarDeportivas /> : <Aparatos />}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Aparatos() {
  const { articulos } = useArticulos();
  const recientes = useRecientes();
  const pendientes = usePendientes();
  const [texto, setTexto] = useState('');
  const escribe = texto.trim().length >= 2;
  const tuyos = escribe ? articulos.filter((a) => coincide(a, texto)) : [];
  const buscados = escribe ? recientes.filter((r) => dice({ nombre: r.resultado.nombre, marca: r.resultado.marca, modelo: null }, texto)) : recientes;

  return (
    <>
      <CampoBusqueda
        etiqueta="Nombre, modelo o código del artículo"
        placeholder="Nombre o modelo, ej. PS5 Slim"
        valor={texto}
        onValor={setTexto}
        autoFocus
        onBuscar={(consulta) => router.push({ pathname: '/resultado', params: { consulta } })}
      />
      {escribe ? null : <ListaPendientes />}
      {tuyos.length ? (
        <>
          <TituloLista texto="Tuyos" />
          {tuyos.slice(0, MAX_TUYOS).map((a) => {
            const precio = a.precioVenta ?? a.precioPublicado ?? costoDe(a);
            return (
              <Fila
                key={a.id}
                imagen={<Miniatura categoria={a.categoria} portadaId={a.portadaId} fotoLocal={a.fotoLocal} tamano="chica" />}
                titulo={a.nombre}
                detalle={`${codigoDe(a.id)} · ${NOMBRE_ESTADO[estadoDe(a)]}`}
                valor={precio == null ? null : pesos(precio)}
                nota={a.precioVenta != null ? 'vendido en' : a.precioPublicado ? 'publicado en' : precio == null ? null : 'te costó'}
                onPress={() => router.push({ pathname: '/articulo/[id]', params: { id: String(a.id) } })}
              />
            );
          })}
        </>
      ) : null}
      {buscados.length ? (
        <>
          <TituloLista texto="Ya lo buscaste" ayuda={escribe ? undefined : 'Se abren al instante, también sin señal.'} />
          {buscados.map((r) => {
            const precio = precioDeReciente(r.resultado);
            return (
              <Fila
                key={r.id}
                imagen={<FotoDeFila uri={r.resultado.foto} Icono={Search} />}
                titulo={r.resultado.nombre}
                detalle={haceCuanto(r.fecha)}
                valor={precio ? pesos(precio.precio) : 'Sin datos'}
                nota={precio?.fuente}
                onPress={() => router.push({ pathname: '/resultado', params: { reciente: r.id } })}
                onQuitar={() => quitarReciente(r.id)}
              />
            );
          })}
        </>
      ) : null}
      {!escribe && !buscados.length && !pendientes.length ? (
        <PantallaVacia Icono={Search} titulo="Busca por nombre o modelo" texto="Aquí también se queda lo que vayas buscando, con su precio, para verlo sin señal." />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    flex: 1,
  },
  contenido: {
    flexGrow: 1,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xxl,
    gap: Spacing.md,
  },
});
