import { router, useLocalSearchParams } from 'expo-router';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ElegirFecha } from '@/components/elegir-fecha';
import { ElegirProducto, type Sugerencia } from '@/components/elegir-producto';
import { ElegirEstado } from '@/components/estado-articulo';
import { Campo, EntradaTexto } from '@/components/formulario';
import { CampoPesos } from '@/components/hoja';
import { PantallaFormulario } from '@/components/pantalla';
import { ThemedText } from '@/components/themed-text';
import { AvisoEjemplo } from '@/components/ui';
import { IconSize, Spacing, TocableMinimo } from '@/constants/theme';
import type { EstadoArticulo } from '@/datos/ajustes';
import { hoy, nuevaClave, useArticulos } from '@/datos/articulos';
import { pesos } from '@/datos/formato';
import { subirFotos } from '@/datos/fotos';
import { dice, productosDe } from '@/datos/inventario';
import { NOMBRE_CONDICION, nombreCategoria, type Condicion } from '@/datos/tipos';
import { cambiarObjeto } from '@/datos/toma';
import { useTheme } from '@/hooks/use-theme';

/** Las direcciones de las demás fotos elegidas llegan juntas en un solo parámetro. */
function fotosDe(foto?: string, extra?: string): string[] {
  try {
    return [foto, ...(extra ? (JSON.parse(extra) as string[]) : [])].filter((u): u is string => Boolean(u));
  } catch {
    return foto ? [foto] : [];
  }
}

/**
 * Registrar una compra en menos de 30 segundos: solo el artículo y el precio son obligatorios;
 * la fecha es hoy y la condición tiene un valor por defecto.
 */
export default function Registrar() {
  const params = useLocalSearchParams<{ nombre?: string; marca?: string; codigo?: string; categoria?: string; maximo?: string; precio?: string; foto?: string; extra?: string; verificado?: string; condicion?: string; cargador?: string; caja?: string; vivo?: string }>();
  const { articulos, sonDeEjemplo, registrar, refrescar } = useArticulos();
  const theme = useTheme();

  const [clave] = useState(nuevaClave);
  const [nombre, setNombre] = useState(params.nombre ?? '');
  const [elegida, setElegida] = useState<Sugerencia | null>(null);
  const [marca, setMarca] = useState(params.marca ?? '');
  const [modelo, setModelo] = useState('');
  const [categoria, setCategoria] = useState(params.categoria ?? '');
  const [precio, setPrecio] = useState(params.precio ?? '');
  const [fecha, setFecha] = useState(hoy);
  // Lo que ya eligió al ver el precio.
  const [estado, setEstado] = useState<EstadoArticulo>({
    condicion: params.condicion && params.condicion in NOMBRE_CONDICION ? (params.condicion as Condicion) : 'usado_bueno',
    cargador: params.cargador === '1',
    caja: params.caja === '1',
  });
  const [masDatos, setMasDatos] = useState(false);
  const [lugar, setLugar] = useState('');
  const [envio, setEnvio] = useState('');
  const [gastos, setGastos] = useState('');
  const [notas, setNotas] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  // De lo que ya has tenido, para no escribirlo distinto. No gasta búsquedas.
  const sugerencias = productosDe(articulos)
    .filter((p) => dice(p, nombre))
    .slice(0, 5)
    .map((p) => ({ id: String(p.id), nombre: p.nombre, nota: `Ya está en tu catálogo${p.categoria ? ` · ${nombreCategoria(p.categoria)}` : ''}` }));

  const falta = !nombre.trim() ? 'Escribe qué compraste.' : !(Number(precio) > 0) ? 'Escribe cuánto pagaste.' : null;

  const guardar = async () => {
    setOcupado(true);
    setError(null);
    const r = await registrar(
      elegida
        ? { id: Number(elegida.id) }
        : { nombre: nombre.trim(), marca: marca.trim() || null, modelo: modelo.trim() || null, categoria: categoria.trim() || null, codigo_barras: params.codigo || null },
      {
        precio_compra: Number(precio),
        fecha_compra: fecha,
        condicion: estado.condicion ?? 'usado_bueno',
        // Sin marcar no quiere decir que no lo traiga: queda como que no se sabe.
        trae_cargador: estado.cargador || null,
        trae_caja: estado.caja || null,
        lugar_compra: lugar.trim() || null,
        envio_mxn: Number(envio),
        otros_gastos_mxn: Number(gastos),
        notas: notas.trim() || null,
        // Si aquí cambia el nombre, el modelo lo confirma Pablo y ya no el código ni la etiqueta.
        verificado_por:
          !elegida && nombre.trim() === params.nombre && (params.verificado === 'codigo' || params.verificado === 'etiqueta') ? params.verificado : 'confirmado',
      },
      clave,
    );
    if (!r.ok) {
      setOcupado(false);
      return setError(r.error);
    }
    // La primera foto queda de portada. Si alguna falla, el artículo ya quedó y se puede agregar desde su ficha.
    const fotos = fotosDe(params.foto, params.extra);
    if (!sonDeEjemplo && fotos.length) {
      await subirFotos(r.datos.id, fotos);
      await refrescar(r.datos.id);
    }
    setOcupado(false);
    // Desde la cámara en vivo se regresa a ella: puede haber más cosas por registrar.
    if (params.vivo) {
      cambiarObjeto(Number(params.vivo), { comprado: true });
      return router.back();
    }
    router.dismissAll();
    router.push({ pathname: '/articulo/[id]', params: { id: String(r.datos.id) } });
  };

  const Flecha = masDatos ? ChevronUp : ChevronDown;
  return (
    <PantallaFormulario titulo="Registrar compra" boton="Guardar en inventario" ocupado={ocupado} falta={falta} error={error} onGuardar={guardar}>
      {sonDeEjemplo ? <AvisoEjemplo /> : null}

      <ElegirProducto
        etiqueta="¿Qué compraste?"
        nombre={nombre}
        onNombre={setNombre}
        elegida={elegida}
        onElegir={(s) => {
          setElegida(s);
          if (s) setNombre(s.nombre);
        }}
        sugerencias={sugerencias}
        autoFocus={!params.nombre}
      />

      <View style={{ gap: Spacing.xs }}>
        <CampoPesos etiqueta="¿Cuánto pagaste?" valor={precio} onCambio={setPrecio} autoFocus={Boolean(params.nombre)} />
        {Number(params.maximo) > 0 ? (
          <ThemedText type="chico" themeColor="textoSecundario">
            Tu máximo en la calculadora era {pesos(Number(params.maximo))}.
          </ThemedText>
        ) : null}
      </View>

      <Campo etiqueta="¿Cuándo?">
        <ElegirFecha etiqueta="Fecha de compra" valor={fecha} onCambio={setFecha} />
      </Campo>

      <ElegirEstado titulo="¿Cómo está?" valor={estado} onCambio={setEstado} />

      <Pressable accessibilityRole="button" aria-expanded={masDatos} onPress={() => setMasDatos((v) => !v)} style={styles.masDatos}>
        <ThemedText type="cuerpoFuerte" themeColor="textoSecundario">
          Más datos (opcional)
        </ThemedText>
        <Flecha size={IconSize.sm} color={theme.textoSecundario} />
      </Pressable>
      {masDatos ? (
        <>
          {elegida ? null : (
            <>
              <View style={styles.dos}>
                <View style={{ flex: 1 }}>
                  <Campo etiqueta="Marca">
                    <EntradaTexto valor={marca} onCambio={setMarca} etiqueta="Marca" placeholder="Ej. Sony" />
                  </Campo>
                </View>
                <View style={{ flex: 1 }}>
                  <Campo etiqueta="Modelo">
                    <EntradaTexto valor={modelo} onCambio={setModelo} etiqueta="Modelo" placeholder="Ej. CFI-2015" autoCapitalize="characters" autoCorrect={false} />
                  </Campo>
                </View>
              </View>
              <Campo etiqueta="Categoría">
                <EntradaTexto valor={categoria} onCambio={setCategoria} etiqueta="Categoría" placeholder="Ej. Consolas" />
              </Campo>
            </>
          )}
          <Campo etiqueta="¿Dónde lo compraste?">
            <EntradaTexto valor={lugar} onCambio={setLugar} etiqueta="Lugar de compra" placeholder="Ej. Bazar del domingo" />
          </Campo>
          <View style={styles.dos}>
            <View style={{ flex: 1 }}>
              <CampoPesos etiqueta="Envío" valor={envio} onCambio={setEnvio} />
            </View>
            <View style={{ flex: 1 }}>
              <CampoPesos etiqueta="Otros gastos" valor={gastos} onCambio={setGastos} />
            </View>
          </View>
          <Campo etiqueta="Notas">
            <EntradaTexto valor={notas} onCambio={setNotas} etiqueta="Notas" placeholder="Ej. Trae 1 control" multilinea />
          </Campo>
        </>
      ) : null}
    </PantallaFormulario>
  );
}

const styles = StyleSheet.create({
  dos: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  masDatos: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: TocableMinimo,
  },
});
