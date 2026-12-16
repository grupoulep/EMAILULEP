import type { EmailAttachment } from '../types';

export const MAX_ATTACHMENTS_COUNT = 5;
export const MAX_SINGLE_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB per file
export const MAX_TOTAL_ATTACHMENTS_BYTES = 15 * 1024 * 1024; // 15 MB total (Gmail limit is 25 MB after base64 overhead)

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getTotalAttachmentBytes(attachments: EmailAttachment[]): number {
  return attachments.reduce((sum, item) => sum + (item.sizeBytes || 0), 0);
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error(`No se pudo leer el archivo "${file.name}".`));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.onerror = () => {
      reject(new Error(`Error leyendo el archivo "${file.name}".`));
    };
    reader.readAsDataURL(file);
  });
}

function inferMimeType(file: File): string {
  if (file.type && file.type.trim()) return file.type.trim();
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const map: Record<string, string> = {
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    csv: 'text/csv',
    txt: 'text/plain',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    zip: 'application/zip',
  };
  return map[ext] ?? 'application/octet-stream';
}

export async function filesToEmailAttachments(
  files: FileList | File[],
  existing: EmailAttachment[],
): Promise<{ added: EmailAttachment[]; errors: string[] }> {
  const fileArray = Array.from(files);
  const added: EmailAttachment[] = [];
  const errors: string[] = [];

  let runningCount = existing.length;
  let runningBytes = getTotalAttachmentBytes(existing);

  for (const file of fileArray) {
    if (runningCount >= MAX_ATTACHMENTS_COUNT) {
      errors.push(
        `Límite alcanzado: máximo ${MAX_ATTACHMENTS_COUNT} archivos adjuntos por correo.`,
      );
      break;
    }

    if (file.size === 0) {
      errors.push(`"${file.name}" está vacío y no se adjuntó.`);
      continue;
    }

    if (file.size > MAX_SINGLE_ATTACHMENT_BYTES) {
      errors.push(
        `"${file.name}" supera el máximo de ${formatBytes(MAX_SINGLE_ATTACHMENT_BYTES)} por archivo.`,
      );
      continue;
    }

    if (runningBytes + file.size > MAX_TOTAL_ATTACHMENTS_BYTES) {
      errors.push(
        `"${file.name}" excede el límite total de ${formatBytes(MAX_TOTAL_ATTACHMENTS_BYTES)} por correo.`,
      );
      continue;
    }

    try {
      const base64Data = await readFileAsBase64(file);
      const safeName = file.name.replace(/[\r\n"]/g, '_').slice(0, 180) || 'archivo';
      added.push({
        id: `ATT-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        name: safeName,
        mimeType: inferMimeType(file),
        sizeBytes: file.size,
        base64Data,
      });
      runningCount += 1;
      runningBytes += file.size;
    } catch (err) {
      errors.push(
        err instanceof Error
          ? err.message
          : `No se pudo procesar "${file.name}".`,
      );
    }
  }

  return { added, errors };
}
