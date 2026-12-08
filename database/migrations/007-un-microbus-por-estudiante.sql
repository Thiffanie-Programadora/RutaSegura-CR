CREATE TRIGGER asignacion_un_microbus_alta BEFORE INSERT ON asignaciones
WHEN EXISTS (
  SELECT 1
  FROM asignaciones a
  JOIN rutas r_actual ON r_actual.id = a.ruta_id
  JOIN rutas r_nueva ON r_nueva.id = NEW.ruta_id
  WHERE a.estudiante_id = NEW.estudiante_id
    AND r_actual.microbus_id <> r_nueva.microbus_id
)
BEGIN
  SELECT RAISE(ABORT, 'El estudiante ya está inscrito en otro microbús');
END;

CREATE TRIGGER asignacion_un_microbus_cambio BEFORE UPDATE OF ruta_id ON asignaciones
WHEN NEW.ruta_id <> OLD.ruta_id AND EXISTS (
  SELECT 1
  FROM asignaciones a
  JOIN rutas r_actual ON r_actual.id = a.ruta_id
  JOIN rutas r_nueva ON r_nueva.id = NEW.ruta_id
  WHERE a.estudiante_id = NEW.estudiante_id
    AND a.ruta_id <> OLD.ruta_id
    AND r_actual.microbus_id <> r_nueva.microbus_id
)
BEGIN
  SELECT RAISE(ABORT, 'El estudiante ya está inscrito en otro microbús');
END;

CREATE TRIGGER ruta_un_microbus_cambio BEFORE UPDATE OF microbus_id ON rutas
WHEN NEW.microbus_id <> OLD.microbus_id AND EXISTS (
  SELECT 1
  FROM asignaciones a1
  JOIN asignaciones a2 ON a2.estudiante_id = a1.estudiante_id AND a2.ruta_id <> a1.ruta_id
  JOIN rutas r2 ON r2.id = a2.ruta_id
  WHERE a1.ruta_id = OLD.id
    AND r2.microbus_id <> NEW.microbus_id
)
BEGIN
  SELECT RAISE(ABORT, 'Un estudiante asignado quedaría inscrito en más de un microbús');
END;
