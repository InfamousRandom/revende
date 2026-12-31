import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { CamposVenta, ventaVacia } from '@/components/campos-venta';
import { ElegirFecha } from '@/components/elegir-fecha';
import { ElegirFotos } from '@/components/elegir-fotos';
import { ElegirProducto, type Sugerencia } from '@/components/elegir-producto';
import { Campo, EntradaTexto, MensajeError } from '@/components/formulario';
import { CampoPesos, Hoja, OpcionMenu } from '@/components/hoja';
import { PantallaFormulario } from '@/components/pantalla';
import { ThemedText } from '@/components/themed-text';
import { AvisoEjemplo, Boton } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { nuevaClave, useArticulos } from '@/datos/articulos';
import { fechaCorta, pesos } from '@/datos/formato';
import { subirFotos } from '@/datos/fotos';
import { dice, productosDe } from '@/datos/inventario';
import { codigoDe, costoDe, sinVender, type Articulo } from '@/datos/tipos';
import { mismoModelo } from '@/datos/ventas';
import { CircleCheck, Plus } from 'lucide-react-native';

const MAX_FOTOS = 3;
const abrir = (id: number) => router.replace({ pathname: '/articulo/[id]', params: { id: String(id) } });
/** "R-0042 · te costó $1,800" */
const cualEs = (a: Articulo) => {
  const costo = costoDe(a);
  return `${codigoDe(a.id)}${costo == null ? '' : ` · te costó ${pesos(costo)}`}`;
};

/** Apuntar algo que ya se vendió. Si es un artículo del inventario, se marca vendido ese y no se apunta dos veces. */
export default function NuevaVenta() {
  const { articulos, sonDeEjemplo, registrar, actualizar, refrescar } = useArticulos();
  const [clave] = useState(nuevaClave);
  const [nombre, setNombre] = useState('');
  const [elegida, setElegida] = useState<Sugerencia | null>(null);
  const [modelo, setModelo] = useState('');
  const [venta, setVenta] = useState(ventaVacia);
  const [fotos, setFotos] = useState<string[]>([]);
  const [costo, setCosto] = useState('');
  const [fechaCompra, setFechaCompra] = useState('');
  const [notas, setNotas] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  /** Hay algo parecido y falta que Pablo diga si es lo mismo. */
  const [duda, setDuda] = useState<{ tipo: 'inventario' | 'repetida'; articulos: Articulo[] } | null>(null);
  /** La venta quedó, pero no todas sus fotos. */
  const [sinFotos, setSinFotos] = useState<{ id: number; error: string } | null>(null);

  const tengo = articulos.filter(sinVender);
  const delInventario = elegida?.id.startsWith('a') ? tengo.find((a) => a.id === Number(elegida.id.slice(1))) : undefined;
  const sugerencias: Sugerencia[] = [
    ...tengo.filter((a) => dice(a, nombre)).map((a) => ({ id: `a${a.id}`, nombre: a.nombre, nota: `Lo tienes sin vender · ${cualEs(a)}` })),
    ...productosDe(articulos.filter((a) => a.fechaVenta))
      .filter((p) => dice(p, nombre))
      .map((p) => ({ id: `p${p.id}`, nombre: p.nombre, nota: 'Ya has vendido uno' })),
  ].slice(0, 5);

  const texto = nombre.trim();
  const precio = Number(venta.precio);
  const falta = !texto
    ? 'Escribe qué vendiste.'
    : !(precio > 0)
      ? 'Escribe en cuánto se vendió.'
      : !delInventario && costo && !fechaCompra
        ? 'Elige cuándo lo compraste, para saber cuánto tardó en venderse.'
        : null;

  const guardar = async (es: Articulo | 'otra' | null) => {
    setDuda(null);
    const conModelo = modelo.trim() && !elegida ? `${texto} ${modelo.trim()}` : texto;
    if (!es) {
      const repetidas = articulos.filter((a) => a.precioVenta === precio && a.fechaVenta === venta.fecha && mismoModelo(a.nombre, conModelo));
      if (repetidas.length) return setDuda({ tipo: 'repetida', articulos: repetidas });
      const iguales = tengo.filter((a) => mismoModelo(a.nombre, conModelo) && !(a.fechaCompra && a.fechaCompra > venta.fecha));
      if (iguales.length) return setDuda({ tipo: 'inventario', articulos: iguales.slice(0, 4) });
    }

    setOcupado(true);
    setError(null);
    const datos = { precio_venta: precio, fecha_venta: venta.fecha, canal: venta.canal };
    const r =
      es && es !== 'otra'
        ? await actualizar(es.id, datos)
        : await registrar(
            elegida ? { id: Number(elegida.id.slice(1)) } : { nombre: texto, modelo: modelo.trim() || null },
            {
              ...datos,
              ...(costo && { precio_compra: Number(costo), fecha_compra: fechaCompra }),
              notas: notas.trim() || null,
              verificado_por: 'confirmado',
            },
            clave,
          );
    if (!r.ok) {
      setOcupado(false);
      return setError(r.error);
    }
    const { id } = r.datos;
    const fallo = fotos.length && !sonDeEjemplo ? await subirFotos(id, fotos) : null;
    if (fotos.length) await refrescar(id);
    setOcupado(false);
    if (fallo) setSinFotos({ id, error: fallo });
    else abrir(id);
  };

  return (
    <PantallaFormulario
      titulo="Agregar una venta"
      boton="Guardar venta"
      ocupado={ocupado}
      falta={falta}
      error={error}
      onGuardar={() => guardar(delInventario ?? null)}>
      {sonDeEjemplo ? <AvisoEjemplo /> : null}

      <ElegirProducto
        etiqueta="¿Qué vendiste?"
        nombre={nombre}
        onNombre={setNombre}
        elegida={elegida}
        onElegir={(s) => {
          setElegida(s);
          if (s) setNombre(s.nombre);
        }}
        sugerencias={sugerencias}
        autoFocus
      />
      {elegida ? null : (
        <Campo etiqueta="Modelo (opcional)">
          <EntradaTexto etiqueta="Modelo" valor={modelo} onCambio={setModelo} placeholder="Ej. WH-1000XM4" autoCapitalize="characters" autoCorrect={false} />
        </Campo>
      )}

      <CamposVenta valor={venta} onCambio={setVenta} publicado={delInventario?.precioPublicado} desde={delInventario?.fechaCompra} />
      <ElegirFotos uris={fotos} onCambio={setFotos} maximo={MAX_FOTOS} />

      {delInventario ? null : (
        <>
          <View style={{ gap: Spacing.xs }}>
            <CampoPesos etiqueta="¿Cuánto te había costado? (opcional)" valor={costo} onCambio={setCosto} />
            <ThemedText type="chico" themeColor="textoSecundario">
              Con eso la app calcula tu ganancia.
            </ThemedText>
          </View>
          {costo ? (
            <Campo etiqueta="¿Cuándo lo compraste?">
              <ElegirFecha etiqueta="Fecha de compra" valor={fechaCompra} onCambio={setFechaCompra} hasta={venta.fecha} />
            </Campo>
          ) : null}
          <Campo etiqueta="Notas (opcional)">
            <EntradaTexto etiqueta="Notas" valor={notas} onCambio={setNotas} multilinea maxLength={1000} />
          </Campo>
        </>
      )}

      {duda ? (
        <Hoja visible titulo={duda.tipo === 'inventario' ? '¿Es uno de los que tienes?' : 'Ya tienes esa venta'} onCerrar={() => setDuda(null)}>
          <ThemedText themeColor="textoSecundario">
            {duda.tipo === 'inventario'
              ? 'Está en tu inventario sin vender. Si es ese, se marca vendido y no se apunta dos veces.'
              : `Hay una igual del ${fechaCorta(venta.fecha)}, en ${pesos(precio)}.`}
          </ThemedText>
          {duda.articulos.map((a) => (
            <OpcionMenu
              key={a.id}
              texto={duda.tipo === 'inventario' ? `Sí, es ${cualEs(a)}` : `Ver ${codigoDe(a.id)}`}
              Icono={CircleCheck}
              onPress={() => (duda.tipo === 'inventario' ? guardar(a) : abrir(a.id))}
            />
          ))}
          <OpcionMenu texto={duda.tipo === 'inventario' ? 'No, es otro' : 'Es otra: guardarla'} Icono={Plus} onPress={() => guardar('otra')} />
        </Hoja>
      ) : null}
      {sinFotos ? (
        <Hoja visible titulo="La venta quedó guardada" onCerrar={() => abrir(sinFotos.id)}>
          <MensajeError error={sinFotos.error} />
          <ThemedText themeColor="textoSecundario">Puedes agregar las fotos que faltan desde el artículo.</ThemedText>
          <Boton texto="Abrir el artículo" onPress={() => abrir(sinFotos.id)} />
        </Hoja>
      ) : null}
    </PantallaFormulario>
  );
}
