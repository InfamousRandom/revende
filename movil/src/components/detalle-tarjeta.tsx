/** Detalle de una carta Pokémon o tarjeta deportiva de la cámara en vivo: cuál es, la cuenta, su precio con fuente y registrarla. */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Calculadora } from '@/components/calculadora';
import { AccionesVivo, EncabezadoVivo, useCuentaDe } from '@/components/detalle-objeto';
import { IrA } from '@/components/fila';
import { ChevronRight, ExternalLink, Layers, PencilLine, RefreshCw, Search } from '@/components/iconos';
import { Plegable } from '@/components/plegable';
import { FormularioDeportiva, PreciosDeTarjeta } from '@/components/precios-deportiva';
import { ThemedText } from '@/components/themed-text';
import { Boton, Pildora, Tarjeta } from '@/components/ui';
import { Fonts, IconSize, Radius, Spacing, TocableMinimo } from '@/constants/theme';
import { guardarTarjeta } from '@/datos/deportivas';
import { fechaCorta, pesos } from '@/datos/formato';
import { useGuia } from '@/datos/guia-pokemon';
import type { CartaPokemon } from '@/datos/pokemon';
import { faltaDe, rangoDeOpciones, valorDeCarta, type CartaViva } from '@/datos/tarjetas-vivo';
import { corregirCarta, corregirDeportiva, elegirCarta, elegirVariante, nombreCompleto, reintentarPrecio, type Objeto } from '@/datos/toma';
import type { ultimaVenta } from '@/datos/ventas';
import { useTheme } from '@/hooks/use-theme';

const FALTA = {
  reverso: 'Falta verla por atrás: ahí vienen el número y el año. Voltéala y vuelve a apuntar, o escribe los datos.',
  datos: 'No se alcanzó a leer todo. Acércate al reverso o escribe los datos.',
  calificacion: 'Falta la calificación, que cambia mucho el precio. Apunta a la etiqueta del frente de la funda, o escribe los datos.',
};

export function DetalleTarjeta({ o, venta, onCerrar }: { o: Objeto; venta: ReturnType<typeof ultimaVenta>; onCerrar: () => void }) {
  const [corrigiendo, setCorrigiendo] = useState(false);
  const cuenta = useCuentaDe(venta, 'No has vendido una igual: escríbelo');
  const { carta, deportiva } = o;
  const oficial = carta?.elegida ?? null;
  const t = deportiva?.tarjeta;
  const falta = deportiva && faltaDe(deportiva);
  const verificada = o.verificado !== null;
  const porElegir = carta ? !oficial : Boolean(falta);

  const datos = oficial
    ? [oficial.expansion, oficial.anio, oficial.rareza]
    : t
      ? [t.version || (deportiva!.frente || verificada ? 'Normal' : null), t.nota, t.autografo ? 'Autógrafo' : null, t.reliquia ? 'Con tela' : null]
      : [];
  const comprar = () =>
    router.push({
      pathname: '/registrar',
      params: {
        nombre: nombreCompleto(o),
        marca: t ? t.coleccion.split(' ')[0] : 'Pokémon TCG',
        categoria: t ? 'tarjetas deportivas' : 'Cartas',
        precio: cuenta.piden,
        foto: o.imagen ?? '',
        vivo: String(o.id),
      },
    });
  const confirmar = () => {
    if (oficial) return elegirCarta(o.id, oficial);
    if (!deportiva) return;
    corregirDeportiva(o.id, deportiva.tarjeta, true);
    if (deportiva.precios?.ofertas.length) void guardarTarjeta(deportiva.tarjeta, deportiva.precios, o.imagen, true);
  };

  return (
    <View style={{ gap: Spacing.lg }}>
      <EncabezadoVivo
        altas
        verificado={verificada}
        imagenes={[o.imagen ? { uri: o.imagen, nombre: 'Tu foto' } : null, oficial?.imagen ? { uri: oficial.imagen, nombre: `Carta ${oficial.nombre}` } : null].filter((x) => x !== null)}>
        {datos.filter(Boolean).join(' · ')}
      </EncabezadoVivo>

      {corrigiendo ? null : o.precio === 'sin-respuesta' ? (
        <Tarjeta style={styles.fuentes}>
          <IrA
            primero
            Icono={RefreshCw}
            texto="Intentar de nuevo"
            detalle={carta ? 'Todavía no se descargan los precios de las cartas. Se necesita señal la primera vez.' : 'No se pudo consultar el precio. Revisa tu señal.'}
            onPress={() => void reintentarPrecio(o.id)}
          />
        </Tarjeta>
      ) : porElegir ? null : (
        <Calculadora {...cuenta} />
      )}

      {carta && o.precio !== 'sin-respuesta' ? <Pokemon o={o} carta={carta} corrigiendo={corrigiendo} onCorregir={setCorrigiendo} /> : null}
      {deportiva && corrigiendo ? (
        <FormularioDeportiva
          inicial={deportiva.tarjeta}
          onBuscar={(tarjeta) => {
            corregirDeportiva(o.id, tarjeta, true);
            setCorrigiendo(false);
          }}
        />
      ) : deportiva && falta ? (
        <Tarjeta style={{ gap: Spacing.md }}>
          <ThemedText>{FALTA[falta]}</ThemedText>
          <Boton texto="Escribir los datos" variante="secundario" Icono={PencilLine} onPress={() => setCorrigiendo(true)} />
        </Tarjeta>
      ) : deportiva && o.precio === 'buscando' ? (
        <Tarjeta style={styles.fuentes}>
          <Plegable primero titulo="Lo que piden en eBay" cargando />
        </Tarjeta>
      ) : deportiva?.precios && o.precio === 'listo' ? (
        <>
          {/* Lo que se leyó, para compararlo con la tarjeta. */}
          <ThemedText type="chico" themeColor="textoSecundario">
            {[t!.anio, t!.coleccion, `número ${t!.numero}`].join(' · ')}
            {deportiva.frente || verificada ? '' : '. Por atrás no se distingue el color: el precio es de la normal. Voltéala o elige su versión.'}
          </ThemedText>
          <PreciosDeTarjeta
            key={deportiva.precios.fecha}
            precios={deportiva.precios}
            tarjeta={deportiva.tarjeta}
            onElegir={(cambios) => corregirDeportiva(o.id, { ...deportiva.tarjeta, ...cambios }, verificada)}
          />
        </>
      ) : null}

      <AccionesVivo o={o} este="esta" porElegir={porElegir} corrigiendo={corrigiendo} onCorregir={setCorrigiendo} onSi={confirmar} onComprar={comprar} onCerrar={onCerrar} />
    </View>
  );
}

function Pokemon({ o, carta, corrigiendo, onCorregir }: { o: Objeto; carta: CartaViva; corrigiendo: boolean; onCorregir: (v: boolean) => void }) {
  const theme = useTheme();
  const guia = useGuia();
  const { elegida, opciones, variante } = carta;
  const valor = valorDeCarta(carta);
  const enPesos = (dolares: number) => pesos(Math.round(dolares * (carta.cambio?.usd_mxn ?? 0)));
  const conPrecio = elegida?.precios.filter((p) => p.mercado != null || p.bajo != null) ?? [];

  if (corrigiendo || !elegida) {
    return (
      <View style={{ gap: Spacing.sm }}>
        {corrigiendo ? null : (
          <ThemedText type="chico" themeColor="textoSecundario">
            {opciones.length
              ? `Hay ${opciones.length} con ese nombre y número. Compárala con las imágenes.`
              : 'No hay ninguna carta con lo que se leyó. Acércate para que se lea el número de abajo, o escríbelo.'}
          </ThemedText>
        )}
        {corrigiendo ? null : opciones.map((c) => <OpcionCarta key={c.id} c={c} rango={rangoDeOpciones({ ...carta, opciones: [c] })} onPress={() => elegirCarta(o.id, c)} />)}
        <EscribirCarta
          key={corrigiendo ? 'si' : 'no'}
          inicial={corrigiendo || !opciones.length ? carta : null}
          onBuscar={(nombre, numero) => {
            const hay = corregirCarta(o.id, nombre, numero);
            if (hay) onCorregir(false);
            return hay;
          }}
        />
      </View>
    );
  }
  return (
    <Tarjeta style={{ gap: Spacing.sm }}>
      <ThemedText type="chico" themeColor="textoSecundario" accessibilityRole="header">
        Precio de mercado en TCGplayer
      </ThemedText>
      <ThemedText type="titulo" style={{ color: !valor ? theme.textoTenue : valor.dudoso ? theme.textoSecundario : theme.dinero }}>
        {!valor ? 'Sin datos' : valor.min === valor.max ? pesos(valor.medio) : `${pesos(valor.min)} a ${pesos(valor.max)}`}
      </ThemedText>
      {valor?.dudoso ? (
        <ThemedText type="chico" themeColor="peligro">
          No te fíes: se vende poco y no se suma al total.
        </ThemedText>
      ) : null}
      {conPrecio.length > 1 ? (
        <>
          <ThemedText type="chico">¿Cuál es la tuya? Mientras no lo digas, al total se le suma la más barata.</ThemedText>
          <View style={styles.pildoras}>
            {conPrecio.map((p) => (
              <Pildora
                key={p.variante}
                enTarjeta
                texto={`${p.variante} ${enPesos((p.mercado ?? p.bajo)!)}`}
                activa={p.variante === variante}
                onPress={() => elegirVariante(o.id, p.variante === variante ? null : p.variante)}
              />
            ))}
          </View>
        </>
      ) : null}
      <ThemedText type="etiqueta" themeColor="textoTenue">
        {conPrecio.length === 1 ? `${conPrecio[0].variante}${conPrecio[0].mercado == null ? ', lo más bajo que piden' : ''}. ` : ''}
        Carta casi nueva y sin calificar
        {guia.fecha ? `, del ${fechaCorta(guia.fecha.slice(0, 10))}` : ''}
        {carta.cambio ? `, a $${carta.cambio.usd_mxn.toFixed(2)} por dólar` : ''}.
      </ThemedText>
      {elegida.link ? <IrA Icono={ExternalLink} texto="Ver anuncio" onPress={() => void Linking.openURL(elegida.link!)} /> : null}
    </Tarjeta>
  );
}

function OpcionCarta({ c, rango, onPress }: { c: CartaPokemon; rango: [number, number] | null; onPress: () => void }) {
  const theme = useTheme();
  const precio = !rango ? 'Sin precio' : rango[0] === rango[1] ? pesos(rango[0]) : `${pesos(rango[0])} a ${pesos(rango[1])}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[c.nombre, c.numero, c.expansion, precio].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => [styles.opcion, { backgroundColor: theme.superficieAlta, opacity: pressed ? 0.7 : 1 }]}>
      {c.imagen ? <Image source={{ uri: c.imagen }} style={styles.imagenOpcion} contentFit="contain" /> : <Layers size={IconSize.md} color={theme.textoTenue} />}
      <View style={{ flex: 1, gap: 2 }}>
        <ThemedText type="cuerpoFuerte">{c.nombre}</ThemedText>
        <ThemedText type="chico" themeColor="textoSecundario">
          {[c.numero, c.expansion, c.anio].filter(Boolean).join(' · ')}
        </ThemedText>
        <ThemedText type="chico" style={{ color: rango ? theme.dinero : theme.textoTenue }}>
          {precio}
        </ThemedText>
      </View>
      <ChevronRight size={IconSize.sm} color={theme.textoTenue} />
    </Pressable>
  );
}

/** Nombre y número como vienen en la carta. Sin `inicial` empieza cerrado. */
function EscribirCarta({ inicial, onBuscar }: { inicial: { nombre: string; numero: string } | null; onBuscar: (nombre: string, numero: string) => boolean }) {
  const theme = useTheme();
  const [abierto, setAbierto] = useState(inicial !== null);
  const [nombre, setNombre] = useState(inicial?.nombre ?? '');
  const [numero, setNumero] = useState(inicial?.numero ?? '');
  const [error, setError] = useState<string | null>(null);
  if (!abierto) return <Boton texto="Ninguna de estas" variante="secundario" Icono={PencilLine} onPress={() => setAbierto(true)} />;

  const buscar = () => {
    if (!nombre.trim() || !numero.trim()) return setError('Escribe el nombre en inglés y el número, como 199/165.');
    if (!onBuscar(nombre.trim(), numero.trim())) setError('No hay ninguna carta con ese nombre y número. Revisa que sea el nombre en inglés.');
  };
  const campo = (etiqueta: string, ejemplo: string, valor: string, poner: (t: string) => void) => (
    <View style={{ flex: 1, gap: Spacing.xs }}>
      <ThemedText type="chico" themeColor="textoSecundario">
        {etiqueta}
      </ThemedText>
      <TextInput
        accessibilityLabel={etiqueta}
        value={valor}
        onChangeText={(texto) => {
          poner(texto);
          setError(null);
        }}
        placeholder={ejemplo}
        placeholderTextColor={theme.textoTenue}
        autoCorrect={false}
        maxLength={60}
        returnKeyType="search"
        onSubmitEditing={buscar}
        style={[styles.entrada, { color: theme.texto, borderColor: error ? theme.peligro : theme.borde, backgroundColor: theme.fondo }]}
      />
    </View>
  );
  return (
    <View style={{ gap: Spacing.sm }}>
      <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
        {campo('Nombre en inglés', 'Ej. Charizard ex', nombre, setNombre)}
        {campo('Número', 'Ej. 199/165', numero, setNumero)}
      </View>
      {error ? (
        <ThemedText type="chico" accessibilityRole="alert" style={{ color: theme.peligro }}>
          {error}
        </ThemedText>
      ) : null}
      <Boton texto="Buscarla" variante="secundario" Icono={Search} onPress={buscar} />
    </View>
  );
}

const styles = StyleSheet.create({
  fuentes: {
    paddingVertical: Spacing.xs,
  },
  pildoras: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  opcion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: TocableMinimo,
    borderRadius: Radius.md,
    padding: Spacing.sm,
    paddingRight: Spacing.md,
  },
  imagenOpcion: {
    width: 52,
    height: 72,
  },
  entrada: {
    minHeight: TocableMinimo,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    fontFamily: Fonts.regular,
    fontSize: 16,
  },
});
