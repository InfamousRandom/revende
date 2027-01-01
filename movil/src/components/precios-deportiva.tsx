/** Precios de una tarjeta deportiva por versión y calificación, y el formulario para escribir sus datos. */
import { Search } from '@/components/iconos';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { ListaOfertas } from '@/components/ofertas';
import { Plegable } from '@/components/plegable';
import { ThemedText } from '@/components/themed-text';
import { Boton, Pildora, Tarjeta } from '@/components/ui';
import { Fonts, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import type { PreciosDeportiva, TarjetaDeportiva } from '@/datos/api';
import { haceCuanto, pesos } from '@/datos/formato';
import { useTheme } from '@/hooks/use-theme';

const MAX_VERSIONES = 8;
const MAX_LISTA = 60;

const CAMPOS: { id: 'jugador' | 'anio' | 'coleccion' | 'numero'; etiqueta: string; ejemplo: string; error: string }[] = [
  { id: 'jugador', etiqueta: 'Jugador', ejemplo: 'Ej. Lionel Messi', error: 'Escribe el nombre del jugador' },
  { id: 'coleccion', etiqueta: 'Colección', ejemplo: 'Ej. Panini Prizm', error: 'Escribe la colección, como Panini Prizm o Topps Chrome' },
  { id: 'anio', etiqueta: 'Año', ejemplo: 'Ej. 2019-20', error: 'Escribe el año, como 2022 o 2019-20' },
  { id: 'numero', etiqueta: 'Número', ejemplo: 'Ej. 7 o US250', error: 'Escribe el número; casi siempre viene en el reverso' },
];

export function FormularioDeportiva({
  inicial,
  onBuscar,
  onJugador,
}: {
  inicial: TarjetaDeportiva;
  onBuscar: (t: TarjetaDeportiva) => void;
  /** Mientras escribe el nombre, para enseñar las que ya buscó. */
  onJugador?: (nombre: string) => void;
}) {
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
        onChangeText={(t) => {
          setDatos((d) => ({ ...d, [c.id]: t }));
          if (c.id === 'jugador') onJugador?.(t);
        }}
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
      <Boton texto="Buscar precios" Icono={Search} onPress={enviar} />
    </View>
  );
}

export function PreciosDeTarjeta({
  precios,
  tarjeta,
  onElegir,
}: {
  precios: PreciosDeportiva;
  tarjeta: TarjetaDeportiva;
  onElegir: (cambios: Partial<Pick<TarjetaDeportiva, 'version' | 'nota'>>) => void;
}) {
  const [masVersiones, setMasVersiones] = useState(false);
  const { version, nota } = tarjeta;

  // La versión y la calificación de la tuya siempre se ven, aunque hoy nadie la anuncie.
  const versiones = precios.versiones.some((v) => v.nombre === version) ? precios.versiones : [...precios.versiones, { nombre: version, n: 0 }];
  const cerradas = versiones.filter((v, i) => i < MAX_VERSIONES || v.nombre === version);
  const grupos = precios.grupos.filter((g) => g.version === version && g.n > 0).sort((a, b) => (a.nota ? 1 : 0) - (b.nota ? 1 : 0) || b.n - a.n);
  const notas = grupos.some((g) => g.nota === nota) ? grupos : [{ version, nota, n: 0, rango: null }, ...grupos];
  const grupo = notas.find((g) => g.nota === nota)!;
  const ofertas = precios.ofertas.filter((o) => o.aviso || (o.version === version && o.nota === nota)).slice(0, MAX_LISTA);

  return (
    <Tarjeta style={{ gap: Spacing.xs }}>
      <ThemedText type="chico" themeColor="textoSecundario" accessibilityRole="header">
        Lo que piden en eBay
      </ThemedText>
      <ThemedText type="titulo" themeColor={grupo.rango ? 'dinero' : 'textoTenue'} aria-live="polite">
        {grupo.rango ? pesos(grupo.rango.mediana) : 'Sin datos'}
      </ThemedText>
      <ThemedText type="chico" themeColor="textoSecundario" style={{ marginBottom: Spacing.sm }}>
        {grupo.rango
          ? `De ${pesos(grupo.rango.min)} a ${pesos(grupo.rango.max)} · ${grupo.n} anuncios · ${haceCuanto(precios.fecha)}`
          : grupo.n === 0
            ? 'Hoy nadie anuncia una igual.'
            : `Solo hay ${grupo.n} ${grupo.n === 1 ? 'anuncio igual' : 'anuncios iguales'} y hacen falta 3.`}
      </ThemedText>

      <Plegable titulo="Versión" detalle="El color o acabado cambia mucho el precio" valor={version || 'Normal'}>
        <View style={styles.pildoras}>
          {(masVersiones ? versiones : cerradas).map((v) => (
            <Pildora key={v.nombre || 'normal'} enTarjeta texto={v.nombre || 'Normal'} cuenta={v.n} activa={v.nombre === version} onPress={() => onElegir({ version: v.nombre })} />
          ))}
          {versiones.length > cerradas.length ? (
            <Pildora enTarjeta texto={masVersiones ? 'Ver menos' : `Ver ${versiones.length - cerradas.length} más`} activa={false} onPress={() => setMasVersiones((v) => !v)} />
          ) : null}
        </View>
      </Plegable>
      <Plegable titulo="Calificación" valor={nota ?? 'Sin calificar'}>
        <View style={styles.pildoras}>
          {notas.map((g) => (
            <Pildora key={g.nota ?? 'suelta'} enTarjeta texto={g.nota ?? 'Sin calificar'} cuenta={g.n} activa={g.nota === nota} onPress={() => onElegir({ nota: g.nota })} />
          ))}
        </View>
      </Plegable>
      {ofertas.length ? (
        <Plegable titulo="Anuncios" detalle="Compárala con sus fotos">
          <ListaOfertas
            key={`${version}|${nota}`}
            ofertas={ofertas.map((o) => ({ ...o, detalle: [o.dolares ? `${o.dolares} USD` : null, o.envio ? `envío ${pesos(o.envio)}` : null].filter(Boolean).join(' · ') || null }))}
          />
        </Plegable>
      ) : null}
      <ThemedText type="etiqueta" themeColor="textoTenue">
        Es lo que piden, no en lo que se vendió. Sin envío ni impuestos
        {precios.tipoCambio ? `; a $${precios.tipoCambio.toFixed(2)} por dólar, según eBay` : ''}.
      </ThemedText>
    </Tarjeta>
  );
}

const styles = StyleSheet.create({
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
});
