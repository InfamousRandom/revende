// Bitácora de las fuentes (tabla `estado_fuentes`): la lee la pantalla de estado (estado.js).

const AHORA = `strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`;

/** Lo que falló, en palabras simples y sin direcciones (la de SerpApi trae la llave). */
export const motivo = (e) =>
  e?.name === 'TimeoutError' || e?.name === 'AbortError'
    ? 'Tardó demasiado en contestar'
    : String(e?.message ?? e).replace(/https?:\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, 160) || 'No contestó';

/**
 * Apunta si una fuente contestó (sin `error`) o falló. No detiene ni tira la consulta: si la base falla,
 * solo se pierde el apunte. Lo bueno se apunta cada 10 minutos como mucho, para no escribir de más.
 */
export function anotar(env, fuente, error = null) {
  if (!env.DB) return Promise.resolve();
  const escribir = error
    ? env.DB.prepare(
        `INSERT INTO estado_fuentes (fuente, falla, error) VALUES (?1, ${AHORA}, ?2)
         ON CONFLICT (fuente) DO UPDATE SET falla = excluded.falla, error = excluded.error`,
      ).bind(fuente, motivo(error))
    : env.DB.prepare(
        `INSERT INTO estado_fuentes (fuente, bien) VALUES (?1, ${AHORA})
         ON CONFLICT (fuente) DO UPDATE SET bien = excluded.bien
         WHERE bien IS NULL OR falla >= bien OR bien < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-10 minutes')`,
      ).bind(fuente);
  const listo = escribir.run().then(
    () => {},
    (e) => console.error('estado', String(e).slice(0, 200)),
  );
  env.esperar?.(listo); // que termine aunque ya se haya contestado al celular
  return listo;
}
