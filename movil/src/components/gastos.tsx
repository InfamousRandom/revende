/** Gastos de un mes que no son de un artículo (gasolina, publicidad, bolsas…). Se restan de su ganancia; la calculadora no los usa. */
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BotonGuardar, Campo, EntradaTexto, MensajeError } from '@/components/formulario';
import { CampoPesos, Hoja } from '@/components/hoja';
import { X } from '@/components/iconos';
import { ThemedText } from '@/components/themed-text';
import { Boton, Tarjeta } from '@/components/ui';
import { IconSize, Spacing, TocableMinimo } from '@/constants/theme';
import * as api from '@/datos/api';
import { hoy, useArticulos } from '@/datos/articulos';
import { fechaCorta, pesos } from '@/datos/formato';
import { useTheme } from '@/hooks/use-theme';

const EJEMPLO: api.GastoApi[] = [{ id: 1, concepto: 'Gasolina (ejemplo)', monto: 350, fecha: '2026-10-11' }];

/** `mes`: 'AAAA-MM'. `onTotal` avisa cuánto suman. */
export function Gastos({ mes, onTotal }: { mes: string; onTotal: (total: number) => void }) {
  const theme = useTheme();
  const { sonDeEjemplo } = useArticulos();
  const [gastos, setGastos] = useState<api.GastoApi[]>(sonDeEjemplo ? EJEMPLO.filter((g) => g.fecha.startsWith(mes)) : []);
  const [abierta, setAbierta] = useState(false);
  const [porBorrar, setPorBorrar] = useState<api.GastoApi | null>(null);
  const [error, setError] = useState<string | null>(null);
  const total = gastos.reduce((s, g) => s + g.monto, 0);

  useEffect(() => {
    if (sonDeEjemplo) return;
    let vigente = true;
    void api.listarGastos(mes).then((r) => {
      if (!vigente) return;
      if (r.ok) setGastos(r.datos.gastos);
      else setError(`No se pudieron leer tus gastos. ${r.error}`);
    });
    return () => {
      vigente = false;
    };
  }, [sonDeEjemplo, mes]);

  useEffect(() => onTotal(total), [total, onTotal]);

  const borrar = async (g: api.GastoApi) => {
    setPorBorrar(null);
    setError(null);
    if (!sonDeEjemplo) {
      const r = await api.borrarGasto(g.id);
      if (!r.ok) return setError(r.error);
    }
    setGastos((lista) => lista.filter((x) => x.id !== g.id));
  };

  return (
    <Tarjeta style={{ gap: Spacing.sm }}>
      <View style={styles.renglon}>
        <ThemedText type="cuerpoFuerte" accessibilityRole="header" style={{ flex: 1 }}>
          Gastos
        </ThemedText>
        {total ? (
          <ThemedText type="cuerpoFuerte" themeColor="peligro">
            −{pesos(total)}
          </ThemedText>
        ) : null}
      </View>
      {gastos.map((g) => (
        <View key={g.id} style={styles.renglon}>
          <View style={{ flex: 1 }}>
            <ThemedText numberOfLines={1}>{g.concepto}</ThemedText>
            <ThemedText type="chico" themeColor="textoSecundario">
              {fechaCorta(g.fecha)}
            </ThemedText>
          </View>
          <ThemedText type="cuerpoFuerte">{pesos(g.monto)}</ThemedText>
          <Pressable accessibilityRole="button" accessibilityLabel={`Quitar ${g.concepto}`} onPress={() => setPorBorrar(g)} style={styles.quitar}>
            <X size={IconSize.sm} color={theme.textoTenue} />
          </Pressable>
        </View>
      ))}
      {gastos.length ? null : (
        <ThemedText type="chico" themeColor="textoSecundario">
          Gasolina, publicidad, bolsas… lo que no es de un artículo. Se resta de la ganancia.
        </ThemedText>
      )}
      <MensajeError error={error} />
      <Boton texto="Agregar gasto" variante="secundario" onPress={() => setAbierta(true)} />

      {abierta ? <HojaGasto mes={mes} deEjemplo={sonDeEjemplo} onGuardado={(g) => setGastos((lista) => [g, ...lista])} onCerrar={() => setAbierta(false)} /> : null}
      <Hoja visible={porBorrar != null} titulo="¿Quitar este gasto?" onCerrar={() => setPorBorrar(null)}>
        <ThemedText themeColor="textoSecundario">{porBorrar ? `${porBorrar.concepto}, ${pesos(porBorrar.monto)}` : ''}</ThemedText>
        <Boton texto="Sí, quitar" onPress={() => porBorrar && void borrar(porBorrar)} />
        <Boton texto="Cancelar" variante="secundario" onPress={() => setPorBorrar(null)} />
      </Hoja>
    </Tarjeta>
  );
}

function HojaGasto({ mes, deEjemplo, onGuardado, onCerrar }: { mes: string; deEjemplo: boolean; onGuardado: (g: api.GastoApi) => void; onCerrar: () => void }) {
  const [concepto, setConcepto] = useState('');
  const [monto, setMonto] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const guardar = async () => {
    setGuardando(true);
    setError(null);
    const dia = hoy();
    // En un mes que ya pasó, cuenta para ese mes.
    const datos = { concepto: concepto.trim(), monto: Number(monto), fecha: dia.startsWith(mes) ? dia : ultimoDia(mes) };
    const r = deEjemplo ? { ok: true as const, datos: { gasto: { id: Date.now(), ...datos } } } : await api.crearGasto(datos);
    setGuardando(false);
    if (!r.ok) return setError(r.error);
    onGuardado(r.datos.gasto);
    onCerrar();
  };

  return (
    <Hoja visible titulo="Agregar gasto" onCerrar={onCerrar}>
      <Campo etiqueta="¿En qué?">
        <EntradaTexto etiqueta="En qué gastaste" valor={concepto} onCambio={setConcepto} placeholder="Ej. Gasolina" autoFocus />
      </Campo>
      <CampoPesos etiqueta="¿Cuánto?" valor={monto} onCambio={setMonto} />
      <BotonGuardar
        texto="Guardar"
        falta={!concepto.trim() ? 'Escribe en qué gastaste.' : Number(monto) > 0 ? null : 'Escribe cuánto gastaste.'}
        error={error}
        ocupado={guardando}
        onPress={() => void guardar()}
      />
    </Hoja>
  );
}

function ultimoDia(mes: string): string {
  const [anio, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(anio, m, 0)).toISOString().slice(0, 10);
}

const styles = StyleSheet.create({
  renglon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  quitar: {
    width: TocableMinimo,
    height: TocableMinimo,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -Spacing.md,
    marginLeft: -Spacing.sm,
  },
});
