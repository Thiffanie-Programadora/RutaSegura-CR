ALTER TABLE abordajes ADD COLUMN metodo_verificacion TEXT NOT NULL DEFAULT 'manual'
  CHECK (metodo_verificacion IN ('manual','facial','huella','pin'));

CREATE TABLE biometria_estudiantes (
  estudiante_id INTEGER NOT NULL REFERENCES estudiantes(id) ON DELETE CASCADE,
  metodo TEXT NOT NULL CHECK (metodo IN ('facial','huella')),
  plantilla_hash TEXT NOT NULL CHECK (length(plantilla_hash) BETWEEN 16 AND 2048),
  consentimiento_verificado INTEGER NOT NULL DEFAULT 1 CHECK (consentimiento_verificado = 1),
  registrado_por INTEGER REFERENCES usuarios(id),
  registrado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (estudiante_id, metodo)
) STRICT;
