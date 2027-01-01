-- Revende 3, Fases 7 y 8: conector de Muse, avisos y precio de Marketplace. Solo agrega.

-- Dirección del anuncio en Marketplace.
ALTER TABLE operaciones ADD COLUMN enlace_anuncio TEXT;
-- Precio que Pablo aprobó al mandarlo a publicar: Muse no publica sin él ni puede cambiarlo.
ALTER TABLE operaciones ADD COLUMN precio_aprobado INTEGER;
-- Precio medio de usados que Pablo ya vio: se avisa cuando el de la noche se aleja bastante de este.
ALTER TABLE operaciones ADD COLUMN medio_base INTEGER;

-- Lo que Pablo debe ver o decidir. Se cierra al verlo o contestarlo.
CREATE TABLE avisos (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  -- NULL en la lista de ventas que mandó Muse: esa no es de un solo artículo.
  operacion_id INTEGER REFERENCES operaciones (id) ON DELETE CASCADE,
  -- dias: lleva mucho publicado. precio: cambió su precio medio. propuesta y ventas: lo que propone Muse.
  tipo         TEXT    NOT NULL CHECK (tipo IN ('dias', 'precio', 'propuesta', 'ventas')),
  -- El mismo aviso mandado dos veces es uno solo.
  clave        TEXT    NOT NULL UNIQUE,
  datos        TEXT    NOT NULL,
  creado_en    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  cerrado_en   TEXT,
  -- visto, si, no o ya-no (dejó de ser cierto antes de que lo viera).
  respuesta    TEXT
);
CREATE INDEX avisos_abiertos ON avisos (operacion_id) WHERE cerrado_en IS NULL;

-- «Precio Marketplace (Muse)»: lo último que Muse encontró de cada modelo. Va aparte de los demás precios.
CREATE TABLE precios_marketplace (
  -- Nombre en minúsculas y sin acentos.
  consulta TEXT PRIMARY KEY,
  precio   INTEGER NOT NULL,
  minimo   INTEGER NOT NULL,
  maximo   INTEGER NOT NULL,
  cuantos  INTEGER NOT NULL,
  fecha    TEXT    NOT NULL
);
