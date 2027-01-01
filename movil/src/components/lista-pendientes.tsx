/** Búsquedas guardadas sin señal, con su estado. Al estar listas se abre su resultado ya buscado. */
import { router } from 'expo-router';

import { Fila, FotoDeFila, TituloLista } from '@/components/fila';
import { Barcode, Search } from '@/components/iconos';
import { quitarPendiente, textoDeEntrada, usePendientes, type Pendiente } from '@/datos/pendientes';

const COMO_VA: Record<Pendiente['estado'], string> = {
  esperando: 'Esperando señal',
  buscando: 'Buscando…',
  listo: 'Lista: toca para ver precios',
  error: 'No se encontró',
};

export function ListaPendientes() {
  const pendientes = usePendientes();
  if (!pendientes.length) return null;
  return (
    <>
      <TituloLista texto="Guardadas sin señal" ayuda={pendientes.some((p) => p.estado === 'esperando') ? 'Se buscan solas cuando vuelva el internet.' : undefined} />
      {pendientes.map((p) => (
        <Fila
          key={p.id}
          imagen={<FotoDeFila uri={p.entrada.tipo === 'foto' ? p.entrada.uri : null} Icono={p.entrada.tipo === 'codigo' ? Barcode : Search} />}
          titulo={p.resultado?.nombre ?? textoDeEntrada(p.entrada)}
          detalle={(p.estado === 'error' && p.error) || COMO_VA[p.estado]}
          colorDetalle={p.estado === 'error' ? 'peligro' : p.estado === 'listo' ? 'dinero' : undefined}
          cargando={p.estado === 'buscando'}
          onPress={p.estado === 'listo' && p.resultado ? () => router.push({ pathname: '/resultado', params: { pendiente: p.id } }) : undefined}
          onQuitar={p.estado === 'buscando' ? undefined : () => quitarPendiente(p.id)}
        />
      ))}
    </>
  );
}
