CREATE TABLE IF NOT EXISTS chat_paradas_sesiones (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NOT NULL,
  ruta_id INT NOT NULL,
  resumen_memoria TEXT NULL,
  mensajes_resumidos INT NOT NULL DEFAULT 0,
  confirmacion_pendiente_json TEXT NULL,
  tokens_entrada_acum INT NOT NULL DEFAULT 0,
  tokens_salida_acum INT NOT NULL DEFAULT 0,
  tokens_total_acum INT NOT NULL DEFAULT 0,
  costo_usd_acum DECIMAL(12, 6) NOT NULL DEFAULT 0.000000,
  costo_crc_acum DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  creado_en VARCHAR(40) NOT NULL,
  actualizado_en VARCHAR(40) NOT NULL,
  UNIQUE KEY uq_chat_paradas_usuario_ruta (usuario_id, ruta_id),
  CONSTRAINT fk_chat_paradas_ses_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
  CONSTRAINT fk_chat_paradas_ses_ruta FOREIGN KEY (ruta_id) REFERENCES rutas(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS chat_paradas_mensajes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  sesion_id INT NOT NULL,
  usuario_id INT NOT NULL,
  ruta_id INT NOT NULL,
  rol ENUM('user', 'assistant') NOT NULL,
  contenido TEXT NOT NULL,
  herramientas_json TEXT NULL,
  tokens_entrada INT NOT NULL DEFAULT 0,
  tokens_salida INT NOT NULL DEFAULT 0,
  tokens_total INT NOT NULL DEFAULT 0,
  costo_usd DECIMAL(12, 6) NOT NULL DEFAULT 0.000000,
  costo_crc DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  tipo_cambio_crc DECIMAL(10, 4) NOT NULL DEFAULT 0.0000,
  modelo VARCHAR(80) NULL,
  creado_en VARCHAR(40) NOT NULL,
  INDEX idx_chat_paradas_msg_sesion (sesion_id, id),
  INDEX idx_chat_paradas_msg_usuario (usuario_id, ruta_id),
  CONSTRAINT fk_chat_paradas_msg_sesion FOREIGN KEY (sesion_id) REFERENCES chat_paradas_sesiones(id) ON DELETE CASCADE,
  CONSTRAINT fk_chat_paradas_msg_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
  CONSTRAINT fk_chat_paradas_msg_ruta FOREIGN KEY (ruta_id) REFERENCES rutas(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS paradas_modificaciones_usuario (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NOT NULL,
  ruta_id INT NOT NULL,
  accion VARCHAR(40) NOT NULL,
  detalle_json TEXT NOT NULL,
  creado_en VARCHAR(40) NOT NULL,
  INDEX idx_paradas_mod_user_ruta (usuario_id, ruta_id, id),
  CONSTRAINT fk_paradas_mod_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
  CONSTRAINT fk_paradas_mod_ruta FOREIGN KEY (ruta_id) REFERENCES rutas(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
