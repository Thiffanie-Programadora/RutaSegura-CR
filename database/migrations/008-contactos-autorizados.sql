CREATE TABLE IF NOT EXISTS contactos_autorizados (
  id INT AUTO_INCREMENT PRIMARY KEY,
  encargado_id INT NOT NULL,
  estudiante_id INT NOT NULL,
  nombre VARCHAR(120) NOT NULL,
  parentesco VARCHAR(60) NOT NULL,
  telefono VARCHAR(30) NOT NULL,
  cedula VARCHAR(20) NULL,
  creado_en VARCHAR(32) NOT NULL,
  actualizado_en VARCHAR(32) NOT NULL,
  CONSTRAINT fk_ca_encargado FOREIGN KEY (encargado_id) REFERENCES usuarios(id),
  CONSTRAINT fk_ca_estudiante FOREIGN KEY (estudiante_id) REFERENCES estudiantes(id),
  INDEX ix_ca_encargado (encargado_id, estudiante_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
