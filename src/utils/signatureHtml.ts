import type { EmailSignature } from '../types';
import { escapeHtmlContent } from './emailObjects';

function hasHtmlTags(value: string): boolean {
  return /<\/?[a-z][\s\S]*?>/i.test(value);
}

function convertPlainTextToHtml(text: string): string {
  if (!text.trim()) return '';
  if (hasHtmlTags(text)) return text;
  return text
    .split(/\n{2,}/)
    .map(
      (block) =>
        `<p style="margin:0 0 12px;">${escapeHtmlContent(block).replace(/\n/g, '<br/>')}</p>`,
    )
    .join('\n');
}

/**
 * Returns the active default signature (if any), or null when "Sin firma" is selected.
 */
export function getActiveSignature(
  signatures: EmailSignature[],
): EmailSignature | null {
  return signatures.find((sig) => sig.isDefault) ?? null;
}

/**
 * Combines an email body with an optional signature body cleanly for both Gmail preview and MIME dispatch.
 * If signatureBody is empty/null, returns emailBody untouched.
 */
export function appendSignatureToEmailBody(
  emailBody: string,
  signatureBody?: string | null,
): string {
  const rawSig = String(signatureBody ?? '').trim();
  if (!rawSig) {
    return emailBody;
  }

  const rawBody = String(emailBody ?? '');
  const bodyHtml = convertPlainTextToHtml(rawBody);
  const sigHtml = convertPlainTextToHtml(rawSig);

  if (!bodyHtml.trim()) {
    return `<div style="margin-top:16px;">${sigHtml}</div>`;
  }

  return `${bodyHtml}\n<div style="margin-top:20px;padding-top:12px;">${sigHtml}</div>`;
}

export interface SignatureStarterPreset {
  id: string;
  label: string;
  description: string;
  buildHtml: (senderName: string, senderEmail: string) => string;
}

export const SIGNATURE_STARTER_PRESETS: SignatureStarterPreset[] = [
  {
    id: 'corporate-bar',
    label: 'Corporativa clásica',
    description: 'Borde lateral azul, nombre, cargo y datos de contacto',
    buildHtml: (senderName, senderEmail) => {
      const name = escapeHtmlContent(senderName || 'Nombre y Apellido');
      const email = escapeHtmlContent(senderEmail || 'contacto@fundacionulep.fun');
      return `<div data-email-object="signature" style="margin:10px 0;padding-left:14px;border-left:3px solid #1D4ED8;font-family:Arial,Helvetica,sans-serif;">
  <div style="font-size:15px;font-weight:700;color:#0F172A;line-height:1.3;">${name}</div>
  <div style="font-size:12px;font-weight:600;color:#1D4ED8;margin-top:2px;">Coordinación General · Fundación ULEP</div>
  <div style="font-size:12px;color:#475569;margin-top:8px;line-height:1.6;">
    ✉️ <a href="mailto:${email}" style="color:#334155;text-decoration:none;">${email}</a> &nbsp;·&nbsp; 📞 +52 55 0000 0000<br/>
    🌐 <a href="https://correosmasivos.fundacionulep.fun" style="color:#1D4ED8;text-decoration:none;">correosmasivos.fundacionulep.fun</a>
  </div>
</div>`;
    },
  },
  {
    id: 'card-logo',
    label: 'Tarjeta con espacio para logo',
    description: 'Dos columnas: imagen/logo a la izquierda y datos a la derecha',
    buildHtml: (senderName, senderEmail) => {
      const name = escapeHtmlContent(senderName || 'Nombre y Apellido');
      const email = escapeHtmlContent(senderEmail || 'contacto@fundacionulep.fun');
      return `<div data-email-object="signature" style="margin:10px 0;padding:14px 16px;border:1px solid #E2E8F0;border-radius:10px;background:#FFFFFF;font-family:Arial,Helvetica,sans-serif;max-width:520px;">
  <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
    <tr>
      <td width="92" valign="middle" style="padding-right:14px;">
        <div style="width:76px;height:76px;border-radius:10px;background:linear-gradient(135deg,#1E3A8A,#2563EB);color:#FFFFFF;font-weight:700;font-size:12px;text-align:center;line-height:76px;">TU LOGO</div>
      </td>
      <td valign="middle" style="border-left:1px solid #E2E8F0;padding-left:14px;">
        <div style="font-size:15px;font-weight:700;color:#0F172A;">${name}</div>
        <div style="font-size:12px;color:#2563EB;font-weight:600;margin-top:2px;">Dirección Académica · Fundación ULEP</div>
        <div style="font-size:12px;color:#475569;margin-top:6px;line-height:1.55;">
          ✉️ ${email}<br/>
          📞 +52 55 0000 0000 &nbsp;·&nbsp; 📍 Ciudad de México
        </div>
      </td>
    </tr>
  </table>
</div>`;
    },
  },
  {
    id: 'minimal-clean',
    label: 'Minimalista limpia',
    description: 'Línea divisora superior sutil y texto directo',
    buildHtml: (senderName, senderEmail) => {
      const name = escapeHtmlContent(senderName || 'Equipo EMAIL ULEP');
      const email = escapeHtmlContent(senderEmail || 'contacto@fundacionulep.fun');
      return `<div data-email-object="signature" style="margin:10px 0;padding-top:12px;border-top:1px solid #CBD5E1;font-family:Arial,Helvetica,sans-serif;">
  <div style="font-size:14px;font-weight:700;color:#0F172A;">${name}</div>
  <div style="font-size:12px;color:#64748B;margin-top:2px;">Atención a Usuarios · Fundación ULEP</div>
  <div style="font-size:12px;color:#475569;margin-top:4px;">${email} · correosmasivos.fundacionulep.fun</div>
</div>`;
    },
  },
  {
    id: 'institutional-social',
    label: 'Institucional con botones',
    description: 'Firma ejecutiva con enlaces rápidos a sitio web y WhatsApp',
    buildHtml: (senderName, senderEmail) => {
      const name = escapeHtmlContent(senderName || 'Equipo Fundación ULEP');
      const email = escapeHtmlContent(senderEmail || 'contacto@fundacionulep.fun');
      return `<div data-email-object="signature" style="margin:10px 0;padding-top:14px;border-top:2px solid #2563EB;font-family:Arial,Helvetica,sans-serif;">
  <div style="font-size:15px;font-weight:700;color:#0F172A;">${name}</div>
  <div style="font-size:12px;font-weight:600;color:#2563EB;margin-top:2px;">Comunicación y Vinculación · Fundación ULEP</div>
  <div style="font-size:12px;color:#475569;margin-top:6px;line-height:1.5;">
    Correo: <a href="mailto:${email}" style="color:#1D4ED8;text-decoration:none;">${email}</a> &nbsp;|&nbsp; Tel: +52 55 0000 0000
  </div>
  <div style="margin-top:10px;">
    <a href="https://correosmasivos.fundacionulep.fun" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:6px 12px;background:#0F172A;color:#FFFFFF;text-decoration:none;border-radius:6px;font-size:11px;font-weight:600;margin-right:6px;">Sitio Web</a>
    <a href="https://wa.me/" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:6px 12px;background:#16A34A;color:#FFFFFF;text-decoration:none;border-radius:6px;font-size:11px;font-weight:600;">WhatsApp</a>
  </div>
</div>`;
    },
  },
];
