CREATE TABLE recorridos_nuevos (
  id INTEGER PRIMARY KEY,
  ruta_id INTEGER NOT NULL REFERENCES rutas(id),
  microbus_id INTEGER NOT NULL REFERENCES microbuses(id),
  operador_id INTEGER NOT NULL REFERENCES usuarios(id),
  fecha TEXT NOT NULL CHECK (date(fecha) IS fecha),
  inicio_en TEXT,
  cierre_en TEXT CHECK (cierre_en IS NULL OR (inicio_en IS NOT NULL AND cierre_en >= inicio_en))
) STRICT;

INSERT INTO recorridos_nuevos (id, ruta_id, microbus_id, operador_id, fecha, inicio_en, cierre_en)
SELECT id, ruta_id, microbus_id, operador_id, fecha, inicio_en, cierre_en FROM recorridos;

DROP TABLE recorridos;
PRAGMA legacy_alter_table = ON;
ALTER TABLE recorridos_nuevos RENAME TO recorridos;
PRAGMA legacy_alter_table = OFF;

CREATE INDEX ix_recorridos_fecha ON recorridos(fecha, operador_id);
CREATE INDEX ix_recorridos_ruta_fecha ON recorridos(ruta_id, fecha);
CREATE INDEX ix_recorridos_activos ON recorridos(microbus_id, operador_id) WHERE cierre_en IS NULL;

CREATE TRIGGER recorrido_capacidad_cambio BEFORE UPDATE OF microbus_id ON recorridos
WHEN (SELECT count(*) FROM pasajeros_recorrido WHERE recorrido_id=OLD.id) >
     (SELECT capacidad_max FROM microbuses WHERE id=NEW.microbus_id)
BEGIN SELECT RAISE(ABORT,'El microbús no tiene cupo para el recorrido'); END;
