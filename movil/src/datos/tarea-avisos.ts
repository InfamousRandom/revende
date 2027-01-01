/**
 * Notificaciones en el celular, sin servicios de terceros: Android despierta la app cada tantas horas, se preguntan los avisos al
 * servidor y se enseña solo lo nuevo. Se declara en `index.ts`, antes que las pantallas, porque Android la corre sin abrir ninguna.
 */
import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import { router, type Href } from 'expo-router';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { leerAvisos } from './api';
import { enPalabras, rutaDe } from './avisos';
import { guardarCopia, leerCopia } from './copia';
import { leerCodigo } from './dispositivo';
import { preferir } from './preferencias';

export const HAY_AVISOS = Platform.OS === 'android';
const TAREA = 'avisos-del-inventario';
const CANAL = 'inventario';
const ARCHIVO = 'notificados.json';
/** Minutos. El servidor los prepara una vez al día; Muse puede proponer algo a cualquier hora. */
const CADA = 4 * 60;
/** Más juntos ya no se leen: el resto se ve en la app. */
const JUNTOS = 4;

async function notificar() {
  if (!(await leerCodigo())) return;
  const r = await leerAvisos();
  if (!r.ok) return;
  const ya = new Set(await leerCopia<number[]>(ARCHIVO));
  const nuevos = r.datos.avisos.filter((a) => !ya.has(a.id));
  for (const a of nuevos.slice(0, JUNTOS)) {
    const { titulo, detalle } = enPalabras(a);
    await Notifications.scheduleNotificationAsync({ content: { title: titulo, body: detalle, data: { ruta: rutaDe(a) } }, trigger: { channelId: CANAL } });
  }
  await guardarCopia(ARCHIVO, () => r.datos.avisos.map((a) => a.id));
}

if (HAY_AVISOS) {
  TaskManager.defineTask(TAREA, async () => {
    try {
      await notificar();
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

/** Los prende o los apaga. false si Pablo no dio permiso de notificaciones. */
export async function activarAvisos(si: boolean): Promise<boolean> {
  if (!HAY_AVISOS) return false;
  const puesta = await TaskManager.isTaskRegisteredAsync(TAREA);
  if (!si) {
    preferir({ avisos: false });
    if (puesta) await BackgroundTask.unregisterTaskAsync(TAREA);
    return true;
  }
  // Android solo pregunta si ya hay un canal.
  // eslint-disable-next-line import/namespace -- sí existe; eslint no sigue los `export *` de esta librería
  await Notifications.setNotificationChannelAsync(CANAL, { name: 'Tu inventario', importance: Notifications.AndroidImportance.DEFAULT });
  const { granted } = await Notifications.requestPermissionsAsync();
  preferir({ avisos: granted });
  if (!granted) return false;
  // Lo que ya se ve en la app no se vuelve a avisar.
  const r = await leerAvisos();
  if (r.ok) await guardarCopia(ARCHIVO, () => r.datos.avisos.map((a) => a.id));
  if (!puesta) await BackgroundTask.registerTaskAsync(TAREA, { minimumInterval: CADA });
  return true;
}

/** Al tocar una notificación se abre lo que dice, también si la app estaba cerrada. Regresa cómo dejar de escuchar. */
export function abrirAlTocar(): (() => void) | undefined {
  if (!HAY_AVISOS) return undefined;
  const abrir = (r: Notifications.NotificationResponse | null) => {
    const ruta = r?.notification.request.content.data?.ruta;
    if (typeof ruta !== 'string' || !/^\/(articulo\/\d+|importar\?aviso=\d+)$/.test(ruta)) return;
    Notifications.clearLastNotificationResponse();
    router.push(ruta as Href);
  };
  abrir(Notifications.getLastNotificationResponse());
  const s = Notifications.addNotificationResponseReceivedListener(abrir);
  return () => s.remove();
}
