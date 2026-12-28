-- Revende 3, Fase 1: identificación verificada, correcciones de modelo y contador de la IA. Solo agrega.

-- Cómo se confirmó el modelo. Solo lo verificado entra al inventario, así que siempre tiene valor;
-- lo ya registrado queda como 'confirmado' porque lo capturó Pablo.
ALTER TABLE operaciones ADD COLUMN verificado_por TEXT NOT NULL DEFAULT 'confirmado'
  CHECK (verificado_por IN ('codigo', 'etiqueta', 'confirmado'));

-- Lo que dijo la IA y lo que era en realidad: se ofrece primero la próxima vez que diga lo mismo.
CREATE TABLE correcciones (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  -- Nombre que dio la IA, en minúsculas y sin acentos.
  ia_clave       TEXT    NOT NULL,
  correcto       TEXT    NOT NULL CHECK (length(trim(correcto)) > 0),
  veces          INTEGER NOT NULL DEFAULT 1,
  actualizado_en TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (ia_clave, correcto)
);

-- Consultas a la IA por día (el día según se reinicia la cuota de cada proveedor).
CREATE TABLE uso_ia (
  fecha     TEXT    NOT NULL,
  proveedor TEXT    NOT NULL,
  usos      INTEGER NOT NULL DEFAULT 0,
  fallos    INTEGER NOT NULL DEFAULT 0,
  neuronas  REAL    NOT NULL DEFAULT 0,
  PRIMARY KEY (fecha, proveedor)
);
