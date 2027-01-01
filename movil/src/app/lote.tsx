import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Calculadora, useCuenta } from '@/components/calculadora';
import { ElegirModelo } from '@/components/elegir-modelo';
import { Fila, FotoDeFila, IrA } from '@/components/fila';
import { BotonGuardar } from '@/components/formulario';
import { CampoPesos, Hoja } from '@/components/hoja';
import { Barcode, Layers, Plus, Trash2 } from '@/components/iconos';
import { BarraSuperior, regresar } from '@/components/pantalla';
import { PantallaVacia } from '@/components/pantalla-vacia';
import { ThemedText } from '@/components/themed-text';
import { AvisoEjemplo, BarraDeAcciones, Boton, BotonRedondo } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import * as api from '@/datos/api';
import { hoy, useArticulos } from '@/datos/articulos';
import { buscar, buscarEjemplo, recordarModelo } from '@/datos/busqueda';
import { precioDeReventa, repartirLote } from '@/datos/decision';
import { pesos } from '@/datos/formato';
import { guardarFotos } from '@/datos/cola';
import { actualizarElemento, busquedasEstimadas, quitarDelLote, useLote, vaciarLote, type ElementoLote } from '@/datos/lote';
import { abrirCamara } from '@/datos/preferencias';
import { useTheme } from '@/hooks/use-theme';

/** Cuántos se buscan a la vez: más rápido, sin saturar el servidor. */
const A_LA_VEZ = 3;
const agregar = () => abrirCamara({ reemplazar: true, modo: 'foto', tipo: 'aparatos', lote: '1' });
/** Precio de reventa de un artículo del lote (tus ventas, lo que viste publicado o usados). Nunca inventado. */
const reventa = (e: ElementoLote) => (e.resultado ? precioDeReventa(e.resultado) : null);

/** Varios artículos que se compran juntos: cuánto valen entre todos y cuánto pagar como máximo. */
export default function Lote() {
  const theme = useTheme();
  const lista = useLote();
  const { sonDeEjemplo, registrar } = useArticulos();
  const [comprando, setComprando] = useState(false);
  const [pagado, setPagado] = useState('');
  // Si algo falla a la mitad: lo que ya se guardó, para repartir entre lo que falta solo el resto.
  const [yaRepartido, setYaRepartido] = useState(0);
  const [registrando, setRegistrando] = useState(false);
  const [errorCompra, setErrorCompra] = useState<string | null>(null);
  const [restantes, setRestantes] = useState<number | null>(null);
  const cancelado = useRef(false);
  const [porConfirmar, setPorConfirmar] = useState<string | null>(null);

  const verCuota = () => void api.cuota().then((r) => r.ok && setRestantes(r.datos.restantes));
  useEffect(() => {
    if (!sonDeEjemplo) verCuota();
  }, [sonDeEjemplo]);

  const pendientes = lista.filter((e) => e.estado === 'pendiente');
  const buscando = lista.some((e) => e.estado === 'buscando');
  const conResultado = lista.filter((e) => e.estado === 'listo' && e.resultado);
  const precios = conResultado.map((e) => reventa(e)?.precio ?? null);
  const conPrecio = precios.filter((p) => p !== null);
  const sinConfirmar = conResultado.filter((e) => !e.resultado!.verificado);
  const estimadas = busquedasEstimadas(lista);
  const cuenta = useCuenta(
    conPrecio.length ? { precio: conPrecio.reduce((s, p) => s + p, 0), fuente: `Suma de ${conPrecio.length} de ${lista.length} (tus ventas o usados en Google)` } : null,
    conResultado.length ? 'Ninguno tiene precio de usado: escríbelo' : 'Sale al buscar los precios',
  );

  const buscarTodo = async () => {
    cancelado.current = false;
    const cola = [...pendientes];
    const atender = async () => {
      for (let e = cola.shift(); e && !cancelado.current; e = cola.shift()) {
        actualizarElemento(e.id, { estado: 'buscando' });
        try {
          actualizarElemento(e.id, { estado: 'listo', resultado: await (sonDeEjemplo ? buscarEjemplo(e.entrada) : buscar(e.entrada)) });
        } catch (err) {
          actualizarElemento(e.id, { estado: 'error', error: err instanceof Error ? err.message : 'No se encontró' });
        }
      }
    };
    await Promise.all(Array.from({ length: A_LA_VEZ }, atender));
    if (!sonDeEjemplo) verCuota();
  };

  const eligiendo = lista.find((e) => e.id === porConfirmar)?.resultado;
  // Igual que en Resultado: el mismo nombre se confirma; otro distinto vuelve a buscar precios.
  const elegirModelo = async (nombre: string) => {
    const e = lista.find((x) => x.id === porConfirmar);
    setPorConfirmar(null);
    if (!e?.resultado) return;
    const antes = e.resultado;
    if (!sonDeEjemplo) recordarModelo(antes, nombre);
    if (nombre.toLowerCase() === antes.nombre.toLowerCase()) {
      return actualizarElemento(e.id, { resultado: { ...antes, verificado: 'confirmado' } });
    }
    actualizarElemento(e.id, { estado: 'buscando' });
    try {
      const entrada = { tipo: 'texto', consulta: nombre } as const;
      const nuevo = sonDeEjemplo ? await buscarEjemplo(entrada) : await buscar(entrada);
      actualizarElemento(e.id, { estado: 'listo', resultado: { ...nuevo, foto: antes.foto } });
    } catch {
      // Sin precios nuevos se queda lo que había, aún por confirmar.
      actualizarElemento(e.id, { estado: 'listo', resultado: antes });
    }
  };

  // Al comprar el lote, cada artículo queda registrado con su parte de lo pagado (según lo que vale).
  const partes = repartirLote(Math.max(0, Number(pagado) - yaRepartido), precios);
  const registrarLote = async () => {
    const total = Number(pagado);
    setRegistrando(true);
    setErrorCompra(null);
    for (const [i, e] of conResultado.entries()) {
      const r = e.resultado!;
      const hecho = await registrar(
        { nombre: r.nombre, marca: r.marca, codigo_barras: r.codigo },
        {
          precio_compra: partes[i],
          fecha_compra: hoy(),
          condicion: 'usado_bueno',
          verificado_por: r.verificado ?? 'confirmado',
          notas: `Parte de un lote en el que pagaste ${pesos(total)} en total.`,
        },
        `lote-${e.id}`,
      );
      if (!hecho.ok) {
        setRegistrando(false);
        return setErrorCompra(`${r.nombre}: ${hecho.error}`);
      }
      if (!sonDeEjemplo && r.foto) await guardarFotos(hecho.datos.id, [r.foto]);
      // Lo ya registrado sale del lote, por si algo falla a la mitad.
      quitarDelLote(e.id);
      setYaRepartido((n) => n + partes[i]);
    }
    setRegistrando(false);
    setComprando(false);
    vaciarLote();
    router.dismissAll();
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.contenedor, { backgroundColor: theme.fondo }]}>
      <BarraSuperior titulo={lista.length ? `Lote de ${lista.length}` : 'Lote'} cerrar>
        {lista.length ? <BotonRedondo etiqueta="Agregar otro al lote" Icono={Plus} onPress={agregar} /> : null}
      </BarraSuperior>

      {lista.length ? (
        <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
          {sonDeEjemplo ? <AvisoEjemplo /> : null}
          <Calculadora {...cuenta} deLote />
          <View>
            {lista.map((e) => (
              <FilaLote key={e.id} e={e} onConfirmar={() => setPorConfirmar(e.id)} />
            ))}
          </View>
          <IrA
            primero
            Icono={Trash2}
            texto="Vaciar el lote"
            color="peligro"
            onPress={() => {
              cancelado.current = true;
              vaciarLote();
              regresar();
            }}
          />
        </ScrollView>
      ) : (
        <PantallaVacia Icono={Layers} titulo="El lote está vacío" texto="Toma una foto o lee el código de cada artículo y buscamos todos juntos." />
      )}

      {/* Un solo botón: lo que sigue. */}
      {!lista.length ? (
        <BarraDeAcciones>
          <Boton texto="Abrir la cámara" onPress={agregar} />
        </BarraDeAcciones>
      ) : buscando ? (
        <BarraDeAcciones pregunta={`Buscando. ${pendientes.length ? `Faltan ${pendientes.length}` : 'Ya casi'}…`}>
          <Boton texto="Parar" variante="secundario" onPress={() => (cancelado.current = true)} />
        </BarraDeAcciones>
      ) : pendientes.length ? (
        <BarraDeAcciones
          pregunta={`Gasta hasta ${estimadas} ${estimadas === 1 ? 'búsqueda' : 'búsquedas'} de Google${restantes != null ? (estimadas > restantes ? ` y solo te quedan ${restantes}: se busca hasta donde alcance` : `. Te quedan ${restantes}`) : ''}.`}>
          <Boton texto={pendientes.length === 1 ? 'Buscar su precio' : `Buscar los ${pendientes.length} precios`} onPress={() => void buscarTodo()} />
        </BarraDeAcciones>
      ) : sinConfirmar.length ? (
        <BarraDeAcciones pregunta="Los precios son provisionales hasta que digas si es ese modelo.">
          <Boton texto={sinConfirmar.length === 1 ? 'Confirmar 1 modelo' : `Confirmar ${sinConfirmar.length} modelos`} onPress={() => setPorConfirmar(sinConfirmar[0].id)} />
        </BarraDeAcciones>
      ) : conResultado.length ? (
        <BarraDeAcciones>
          <Boton
            texto="Compré el lote"
            onPress={() => {
              setPagado(cuenta.piden);
              setErrorCompra(null);
              setComprando(true);
            }}
          />
        </BarraDeAcciones>
      ) : null}

      <Hoja visible={Boolean(eligiendo)} titulo="¿Cuál es?" onCerrar={() => setPorConfirmar(null)}>
        {eligiendo ? <ElegirModelo key={porConfirmar} r={eligiendo} onElegir={(n) => void elegirModelo(n)} /> : null}
      </Hoja>

      <Hoja visible={comprando} titulo="Registrar el lote" onCerrar={() => setComprando(false)}>
        <CampoPesos etiqueta="¿Cuánto pagaste por todo?" valor={pagado} onCambio={setPagado} autoFocus />
        <ThemedText type="chico" themeColor="textoSecundario">
          {precios.every((p) => p !== null) ? 'Se reparte según lo que vale cada uno:' : 'Algunos no tienen precio, así que se reparte en partes iguales:'}
        </ThemedText>
        <View style={{ gap: Spacing.xs }}>
          {conResultado.map((e, i) => (
            <View key={e.id} style={styles.parte}>
              <ThemedText type="chico" numberOfLines={1} style={{ flex: 1 }}>
                {e.resultado?.nombre}
              </ThemedText>
              <ThemedText type="cuerpoFuerte">{Number(pagado) > 0 ? pesos(partes[i]) : '—'}</ThemedText>
            </View>
          ))}
        </View>
        {conResultado.length < lista.length ? (
          <ThemedText type="chico" themeColor="textoSecundario">
            Los que no se encontraron no se registran.
          </ThemedText>
        ) : null}
        <BotonGuardar
          texto={`Registrar ${conResultado.length} ${conResultado.length === 1 ? 'artículo' : 'artículos'}`}
          falta={Number(pagado) > 0 ? null : 'Escribe cuánto pagaste por el lote.'}
          error={errorCompra}
          ocupado={registrando}
          onPress={() => void registrarLote()}
        />
      </Hoja>
    </SafeAreaView>
  );
}

function FilaLote({ e, onConfirmar }: { e: ElementoLote; onConfirmar: () => void }) {
  const { entrada, resultado: r, estado } = e;
  const v = reventa(e);
  const foto = entrada.tipo === 'foto' ? entrada.uri : entrada.tipo === 'texto' ? (entrada.visto?.foto ?? null) : null;
  const aproximado = estado === 'listo' && r && !r.verificado;
  return (
    <Fila
      imagen={<FotoDeFila uri={foto} Icono={entrada.tipo === 'codigo' ? Barcode : undefined} />}
      titulo={r?.nombre ?? (entrada.tipo === 'codigo' ? `Código ${entrada.codigo}` : entrada.tipo === 'texto' ? entrada.consulta : 'Foto por identificar')}
      detalle={aproximado ? 'Aproximado: toca para confirmarlo' : estado === 'error' ? e.error : estado === 'pendiente' ? 'Sin buscar' : v?.fuente}
      colorDetalle={aproximado ? 'enlace' : estado === 'error' ? 'peligro' : 'textoSecundario'}
      valor={v ? pesos(v.precio) : estado === 'listo' ? 'Sin datos' : null}
      cargando={estado === 'buscando'}
      onPress={r ? (r.verificado ? () => router.push({ pathname: '/resultado', params: { lote: e.id } }) : onConfirmar) : undefined}
      onQuitar={estado === 'buscando' ? undefined : () => quitarDelLote(e.id)}
    />
  );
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
  parte: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
});
