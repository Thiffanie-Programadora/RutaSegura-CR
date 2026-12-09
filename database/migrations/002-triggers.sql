DROP TRIGGER IF EXISTS asignacion_capacidad_alta
-- @stmt
CREATE TRIGGER asignacion_capacidad_alta BEFORE INSERT ON asignaciones
FOR EACH ROW
BEGIN
  IF (SELECT COUNT(*) FROM asignaciones WHERE ruta_id = NEW.ruta_id) >=
     (SELECT m.capacidad_max FROM rutas r JOIN microbuses m ON m.id = r.microbus_id WHERE r.id = NEW.ruta_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'La ruta alcanzó la capacidad del microbús';
  END IF;
END
-- @stmt
DROP TRIGGER IF EXISTS asignacion_capacidad_cambio
-- @stmt
CREATE TRIGGER asignacion_capacidad_cambio BEFORE UPDATE ON asignaciones
FOR EACH ROW
BEGIN
  IF NEW.ruta_id <> OLD.ruta_id AND
     (SELECT COUNT(*) FROM asignaciones WHERE ruta_id = NEW.ruta_id) >=
     (SELECT m.capacidad_max FROM rutas r JOIN microbuses m ON m.id = r.microbus_id WHERE r.id = NEW.ruta_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'La ruta alcanzó la capacidad del microbús';
  END IF;
END
-- @stmt
DROP TRIGGER IF EXISTS asignacion_un_microbus_alta
-- @stmt
CREATE TRIGGER asignacion_un_microbus_alta BEFORE INSERT ON asignaciones
FOR EACH ROW
BEGIN
  IF EXISTS (
    SELECT 1
    FROM asignaciones a
    JOIN rutas r_actual ON r_actual.id = a.ruta_id
    JOIN rutas r_nueva ON r_nueva.id = NEW.ruta_id
    WHERE a.estudiante_id = NEW.estudiante_id
      AND r_actual.microbus_id <> r_nueva.microbus_id
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'El estudiante ya está inscrito en otro microbús';
  END IF;
END
-- @stmt
DROP TRIGGER IF EXISTS asignacion_un_microbus_cambio
-- @stmt
CREATE TRIGGER asignacion_un_microbus_cambio BEFORE UPDATE ON asignaciones
FOR EACH ROW
BEGIN
  IF NEW.ruta_id <> OLD.ruta_id AND EXISTS (
    SELECT 1
    FROM asignaciones a
    JOIN rutas r_actual ON r_actual.id = a.ruta_id
    JOIN rutas r_nueva ON r_nueva.id = NEW.ruta_id
    WHERE a.estudiante_id = NEW.estudiante_id
      AND a.ruta_id <> OLD.ruta_id
      AND r_actual.microbus_id <> r_nueva.microbus_id
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'El estudiante ya está inscrito en otro microbús';
  END IF;
END
-- @stmt
DROP TRIGGER IF EXISTS ruta_capacidad_cambio
-- @stmt
CREATE TRIGGER ruta_capacidad_cambio BEFORE UPDATE ON rutas
FOR EACH ROW
BEGIN
  IF NEW.microbus_id <> OLD.microbus_id THEN
    IF (SELECT COUNT(*) FROM asignaciones WHERE ruta_id = OLD.id) >
       (SELECT capacidad_max FROM microbuses WHERE id = NEW.microbus_id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'El microbús no tiene cupo para la ruta';
    END IF;
    IF EXISTS (
      SELECT 1
      FROM asignaciones a1
      JOIN asignaciones a2 ON a2.estudiante_id = a1.estudiante_id AND a2.ruta_id <> a1.ruta_id
      JOIN rutas r2 ON r2.id = a2.ruta_id
      WHERE a1.ruta_id = OLD.id
        AND r2.microbus_id <> NEW.microbus_id
    ) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Un estudiante asignado quedaría inscrito en más de un microbús';
    END IF;
  END IF;
END
-- @stmt
DROP TRIGGER IF EXISTS microbus_capacidad_cambio
-- @stmt
CREATE TRIGGER microbus_capacidad_cambio BEFORE UPDATE ON microbuses
FOR EACH ROW
BEGIN
  IF NEW.capacidad_max <> OLD.capacidad_max THEN
    IF EXISTS (
      SELECT 1 FROM rutas r JOIN asignaciones a ON a.ruta_id = r.id
      WHERE r.microbus_id = OLD.id GROUP BY r.id HAVING COUNT(*) > NEW.capacidad_max
    ) OR EXISTS (
      SELECT 1 FROM recorridos r JOIN pasajeros_recorrido p ON p.recorrido_id = r.id
      WHERE r.microbus_id = OLD.id AND r.cierre_en IS NULL GROUP BY r.id HAVING COUNT(*) > NEW.capacidad_max
    ) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'La capacidad es inferior al cupo asignado';
    END IF;
  END IF;
END
-- @stmt
DROP TRIGGER IF EXISTS pasajero_capacidad_alta
-- @stmt
CREATE TRIGGER pasajero_capacidad_alta BEFORE INSERT ON pasajeros_recorrido
FOR EACH ROW
BEGIN
  IF (SELECT COUNT(*) FROM pasajeros_recorrido WHERE recorrido_id = NEW.recorrido_id) >=
     (SELECT m.capacidad_max FROM recorridos r JOIN microbuses m ON m.id = r.microbus_id WHERE r.id = NEW.recorrido_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'El recorrido alcanzó la capacidad del microbús';
  END IF;
END
-- @stmt
DROP TRIGGER IF EXISTS pasajero_recorrido_fijo
-- @stmt
CREATE TRIGGER pasajero_recorrido_fijo BEFORE UPDATE ON pasajeros_recorrido
FOR EACH ROW
BEGIN
  IF NEW.recorrido_id <> OLD.recorrido_id THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'El pasajero pertenece al recorrido original';
  END IF;
END
-- @stmt
DROP TRIGGER IF EXISTS recorrido_capacidad_cambio
-- @stmt
CREATE TRIGGER recorrido_capacidad_cambio BEFORE UPDATE ON recorridos
FOR EACH ROW
BEGIN
  IF NEW.microbus_id <> OLD.microbus_id AND
     (SELECT COUNT(*) FROM pasajeros_recorrido WHERE recorrido_id = OLD.id) >
     (SELECT capacidad_max FROM microbuses WHERE id = NEW.microbus_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'El microbús no tiene cupo para el recorrido';
  END IF;
END
-- @stmt
DROP TRIGGER IF EXISTS politica_publicada_inmutable
-- @stmt
CREATE TRIGGER politica_publicada_inmutable BEFORE UPDATE ON politicas
FOR EACH ROW
BEGIN
  IF OLD.publicada_en IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Una política publicada requiere una nueva versión';
  END IF;
END
-- @stmt
DROP TRIGGER IF EXISTS consentimiento_publicado
-- @stmt
CREATE TRIGGER consentimiento_publicado BEFORE INSERT ON consentimientos
FOR EACH ROW
BEGIN
  IF NOT EXISTS (SELECT 1 FROM politicas WHERE id = NEW.politica_id AND publicada_en <= NEW.aceptado_en) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'La política todavía no está publicada';
  END IF;
END
