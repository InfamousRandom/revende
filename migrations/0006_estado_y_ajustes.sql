-- Revende 3, Fase 2: cargador y caja, ajustes de Pablo y estado de las fuentes. Solo agrega.

-- NULL = no se sabe (lo registrado antes de esta versión).
ALTER TABLE operaciones ADD COLUMN trae_cargador INTEGER CHECK (trae_cargador IN (0, 1));
ALTER TABLE operaciones ADD COLUMN trae_caja INTEGER CHECK (trae_caja IN (0, 1));

-- Lo que Pablo cambia en la pantalla de Ajustes. Sin fila vale el valor de fábrica (worker/ajustes.js).
CREATE TABLE ajustes (
  clave          TEXT PRIMARY KEY,
  valor          TEXT NOT NULL,
  actualizado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Última vez que cada fuente, IA o tarea contestó bien y última vez que falló.
CREATE TABLE estado_fuentes (
  fuente TEXT PRIMARY KEY,
  bien   TEXT,
  falla  TEXT,
  error  TEXT
);
