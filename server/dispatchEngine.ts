import { EventEmitter } from 'node:events';
import type {
  AuditChecks,
  ClientUser,
  DispatchJob,
  EmailTemplate,
} from '../src/types.ts';
import { db, MANDATORY_DELAY_MS } from './database.ts';
import { sendEmailViaGmailApi } from './gmailSender.ts';
import {
  resolveTemplateText,
  validateCampaignRecipients,
} from '../src/utils/templateVariables.ts';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function resolveTemplateString(text: string, user: ClientUser): string {
  return resolveTemplateText(text, user, false);
}

interface InternalAuditEvaluation {
  outcome: 'entregado' | 'en_transito' | 'error';
  errorMessage: string | null;
  checks: AuditChecks;
  shouldPauseAuth?: boolean;
}

class DispatchEngine extends EventEmitter {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastDispatchTimestamp = 0;
  // Kept strictly in server memory for active dispatch batch only (never written to disk)
  private activeAccessToken: string | null = null;
  private activeSenderEmail: string | null = null;

  public emitState(): void {
    this.emit('state', db.getState());
  }

  public setSessionAuth(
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
    const state = db.getState();
    if (state.queue.isRunning && !state.queue.isPaused) {
      this.pause();
    }
  }

  private getFolderDescendantIds(
    rootIds: string[],
    foldersList?: Array<{ id: string; parentId: string | null }>,
  ): Set<string> {
    const folders = foldersList ?? db.getState().folders;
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

  public startCampaign(params: {
    userIds: string[];
    folderIds: string[];
    templateId: string;
    includeSubfolders?: boolean;
    accessToken?: string | null;
    senderEmail?: string | null;
    users?: ClientUser[];
    folders?: Array<{ id: string; name: string; parentId: string | null }>;
    template?: EmailTemplate | null;
  }): { campaignId: string; totalQueued: number } {
    this.setSessionAuth(params.accessToken, params.senderEmail);
    if (!this.activeAccessToken) {
      throw new Error(
        'Conecta tu cuenta de Google en el bloque Conexión antes de enviar correos.',
      );
    }

    const state = db.getState();
    const usersPool = Array.isArray(params.users) ? params.users : state.users;
    const foldersPool = Array.isArray(params.folders)
      ? params.folders
      : state.folders;
    const template =
      params.template ??
      state.templates.find((t) => t.id === params.templateId);
    if (!template) {
      throw new Error('La plantilla seleccionada no existe.');
    }

    const folderIdSet = params.includeSubfolders
      ? this.getFolderDescendantIds(params.folderIds, foldersPool)
      : new Set(params.folderIds);

    const selectedUsersMap = new Map<string, ClientUser>();
    for (const user of usersPool) {
      const inSelectedUsers = params.userIds.includes(user.id);
      const inSelectedFolder = user.folderIds.some((fid) =>
        folderIdSet.has(fid),
      );
      if (inSelectedUsers || inSelectedFolder) {
        selectedUsersMap.set(user.id, user);
      }
    }

    const recipients = Array.from(selectedUsersMap.values());
    if (recipients.length === 0) {
      throw new Error(
        'Selecciona al menos un destinatario o carpeta con contactos.',
      );
    }

    const validation = validateCampaignRecipients(
      recipients,
      template,
      foldersPool,
      usersPool,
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

    const newJobs: DispatchJob[] = recipients.map((user, idx) =>
      this.createJobFromUser(
        user,
        template,
        campaignId,
        idx + 1,
        1,
        foldersPool,
      ),
    );

    this.clearTimer();

    state.queue = {
      isRunning: true,
      isPaused: false,
      activeCampaignId: campaignId,
      activeTemplateId: template.id,
      activeTemplateName: template.name,
      currentJobId: null,
      intervalMs: MANDATORY_DELAY_MS,
      nextDispatchAt: null,
      startedAt: now,
      jobs: newJobs,
    };

    this.lastDispatchTimestamp = 0;
    db.save();
    this.emitState();
    this.scheduleNext(true);

    return { campaignId, totalQueued: newJobs.length };
  }

  private createJobFromUser(
    user: ClientUser,
    template: EmailTemplate,
    campaignId: string,
    index: number,
    attempt: number,
    foldersList?: Array<{ id: string; name: string }>,
  ): DispatchJob {
    const folders = foldersList ?? db.getState().folders;
    const assignedNames = user.folderIds
      .map((fid) => folders.find((f) => f.id === fid)?.name)
      .filter((n): n is string => Boolean(n));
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
      resolvedSubject: resolveTemplateString(template.subject, user),
      resolvedBody: resolveTemplateString(template.body, user),
      status: 'pendiente',
      attempt,
      scheduledAt: null,
      dispatchedAt: null,
      deliveredAt: null,
      errorMessage: null,
      auditId: null,
    };
  }

  public retryJobs(
    jobIds?: string[],
    accessToken?: string | null,
    senderEmail?: string | null,
    latestData?: {
      users?: ClientUser[];
      folders?: Array<{ id: string; name: string }>;
      templates?: EmailTemplate[];
    },
  ): { retriedCount: number } {
    this.setSessionAuth(accessToken, senderEmail);
    if (!this.activeAccessToken) {
      throw new Error(
        'Conecta tu cuenta de Google en el bloque Conexión antes de reenviar.',
      );
    }

    const state = db.getState();
    const usersPool = latestData?.users ?? state.users;
    const foldersPool = latestData?.folders ?? state.folders;
    const templatesPool = latestData?.templates ?? state.templates;

    const targetJobs = state.queue.jobs.filter((job) => {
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
          job.resolvedSubject = resolveTemplateString(
            latestTemplate.subject,
            latestUser,
          );
          job.resolvedBody = resolveTemplateString(
            latestTemplate.body,
            latestUser,
          );
        }
      }

      job.status = 'pendiente';
      job.attempt += 1;
      job.errorMessage = null;
      job.scheduledAt = null;
    }

    state.queue.isRunning = true;
    state.queue.isPaused = false;
    db.save();
    this.emitState();

    if (!this.timer) {
      this.scheduleNext(false);
    }

    return { retriedCount: targetJobs.length };
  }

  public confirmInTransitJob(
    jobId: string,
    outcome: 'entregado' | 'error' = 'entregado',
  ): DispatchJob | null {
    const state = db.getState();
    const job = state.queue.jobs.find((j) => j.id === jobId);
    if (!job || job.status !== 'en_transito') {
      return null;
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

    const auditEntry = db.addAuditLog({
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
      delayAppliedMs: MANDATORY_DELAY_MS,
      errorMessage: job.errorMessage,
      checks: {
        emailSyntaxValid: true,
        domainReachable: outcome === 'entregado',
        templateVariablesResolved: true,
        cadenceIntervalMs: MANDATORY_DELAY_MS,
        smtpCode:
          outcome === 'entregado'
            ? '250 2.0.0 OK — Entrega confirmada'
            : '421 4.4.2 Confirmación de entrega agotada',
        payloadBytes: Buffer.byteLength(
          `${job.resolvedSubject}\n${job.resolvedBody}`,
          'utf-8',
        ),
      },
    });
    job.auditId = auditEntry.id;
    db.save();
    this.emitState();
    return job;
  }

  public pause(): void {
    const state = db.getState();
    if (!state.queue.isRunning) return;
    state.queue.isPaused = true;
    state.queue.nextDispatchAt = null;
    this.clearTimer();
    db.save();
    this.emitState();
  }

  public resume(accessToken?: string | null, senderEmail?: string | null): void {
    this.setSessionAuth(accessToken, senderEmail);
    if (!this.activeAccessToken) {
      throw new Error(
        'Conecta tu cuenta de Google en el bloque Conexión para reanudar.',
      );
    }
    const state = db.getState();
    const hasPending = state.queue.jobs.some((j) => j.status === 'pendiente');
    if (!hasPending) {
      state.queue.isRunning = false;
      state.queue.isPaused = false;
      db.save();
      this.emitState();
      return;
    }
    state.queue.isRunning = true;
    state.queue.isPaused = false;
    db.save();
    this.emitState();
    this.scheduleNext(false);
  }

  public cancelPending(): void {
    const state = db.getState();
    this.clearTimer();
    this.activeAccessToken = null;
    state.queue.isRunning = false;
    state.queue.isPaused = false;
    state.queue.currentJobId = null;
    state.queue.nextDispatchAt = null;
    state.queue.jobs = state.queue.jobs.filter((j) => j.status !== 'pendiente');
    db.save();
    this.emitState();
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private scheduleNext(isFirstInBatch: boolean): void {
    this.clearTimer();
    const state = db.getState();
    if (!state.queue.isRunning || state.queue.isPaused) {
      return;
    }

    const nextJob = state.queue.jobs.find((j) => j.status === 'pendiente');
    if (!nextJob) {
      state.queue.isRunning = false;
      state.queue.isPaused = false;
      state.queue.currentJobId = null;
      state.queue.nextDispatchAt = null;
      this.activeAccessToken = null;
      db.save();
      this.emitState();
      return;
    }

    // Strictly enforce mandatory 5000ms cadence between every email
    const nowMs = Date.now();
    const enforcedDelayMs = MANDATORY_DELAY_MS;
    const scheduledAt = new Date(nowMs + enforcedDelayMs).toISOString();

    nextJob.status = 'enviando';
    nextJob.scheduledAt = scheduledAt;
    state.queue.currentJobId = nextJob.id;
    state.queue.nextDispatchAt = scheduledAt;
    db.save();
    this.emitState();

    void isFirstInBatch;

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
    const payloadBytes = Buffer.byteLength(
      `${job.resolvedSubject}\n${job.resolvedBody}`,
      'utf-8',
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

    const sendRes = await sendEmailViaGmailApi({
      accessToken: this.activeAccessToken,
      to: job.recipientEmail.trim(),
      subject: job.resolvedSubject,
      body: job.resolvedBody,
      fromEmail: this.activeSenderEmail,
    });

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
    const state = db.getState();
    const job = state.queue.jobs.find((j) => j.id === jobId);
    if (!job || state.queue.isPaused || !state.queue.isRunning) {
      return;
    }

    const actualIntervalMs =
      this.lastDispatchTimestamp > 0
        ? Date.now() - this.lastDispatchTimestamp
        : enforcedDelayMs;
    this.lastDispatchTimestamp = Date.now();

    const evaluation = await this.evaluateAndDispatch(
      job,
      Math.max(MANDATORY_DELAY_MS, actualIntervalMs),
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

    // Record mandatory internal audit entry in database for EVERY processed email
    const auditRecord = db.addAuditLog({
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
    state.queue.currentJobId = null;
    state.queue.nextDispatchAt = null;

    if (evaluation.shouldPauseAuth) {
      this.activeAccessToken = null;
      state.queue.isPaused = true;
      db.save();
      this.emitState();
      return;
    }

    db.save();
    this.emitState();

    // Schedule next email in queue with the mandatory 5-second delay
    this.scheduleNext(false);
  }
}

export const dispatchEngine = new DispatchEngine();
