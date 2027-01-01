const PESOS = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });
const FECHA_CORTA = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const FECHA_CON_ANIO = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const MES = new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export function pesos(monto: number): string {
  return PESOS.format(monto);
}

/** Con signo, para ganancias: "+$1,400" o "−$300". */
export function pesosConSigno(monto: number): string {
  return `${monto < 0 ? '−' : '+'}${PESOS.format(Math.abs(monto))}`;
}

/** 'AAAA-MM-DD' → "12 oct"; si no es de este año, "12 oct 2025". */
export function fechaCorta(fecha: string): string {
  return fecha.startsWith(`${new Date().getFullYear()}-`) ? diaYMes(fecha) : FECHA_CON_ANIO.format(new Date(`${fecha}T00:00:00Z`));
}

/** "12 oct", donde el año ya está a la vista. */
export const diaYMes = (fecha: string) => FECHA_CORTA.format(new Date(`${fecha}T00:00:00Z`));

/** 'AAAA-MM-DD' → "Octubre 2026". */
export function mesDe(fecha: string): string {
  const texto = MES.format(new Date(`${fecha}T00:00:00Z`));
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export function diasEntre(desde: string, hasta: string): number {
  return Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000);
}

const FECHA_HORA = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
/** Momento ISO → "30 dic, 2:05 p.m." en la hora del celular. Con espacios que no se parten, para que quede en un solo renglón. */
export function fechaYHora(iso: string): string {
  return FECHA_HORA.format(new Date(iso)).replace(/\s/g, '\u00a0');
}

/** Momento ISO → "hace 3 h", "hace 2 días". */
export function haceCuanto(iso: string): string {
  const minutos = Math.floor((Date.now() - Date.parse(iso)) / 60_000);
  if (minutos < 2) return 'hace un momento';
  if (minutos < 60) return `hace ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `hace ${horas} h`;
  const dias = Math.floor(horas / 24);
  return dias === 1 ? 'hace 1 día' : `hace ${dias} días`;
}

/** Para comparar textos: minúsculas, sin acentos ni signos. */
export const normal = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
