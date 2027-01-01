/** Conectar a Muse con el inventario, en dos pasos, y lo que puede hacer ya conectado. */
import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, ScrollView, StyleSheet, View } from 'react-native';

import { MensajeError } from '@/components/formulario';
import { Hoja, OpcionMenu } from '@/components/hoja';
import { Check, CircleCheck, Copy, KeyRound, Undo2, Unplug } from '@/components/iconos';
import { PantallaInterior } from '@/components/pantalla';
import { Plegable } from '@/components/plegable';
import { ThemedText } from '@/components/themed-text';
import { Boton, Tarjeta } from '@/components/ui';
import { IconSize, Radius, Spacing } from '@/constants/theme';
import * as api from '@/datos/api';
import { useArticulos } from '@/datos/articulos';
import { haceCuanto } from '@/datos/formato';
import { preferir } from '@/datos/preferencias';
import { useTheme } from '@/hooks/use-theme';

/** Cada cuánto se revisa si ya se conectó, mientras hay un código en pantalla. */
const REVISAR = 8000;

const paraConectar = (direccion: string) =>
  [
    'Crea un conector personalizado (Custom Connector) llamado Revende para este servidor MCP remoto:',
    direccion,
    'Usa Streamable HTTP con autenticación OAuth. Cuando esté listo, dame el botón para conectarlo.',
  ].join('\n');

const TAREA_DIARIA = `Crea una tarea programada que corra una vez al día, a las 10 de la mañana, con el conector Revende:

1. Pide en Revende mis artículos publicados y revisa esos anuncios en mi Facebook Marketplace. Si a alguno le falta el enlace, guárdalo con marcar_publicado.
2. Lee los chats de esos anuncios. Si en alguno quedó claro que lo apartaron o que ya se vendió, avísale a Revende con proponer_estado. Pon el precio solo si en el chat dice en cuánto quedó.
3. Pide en Revende los que tienen falta_precio_marketplace y busca máximo 5. Guarda el precio solo si encuentras 3 anuncios o más del mismo modelo exacto.

No publiques, no cambies precios y no contestes chats. Al final dime en una frase qué encontraste.`;

export default function Muse() {
  const { sonDeEjemplo } = useArticulos();
  const [datos, setDatos] = useState<api.ConexionesApi | null>(null);
  const [codigo, setCodigo] = useState<{ codigo: string; vence: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vez, setVez] = useState(0);
  const conectado = Boolean(datos?.conexiones.length);

  const poner = useCallback((r: api.Respuesta<api.ConexionesApi>) => {
    setError(r.ok ? null : r.error);
    if (!r.ok) return;
    setDatos(r.datos);
    preferir({ muse: r.datos.conexiones.length > 0 });
  }, []);

  // Al abrir, al regresar de Muse y, con un código a la vista, cada pocos segundos.
  const esperando = codigo !== null && !conectado;
  useEffect(() => {
    if (sonDeEjemplo) return;
    const revisar = () => void api.leerConexiones().then(poner);
    revisar();
    const cada = esperando ? setInterval(revisar, REVISAR) : undefined;
    const s = AppState.addEventListener('change', (a) => {
      if (a === 'active') revisar();
    });
    return () => {
      clearInterval(cada);
      s.remove();
    };
  }, [sonDeEjemplo, esperando, poner, vez]);

  const pedirCodigo = async () => {
    const r = await api.pedirCodigoDeConexion();
    setError(r.ok ? null : r.error);
    if (r.ok) setCodigo(r.datos);
  };

  return (
    <PantallaInterior titulo="Muse">
      <ScrollView contentContainerStyle={styles.contenido}>
        {sonDeEjemplo ? (
          <ThemedText themeColor="textoSecundario">Con los datos de ejemplo no se puede conectar.</ThemedText>
        ) : !datos ? (
          error ? (
            <>
              <MensajeError error={error} />
              <Boton texto="Reintentar" variante="secundario" onPress={() => setVez((v) => v + 1)} />
            </>
          ) : (
            <ActivityIndicator />
          )
        ) : conectado ? (
          <Conectado datos={datos} error={error} onQuitar={async () => {
            for (const c of datos.conexiones) poner(await api.desconectar(c.id));
            setCodigo(null);
          }} />
        ) : (
          <SinConectar direccion={datos.direccion} codigo={codigo} error={error} onCodigo={pedirCodigo} />
        )}
      </ScrollView>
    </PantallaInterior>
  );
}

function SinConectar({ direccion, codigo, error, onCodigo }: { direccion: string; codigo: { codigo: string; vence: string } | null; error: string | null; onCodigo: () => Promise<void> }) {
  const [pidiendo, setPidiendo] = useState(false);
  const pedir = async () => {
    setPidiendo(true);
    await onCodigo();
    setPidiendo(false);
  };
  return (
    <>
      <ThemedText themeColor="textoSecundario">
        Conectado, Muse guarda el enlace de tus anuncios, te avisa si uno se apartó o se vendió y busca precios en Marketplace. No puede borrar nada, y un modelo o una
        venta solo cambian si tú dices que sí.
      </ThemedText>

      <Paso numero={1} titulo="Mándale este mensaje a Muse" ayuda="Desde su app o su página; por WhatsApp no se puede.">
        <BotonCopiar texto="Copiar el mensaje" que={paraConectar(direccion)} />
      </Paso>
      <Paso numero={2} titulo="Toca «Connect» y escribe este código" ayuda="Se abre una página de Revende que te lo pide.">
        {codigo ? <Codigo key={codigo.codigo} {...codigo} onOtro={() => void pedir()} pidiendo={pidiendo} /> : <Boton texto={pidiendo ? 'Un momento…' : 'Ver el código'} Icono={KeyRound} ocupado={pidiendo} onPress={() => void pedir()} />}
        <MensajeError error={error} />
      </Paso>

      <Tarjeta style={{ paddingVertical: Spacing.xs }}>
        <Plegable primero titulo="¿Muse no pudo crearlo?" detalle="Agrégalo a mano">
          <ThemedText>En Muse abre Settings, luego Connectors y «Add custom connector», y pega esta dirección:</ThemedText>
          <ThemedText type="cuerpoFuerte" selectable>
            {direccion}
          </ThemedText>
          <BotonCopiar texto="Copiar la dirección" que={direccion} />
          <ThemedText type="chico" themeColor="textoSecundario">
            Si no te sale esa opción, tu cuenta todavía no la tiene. Lo demás de la app funciona igual.
          </ThemedText>
        </Plegable>
      </Tarjeta>
    </>
  );
}

function Paso({ numero, titulo, ayuda, children }: { numero: number; titulo: string; ayuda: string; children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <Tarjeta style={{ gap: Spacing.md }}>
      <View style={styles.renglon}>
        <View style={[styles.numero, { backgroundColor: theme.superficieAlta }]}>
          <ThemedText type="cuerpoFuerte">{numero}</ThemedText>
        </View>
        <View style={{ flex: 1 }}>
          <ThemedText type="cuerpoFuerte">{titulo}</ThemedText>
          <ThemedText type="chico" themeColor="textoSecundario">
            {ayuda}
          </ThemedText>
        </View>
      </View>
      {children}
    </Tarjeta>
  );
}

const minutosPara = (vence: string) => Math.max(0, Math.ceil((Date.parse(vence) - Date.now()) / 60_000));

function Codigo({ codigo, vence, onOtro, pidiendo }: { codigo: string; vence: string; onOtro: () => void; pidiendo: boolean }) {
  const [faltan, setFaltan] = useState(() => minutosPara(vence));
  useEffect(() => {
    const t = setInterval(() => setFaltan(minutosPara(vence)), 5000);
    return () => clearInterval(t);
  }, [vence]);
  if (!faltan) return <Boton texto="Ya venció: ver otro código" Icono={KeyRound} ocupado={pidiendo} onPress={onOtro} />;
  return (
    <>
      <View accessible accessibilityLabel={`Código ${codigo.split('').join(' ')}`} style={{ alignItems: 'center' }}>
        <ThemedText type="titulo" selectable style={styles.codigo}>
          {codigo.slice(0, 4)} {codigo.slice(4)}
        </ThemedText>
        <ThemedText type="chico" themeColor="textoSecundario">
          Sirve una vez, en los próximos {faltan} {faltan === 1 ? 'minuto' : 'minutos'}
        </ThemedText>
      </View>
      <BotonCopiar texto="Copiar el código" que={codigo} />
    </>
  );
}

function Conectado({ datos, error, onQuitar }: { datos: api.ConexionesApi; error: string | null; onQuitar: () => Promise<void> }) {
  const theme = useTheme();
  const [quitando, setQuitando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [{ desde }] = datos.conexiones;
  return (
    <>
      <Tarjeta style={styles.renglon}>
        <CircleCheck size={IconSize.md} color={theme.dinero} />
        <View style={{ flex: 1 }} aria-live="polite">
          <ThemedText type="cuerpoFuerte">Conectado {haceCuanto(desde)}</ThemedText>
          <ThemedText type="chico" themeColor="textoSecundario">
            {datos.ultimo_uso && datos.ultimo_uso > desde ? `Entró por última vez ${haceCuanto(datos.ultimo_uso)}` : 'Todavía no entra'}
          </ThemedText>
        </View>
      </Tarjeta>

      <Tarjeta style={{ gap: Spacing.md }}>
        <View>
          <ThemedText type="cuerpoFuerte">Que revise solo, una vez al día</ThemedText>
          <ThemedText type="chico" themeColor="textoSecundario">
            Mándale este mensaje: revisa tus anuncios y sus chats, y busca precios de hasta 5 modelos. Lo que encuentre te sale en el inventario.
          </ThemedText>
        </View>
        <BotonCopiar texto="Copiar la tarea para Muse" que={TAREA_DIARIA} />
      </Tarjeta>

      <MensajeError error={error} />
      <OpcionMenu texto="Desconectar" Icono={Unplug} onPress={() => setQuitando(true)} />
      <Hoja visible={quitando} titulo="¿Desconectar a Muse?" onCerrar={() => setQuitando(false)}>
        <ThemedText themeColor="textoSecundario">Ya no podrá ver tu inventario. Lo que apuntó se queda. Para volver a conectarlo pides otro código.</ThemedText>
        <OpcionMenu
          texto={ocupado ? 'Desconectando…' : 'Sí, desconectar'}
          Icono={Unplug}
          peligro
          onPress={() => {
            if (ocupado) return;
            setOcupado(true);
            void onQuitar().finally(() => setOcupado(false));
          }}
        />
        <OpcionMenu texto="Dejarlo conectado" Icono={Undo2} onPress={() => setQuitando(false)} />
      </Hoja>
    </>
  );
}

function BotonCopiar({ texto, que }: { texto: string; que: string }) {
  const [copiado, setCopiado] = useState(false);
  return <Boton texto={copiado ? 'Copiado' : texto} variante="secundario" Icono={copiado ? Check : Copy} onPress={() => void Clipboard.setStringAsync(que).then(() => setCopiado(true))} />;
}

const styles = StyleSheet.create({
  contenido: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xxl,
    gap: Spacing.lg,
  },
  renglon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  numero: {
    width: 32,
    height: 32,
    borderRadius: Radius.pildora,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codigo: {
    letterSpacing: 4,
    fontVariant: ['tabular-nums'],
  },
});
