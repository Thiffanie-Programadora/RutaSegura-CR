import { createHash } from 'node:crypto'
import { HttpError } from '../middlewares/errors.js'

export const studentDocumentMaxBytes = 1024 * 1024

export function validateStudentDocument({ nombre, contenido }) {
  if (typeof nombre !== 'string' || nombre !== nombre.trim() || nombre.length > 120 ||
    /[\\/\p{Cc}]/u.test(nombre) || !/^.+\.(pdf|md|txt)$/i.test(nombre)) {
    throw new HttpError(400, 'documento_nombre_invalido', 'Usa un nombre de hasta 120 caracteres y elige un archivo PDF, .md o .txt.')
  }
  if (!Buffer.isBuffer(contenido) || !contenido.length) {
    throw new HttpError(400, 'documento_vacio', 'El archivo está vacío. Vuelve a exportarlo antes de subirlo.')
  }
  if (contenido.length > studentDocumentMaxBytes) {
    throw new HttpError(413, 'documento_grande', 'Reduce el tamaño del archivo a 1 MiB o menos.')
  }
  if (/\.pdf$/i.test(nombre)) {
    const pdf = contenido.toString('latin1')
    const index = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(pdf)
    const offset = index ? Number(index[1]) : -1
    if (!/^%PDF-\d\.\d[\r\n]/.test(pdf) || offset < 0 || offset >= contenido.length ||
      !/^(?:xref\b|\d+\s+\d+\s+obj\b)/.test(pdf.slice(offset, offset + 80))) {
      throw new HttpError(400, 'documento_pdf_invalido', 'El PDF parece incompleto o dañado. Abre el original y vuelve a guardarlo como PDF.')
    }
  } else {
    let text
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(contenido)
    } catch {
      throw new HttpError(400, 'documento_texto_invalido', 'Guarda el documento como texto UTF-8 y vuelve a subirlo.')
    }
    const normalized = text.replace(/\s+/g, ' ').trim()
    if (/\p{Cc}/u.test(text.replace(/[\t\r\n]/g, '')) || normalized.length < 5) {
      throw new HttpError(400, 'documento_texto_invalido', 'El documento debe contener al menos cinco caracteres de texto legible.')
    }
  }
  return createHash('md5').update(contenido).digest('hex')
}

export function studentDocumentReview(file) {
  return file.md5Checksum && file.appProperties?.revisionTecnica === file.md5Checksum
    ? 'validado'
    : 'pendiente'
}
