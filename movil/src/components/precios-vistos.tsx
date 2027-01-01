/** Precios de usado que Pablo vio publicados (Marketplace, etc.): los anota a mano, nunca automático. */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { BotonGuardar, Campo } from '@/components/formulario';
import { CampoPesos, Hoja } from '@/components/hoja';
import { Plegable } from '@/components/plegable';
import { ThemedText } from '@/components/themed-text';
import { Boton, Pildora } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import * as api from '@/datos/api';
import type { CapturaApi } from '@/datos/api';
import { hoy } from '@/datos/articulos';
import { mediana } from '@/datos/decision';
import { fechaCorta, pesos } from '@/datos/formato';
import { NOMBRE_CONDICION, type Condicion } from '@/datos/tipos';

const LUGARES: [CapturaApi['fuente'], string][] = [
  ['marketplace', 'Marketplace'],
  ['ml_usado', 'Mercado Libre'],
  ['otro', 'Otro'],
];
type Producto = { id: number; nombre: string } | null;

export function PreciosVistos({
  nombre,
  marca,
  capturas,
  producto,
  cargando,
  primero,
  deEjemplo,
  onGuardada,
}: {
  nombre: string;
  marca: string | null;
  capturas: CapturaApi[];
  producto: Producto;
  cargando: boolean;
  primero: boolean;
  deEjemplo: boolean;
  onGuardada: (c: CapturaApi, producto: Producto) => void;
}) {
  const [abierta, setAbierta] = useState(false);
  const precios = capturas.map((c) => c.precio);

  return (
    <>
      <Plegable
        primero={primero}
        titulo="Los que viste publicados"
        detalle={precios.length ? `${precios.length} ${precios.length === 1 ? 'precio anotado' : 'precios anotados'} por ti` : 'Anota lo que piden en Marketplace'}
        valor={precios.length ? pesos(mediana(precios)) : null}
        color="dinero"
        cargando={cargando}>
        {capturas.slice(0, 5).map((c) => (
          <View key={c.id} style={styles.fila}>
            <ThemedText type="chico" themeColor="textoSecundario" style={{ flex: 1 }}>
              {[LUGARES.find(([l]) => l === c.fuente)?.[1] ?? 'Otro', c.condicion ? NOMBRE_CONDICION[c.condicion as Condicion] : null, fechaCorta(c.fecha)].filter(Boolean).join(' · ')}
            </ThemedText>
            <ThemedText type="cuerpoFuerte">{pesos(c.precio)}</ThemedText>
          </View>
        ))}
        <Boton texto="Anotar un precio" variante="secundario" onPress={() => setAbierta(true)} />
      </Plegable>
      {abierta ? <HojaAnotar {...{ nombre, marca, producto, deEjemplo, onGuardada }} onCerrar={() => setAbierta(false)} /> : null}
    </>
  );
}

function HojaAnotar({
  nombre,
  marca,
  producto,
  deEjemplo,
  onGuardada,
  onCerrar,
}: {
  nombre: string;
  marca: string | null;
  producto: Producto;
  deEjemplo: boolean;
  onGuardada: (c: CapturaApi, producto: Producto) => void;
  onCerrar: () => void;
}) {
  const [precio, setPrecio] = useState('');
  const [lugar, setLugar] = useState<CapturaApi['fuente']>('marketplace');
  const [condicion, setCondicion] = useState<Condicion | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const guardar = async () => {
    setGuardando(true);
    setError(null);
    const falla = (mensaje: string) => {
      setGuardando(false);
      setError(mensaje);
    };
    const datos = { precio: Number(precio), fuente: lugar, condicion };
    if (deEjemplo) {
      onGuardada({ id: Date.now(), fecha: hoy(), url: null, ...datos }, producto);
      return onCerrar();
    }
    // El precio se liga a tu catálogo: si el artículo aún no está, se agrega con este nombre.
    let p = producto;
    if (!p) {
      const creado = await api.crearProducto({ nombre, marca });
      if (!creado.ok) return falla(creado.error);
      p = { id: creado.datos.producto.id, nombre: creado.datos.producto.nombre };
    }
    const r = await api.crearCaptura({ producto_id: p.id, ...datos });
    if (!r.ok) return falla(r.error);
    onGuardada(r.datos.captura, p);
    onCerrar();
  };

  return (
    <Hoja visible titulo="Precio que viste" onCerrar={onCerrar}>
      <CampoPesos etiqueta="¿En cuánto lo tienen publicado?" valor={precio} onCambio={setPrecio} autoFocus />
      <Campo etiqueta="Dónde lo viste">
        <View style={styles.pildoras}>
          {LUGARES.map(([valor, texto]) => (
            <Pildora key={valor} texto={texto} activa={lugar === valor} onPress={() => setLugar(valor)} />
          ))}
        </View>
      </Campo>
      <Campo etiqueta="Cómo está (opcional)">
        <View style={styles.pildoras}>
          {(Object.keys(NOMBRE_CONDICION) as Condicion[]).map((c) => (
            <Pildora key={c} texto={NOMBRE_CONDICION[c]} activa={condicion === c} onPress={() => setCondicion(condicion === c ? null : c)} />
          ))}
        </View>
      </Campo>
      <BotonGuardar texto="Guardar" falta={Number(precio) > 0 ? null : 'Escribe el precio que viste.'} error={error} ocupado={guardando} onPress={guardar} />
    </Hoja>
  );
}

const styles = StyleSheet.create({
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  pildoras: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
});
