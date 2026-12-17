import type {
  AuditChecks,
  AuditLogEntry,
  ClientUser,
  DispatchJob,
  EmailAttachment,
  EmailSignature,
  EmailTemplate,
  Folder,
  QueueState,
} from '../types';
import { appendSignatureToEmailBody } from './signatureHtml';
import {
  resolveTemplateText,
  validateCampaignRecipients,
} from './templateVariables';

export const CLIENT_CADENCE_MS = 1500;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export interface GmailSendResult {
  ok: boolean;
  httpStatus: number;
  messageId?: string;
  errorCode?: string;
  errorMessage?: string;
}

function utf8ToBase64(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function utf8ToBase64Url(input: string): string {
  return utf8ToBase64(input)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function utf8ByteLength(input: string): number {
  return new TextEncoder().encode(input).length;
}

function isHtmlBody(text: string): boolean {
  return /<\/?[a-z][\s\S]*?>/i.test(text);
}

function encodeMimeHeader(value: string): string {
  const clean = value.replace(/[\r\n]+/g, ' ').trim();
  if (/^[\x20-\x7E]*$/.test(clean)) {
    return clean;
  }
  return `=?UTF-8?B?${utf8ToBase64(clean)}?=`;
}

interface InlineMimeImage {
  cid: string;
  mimeType: string;
  ext: string;
  base64Data: string;
}

function extractInlineImagesForMime(htmlBody: string): {
  cleanedHtml: string;
  inlineImages: InlineMimeImage[];
} {
  // Strip editor-only helper attributes before sending
  const withoutHelperAttrs = htmlBody.replace(
    /\sdata-email-object=(?:"[^"]*"|'[^']*')/gi,
    '',
  );

  const inlineImages: InlineMimeImage[] = [];
  const dataUriToCid = new Map<string, string>();

  const cleanedHtml = withoutHelperAttrs.replace(
    /src=(["'])(data:image\/(png|jpeg|jpg|gif|webp);base64,([A-Za-z0-9+/=\s]+))\1/gi,
    (_match, quote: string, fullUri: string, rawSubtype: string, rawB64: string) => {
      const normalizedSubtype =
        rawSubtype.toLowerCase() === 'jpg' ? 'jpeg' : rawSubtype.toLowerCase();
      const compactB64 = rawB64.replace(/\s+/g, '');
      const cacheKey = `${normalizedSubtype}:${compactB64}`;

      let cid = dataUriToCid.get(cacheKey);
      if (!cid) {
        const index = inlineImages.length + 1;
        cid = `img-${index}-${Date.now().toString(36)}@emailulep.local`;
        const ext = normalizedSubtype === 'jpeg' ? 'jpg' : normalizedSubtype;
        inlineImages.push({
          cid,
          mimeType: `image/${normalizedSubtype}`,
          ext,
          base64Data: compactB64,
        });
        dataUriToCid.set(cacheKey, cid);
      }
      return `src=${quote}cid:${cid}${quote}`;
    },
  );

  return { cleanedHtml, inlineImages };
}

function wrapBase64Lines(b64: string): string {
  return b64.replace(/.{1,76}/g, '$&\r\n').trimEnd();
}

function buildMimeBodySection(body: string): {
  contentTypeHeader: string;
  transferEncodingHeader?: string;
  sectionBody: string;
} {
  const html = isHtmlBody(body);

  if (html) {
    const { cleanedHtml, inlineImages } = extractInlineImagesForMime(body ?? '');

    if (inlineImages.length > 0) {
      const relatedBoundary = `----=_EmailULEP_Rel_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      const parts: string[] = [];
      const htmlPartBody = wrapBase64Lines(utf8ToBase64(cleanedHtml));
      parts.push(
        [
          `--${relatedBoundary}`,
          'Content-Type: text/html; charset="UTF-8"',
          'Content-Transfer-Encoding: base64',
          '',
          htmlPartBody,
        ].join('\r\n'),
      );

      inlineImages.forEach((img, idx) => {
        const fileName = `imagen-${idx + 1}.${img.ext}`;
        parts.push(
          [
            `--${relatedBoundary}`,
            `Content-Type: ${img.mimeType}; name="${fileName}"`,
            'Content-Transfer-Encoding: base64',
            `Content-ID: <${img.cid}>`,
            `Content-Disposition: inline; filename="${fileName}"`,
            '',
            wrapBase64Lines(img.base64Data),
          ].join('\r\n'),
        );
      });

      return {
        contentTypeHeader: `Content-Type: multipart/related; boundary="${relatedBoundary}"`,
        sectionBody: `${parts.join('\r\n')}\r\n--${relatedBoundary}--`,
      };
    }

    return {
      contentTypeHeader: 'Content-Type: text/html; charset="UTF-8"',
      transferEncodingHeader: 'Content-Transfer-Encoding: base64',
      sectionBody: wrapBase64Lines(utf8ToBase64(cleanedHtml)),
    };
  }

  return {
    contentTypeHeader: 'Content-Type: text/plain; charset="UTF-8"',
    transferEncodingHeader: 'Content-Transfer-Encoding: base64',
    sectionBody: wrapBase64Lines(utf8ToBase64(body ?? '')),
  };
}

function buildRawGmailMimeMessage(params: {
  to: string;
  subject: string;
  body: string;
  fromEmail?: string | null;
  attachments?: EmailAttachment[];
}): string {
  const headers: string[] = ['MIME-Version: 1.0'];
  if (params.fromEmail && params.fromEmail.trim()) {
    headers.push(`From: ${params.fromEmail.trim()}`);
  }
  headers.push(`To: ${params.to.trim()}`);
  headers.push(`Subject: ${encodeMimeHeader(params.subject || '(Sin asunto)')}`);

  const bodySection = buildMimeBodySection(params.body ?? '');
  const attachments = (params.attachments ?? []).filter(
    (att) => att && att.base64Data && att.name,
  );

  if (attachments.length === 0) {
    headers.push(bodySection.contentTypeHeader);
    if (bodySection.transferEncodingHeader) {
      headers.push(bodySection.transferEncodingHeader);
    }
    const mime = `${headers.join('\r\n')}\r\n\r\n${bodySection.sectionBody}`;
    return utf8ToBase64Url(mime);
  }

  const mixedBoundary = `----=_EmailULEP_Mix_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  headers.push(`Content-Type: multipart/mixed; boundary="${mixedBoundary}"`);

  const mixedParts: string[] = [];

  // Part 1: Message body (plain text, HTML, or multipart/related with CID inline images)
  const firstPartHeaders = [`--${mixedBoundary}`, bodySection.contentTypeHeader];
  if (bodySection.transferEncodingHeader) {
    firstPartHeaders.push(bodySection.transferEncodingHeader);
  }
  mixedParts.push(`${firstPartHeaders.join('\r\n')}\r\n\r\n${bodySection.sectionBody}`);

  // Parts 2..N: Binary file attachments
  for (const att of attachments) {
    const encodedName = encodeMimeHeader(att.name.replace(/["\r\n]/g, '_'));
    const safeMime = (att.mimeType || 'application/octet-stream').replace(
      /[\r\n;]/g,
      '',
    );
    mixedParts.push(
      [
        `--${mixedBoundary}`,
        `Content-Type: ${safeMime}; name="${encodedName}"`,
        'Content-Transfer-Encoding: base64',
        `Content-Disposition: attachment; filename="${encodedName}"`,
        '',
        wrapBase64Lines(att.base64Data.replace(/\s+/g, '')),
      ].join('\r\n'),
    );
  }

  const mime = `${headers.join('\r\n')}\r\n\r\n${mixedParts.join('\r\n')}\r\n--${mixedBoundary}--`;
  return utf8ToBase64Url(mime);
}

export async function sendEmailViaBrowserGmail(params: {
  accessToken: string;
  to: string;
  subject: string;
  body: string;
  fromEmail?: string | null;
  attachments?: EmailAttachment[];
}): Promise<GmailSendResult> {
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
    attachments: params.attachments,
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

export interface ClientDispatchSnapshot {
  queue: QueueState;
  auditLogs: AuditLogEntry[];
}

type DispatchListener = (snapshot: ClientDispatchSnapshot) => void;

interface InternalAuditEvaluation {
  outcome: 'entregado' | 'en_transito' | 'error';
  errorMessage: string | null;
  checks: AuditChecks;
  shouldPauseAuth?: boolean;
}

function createInitialQueue(): QueueState {
  return {
    isRunning: false,
    isPaused: false,
    activeCampaignId: null,
    activeTemplateId: null,
    activeTemplateName: null,
    currentJobId: null,
    intervalMs: CLIENT_CADENCE_MS,
    nextDispatchAt: null,
    startedAt: null,
    jobs: [],
  };
}

class ClientDispatchEngine {
  private queue: QueueState = createInitialQueue();
  private auditLogs: AuditLogEntry[] = [];
  private listeners = new Set<DispatchListener>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastDispatchTimestamp = 0;
  private activeAccessToken: string | null = null;
  private activeSenderEmail: string | null = null;

  public getSnapshot(): ClientDispatchSnapshot {
    return {
      queue: {
        ...this.queue,
        jobs: this.queue.jobs.map((j) => ({ ...j })),
      },
      auditLogs: [...this.auditLogs],
    };
  }

  public subscribe(listener: DispatchListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  private addAuditLog(entry: Omit<AuditLogEntry, 'id'>): AuditLogEntry {
    const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
    const id = `AUD-${Date.now()}-${suffix}`;
    const created: AuditLogEntry = { id, ...entry };
    this.auditLogs.unshift(created);
    if (this.auditLogs.length > 200) {
      this.auditLogs = this.auditLogs.slice(0, 200);
    }
    return created;
  }

  private setSessionAuth(
    accessToken?: string | null,
    senderEmail?: string | null,
  ): void {
    if (accessToken && accessToken.trim()) {
      this.activeAccessToken = accessToken.trim();
    }
    if (senderEmail !== undefined) {
      this.activeSenderEmail = senderEmail ? senderEmail.trim() : null;
    }
  }

  public clearSessionAuth(): void {
    this.activeAccessToken = null;
    this.activeSenderEmail = null;
    if (this.queue.isRunning && !this.queue.isPaused) {
      this.pause();
    }
  }

  private getFolderDescendantIds(
    rootIds: string[],
    folders: Array<{ id: string; parentId: string | null }>,
  ): Set<string> {
    const result = new Set<string>(rootIds);
    let added = true;
    while (added) {
      added = false;
      for (const f of folders) {
        if (f.parentId && result.has(f.parentId) && !result.has(f.id)) {
          result.add(f.id);
          added = true;
        }
      }
    }
    return result;
  }

  private createJobFromUser(
    user: ClientUser,
    template: EmailTemplate,
    campaignId: string,
    index: number,
    attempt: number,
    folders: Array<{ id: string; name: string }>,
    signature?: EmailSignature | null,
    attachments?: EmailAttachment[],
  ): DispatchJob {
    const assignedNames = user.folderIds
      .map((fid) => folders.find((f) => f.id === fid)?.name)
      .filter((n): n is string => Boolean(n));
    const fullBodyTemplate = appendSignatureToEmailBody(
      template.body,
      signature?.body ?? null,
    );
    return {
      id: `JOB-${Date.now().toString().slice(-5)}-${index}-${attempt}`,
      campaignId,
      recipientId: user.id,
      recipientName: user.fullName,
      recipientEmail: user.email,
      company: user.company,
      folderName:
        assignedNames.length > 0 ? assignedNames.join(', ') : 'Sin carpeta',
      templateId: template.id,
      templateName: template.name,
      signatureId: signature?.id ?? null,
      attachments: attachments && attachments.length > 0 ? attachments : undefined,
      resolvedSubject: resolveTemplateText(template.subject, user, false),
      resolvedBody: resolveTemplateText(fullBodyTemplate, user, false),
      status: 'pendiente',
      attempt,
      scheduledAt: null,
      dispatchedAt: null,
      deliveredAt: null,
      errorMessage: null,
      auditId: null,
    };
  }

  public startCampaign(params: {
    userIds: string[];
    folderIds: string[];
    templateId: string;
    includeSubfolders?: boolean;
    intervalMs?: number;
    accessToken: string;
    senderEmail?: string | null;
    users: ClientUser[];
    folders: Folder[];
    template: EmailTemplate | null;
    signature?: EmailSignature | null;
    attachments?: EmailAttachment[];
  }): { campaignId: string; totalQueued: number; skippedExcludedCount: number } {
    this.setSessionAuth(params.accessToken, params.senderEmail);
    if (!this.activeAccessToken) {
      throw new Error(
        'Conecta tu cuenta de Google en el bloque Conexión antes de enviar correos.',
      );
    }

    const safeIntervalMs = Math.max(
      CLIENT_CADENCE_MS,
      Math.min(15000, Math.round(params.intervalMs ?? CLIENT_CADENCE_MS)),
    );

    const { template, users, folders, signature = null, attachments = [] } = params;
    if (!template) {
      throw new Error('La plantilla seleccionada no existe.');
    }

    const folderIdSet = params.includeSubfolders
      ? this.getFolderDescendantIds(params.folderIds, folders)
      : new Set(params.folderIds);

    const selectedUsersMap = new Map<string, ClientUser>();
    let skippedExcludedCount = 0;
    for (const user of users) {
      const inSelectedUsers = params.userIds.includes(user.id);
      const inSelectedFolder = user.folderIds.some((fid) =>
        folderIdSet.has(fid),
      );
      if (inSelectedUsers || inSelectedFolder) {
        if (user.excluded) {
          skippedExcludedCount += 1;
        } else {
          selectedUsersMap.set(user.id, user);
        }
      }
    }

    const recipients = Array.from(selectedUsersMap.values());
    if (recipients.length === 0) {
      throw new Error(
        skippedExcludedCount > 0
          ? 'Todos los destinatarios seleccionados están marcados como "No enviar" (excluidos).'
          : 'Selecciona al menos un destinatario o carpeta con contactos.',
      );
    }

    const combinedBodyForValidation = appendSignatureToEmailBody(
      template.body,
      signature?.body ?? null,
    );
    const validation = validateCampaignRecipients(
      recipients,
      { subject: template.subject, body: combinedBodyForValidation },
      folders,
      users,
    );
    if (!validation.valid) {
      const summaryLines = validation.issues
        .slice(0, 6)
        .map((issue) => {
          const cols = issue.missingFields
            .map((f) =>
              f.columnLetter
                ? `${f.label} (Columna ${f.columnLetter} · ${f.token})`
                : `${f.label} (${f.token})`,
            )
            .join(', ');
          return `Fila #${issue.rowNumber} (${issue.fullName}): falta ${cols}`;
        })
        .join(' | ');
      throw new Error(
        `Error de envío: No se envió ningún correo porque ${validation.issues.length} destinatario(s) tienen campos vacíos requeridos por la plantilla. ${summaryLines}`,
      );
    }

    const campaignId = `CMP-${Date.now().toString().slice(-6)}`;
    const now = new Date().toISOString();
    const newJobs = recipients.map((user, idx) =>
      this.createJobFromUser(
        user,
        template,
        campaignId,
        idx + 1,
        1,
        folders,
        signature,
        attachments,
      ),
    );

    this.clearTimer();
    this.queue = {
      isRunning: true,
      isPaused: false,
      activeCampaignId: campaignId,
      activeTemplateId: template.id,
      activeTemplateName: template.name,
      currentJobId: null,
      intervalMs: safeIntervalMs,
      nextDispatchAt: null,
      startedAt: now,
      jobs: newJobs,
    };

    this.lastDispatchTimestamp = 0;
    this.emit();
    this.scheduleNext();

    return {
      campaignId,
      totalQueued: newJobs.length,
      skippedExcludedCount,
    };
  }

  public retryJobs(
    jobIds: string[] | undefined,
    accessToken: string,
    senderEmail?: string | null,
    latestData?: {
      users?: ClientUser[];
      folders?: Folder[];
      templates?: EmailTemplate[];
      signatures?: EmailSignature[];
    },
  ): { retriedCount: number } {
    this.setSessionAuth(accessToken, senderEmail);
    if (!this.activeAccessToken) {
      throw new Error(
        'Conecta tu cuenta de Google en el bloque Conexión antes de reenviar.',
      );
    }

    const usersPool = latestData?.users ?? [];
    const foldersPool = latestData?.folders ?? [];
    const templatesPool = latestData?.templates ?? [];
    const signaturesPool = latestData?.signatures ?? [];

    const targetJobs = this.queue.jobs.filter((job) => {
      if (jobIds && jobIds.length > 0) {
        return jobIds.includes(job.id);
      }
      return job.status === 'error' || job.status === 'en_transito';
    });

    if (targetJobs.length === 0) {
      return { retriedCount: 0 };
    }

    for (const job of targetJobs) {
      const latestUser = usersPool.find((u) => u.id === job.recipientId);
      const latestTemplate = templatesPool.find((t) => t.id === job.templateId);
      const latestSignature = job.signatureId
        ? signaturesPool.find((s) => s.id === job.signatureId) ?? null
        : null;
      if (latestUser) {
        job.recipientName = latestUser.fullName;
        job.recipientEmail = latestUser.email;
        job.company = latestUser.company;
        const assignedNames = latestUser.folderIds
          .map((fid) => foldersPool.find((f) => f.id === fid)?.name)
          .filter((n): n is string => Boolean(n));
        job.folderName =
          assignedNames.length > 0 ? assignedNames.join(', ') : 'Sin carpeta';
        if (latestTemplate) {
          job.resolvedSubject = resolveTemplateText(
            latestTemplate.subject,
            latestUser,
            false,
          );
          const combinedBody = appendSignatureToEmailBody(
            latestTemplate.body,
            latestSignature?.body ?? null,
          );
          job.resolvedBody = resolveTemplateText(
            combinedBody,
            latestUser,
            false,
          );
        }
      }

      job.status = 'pendiente';
      job.attempt += 1;
      job.errorMessage = null;
      job.scheduledAt = null;
    }

    this.queue.isRunning = true;
    this.queue.isPaused = false;
    this.emit();

    if (!this.timer) {
      this.scheduleNext();
    }

    return { retriedCount: targetJobs.length };
  }

  public confirmInTransitJob(
    jobId: string,
    outcome: 'entregado' | 'error' = 'entregado',
  ): DispatchJob {
    const job = this.queue.jobs.find((j) => j.id === jobId);
    if (!job || job.status !== 'en_transito') {
      throw new Error('Envío en tránsito no encontrado.');
    }

    const now = new Date().toISOString();
    job.status = outcome;
    if (outcome === 'entregado') {
      job.deliveredAt = now;
      job.errorMessage = null;
    } else {
      job.errorMessage =
        'Confirmación agotada: el servidor remoto no confirmó recepción.';
    }

    const auditEntry = this.addAuditLog({
      campaignId: job.campaignId,
      jobId: job.id,
      recipientId: job.recipientId,
      recipientName: job.recipientName,
      recipientEmail: job.recipientEmail,
      folderName: job.folderName,
      templateId: job.templateId,
      templateName: job.templateName,
      status: outcome === 'entregado' ? 'exito' : 'error',
      attempt: job.attempt,
      timestamp: now,
      delayAppliedMs: this.queue.intervalMs || CLIENT_CADENCE_MS,
      errorMessage: job.errorMessage,
      checks: {
        emailSyntaxValid: true,
        domainReachable: outcome === 'entregado',
        templateVariablesResolved: true,
        cadenceIntervalMs: this.queue.intervalMs || CLIENT_CADENCE_MS,
        smtpCode:
          outcome === 'entregado'
            ? '250 2.0.0 OK — Entrega confirmada'
            : '421 4.4.2 Confirmación de entrega agotada',
        payloadBytes: utf8ByteLength(
          `${job.resolvedSubject}\n${job.resolvedBody}`,
        ),
      },
    });
    job.auditId = auditEntry.id;
    this.emit();
    return { ...job };
  }

  public pause(): void {
    if (!this.queue.isRunning) return;
    this.queue.isPaused = true;
    this.queue.nextDispatchAt = null;
    this.clearTimer();
    this.emit();
  }

  public resume(accessToken: string, senderEmail?: string | null): void {
    this.setSessionAuth(accessToken, senderEmail);
    if (!this.activeAccessToken) {
      throw new Error(
        'Conecta tu cuenta de Google en el bloque Conexión para reanudar.',
      );
    }
    const hasPending = this.queue.jobs.some((j) => j.status === 'pendiente');
    if (!hasPending) {
      this.queue.isRunning = false;
      this.queue.isPaused = false;
      this.emit();
      return;
    }
    this.queue.isRunning = true;
    this.queue.isPaused = false;
    this.emit();
    this.scheduleNext();
  }

  public cancelPending(): void {
    this.clearTimer();
    this.activeAccessToken = null;
    this.queue.isRunning = false;
    this.queue.isPaused = false;
    this.queue.currentJobId = null;
    this.queue.nextDispatchAt = null;
    this.queue.jobs = this.queue.jobs.filter((j) => j.status !== 'pendiente');
    this.emit();
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private scheduleNext(): void {
    this.clearTimer();
    if (!this.queue.isRunning || this.queue.isPaused) {
      return;
    }

    const nextJob = this.queue.jobs.find((j) => j.status === 'pendiente');
    if (!nextJob) {
      this.queue.isRunning = false;
      this.queue.isPaused = false;
      this.queue.currentJobId = null;
      this.queue.nextDispatchAt = null;
      this.activeAccessToken = null;
      this.emit();
      return;
    }

    const enforcedDelayMs = Math.max(
      CLIENT_CADENCE_MS,
      this.queue.intervalMs || CLIENT_CADENCE_MS,
    );
    const scheduledAt = new Date(Date.now() + enforcedDelayMs).toISOString();

    nextJob.status = 'enviando';
    nextJob.scheduledAt = scheduledAt;
    this.queue.currentJobId = nextJob.id;
    this.queue.nextDispatchAt = scheduledAt;
    this.emit();

    this.timer = setTimeout(() => {
      void this.executeJob(nextJob.id, enforcedDelayMs);
    }, enforcedDelayMs);
  }

  private async evaluateAndDispatch(
    job: DispatchJob,
    delayAppliedMs: number,
  ): Promise<InternalAuditEvaluation> {
    const email = job.recipientEmail.trim().toLowerCase();
    const syntaxValid = EMAIL_REGEX.test(email);
    const payloadBytes = utf8ByteLength(
      `${job.resolvedSubject}\n${job.resolvedBody}`,
    );
    const unresolvedVars = /\{\{[^}]+\}\}/.test(
      `${job.resolvedSubject} ${job.resolvedBody}`,
    );

    if (!syntaxValid) {
      return {
        outcome: 'error',
        errorMessage:
          'Formato de correo electrónico inválido detectado por auditoría interna.',
        checks: {
          emailSyntaxValid: false,
          domainReachable: false,
          templateVariablesResolved: !unresolvedVars,
          cadenceIntervalMs: delayAppliedMs,
          smtpCode: '501 5.1.3 Dirección de destinatario inválida',
          payloadBytes,
        },
      };
    }

    if (!this.activeAccessToken) {
      return {
        outcome: 'error',
        errorMessage:
          'Cuenta de envío desconectada. Vuelve a conectar en el bloque Conexión.',
        shouldPauseAuth: true,
        checks: {
          emailSyntaxValid: true,
          domainReachable: false,
          templateVariablesResolved: !unresolvedVars,
          cadenceIntervalMs: delayAppliedMs,
          smtpCode: '401 AUTH_REQUIRED',
          payloadBytes,
        },
      };
    }

    let sendRes = await sendEmailViaBrowserGmail({
      accessToken: this.activeAccessToken,
      to: job.recipientEmail.trim(),
      subject: job.resolvedSubject,
      body: job.resolvedBody,
      fromEmail: this.activeSenderEmail,
      attachments: job.attachments,
    });

    // Bounded single automatic retry on transient rate-limit (429) or network hiccup (503)
    if (
      !sendRes.ok &&
      (sendRes.httpStatus === 429 || sendRes.httpStatus === 503) &&
      this.queue.isRunning &&
      !this.queue.isPaused &&
      this.activeAccessToken
    ) {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      if (this.queue.isRunning && !this.queue.isPaused && this.activeAccessToken) {
        sendRes = await sendEmailViaBrowserGmail({
          accessToken: this.activeAccessToken,
          to: job.recipientEmail.trim(),
          subject: job.resolvedSubject,
          body: job.resolvedBody,
          fromEmail: this.activeSenderEmail,
          attachments: job.attachments,
        });
      }
    }

    if (sendRes.ok) {
      return {
        outcome: 'entregado',
        errorMessage: null,
        checks: {
          emailSyntaxValid: true,
          domainReachable: true,
          templateVariablesResolved: !unresolvedVars,
          cadenceIntervalMs: delayAppliedMs,
          smtpCode: `200 OK · ID ${sendRes.messageId ?? 'enviado'}`,
          payloadBytes,
        },
      };
    }

    return {
      outcome: 'error',
      errorMessage: sendRes.errorMessage || 'No se pudo enviar el correo.',
      shouldPauseAuth: sendRes.httpStatus === 401,
      checks: {
        emailSyntaxValid: true,
        domainReachable: sendRes.httpStatus !== 503,
        templateVariablesResolved: !unresolvedVars,
        cadenceIntervalMs: delayAppliedMs,
        smtpCode: `HTTP ${sendRes.httpStatus} · ${sendRes.errorCode || 'ERROR'}`,
        payloadBytes,
      },
    };
  }

  private async executeJob(
    jobId: string,
    enforcedDelayMs: number,
  ): Promise<void> {
    const job = this.queue.jobs.find((j) => j.id === jobId);
    if (!job || this.queue.isPaused || !this.queue.isRunning) {
      return;
    }

    const actualIntervalMs =
      this.lastDispatchTimestamp > 0
        ? Date.now() - this.lastDispatchTimestamp
        : enforcedDelayMs;
    this.lastDispatchTimestamp = Date.now();

    const evaluation = await this.evaluateAndDispatch(
      job,
      Math.max(enforcedDelayMs, actualIntervalMs),
    );
    const now = new Date().toISOString();

    job.dispatchedAt = now;
    job.status = evaluation.outcome;
    job.errorMessage = evaluation.errorMessage;
    if (evaluation.outcome === 'entregado') {
      job.deliveredAt = now;
    }

    const auditStatus =
      evaluation.outcome === 'entregado'
        ? 'exito'
        : evaluation.outcome === 'en_transito'
          ? 'en_transito'
          : 'error';

    const auditRecord = this.addAuditLog({
      campaignId: job.campaignId,
      jobId: job.id,
      recipientId: job.recipientId,
      recipientName: job.recipientName,
      recipientEmail: job.recipientEmail,
      folderName: job.folderName,
      templateId: job.templateId,
      templateName: job.templateName,
      status: auditStatus,
      attempt: job.attempt,
      timestamp: now,
      delayAppliedMs: enforcedDelayMs,
      errorMessage: evaluation.errorMessage,
      checks: evaluation.checks,
    });

    job.auditId = auditRecord.id;
    this.queue.currentJobId = null;
    this.queue.nextDispatchAt = null;

    if (evaluation.shouldPauseAuth) {
      this.activeAccessToken = null;
      this.queue.isPaused = true;
      this.emit();
      return;
    }

    this.emit();
    this.scheduleNext();
  }
}

export const clientDispatchEngine = new ClientDispatchEngine();
