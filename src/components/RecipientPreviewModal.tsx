import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Paperclip, X } from 'lucide-react';
import type { ClientUser, EmailAttachment } from '../types';
import { formatBytes } from '../utils/attachments';
import { resolveTemplateText } from '../utils/templateVariables';

interface RecipientPreviewModalProps {
  recipients: ClientUser[];
  templateName: string;
  subject: string;
  combinedBody: string;
  signatureName: string | null;
  attachments: EmailAttachment[];
  onClose: () => void;
}

function isHtmlMarkup(text: string): boolean {
  return /<\/?[a-z][\s\S]*?>/i.test(text);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function sanitizePreviewHtml(html: string): string {
  return html
    .replace(
      /<(script|iframe|object|embed|form|meta|link|base)[^>]*>[\s\S]*?<\/\1>/gi,
      '',
    )
    .replace(/<(script|iframe|object|embed|form|meta|link|base)[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"')
    .replace(
      /src\s*=\s*(["'])\s*data:(?!image\/(?:png|jpeg|jpg|gif|webp);base64,)[^"']*\1/gi,
      'src=""',
    );
}

export function RecipientPreviewModal({
  recipients,
  templateName,
  subject,
  combinedBody,
  signatureName,
  attachments,
  onClose,
}: RecipientPreviewModalProps) {
  const [index, setIndex] = useState(0);
  const safeIndex = Math.min(index, Math.max(0, recipients.length - 1));
  const current = recipients[safeIndex];

  const resolvedSubject = useMemo(
    () => (current ? resolveTemplateText(subject, current, false) : subject),
    [subject, current],
  );

  const previewDoc = useMemo(() => {
    const resolved = current
      ? resolveTemplateText(combinedBody, current, false)
      : combinedBody;
    const html = resolved.trim()
      ? isHtmlMarkup(resolved)
        ? sanitizePreviewHtml(resolved)
        : `<div style="white-space:pre-wrap;">${escapeHtml(resolved)}</div>`
      : '<p style="color:#64748B;font-style:italic;">(Correo sin contenido)</p>';

    return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <style>
      body {
        margin: 0;
        padding: 20px 24px;
        font-family: Arial, Helvetica, sans-serif;
        font-size: 14px;
        line-height: 1.58;
        color: #1E293B;
        background: #FFFFFF;
        word-break: break-word;
      }
      img { max-width: 100%; height: auto; }
      a { color: #1D4ED8; }
      p { margin-top: 0; }
    </style>
  </head>
  <body>${html}</body>
</html>`;
  }, [combinedBody, current]);

  if (!current) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="recipient-preview-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl h-[84vh] flex flex-col bg-white border border-[#94A3B8] rounded-xl overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#CBD5E1] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3
              id="recipient-preview-title"
              className="text-[15px] font-bold text-[#0F172A] truncate"
            >
              Vista previa personalizada · {templateName}
            </h3>
            <p className="text-[12px] text-[#64748B] truncate">
              Verifica cómo llegará cada correo con sus variables reales antes
              de enviar
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center border border-[#CBD5E1] rounded-lg overflow-hidden">
              <button
                type="button"
                disabled={safeIndex <= 0}
                onClick={() => setIndex((i) => Math.max(0, i - 1))}
                aria-label="Destinatario anterior"
                className="h-8 w-8 inline-flex items-center justify-center text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-35 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-2.5 font-mono text-[12px] font-semibold text-[#0F172A] tabular-nums border-x border-[#E2E8F0]">
                {safeIndex + 1} / {recipients.length}
              </span>
              <button
                type="button"
                disabled={safeIndex >= recipients.length - 1}
                onClick={() =>
                  setIndex((i) => Math.min(recipients.length - 1, i + 1))
                }
                aria-label="Siguiente destinatario"
                className="h-8 w-8 inline-flex items-center justify-center text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-35 cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar vista previa"
              className="p-1.5 rounded-lg text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Metadata Envelope */}
        <div className="px-5 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0] space-y-1.5 text-[12px] shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[#64748B] w-16 shrink-0">Para:</span>
            <span className="font-semibold text-[#0F172A]">
              {current.fullName || 'Sin nombre'}
            </span>
            <span className="font-mono text-[#334155]">
              &lt;{current.email || 'Sin correo'}&gt;
            </span>
            {current.company && (
              <>
                <span className="text-[#CBD5E1]" aria-hidden="true">
                  ·
                </span>
                <span className="text-[#64748B]">{current.company}</span>
              </>
            )}
          </div>
          <div className="flex items-start gap-2">
            <span className="text-[#64748B] w-16 shrink-0">Asunto:</span>
            <span className="font-semibold text-[#0F172A] break-words">
              {resolvedSubject || '(Sin asunto)'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#64748B] pt-0.5">
            <span>
              Firma:{' '}
              <strong className="font-medium text-[#0F172A]">
                {signatureName ?? 'Sin firma'}
              </strong>
            </span>
            {attachments.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-[#0F172A]">
                  <Paperclip className="h-3 w-3" />
                  {attachments
                    .map((a) => `${a.name} (${formatBytes(a.sizeBytes)})`)
                    .join(', ')}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Sandboxed Rendered HTML Preview */}
        <div className="flex-1 min-h-0 bg-white">
          <iframe
            title={`Vista previa para ${current.fullName || current.email}`}
            sandbox="allow-same-origin"
            srcDoc={previewDoc}
            className="w-full h-full border-0 bg-white"
          />
        </div>
      </div>
    </div>
  );
}
