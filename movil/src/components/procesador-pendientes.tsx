/**
 * Hace solo lo que quedó esperando sin señal en cuanto vuelve el internet: primero guarda compras, ventas y fotos; luego hace las
 * búsquedas, una por una. No dibuja nada; lo que espera se ve en el inventario y en Buscar.
 */
import { useNetworkState } from 'expo-network';
import { useEffect, useRef, useState } from 'react';

import { buscar, SinConexion } from '@/datos/busqueda';
import { mandarCola, useCola } from '@/datos/cola';
import { useEmparejado } from '@/datos/emparejado';
import { actualizarPendiente, usePendientes } from '@/datos/pendientes';

// Si el celular dice que hay internet pero el servidor no responde (wifi sin salida), no reintentar
// sin parar: esperar un poco entre intentos.
const ESPERA_MS = 30_000;

export function ProcesadorPendientes() {
  const red = useNetworkState();
  const { estado } = useEmparejado();
  const pendientes = usePendientes();
  const hayPorMandar = useCola().some((x) => !x.error);
  const corriendo = useRef(false);
  const [pausaHasta, setPausaHasta] = useState(0);
  const [, setTic] = useState(0);
  const conectado = red.isConnected === true && red.isInternetReachable !== false;
  const hayEsperando = pendientes.some((p) => p.estado === 'esperando');

  useEffect(() => {
    if (estado !== 'emparejado' || !conectado || !(hayEsperando || hayPorMandar) || corriendo.current) return;
    const falta = pausaHasta - Date.now();
    if (falta > 0) {
      const t = setTimeout(() => setTic((n) => n + 1), falta);
      return () => clearTimeout(t);
    }
    corriendo.current = true;
    void (async () => {
      let haySenal = await mandarCola();
      for (const p of haySenal ? pendientes.filter((x) => x.estado === 'esperando') : []) {
        actualizarPendiente(p.id, { estado: 'buscando' });
        try {
          actualizarPendiente(p.id, { estado: 'listo', resultado: await buscar(p.entrada), error: undefined });
        } catch (e) {
          // Se volvió a ir la señal: se queda esperando y se reintenta después.
          if (e instanceof SinConexion) {
            haySenal = false;
            actualizarPendiente(p.id, { estado: 'esperando' });
            break;
          }
          actualizarPendiente(p.id, { estado: 'error', error: e instanceof Error ? e.message : 'No se encontró' });
        }
      }
      corriendo.current = false;
      if (!haySenal) setPausaHasta(Date.now() + ESPERA_MS);
    })();
  });

  return null;
}
