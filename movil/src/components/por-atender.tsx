/** Lo que conviene revisar hoy, todo en una sola tarjeta. Si no hay nada, no se ve. */
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { IrA } from '@/components/fila';
import { Hoja, OpcionMenu } from '@/components/hoja';
import { Clock, CloudOff, MessageCircleQuestionMark, RotateCcw, Search, Trash2, TrendingDown, TrendingUp, TriangleAlert, type LucideIcon } from '@/components/iconos';
import { ThemedText } from '@/components/themed-text';
import { Tarjeta } from '@/components/ui';
import { Spacing, TocableMinimo } from '@/constants/theme';
import * as api from '@/datos/api';
import { useArticulos } from '@/datos/articulos';
import { enPalabras, rutaDe, useAvisos, type Aviso } from '@/datos/avisos';
import { descartar, reintentar, useCola } from '@/datos/cola';
import { fechaCorta, haceCuanto } from '@/datos/formato';
import { usePendientes } from '@/datos/pendientes';

type Renglon = { clave: string; Icono: LucideIcon; texto: string; detalle?: string; serio?: boolean; onPress: () => void };

/** Una falla vieja solo se ve en la pantalla de estado. */
const RECIENTE = 24 * 60 * 60 * 1000;
/** Con más que esto no hace falta avisar: el total está en la pantalla de estado. */
const POCAS = 20;
/** Con más, la tarjeta taparía el inventario: los demás se abren al tocar. */
const A_LA_VISTA = 2;
const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

const iconoDe = (a: Aviso): LucideIcon =>
  a.tipo === 'dias' ? Clock : a.tipo === 'precio' ? (a.datos.ahora > a.datos.antes ? TrendingUp : TrendingDown) : MessageCircleQuestionMark;

/** Lo que dice el servidor de sus fuentes y qué falló hace poco. Consultarlo no gasta búsquedas. */
function useEstadoDelServidor(pedir: boolean, alCambiar: number) {
  const [estado, setEstado] = useState<{ busquedas: api.EstadoApi['busquedas']; fallas: api.FuenteApi[] } | null>(null);
  useEffect(() => {
    if (!pedir) return;
    let vigente = true;
    void api.leerEstado().then((r) => {
      if (!vigente || !r.ok) return;
      const desde = Date.now() - RECIENTE;
      setEstado({ busquedas: r.datos.busquedas, fallas: r.datos.fuentes.filter((f) => f.situacion === 'falla' && f.falla && Date.parse(f.falla) > desde) });
    });
    return () => {
      vigente = false;
    };
  }, [pedir, alCambiar]);
  return estado;
}

export function PorAtender() {
  const { articulos, sonDeEjemplo, error, sincronizado, recargar } = useArticulos();
  const avisos = useAvisos().filter((a) => !a.visto);
  const cola = useCola();
  const listas = usePendientes().filter((p) => p.estado === 'listo').length;
  const servidor = useEstadoDelServidor(!sonDeEjemplo, articulos.length);
  const [todos, setTodos] = useState(false);
  const [viendoCola, setViendoCola] = useState(false);

  const renglones: Renglon[] = [];
  const rechazados = cola.filter((x) => x.error);
  const esperan = cola.length - rechazados.length;
  if (rechazados.length) {
    renglones.push({
      clave: 'rechazados',
      Icono: TriangleAlert,
      serio: true,
      texto: cuantos(rechazados.length, 'cambio no se guardó', 'cambios no se guardaron'),
      detalle: rechazados[0].error,
      onPress: () => setViendoCola(true),
    });
  }
  if (error && sincronizado) {
    const pendiente = esperan ? `${cuantos(esperan, 'cambio se guarda', 'cambios se guardan')} al volver la señal.` : 'Toca para actualizar.';
    renglones.push({ clave: 'copia', Icono: CloudOff, texto: `Ves lo guardado ${haceCuanto(sincronizado)}`, detalle: pendiente, onPress: () => void recargar() });
  }
  if (listas) {
    renglones.push({
      clave: 'pendientes',
      Icono: Search,
      texto: listas === 1 ? 'Ya está lista 1 búsqueda' : `Ya están listas ${listas} búsquedas`,
      detalle: 'Las que guardaste sin señal',
      onPress: () => router.push({ pathname: '/buscar', params: { tipo: 'aparatos' } }),
    });
  }
  for (const a of avisos) {
    const { titulo, detalle } = enPalabras(a);
    renglones.push({ clave: `aviso-${a.id}`, Icono: iconoDe(a), texto: titulo, detalle, onPress: () => router.push(rutaDe(a)) });
  }
  const verEstado = () => router.push('/estado');
  const b = servidor?.busquedas;
  if (b && b.restantes <= POCAS) {
    renglones.push({
      clave: 'busquedas',
      Icono: TriangleAlert,
      serio: true,
      texto: b.restantes > 0 ? `Te quedan ${b.restantes} búsquedas de Google` : 'Se acabaron las búsquedas de Google',
      detalle: b.renovacion ? `Se renuevan el ${fechaCorta(b.renovacion.slice(0, 10))}` : undefined,
      onPress: verEstado,
    });
  }
  const fallas = servidor?.fallas ?? [];
  if (fallas.length) {
    renglones.push({
      clave: 'fallas',
      Icono: TriangleAlert,
      serio: true,
      texto: fallas.length === 1 ? `Está fallando ${fallas[0].nombre}` : `Están fallando ${fallas.length} fuentes`,
      detalle: fallas.length === 1 ? undefined : fallas.map((f) => f.nombre).join(', '),
      onPress: verEstado,
    });
  }
  if (!renglones.length) return null;

  // Uno de más cabe igual que el botón que lo escondería.
  const ver = todos || renglones.length <= A_LA_VISTA + 1 ? renglones : renglones.slice(0, A_LA_VISTA);
  return (
    <Tarjeta style={styles.tarjeta}>
      {ver.map(({ clave, serio, ...r }, i) => (
        <IrA key={clave} {...r} color={serio ? 'peligro' : 'texto'} primero={i === 0} />
      ))}
      {ver.length < renglones.length ? (
        <Pressable accessibilityRole="button" onPress={() => setTodos(true)} style={({ pressed }) => [styles.mas, { opacity: pressed ? 0.6 : 1 }]}>
          <ThemedText type="cuerpoFuerte" themeColor="enlace">
            Ver {renglones.length - ver.length} más
          </ThemedText>
        </Pressable>
      ) : null}

      <Hoja visible={viendoCola && rechazados.length > 0} titulo="No se guardó" onCerrar={() => setViendoCola(false)}>
        {rechazados.map((x) => {
          const a = articulos.find((y) => y.id === x.id);
          const que = x.tipo === 'foto' ? 'Una foto' : x.tipo === 'registrar' ? 'El registro' : 'Un cambio';
          return (
            <IrA
              key={x.clave}
              primero
              Icono={Trash2}
              color="peligro"
              texto={`Descartar: ${que.toLowerCase()} de ${a?.nombre ?? 'un artículo que ya no está'}`}
              detalle={x.error}
              onPress={() => descartar(x)}
            />
          );
        })}
        <OpcionMenu
          texto="Intentar otra vez"
          Icono={RotateCcw}
          onPress={() => {
            setViendoCola(false);
            reintentar();
          }}
        />
      </Hoja>
    </Tarjeta>
  );
}

const styles = StyleSheet.create({
  tarjeta: {
    paddingVertical: Spacing.xs,
  },
  mas: {
    minHeight: TocableMinimo,
    justifyContent: 'center',
  },
});
