/** Tarjetas deportivas por sus datos. Las ya buscadas se quedan en el celular, con el precio del día en que se vieron. */
import { router } from 'expo-router';
import { useState } from 'react';

import { Fila, FotoDeFila, TituloLista } from '@/components/fila';
import { Trophy } from '@/components/iconos';
import { FormularioDeportiva } from '@/components/precios-deportiva';
import { ThemedText } from '@/components/themed-text';
import type { TarjetaDeportiva } from '@/datos/api';
import { filtrar, quitarGuardada, useGuardadas, type Guardada } from '@/datos/deportivas';
import { haceCuanto, pesos } from '@/datos/formato';

const MAX_LISTA = 40;
const NUEVA: TarjetaDeportiva = { jugador: '', anio: '', coleccion: '', numero: '', autografo: false, reliquia: false, nota: null, version: '' };

export function BuscarDeportivas() {
  const guardadas = useGuardadas();
  const [jugador, setJugador] = useState('');
  const visibles = filtrar(guardadas, jugador);

  return (
    <>
      <FormularioDeportiva inicial={NUEVA} onJugador={setJugador} onBuscar={(t) => router.push({ pathname: '/deportiva', params: { tarjeta: JSON.stringify(t) } })} />
      {visibles.length ? <TituloLista texto="Ya las buscaste" ayuda="Se abren al instante, también sin señal." /> : null}
      {visibles.slice(0, MAX_LISTA).map((g) => (
        <FilaDeportiva key={g.id} g={g} onQuitar={() => quitarGuardada(g.id)} />
      ))}
      {visibles.length > MAX_LISTA ? (
        <ThemedText type="chico" themeColor="textoSecundario">
          Hay {visibles.length - MAX_LISTA} más. Escribe el jugador para encontrarlas.
        </ThemedText>
      ) : null}
    </>
  );
}

export function FilaDeportiva({ g, onQuitar, reemplazar = false }: { g: Guardada; onQuitar?: () => void; reemplazar?: boolean }) {
  const { tarjeta: t, precios } = g;
  const rango = precios.grupos.find((x) => x.version === t.version && x.nota === t.nota)?.rango;
  const destino = { pathname: '/deportiva', params: { guardada: g.id } } as const;
  return (
    <Fila
      imagen={<FotoDeFila uri={g.foto} Icono={Trophy} />}
      titulo={t.jugador}
      detalle={[t.anio, t.coleccion, `#${t.numero}`, t.version, t.nota].filter(Boolean).join(' · ')}
      valor={rango ? pesos(rango.mediana) : 'Sin datos'}
      nota={haceCuanto(precios.fecha)}
      onPress={() => (reemplazar ? router.replace(destino) : router.push(destino))}
      onQuitar={onQuitar}
    />
  );
}
