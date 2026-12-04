export interface GmailSendParams {
  accessToken: string;
  to: string;
  subject: string;
  body: string;
  fromEmail?: string | null;
}

export interface GmailSendResult {
  ok: boolean;
  httpStatus: number;
  messageId?: string;
  errorCode?: string;
  errorMessage?: string;
}

function isHtmlBody(text: string): boolean {
  return /<\/?[a-z][\s\S]*?>/i.test(text);
}

function encodeMimeHeader(value: string): string {
  const clean = value.replace(/[\r\n]+/g, ' ').trim();
  if (/^[\x20-\x7E]*$/.test(clean)) {
    return clean;
  }
  return `=?UTF-8?B?${Buffer.from(clean, 'utf-8').toString('base64')}?=`;
}

function toBase64Url(input: string): string {
  return Buffer.from(input, 'utf-8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function buildRawGmailMimeMessage(params: {
  to: string;
  subject: string;
  body: string;
  fromEmail?: string | null;
}): string {
  const html = isHtmlBody(params.body);
  const contentType = html
    ? 'text/html; charset="UTF-8"'
    : 'text/plain; charset="UTF-8"';

  const headers: string[] = ['MIME-Version: 1.0'];
  if (params.fromEmail && params.fromEmail.trim()) {
    headers.push(`From: ${params.fromEmail.trim()}`);
  }
  headers.push(`To: ${params.to.trim()}`);
  headers.push(`Subject: ${encodeMimeHeader(params.subject || '(Sin asunto)')}`);
  headers.push(`Content-Type: ${contentType}`);
  headers.push('Content-Transfer-Encoding: base64');

  const bodyBase64 = Buffer.from(params.body ?? '', 'utf-8').toString('base64');
  const wrappedBody = bodyBase64.replace(/.{1,76}/g, '$&\r\n').trimEnd();
  const mime = `${headers.join('\r\n')}\r\n\r\n${wrappedBody}`;

  return toBase64Url(mime);
}

export async function sendEmailViaGmailApi(
  params: GmailSendParams,
): Promise<GmailSendResult> {
  if (!params.accessToken || !params.accessToken.trim()) {
    return {
      ok: false,
      httpStatus: 401,
      errorCode: 'NO_TOKEN',
      errorMessage:
        'No hay una cuenta de Google conectada. Conéctala en el bloque Conexión.',
    };
  }

  const raw = buildRawGmailMimeMessage({
    to: params.to,
    subject: params.subject,
    body: params.body,
    fromEmail: params.fromEmail,
  });

  try {
    const response = await fetch(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ raw }),
      },
    );

    const payload = (await response.json().catch(() => ({}))) as {
      id?: string;
      error?: {
        code?: number;
        message?: string;
        status?: string;
      };
    };

    if (!response.ok) {
      if (response.status === 401) {
        return {
          ok: false,
          httpStatus: 401,
          errorCode: 'TOKEN_EXPIRED',
          errorMessage:
            'La sesión de Google expiró o fue revocada. Vuelve a conectar tu cuenta en Conexión.',
        };
      }
      if (response.status === 403) {
        return {
          ok: false,
          httpStatus: 403,
          errorCode: payload?.error?.status || 'PERMISSION_DENIED',
          errorMessage:
            payload?.error?.message ||
            'Sin permisos para enviar desde esta cuenta. Reconecta aceptando el permiso de envío.',
        };
      }
      return {
        ok: false,
        httpStatus: response.status,
        errorCode: payload?.error?.status || `HTTP_${response.status}`,
        errorMessage:
          payload?.error?.message ||
          `Error al despachar correo (HTTP ${response.status}).`,
      };
    }

    return {
      ok: true,
      httpStatus: response.status,
      messageId: payload.id || 'OK',
    };
  } catch (err) {
    return {
      ok: false,
      httpStatus: 503,
      errorCode: 'NETWORK_ERROR',
      errorMessage:
        err instanceof Error
          ? `Error de red al enviar correo: ${err.message}`
          : 'Error de red al conectar con el servidor de correo.',
    };
  }
}
