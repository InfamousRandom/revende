// Una por una: la entrada general de la librería mete las 14 al paquete.
import { PlusJakartaSans_400Regular } from '@expo-google-fonts/plus-jakarta-sans/400Regular';
import { PlusJakartaSans_500Medium } from '@expo-google-fonts/plus-jakarta-sans/500Medium';
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans/800ExtraBold';
import { useFonts } from '@expo-google-fonts/plus-jakarta-sans/useFonts';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AvisoActualizacion } from '@/components/aviso-actualizacion';
import { ProcesadorPendientes } from '@/components/procesador-pendientes';
import { Colors } from '@/constants/theme';
import { ArticulosProvider } from '@/datos/articulos';
import { EmparejadoProvider, useEmparejado } from '@/datos/emparejado';
import { abrirAlTocar } from '@/datos/tarea-avisos';
import { useColorScheme } from '@/hooks/use-color-scheme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const colores = Colors[scheme];
  const [fuentesListas, errorFuentes] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });

  useEffect(() => {
    if (fuentesListas || errorFuentes) SplashScreen.hideAsync();
  }, [fuentesListas, errorFuentes]);

  if (!fuentesListas && !errorFuentes) return null;

  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const tema = {
    ...base,
    colors: {
      ...base.colors,
      background: colores.fondo,
      card: colores.fondo,
      text: colores.texto,
      border: colores.borde,
      primary: colores.primario,
    },
  };

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <ThemeProvider value={tema}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <EmparejadoProvider>
        <ArticulosProvider>
          <Rutas />
          <AvisoActualizacion />
          <ProcesadorPendientes />
        </ArticulosProvider>
      </EmparejadoProvider>
    </ThemeProvider>
    </GestureHandlerRootView>
  );
}

/** Sin código guardado solo se puede ver la pantalla de emparejar. */
function Rutas() {
  const { estado } = useEmparejado();
  if (estado === 'cargando') return null;
  return <Pantallas dentro={estado === 'emparejado' || estado === 'ejemplo'} />;
}

function Pantallas({ dentro }: { dentro: boolean }) {
  useEffect(() => (dentro ? abrirAlTocar() : undefined), [dentro]);
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={dentro}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="capturar" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="en-vivo" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="resultado" options={{ presentation: 'fullScreenModal' }} />
        <Stack.Screen name="articulo/[id]" />
        <Stack.Screen name="corregir/[id]" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="registrar" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="nueva-venta" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="importar" />
        <Stack.Screen name="editor" options={{ presentation: 'fullScreenModal' }} />
        <Stack.Screen name="lote" options={{ presentation: 'fullScreenModal' }} />
        <Stack.Screen name="deportiva" options={{ presentation: 'fullScreenModal' }} />
        <Stack.Screen name="buscar" />
        <Stack.Screen name="reporte" />
        <Stack.Screen name="ajustes" />
        <Stack.Screen name="muse" />
        <Stack.Screen name="estado" />
      </Stack.Protected>
      <Stack.Protected guard={!dentro}>
        <Stack.Screen name="emparejar" />
      </Stack.Protected>
    </Stack>
  );
}
