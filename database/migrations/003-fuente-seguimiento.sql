INSERT INTO documentos_rag(titulo,emisor,version,publicado_el)
VALUES ('Guía de seguimiento escolar','RutaSegura CR','1.0',date('now','-6 hours'));

INSERT INTO fragmentos_rag(documento_id,orden,localizador,contenido)
SELECT id,1,'Seguimiento en vivo',
  'El chofer inicia el recorrido y autoriza el GPS del dispositivo desde En ruta. Las familias vinculadas pueden consultar la ubicación de la unidad desde Mi familia. El acceso familiar al mapa termina cuando el chofer finaliza el recorrido.'
FROM documentos_rag WHERE titulo='Guía de seguimiento escolar' AND emisor='RutaSegura CR' AND version='1.0';

INSERT INTO fragmentos_rag(documento_id,orden,localizador,contenido)
SELECT id,2,'PIN de custodia',
  'El encargado vinculado puede emitir un PIN de entrega para un estudiante que figura en un recorrido activo. El PIN dura diez minutos y debe compartirse solo con la persona autorizada para la entrega. Un PIN consumido no puede volver a utilizarse.'
FROM documentos_rag WHERE titulo='Guía de seguimiento escolar' AND emisor='RutaSegura CR' AND version='1.0';
