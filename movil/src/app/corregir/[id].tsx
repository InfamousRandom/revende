import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { CamposVenta, type Venta } from '@/components/campos-venta';
import { ElegirFecha } from '@/components/elegir-fecha';
import { ElegirEstado } from '@/components/estado-articulo';
import { Campo, EntradaTexto } from '@/components/formulario';
import { CampoPesos } from '@/components/hoja';
import { PantallaFormulario, PantallaInterior, regresar } from '@/components/pantalla';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { comoEsta, estadoParaGuardar } from '@/datos/ajustes';
import { useArticulo, useArticulos, useGuardar, type Cambios } from '@/datos/articulos';
import { codigoDe, nombreCategoria, type Articulo } from '@/datos/tipos';

const numero = (n: number | null) => (n ? String(n) : '');
const datosDe = (a: Articulo) => ({
  nombre: a.nombre,
  modelo: a.modelo ?? '',
  marca: a.marca ?? '',
  categoria: a.categoria ? nombreCategoria(a.categoria) : '',
  precioCompra: a.precioCompra == null ? '' : String(a.precioCompra),
  fechaCompra: a.fechaCompra ?? '',
  lugar: a.lugarCompra ?? '',
  envio: numero(a.envio),
  gastos: numero(a.otrosGastos),
  notas: a.notas ?? '',
});
type Datos = ReturnType<typeof datosDe>;
const ventaDe = (a: Articulo): Venta => ({ precio: String(a.precioVenta ?? ''), fecha: a.fechaVenta ?? '', canal: a.canal });

export default function Corregir() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const articulo = useArticulo(Number(id));
  if (articulo) return <Formulario articulo={articulo} />;
  return (
    <PantallaInterior titulo="Corregir datos">
      <ThemedText style={{ marginHorizontal: Spacing.lg }}>Este artículo ya no está en la app.</ThemedText>
    </PantallaInterior>
  );
}

function Formulario({ articulo }: { articulo: Articulo }) {
  const { articulos } = useArticulos();
  // Como estaba al abrir: solo se manda lo que se cambió aquí, para no pisar lo que haya cambiado por otro lado.
  const [antes] = useState(() => ({ ...datosDe(articulo), venta: ventaDe(articulo) }));
  const [d, setD] = useState<Datos>(antes);
  const [venta, setVenta] = useState(antes.venta);
  const [estadoAntes] = useState(() => comoEsta(articulo));
  const [estado, setEstado] = useState(estadoAntes);
  const { ocupado, error, guardar } = useGuardar(articulo.id, regresar);
  const poner = (campo: keyof Datos) => (v: string) => setD((x) => ({ ...x, [campo]: v }));
  const vendido = articulo.fechaVenta !== null;
  const iguales = articulos.filter((a) => a.productoId === articulo.productoId).length - 1;

  const falta = !d.nombre.trim()
    ? 'Escribe qué artículo es.'
    : d.precioCompra && !d.fechaCompra
      ? 'Elige cuándo lo compraste.'
      : vendido && !(Number(venta.precio) > 0)
        ? 'Escribe en cuánto se vendió. Para quitar la venta, usa el menú del artículo.'
        : null;

  const mandar = () => {
    const cambio = (campo: keyof Datos) => d[campo].trim() !== antes[campo].trim();
    const texto = (campo: keyof Datos) => d[campo].trim() || null;

    const c: Cambios = estado === estadoAntes ? {} : estadoParaGuardar(articulo, estado);
    if ((['nombre', 'modelo', 'marca', 'categoria'] as const).some(cambio)) {
      c.producto = { nombre: d.nombre.trim(), modelo: texto('modelo'), marca: texto('marca'), categoria: texto('categoria') };
      // El modelo ya no es el que dijo el código ni la etiqueta: lo confirma Pablo.
      if (cambio('nombre') || cambio('modelo')) c.verificado_por = 'confirmado';
    }
    if (cambio('precioCompra')) c.precio_compra = d.precioCompra ? Number(d.precioCompra) : null;
    if (cambio('fechaCompra')) c.fecha_compra = texto('fechaCompra');
    if (cambio('lugar')) c.lugar_compra = texto('lugar');
    if (cambio('envio')) c.envio_mxn = Number(d.envio);
    if (cambio('gastos')) c.otros_gastos_mxn = Number(d.gastos);
    if (cambio('notas')) c.notas = texto('notas');
    if (venta.precio !== antes.venta.precio) c.precio_venta = Number(venta.precio);
    if (venta.fecha !== antes.venta.fecha) c.fecha_venta = venta.fecha;
    if (venta.canal !== antes.venta.canal) c.canal = venta.canal;
    if (Object.keys(c).length) void guardar(c);
    else regresar();
  };

  return (
    <PantallaFormulario
      titulo={`Corregir ${codigoDe(articulo.id)}`}
      boton="Guardar cambios"
      ocupado={ocupado}
      falta={falta}
      error={error}
      onGuardar={mandar}>
      <Campo
        etiqueta="¿Qué artículo es?"
        ayuda={
          iguales > 0
            ? `Tienes ${iguales === 1 ? 'otro igual' : `otros ${iguales} iguales`}. El nombre solo cambia en este; el modelo, la marca y la categoría cambian en todos.`
            : undefined
        }>
        <EntradaTexto etiqueta="Nombre del artículo" valor={d.nombre} onCambio={poner('nombre')} maxLength={120} />
      </Campo>
      <View style={styles.dos}>
        <View style={{ flex: 1 }}>
          <Campo etiqueta="Marca">
            <EntradaTexto etiqueta="Marca" valor={d.marca} onCambio={poner('marca')} />
          </Campo>
        </View>
        <View style={{ flex: 1 }}>
          <Campo etiqueta="Modelo">
            <EntradaTexto etiqueta="Modelo" valor={d.modelo} onCambio={poner('modelo')} autoCapitalize="characters" autoCorrect={false} />
          </Campo>
        </View>
      </View>
      <Campo etiqueta="Categoría">
        <EntradaTexto etiqueta="Categoría" valor={d.categoria} onCambio={poner('categoria')} placeholder="Ej. Consolas" />
      </Campo>

      <ElegirEstado titulo="¿Cómo está?" valor={estado} onCambio={setEstado} />

      <CampoPesos etiqueta="¿Cuánto pagaste?" valor={d.precioCompra} onCambio={poner('precioCompra')} />
      {d.precioCompra ? (
        <Campo etiqueta="¿Cuándo lo compraste?">
          <ElegirFecha etiqueta="Fecha de compra" valor={d.fechaCompra} onCambio={poner('fechaCompra')} hasta={vendido ? venta.fecha : null} />
        </Campo>
      ) : null}
      <Campo etiqueta="¿Dónde lo compraste?">
        <EntradaTexto etiqueta="Lugar de compra" valor={d.lugar} onCambio={poner('lugar')} placeholder="Ej. Bazar del domingo" />
      </Campo>
      <View style={styles.dos}>
        <View style={{ flex: 1 }}>
          <CampoPesos etiqueta="Envío" valor={d.envio} onCambio={poner('envio')} />
        </View>
        <View style={{ flex: 1 }}>
          <CampoPesos etiqueta="Otros gastos" valor={d.gastos} onCambio={poner('gastos')} />
        </View>
      </View>

      {vendido ? <CamposVenta valor={venta} onCambio={setVenta} desde={d.precioCompra ? d.fechaCompra : null} /> : null}

      <Campo etiqueta="Notas">
        <EntradaTexto etiqueta="Notas" valor={d.notas} onCambio={poner('notas')} multilinea maxLength={1000} />
      </Campo>
    </PantallaFormulario>
  );
}

const styles = StyleSheet.create({
  dos: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
});
