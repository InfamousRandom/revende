-- Revende 3, Fase 4: apartado, historial de cambios y precio medio de cada noche. Solo agrega.

-- Fecha en que alguien lo apartó ('AAAA-MM-DD'). Al venderlo se conserva, por si la venta se deshace.
ALTER TABLE operaciones ADD COLUMN fecha_apartado TEXT;

-- Clave que manda el celular con cada registro nuevo: si el envío se repite, no se guarda dos veces.
ALTER TABLE operaciones ADD COLUMN clave_unica TEXT;
CREATE UNIQUE INDEX operaciones_clave_unica ON operaciones (clave_unica) WHERE clave_unica IS NOT NULL;

-- Cada cambio de un artículo, con su fecha y quién lo hizo.
CREATE TABLE cambios (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  operacion_id INTEGER NOT NULL REFERENCES operaciones (id) ON DELETE CASCADE,
  fecha        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  origen       TEXT    NOT NULL CHECK (origen IN ('yo', 'muse')),
  -- { "situacion": ["publicado", "vendido"], "precio_venta": [null, 1100] }: antes y después.
  datos        TEXT    NOT NULL
);
CREATE INDEX cambios_operacion ON cambios (operacion_id, id);

-- Último precio medio de usados en eBay de cada nombre buscado, con su fecha. Sin los anuncios.
CREATE TABLE precios_medios (
  -- Nombre en minúsculas y sin acentos.
  consulta TEXT PRIMARY KEY,
  fecha    TEXT NOT NULL,
  -- { "rango": { "min", "mediana", "max" }, "cuentan", ... } como lo da worker/ebay.js.
  datos    TEXT NOT NULL
);
