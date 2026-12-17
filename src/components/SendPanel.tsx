import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  Eye,
  History,
  Paperclip,
  RotateCcw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  I8AuditShield,
  I8ChevronDown,
  I8ChevronRight,
  I8Clock,
  I8Close,
  I8Download,
  I8Edit,
  I8ErrorCircle,
  I8FileCheck,
  I8Folder,
  I8GmailConnect,
  I8PanelClose,
  I8PanelOpen,
  I8Pause,
  I8Play,
  I8Refresh,
  I8Search,
  I8SendPlane,
  I8Stop,
  I8SuccessCircle,
  I8UserCheck,
  I8WarningTriangle,
} from './Icons8';
import { RecipientPreviewModal } from './RecipientPreviewModal';
import { TestEmailModal } from './TestEmailModal';
import type {
  AuditLogEntry,
  CampaignRecord,
  ClientUser,
  DispatchJob,
  EmailAttachment,
  EmailSignature,
  EmailTemplate,
  Folder,
  GmailAccountInfo,
  QueueState,
} from '../types';
import { api } from '../utils/api';
import {
  filesToEmailAttachments,
  formatBytes,
  getTotalAttachmentBytes,
  MAX_ATTACHMENTS_COUNT,
  MAX_TOTAL_ATTACHMENTS_BYTES,
} from '../utils/attachments';
import { exportAuditLogsToExcel } from '../utils/excel';
import {
  appendSignatureToEmailBody,
  getActiveSignature,
} from '../utils/signatureHtml';
import {
  validateCampaignRecipients,
  type CampaignValidationResult,
} from '../utils/templateVariables';

const CADENCE_OPTIONS = [
  { label: 'Rápido · 1.5 s', ms: 1500, desc: 'Lotes pequeños' },
  { label: 'Equilibrado · 3 s', ms: 3000, desc: 'Recomendado' },
  { label: 'Seguro · 5 s', ms: 5000, desc: 'Lotes grandes' },
] as const;

type MonitorTab = 'timeline' | 'errors' | 'in_transit' | 'campaigns' | 'audit';

type PendingConfirmation =
  | {
      kind: 'campaign';
      recipientCount: number;
      skippedExcludedCount: number;
      previewRecipients: Array<{ name: string; email: string }>;
      templateName: string;
      templateId: string;
      signatureName: string | null;
      attachmentNames: string[];
      estimatedSeconds: number;
    }
  | {
      kind: 'retry';
      jobIds: string[];
      recipientCount: number;
      previewRecipients: Array<{ name: string; email: string }>;
      estimatedSeconds: number;
    };

interface SendPanelProps {
  users: ClientUser[];
  folders: Folder[];
  templates: EmailTemplate[];
  signatures: EmailSignature[];
  campaigns: CampaignRecord[];
  queue: QueueState;
  auditLogs: AuditLogEntry[];
  preselectedFolderId: string | null;
  onClearPreselectedFolder: () => void;
  preselectedUserIds?: string[] | null;
  onClearPreselectedUsers?: () => void;
  preselectedTemplateId?: string | null;
  onClearPreselectedTemplate?: () => void;
  preselectedCampaign?: CampaignRecord | null;
  onClearPreselectedCampaign?: () => void;
  onGoToTemplates: () => void;
  onGoToSignatures: () => void;
  onGoToConnection: () => void;
  onFixMissingFields: (missingMap: Record<string, string[]>) => void;
  gmailAccount: GmailAccountInfo | null;
  gmailToken: string | null;
  onConnectGmail: () => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

function formatClock(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString('es-ES')} ${d.toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })}`;
}

function stripHtmlTags(raw: string): string {
  return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

export function SendPanel({
  users,
  folders,
  templates,
  signatures,
  campaigns,
  queue,
  auditLogs,
  preselectedFolderId,
  onClearPreselectedFolder,
  preselectedUserIds,
  onClearPreselectedUsers,
  preselectedTemplateId,
  onClearPreselectedTemplate,
  preselectedCampaign,
  onClearPreselectedCampaign,
  onGoToTemplates,
  onGoToSignatures,
  onGoToConnection,
  onFixMissingFields,
  gmailAccount,
  gmailToken,
  onConnectGmail,
  onNotify,
}: SendPanelProps) {
  const [selectedFolderIds, setSelectedFolderIds] = useState<Set<string>>(
    new Set(),
  );
  const [selectedUserIds, setSelectedUserIds] = useState<Set<string>>(
    new Set(),
  );
  const [includeSubfolders, setIncludeSubfolders] = useState(true);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    templates[0]?.id ?? '',
  );
  const defaultSignatureId = useMemo(
    () => getActiveSignature(signatures)?.id ?? '__none__',
    [signatures],
  );
  const [selectedSignatureId, setSelectedSignatureId] =
    useState<string>(defaultSignatureId);
  const prevDefaultSignatureIdRef = useRef<string>(defaultSignatureId);
  const [attachments, setAttachments] = useState<EmailAttachment[]>([]);
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);
  const [cadenceMs, setCadenceMs] = useState<number>(1500);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [testModalOpen, setTestModalOpen] = useState(false);
  const [deletingCampaignId, setDeletingCampaignId] = useState<string | null>(
    null,
  );
  const [recipientSearch, setRecipientSearch] = useState('');
  const [activeTab, setActiveTab] = useState<MonitorTab>('timeline');
  const [auditSearch, setAuditSearch] = useState('');
  const [auditStatusFilter, setAuditStatusFilter] = useState<
    'all' | 'exito' | 'error' | 'en_transito'
  >('all');
  const [isLaunching, setIsLaunching] = useState(false);

  // Explicit user confirmation dialog before sending/retrying real Gmail messages
  const [pendingConfirmation, setPendingConfirmation] =
    useState<PendingConfirmation | null>(null);

  // Blocking missing-field error dialog when any recipient lacks required template fields
  const [validationErrorModal, setValidationErrorModal] =
    useState<CampaignValidationResult | null>(null);

  // Collapsible drawers & accordions so nothing wastes viewport space
  const [configOpen, setConfigOpen] = useState(true);
  const [foldersSectionOpen, setFoldersSectionOpen] = useState(true);
  const [usersSectionOpen, setUsersSectionOpen] = useState(false);
  const [templateSectionOpen, setTemplateSectionOpen] = useState(true);
  const [signatureSectionOpen, setSignatureSectionOpen] = useState(true);
  const [attachmentsSectionOpen, setAttachmentsSectionOpen] = useState(true);
  const [kpiOpen, setKpiOpen] = useState(true);

  const [fixingRecipientId, setFixingRecipientId] = useState<string | null>(
    null,
  );
  const [fixingEmailValue, setFixingEmailValue] = useState('');
  const [remainingMs, setRemainingMs] = useState<number>(0);

  const isGmailConnected = Boolean(gmailAccount && gmailToken);

  useEffect(() => {
    if (preselectedFolderId) {
      setSelectedFolderIds(new Set([preselectedFolderId]));
      setSelectedUserIds(new Set());
      setConfigOpen(true);
      setFoldersSectionOpen(true);
      onClearPreselectedFolder();
    }
  }, [preselectedFolderId, onClearPreselectedFolder]);

  useEffect(() => {
    if (preselectedUserIds && preselectedUserIds.length > 0) {
      setSelectedFolderIds(new Set());
      setSelectedUserIds(new Set(preselectedUserIds));
      setConfigOpen(true);
      setUsersSectionOpen(true);
      onClearPreselectedUsers?.();
    }
  }, [preselectedUserIds, onClearPreselectedUsers]);

  useEffect(() => {
    if (preselectedTemplateId) {
      if (templates.some((t) => t.id === preselectedTemplateId)) {
        setSelectedTemplateId(preselectedTemplateId);
        setConfigOpen(true);
        setTemplateSectionOpen(true);
      }
      onClearPreselectedTemplate?.();
    }
  }, [preselectedTemplateId, templates, onClearPreselectedTemplate]);

  useEffect(() => {
    if (!selectedTemplateId && templates.length > 0) {
      setSelectedTemplateId(templates[0].id);
    }
  }, [templates, selectedTemplateId]);

  useEffect(() => {
    if (prevDefaultSignatureIdRef.current !== defaultSignatureId) {
      prevDefaultSignatureIdRef.current = defaultSignatureId;
      setSelectedSignatureId(defaultSignatureId);
      return;
    }
    if (
      selectedSignatureId !== '__none__' &&
      !signatures.some((s) => s.id === selectedSignatureId)
    ) {
      setSelectedSignatureId(defaultSignatureId);
    }
  }, [defaultSignatureId, signatures, selectedSignatureId]);

  useEffect(() => {
    if (!queue.isRunning || queue.isPaused || !queue.nextDispatchAt) {
      setRemainingMs(0);
      return;
    }
    const targetMs = new Date(queue.nextDispatchAt).getTime();
    const updateTick = () => {
      const diff = Math.max(0, targetMs - Date.now());
      setRemainingMs(diff);
    };
    updateTick();
    const interval = setInterval(updateTick, 100);
    return () => clearInterval(interval);
  }, [queue.isRunning, queue.isPaused, queue.nextDispatchAt]);

  const resolvedFolderSet = useMemo(() => {
    const result = new Set<string>(selectedFolderIds);
    if (!includeSubfolders) return result;
    let changed = true;
    while (changed) {
      changed = false;
      for (const f of folders) {
        if (f.parentId && result.has(f.parentId) && !result.has(f.id)) {
          result.add(f.id);
          changed = true;
        }
      }
    }
    return result;
  }, [selectedFolderIds, folders, includeSubfolders]);

  const matchedRecipients = useMemo(() => {
    return users.filter(
      (u) =>
        selectedUserIds.has(u.id) ||
        u.folderIds.some((fid) => resolvedFolderSet.has(fid)),
    );
  }, [users, selectedUserIds, resolvedFolderSet]);

  const excludedRecipients = useMemo(
    () => matchedRecipients.filter((u) => Boolean(u.excluded)),
    [matchedRecipients],
  );

  const resolvedRecipients = useMemo(
    () => matchedRecipients.filter((u) => !u.excluded),
    [matchedRecipients],
  );

  const totalAttachmentBytes = useMemo(
    () => getTotalAttachmentBytes(attachments),
    [attachments],
  );

  const filteredContacts = useMemo(() => {
    const q = recipientSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.company.toLowerCase().includes(q),
    );
  }, [users, recipientSearch]);

  const selectedTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTemplateId) ?? null,
    [templates, selectedTemplateId],
  );

  const selectedSignature = useMemo(
    () =>
      selectedSignatureId === '__none__'
        ? null
        : signatures.find((s) => s.id === selectedSignatureId) ?? null,
    [signatures, selectedSignatureId],
  );

  const effectiveTemplate = useMemo(() => {
    if (!selectedTemplate) return null;
    return {
      subject: selectedTemplate.subject,
      body: appendSignatureToEmailBody(
        selectedTemplate.body,
        selectedSignature?.body ?? null,
      ),
    };
  }, [selectedTemplate, selectedSignature]);

  const liveValidation = useMemo<CampaignValidationResult | null>(() => {
    if (!effectiveTemplate || resolvedRecipients.length === 0) return null;
    return validateCampaignRecipients(
      resolvedRecipients,
      effectiveTemplate,
      folders,
      users,
    );
  }, [resolvedRecipients, effectiveTemplate, folders, users]);

  const deliveredJobs = useMemo(
    () => queue.jobs.filter((j) => j.status === 'entregado'),
    [queue.jobs],
  );
  const errorJobs = useMemo(
    () => queue.jobs.filter((j) => j.status === 'error'),
    [queue.jobs],
  );
  const notArrivedJobs = useMemo(
    () =>
      queue.jobs.filter(
        (j) =>
          j.status === 'en_transito' ||
          j.status === 'pendiente' ||
          j.status === 'enviando',
      ),
    [queue.jobs],
  );
  const inTransitOnlyCount = useMemo(
    () => queue.jobs.filter((j) => j.status === 'en_transito').length,
    [queue.jobs],
  );
  const currentJob = useMemo(
    () => queue.jobs.find((j) => j.id === queue.currentJobId) ?? null,
    [queue.jobs, queue.currentJobId],
  );

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (auditStatusFilter !== 'all' && log.status !== auditStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        log.id.toLowerCase().includes(q) ||
        log.campaignId.toLowerCase().includes(q) ||
        log.recipientName.toLowerCase().includes(q) ||
        log.recipientEmail.toLowerCase().includes(q) ||
        log.templateId.toLowerCase().includes(q) ||
        log.templateName.toLowerCase().includes(q) ||
        (log.errorMessage ?? '').toLowerCase().includes(q)
      );
    });
  }, [auditLogs, auditSearch, auditStatusFilter]);

  // Combine persisted Firestore campaigns with synthesized summaries from legacy audit logs
  const combinedCampaignHistory = useMemo<
    Array<CampaignRecord & { isLegacy?: boolean }>
  >(() => {
    const existingIds = new Set(campaigns.map((c) => c.id));
    const legacyGroups = new Map<string, AuditLogEntry[]>();

    for (const log of auditLogs) {
      if (!log.campaignId || existingIds.has(log.campaignId)) continue;
      const list = legacyGroups.get(log.campaignId) ?? [];
      list.push(log);
      legacyGroups.set(log.campaignId, list);
    }

    const synthesized: Array<CampaignRecord & { isLegacy?: boolean }> = [];
    for (const [campaignId, logs] of legacyGroups.entries()) {
      const sorted = [...logs].sort((a, b) =>
        a.timestamp.localeCompare(b.timestamp),
      );
      const first = sorted[0];
      const last = sorted[sorted.length - 1];
      const sentCount = logs.filter((l) => l.status === 'exito').length;
      const errorCount = logs.filter((l) => l.status === 'error').length;
      const inTransitCount = logs.filter(
        (l) => l.status === 'en_transito',
      ).length;
      const folderNames = Array.from(
        new Set(
          logs
            .map((l) => l.folderName)
            .filter((n) => Boolean(n) && n !== 'Sin carpeta'),
        ),
      );
      synthesized.push({
        id: campaignId,
        templateId: first.templateId,
        templateName: first.templateName,
        signatureId: null,
        signatureName: null,
        folderIds: [],
        folderNames,
        userIds: Array.from(new Set(logs.map((l) => l.recipientId))),
        includeSubfolders: true,
        attachmentNames: [],
        senderEmail: '',
        totalRecipients: logs.length,
        sentCount,
        errorCount,
        inTransitCount,
        skippedExcludedCount: 0,
        status: 'completada',
        startedAt: first.timestamp,
        completedAt: last.timestamp,
        createdAt: first.timestamp,
        updatedAt: last.timestamp,
        isLegacy: true,
      });
    }

    return [...campaigns, ...synthesized].sort((a, b) =>
      b.startedAt.localeCompare(a.startedAt),
    );
  }, [campaigns, auditLogs]);

  const toggleFolderSelection = (id: string) => {
    setSelectedFolderIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleUserSelection = (id: string) => {
    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const ensureGmailReady = (): boolean => {
    if (!gmailToken || !gmailAccount) {
      onNotify(
        'Conecta tu cuenta de Google Gmail en el bloque Conexión antes de enviar correos.',
        'error',
      );
      return false;
    }
    return true;
  };

  const handleAddAttachments = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const files = e.target.files;
    e.target.value = '';
    if (!files || files.length === 0) return;
    const { added, errors } = await filesToEmailAttachments(files, attachments);
    if (added.length > 0) {
      setAttachments((prev) => [...prev, ...added]);
      onNotify(
        `${added.length} ${added.length === 1 ? 'archivo adjuntado' : 'archivos adjuntados'}.`,
        'success',
      );
    }
    if (errors.length > 0) {
      onNotify(errors[0], 'error');
    }
  };

  const handleRepeatCampaign = (
    campaign: CampaignRecord & { isLegacy?: boolean },
  ) => {
    const validFolderIds = campaign.folderIds.filter((fid) =>
      folders.some((f) => f.id === fid),
    );
    const validUserIds = campaign.userIds.filter((uid) =>
      users.some((u) => u.id === uid),
    );
    setSelectedFolderIds(new Set(validFolderIds));
    setSelectedUserIds(new Set(validUserIds));
    setIncludeSubfolders(campaign.includeSubfolders);

    const warnings: string[] = [];
    if (templates.some((t) => t.id === campaign.templateId)) {
      setSelectedTemplateId(campaign.templateId);
    } else {
      warnings.push('la plantilla original ya no existe');
    }

    if (campaign.signatureId === null) {
      setSelectedSignatureId('__none__');
    } else if (signatures.some((s) => s.id === campaign.signatureId)) {
      setSelectedSignatureId(campaign.signatureId);
    } else {
      warnings.push('la firma original ya no existe');
    }

    if (campaign.attachmentNames.length > 0) {
      warnings.push('vuelve a adjuntar los archivos locales si los necesitas');
    }

    setConfigOpen(true);
    setFoldersSectionOpen(true);
    setTemplateSectionOpen(true);
    onNotify(
      warnings.length > 0
        ? `Configuración de ${campaign.id} cargada (nota: ${warnings.join(', ')}).`
        : `Configuración de ${campaign.id} cargada y lista para enviar.`,
      warnings.length > 0 ? 'info' : 'success',
    );
  };

  useEffect(() => {
    if (preselectedCampaign) {
      handleRepeatCampaign(preselectedCampaign);
      onClearPreselectedCampaign?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectedCampaign]);

  const handleDeleteCampaign = async (campaignId: string) => {
    setDeletingCampaignId(campaignId);
    try {
      await api.deleteCampaign(campaignId);
      onNotify(`Campaña ${campaignId} eliminada del historial.`, 'info');
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'No se pudo eliminar la campaña.',
        'error',
      );
    } finally {
      setDeletingCampaignId(null);
    }
  };

  const requestStartDispatch = () => {
    if (!selectedTemplate) {
      onNotify('Selecciona una plantilla guardada antes de iniciar.', 'error');
      return;
    }
    if (resolvedRecipients.length === 0) {
      onNotify(
        excludedRecipients.length > 0
          ? 'Todos los contactos seleccionados están marcados como "No enviar".'
          : 'Elige al menos un usuario o una carpeta con contactos.',
        'error',
      );
      return;
    }

    // Strict check BEFORE sending any email: if 1 or more recipients lack any field used in the template or signature, block ALL emails and show exact missing places
    const validation = validateCampaignRecipients(
      resolvedRecipients,
      effectiveTemplate ?? selectedTemplate,
      folders,
      users,
    );
    if (!validation.valid) {
      setValidationErrorModal(validation);
      onNotify(
        `Error de envío: ${validation.issues.length} contacto(s) tienen campos sin llenar. No se envió ningún correo.`,
        'error',
      );
      return;
    }

    if (!ensureGmailReady()) return;

    setPendingConfirmation({
      kind: 'campaign',
      recipientCount: resolvedRecipients.length,
      skippedExcludedCount: excludedRecipients.length,
      previewRecipients: resolvedRecipients.slice(0, 5).map((r) => ({
        name: r.fullName || 'Sin nombre',
        email: r.email || '(Sin correo)',
      })),
      templateName: selectedTemplate.name,
      templateId: selectedTemplate.id,
      signatureName: selectedSignature ? selectedSignature.name : null,
      attachmentNames: attachments.map((a) => a.name),
      estimatedSeconds: Math.ceil(
        resolvedRecipients.length * (cadenceMs / 1000),
      ),
    });
  };

  const requestRetryJobs = (jobsToRetry: DispatchJob[]) => {
    if (!ensureGmailReady()) return;
    if (jobsToRetry.length === 0) return;
    const retryIntervalSec = (queue.intervalMs || cadenceMs) / 1000;
    setPendingConfirmation({
      kind: 'retry',
      jobIds: jobsToRetry.map((j) => j.id),
      recipientCount: jobsToRetry.length,
      previewRecipients: jobsToRetry.slice(0, 5).map((j) => ({
        name: j.recipientName || 'Sin nombre',
        email: j.recipientEmail || '(Sin correo)',
      })),
      estimatedSeconds: Math.ceil(jobsToRetry.length * retryIntervalSec),
    });
  };

  const handleConfirmPendingAction = async () => {
    if (!pendingConfirmation || !gmailToken || !gmailAccount) return;
    setIsLaunching(true);
    try {
      if (pendingConfirmation.kind === 'campaign') {
        const res = await api.startDispatch(
          {
            userIds: Array.from(selectedUserIds),
            folderIds: Array.from(selectedFolderIds),
            templateId: selectedTemplateId,
            signatureId: selectedSignature ? selectedSignature.id : null,
            attachments,
            includeSubfolders,
            intervalMs: cadenceMs,
            senderEmail: gmailAccount.email,
          },
          gmailToken,
        );
        setActiveTab('timeline');
        const skippedMsg =
          res.skippedExcludedCount > 0
            ? ` (${res.skippedExcludedCount} excluidos omitidos)`
            : '';
        onNotify(
          `Cola iniciada (${res.campaignId}): ${res.totalQueued} correos saldrán desde ${gmailAccount.email} cada ${(cadenceMs / 1000).toFixed(1).replace(/\.0$/, '')} segundos${skippedMsg}.`,
          'success',
        );
      } else {
        const res = await api.retryJobs(
          pendingConfirmation.jobIds,
          gmailToken,
          gmailAccount.email,
        );
        setActiveTab('timeline');
        onNotify(
          `${res.retriedCount} correos reingresados a la cola secuencial.`,
          'success',
        );
      }
      setPendingConfirmation(null);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudo iniciar el envío.',
        'error',
      );
    } finally {
      setIsLaunching(false);
    }
  };

  const handleResumeQueue = async () => {
    if (!ensureGmailReady() || !gmailToken || !gmailAccount) return;
    try {
      await api.resumeDispatch(gmailToken, gmailAccount.email);
      onNotify('Cola de envío reanudada.', 'info');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudo reanudar la cola.',
        'error',
      );
    }
  };

  const handleSaveFixedEmailAndRetry = async (job: DispatchJob) => {
    if (!fixingEmailValue.trim()) return;
    if (!ensureGmailReady()) return;
    try {
      await api.updateUser(job.recipientId, { email: fixingEmailValue.trim() });
      const updatedJob: DispatchJob = {
        ...job,
        recipientEmail: fixingEmailValue.trim(),
      };
      setFixingRecipientId(null);
      setFixingEmailValue('');
      requestRetryJobs([updatedJob]);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Error al actualizar el correo.',
        'error',
      );
    }
  };

  const handleConfirmTransit = async (
    job: DispatchJob,
    outcome: 'entregado' | 'error',
  ) => {
    try {
      await api.confirmTransit(job.id, outcome);
      onNotify(
        outcome === 'entregado'
          ? `Entrega confirmada y auditada para ${job.recipientEmail}.`
          : `Marcado como error de entrega para ${job.recipientEmail}.`,
        outcome === 'entregado' ? 'success' : 'info',
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudo actualizar estado.',
        'error',
      );
    }
  };

  const activeQueueCadenceMs = queue.intervalMs || cadenceMs;
  const activeQueueCadenceSec = activeQueueCadenceMs / 1000;
  const cadenceLabel = `${(cadenceMs / 1000).toFixed(1).replace(/\.0$/, '')} s`;
  const totalEstimatedSeconds = Number(
    (resolvedRecipients.length * (cadenceMs / 1000)).toFixed(1),
  );
  const countdownProgress =
    queue.isRunning && !queue.isPaused && queue.nextDispatchAt
      ? Math.min(
          100,
          Math.max(
            0,
            ((activeQueueCadenceMs - remainingMs) / activeQueueCadenceMs) * 100,
          ),
        )
      : 0;
  const processedJobsCount = deliveredJobs.length + errorJobs.length + inTransitOnlyCount;
  const overallProgressPercent =
    queue.jobs.length > 0
      ? Math.round((processedJobsCount / queue.jobs.length) * 100)
      : 0;
  const isQueueCompleted =
    !queue.isRunning && !queue.isPaused && queue.jobs.length > 0 && notArrivedJobs.length === 0;

  return (
    <div className="flex flex-col h-full min-h-0 bg-white">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-6 py-3.5 bg-white border-b border-[#CBD5E1] shrink-0">
        <div className="flex flex-wrap items-center gap-3 min-w-0 pl-10 lg:pl-0">
          <button
            type="button"
            onClick={() => setConfigOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-[13px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] hover:border-[#0F172A] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {configOpen ? (
              <I8PanelClose className="h-4 w-4" />
            ) : (
              <I8PanelOpen className="h-4 w-4" />
            )}
            <span>Configurar ({resolvedRecipients.length})</span>
          </button>

          <div className="min-w-0">
            <h1 className="text-[18px] font-bold tracking-tight text-[#0F172A] leading-tight">
              Enviar
            </h1>
            <div className="text-[12px] text-[#64748B] flex flex-wrap items-center gap-1.5">
              <span>Intervalo {cadenceLabel} / correo</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums text-[#0F172A] font-medium">
                {auditLogs.length} auditorías
              </span>
              <span aria-hidden="true">·</span>
              {isGmailConnected ? (
                <button
                  type="button"
                  onClick={onGoToConnection}
                  className="font-mono text-[#16A34A] font-medium hover:underline"
                >
                  {gmailAccount?.email}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onGoToConnection}
                  className="text-[#DC2626] font-medium hover:underline"
                >
                  Gmail sin conectar
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Queue Runtime Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {!isGmailConnected && (
            <button
              type="button"
              onClick={() => void onConnectGmail()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-semibold text-[#0F172A] bg-white border border-[#0F172A] rounded-lg hover:opacity-80 whitespace-nowrap shrink-0"
            >
              <I8GmailConnect className="h-4 w-4" />
              Conectar Gmail
            </button>
          )}

          {queue.isRunning && !queue.isPaused && (
            <button
              type="button"
              onClick={() => void api.pauseDispatch()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#0F172A] whitespace-nowrap shrink-0"
            >
              <I8Pause className="h-4 w-4" />
              Pausar
            </button>
          )}

          {queue.isPaused && (
            <button
              type="button"
              onClick={() => void handleResumeQueue()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-white bg-[#0F172A] border border-[#0F172A] rounded-lg hover:bg-[#1E293B] whitespace-nowrap shrink-0"
            >
              <I8Play className="h-4 w-4" />
              Reanudar
            </button>
          )}

          {(queue.isRunning || queue.isPaused) && (
            <button
              type="button"
              onClick={() => void api.cancelDispatch()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-[#DC2626] bg-white border border-[#FCA5A5] rounded-lg hover:border-[#DC2626] whitespace-nowrap shrink-0"
            >
              <I8Stop className="h-4 w-4" />
              Detener
            </button>
          )}

          {errorJobs.length > 0 && (
            <button
              type="button"
              onClick={() => requestRetryJobs(errorJobs)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-[#DC2626] bg-white border border-[#FCA5A5] rounded-lg hover:border-[#DC2626] whitespace-nowrap shrink-0"
            >
              <I8Refresh className="h-4 w-4" />
              Reenviar fallidos ({errorJobs.length})
            </button>
          )}
        </div>
      </header>

      {/* Main Split Workspace with Collapsible Configurator Panel */}
      <div className="flex-1 flex min-h-0 overflow-hidden bg-white">
        {configOpen && (
          <aside className="w-[340px] max-w-[90vw] shrink-0 border-r border-[#CBD5E1] bg-white flex flex-col min-h-0">
            <div className="px-4 py-2.5 border-b border-[#CBD5E1] bg-white flex items-center justify-between text-[12px] font-semibold text-[#475569] shrink-0">
              <span>Configuración del lote</span>
              <button
                type="button"
                onClick={() => setConfigOpen(false)}
                className="p-1 rounded bg-white border border-transparent hover:border-[#CBD5E1]"
                aria-label="Contraer configuración"
              >
                <I8Close className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#CBD5E1] bg-white">
              {/* Accordion 1: Carpetas */}
              <div className="bg-white">
                <button
                  type="button"
                  onClick={() => setFoldersSectionOpen((v) => !v)}
                  className="w-full px-4 py-3 flex items-center justify-between text-left bg-white"
                >
                  <span className="flex items-center gap-2 text-[13px] font-semibold text-[#0F172A]">
                    {foldersSectionOpen ? (
                      <I8ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <I8ChevronRight className="h-3.5 w-3.5" />
                    )}
                    1. Carpetas
                  </span>
                  <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                    {selectedFolderIds.size} sel.
                  </span>
                </button>

                {foldersSectionOpen && (
                  <div className="px-4 pb-4 space-y-2 bg-white">
                    <label className="inline-flex items-center gap-1.5 text-[12px] text-[#475569] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeSubfolders}
                        onChange={(e) => setIncludeSubfolders(e.target.checked)}
                        className="h-3.5 w-3.5 accent-[#0F172A]"
                      />
                      Incluir subcarpetas
                    </label>

                    {folders.length === 0 ? (
                      <p className="text-[12px] text-[#64748B]">
                        No hay carpetas creadas.
                      </p>
                    ) : (
                      <div className="space-y-1">
                        {folders.map((folder) => {
                          const checked = selectedFolderIds.has(folder.id);
                          const count = users.filter((u) =>
                            u.folderIds.includes(folder.id),
                          ).length;
                          return (
                            <label
                              key={folder.id}
                              className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border cursor-pointer transition-colors bg-white ${
                                checked
                                  ? 'border-[#0F172A]'
                                  : 'border-[#E2E8F0] hover:border-[#94A3B8]'
                              }`}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    toggleFolderSelection(folder.id)
                                  }
                                  className="h-3.5 w-3.5 accent-[#0F172A] shrink-0"
                                />
                                <I8Folder className="h-4 w-4 shrink-0" />
                                <span className="text-[12px] font-medium text-[#0F172A] truncate">
                                  {folder.name}
                                </span>
                              </span>
                              <span className="font-mono text-[11px] tabular-nums text-[#64748B] shrink-0">
                                {count}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Accordion 2: Destinatarios individuales */}
              <div className="bg-white">
                <button
                  type="button"
                  onClick={() => setUsersSectionOpen((v) => !v)}
                  className="w-full px-4 py-3 flex items-center justify-between text-left bg-white"
                >
                  <span className="flex items-center gap-2 text-[13px] font-semibold text-[#0F172A]">
                    {usersSectionOpen ? (
                      <I8ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <I8ChevronRight className="h-3.5 w-3.5" />
                    )}
                    2. Individuales
                  </span>
                  <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                    {selectedUserIds.size} sel.
                  </span>
                </button>

                {usersSectionOpen && (
                  <div className="px-4 pb-4 space-y-2 bg-white">
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <I8Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={recipientSearch}
                          onChange={(e) => setRecipientSearch(e.target.value)}
                          placeholder="Filtrar contactos..."
                          className="w-full h-8 pl-8 pr-2.5 text-[12px] bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F172A]"
                        />
                      </div>
                      {selectedUserIds.size > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedUserIds(new Set())}
                          className="text-[11px] text-[#0F172A] font-medium hover:underline shrink-0"
                        >
                          Limpiar
                        </button>
                      )}
                    </div>

                    <div className="max-h-44 overflow-y-auto border border-[#CBD5E1] rounded-lg divide-y divide-[#E2E8F0] bg-white">
                      {filteredContacts.map((user) => {
                        const viaFolder = user.folderIds.some((fid) =>
                          resolvedFolderSet.has(fid),
                        );
                        const isExcluded = Boolean(user.excluded);
                        const checked =
                          !isExcluded &&
                          (selectedUserIds.has(user.id) || viaFolder);
                        return (
                          <label
                            key={user.id}
                            className={`flex items-center justify-between gap-2 px-2.5 py-1.5 text-[12px] ${
                              isExcluded
                                ? 'bg-[#FFFBEB] cursor-not-allowed opacity-75'
                                : 'bg-white cursor-pointer'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={viaFolder || isExcluded}
                                onChange={() => toggleUserSelection(user.id)}
                                className="h-3.5 w-3.5 accent-[#0F172A] shrink-0"
                              />
                              <span className="min-w-0">
                                <span
                                  className={`block font-medium truncate ${
                                    isExcluded
                                      ? 'line-through text-[#92400E]'
                                      : 'text-[#0F172A]'
                                  }`}
                                >
                                  {user.fullName || 'Sin nombre'}
                                </span>
                                <span className="block font-mono text-[11px] text-[#64748B] truncate">
                                  {user.email || 'Sin correo'}
                                </span>
                              </span>
                            </span>
                            {isExcluded ? (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#B45309] shrink-0">
                                <Ban className="h-3 w-3" />
                                No enviar
                              </span>
                            ) : (
                              viaFolder && (
                                <span className="text-[10px] font-medium text-[#16A34A] shrink-0">
                                  Carpeta
                                </span>
                              )
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Accordion 3: Plantilla de correo */}
              <div className="bg-white">
                <button
                  type="button"
                  onClick={() => setTemplateSectionOpen((v) => !v)}
                  className="w-full px-4 py-3 flex items-center justify-between text-left bg-white"
                >
                  <span className="flex items-center gap-2 text-[13px] font-semibold text-[#0F172A]">
                    {templateSectionOpen ? (
                      <I8ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <I8ChevronRight className="h-3.5 w-3.5" />
                    )}
                    3. Plantilla
                  </span>
                  <span className="font-mono text-[11px] text-[#64748B] truncate max-w-[120px]">
                    {selectedTemplate?.id ?? 'Ninguna'}
                  </span>
                </button>

                {templateSectionOpen && (
                  <div className="px-4 pb-4 bg-white">
                    {templates.length === 0 ? (
                      <div className="p-3 rounded-lg border border-[#CBD5E1] bg-white text-[12px] text-[#475569]">
                        <p>No existen plantillas guardadas.</p>
                        <button
                          type="button"
                          onClick={onGoToTemplates}
                          className="mt-1.5 text-[#0F172A] font-semibold underline"
                        >
                          Ir a Plantillas
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <select
                          value={selectedTemplateId}
                          onChange={(e) => setSelectedTemplateId(e.target.value)}
                          className="w-full h-9 px-2.5 text-[12px] bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
                        >
                          {templates.map((tpl) => (
                            <option key={tpl.id} value={tpl.id}>
                              {tpl.id} · {tpl.name}
                            </option>
                          ))}
                        </select>

                        {selectedTemplate && (
                          <div className="p-2.5 rounded-lg bg-white border border-[#E2E8F0] text-[11px] space-y-1">
                            <div className="font-semibold text-[#0F172A] truncate">
                              {selectedTemplate.subject}
                            </div>
                            <p className="text-[#64748B] line-clamp-2">
                              {stripHtmlTags(selectedTemplate.body)}
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Accordion 4: Firma de correo */}
              <div className="bg-white">
                <button
                  type="button"
                  onClick={() => setSignatureSectionOpen((v) => !v)}
                  className="w-full px-4 py-3 flex items-center justify-between text-left bg-white"
                >
                  <span className="flex items-center gap-2 text-[13px] font-semibold text-[#0F172A]">
                    {signatureSectionOpen ? (
                      <I8ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <I8ChevronRight className="h-3.5 w-3.5" />
                    )}
                    4. Firma
                  </span>
                  <span
                    className={`text-[11px] truncate max-w-[130px] ${
                      selectedSignature
                        ? 'text-[#16A34A] font-medium'
                        : 'text-[#64748B]'
                    }`}
                  >
                    {selectedSignature ? selectedSignature.name : 'Sin firma'}
                  </span>
                </button>

                {signatureSectionOpen && (
                  <div className="px-4 pb-4 space-y-2 bg-white">
                    <select
                      aria-label="Seleccionar firma para este envío"
                      value={selectedSignatureId}
                      onChange={(e) => setSelectedSignatureId(e.target.value)}
                      className="w-full h-9 px-2.5 text-[12px] bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
                    >
                      <option value="__none__">
                        Sin firma (no poner firma)
                      </option>
                      {signatures.map((sig) => (
                        <option key={sig.id} value={sig.id}>
                          {sig.name}
                          {sig.isDefault ? ' (Activa)' : ''}
                        </option>
                      ))}
                    </select>

                    {selectedSignature ? (
                      <div className="p-2.5 rounded-lg bg-white border border-[#E2E8F0] text-[11px] space-y-1">
                        <div className="font-semibold text-[#0F172A] truncate">
                          {selectedSignature.name}
                        </div>
                        <p className="text-[#64748B] line-clamp-2">
                          {stripHtmlTags(selectedSignature.body) ||
                            'Firma visual con imágenes u objetos'}
                        </p>
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#64748B]">
                        Los correos saldrán sin firma al final del mensaje.
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={onGoToSignatures}
                      className="text-[11px] font-semibold text-[#1D4ED8] hover:underline"
                    >
                      {signatures.length === 0
                        ? 'Crear primera firma'
                        : 'Gestionar firmas'}
                    </button>
                  </div>
                )}
              </div>

              {/* Accordion 5: Adjuntos */}
              <div className="bg-white">
                <button
                  type="button"
                  onClick={() => setAttachmentsSectionOpen((v) => !v)}
                  className="w-full px-4 py-3 flex items-center justify-between text-left bg-white"
                >
                  <span className="flex items-center gap-2 text-[13px] font-semibold text-[#0F172A]">
                    {attachmentsSectionOpen ? (
                      <I8ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <I8ChevronRight className="h-3.5 w-3.5" />
                    )}
                    5. Adjuntos
                  </span>
                  <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                    {attachments.length}/{MAX_ATTACHMENTS_COUNT}
                  </span>
                </button>

                {attachmentsSectionOpen && (
                  <div className="px-4 pb-4 space-y-2.5 bg-white">
                    <input
                      ref={attachmentInputRef}
                      type="file"
                      multiple
                      onChange={(e) => void handleAddAttachments(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={attachments.length >= MAX_ATTACHMENTS_COUNT}
                      onClick={() => attachmentInputRef.current?.click()}
                      className="w-full h-9 inline-flex items-center justify-center gap-1.5 px-3 text-[12px] font-medium text-[#0F172A] bg-white border border-dashed border-[#94A3B8] hover:border-[#0F172A] rounded-lg transition-colors disabled:opacity-45"
                    >
                      <Paperclip className="h-3.5 w-3.5" />
                      <span>Adjuntar PDF, Word, Excel o imagen</span>
                    </button>

                    {attachments.length > 0 ? (
                      <div className="space-y-1.5">
                        {attachments.map((att) => (
                          <div
                            key={att.id}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[11px]"
                          >
                            <span className="min-w-0 truncate text-[#0F172A] font-medium">
                              {att.name}{' '}
                              <span className="text-[#64748B] font-normal">
                                ({formatBytes(att.sizeBytes)})
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setAttachments((prev) =>
                                  prev.filter((item) => item.id !== att.id),
                                )
                              }
                              className="p-0.5 text-[#64748B] hover:text-[#DC2626] shrink-0"
                              aria-label={`Quitar ${att.name}`}
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                        <div className="flex items-center justify-between text-[11px] text-[#64748B] font-mono tabular-nums pt-0.5">
                          <span>
                            Total: {formatBytes(totalAttachmentBytes)} /{' '}
                            {formatBytes(MAX_TOTAL_ATTACHMENTS_BYTES)}
                          </span>
                          <button
                            type="button"
                            onClick={() => setAttachments([])}
                            className="font-sans text-[#DC2626] hover:underline"
                          >
                            Quitar todos
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#64748B]">
                        Opcional · hasta {MAX_ATTACHMENTS_COUNT} archivos (máx.{' '}
                        {formatBytes(MAX_TOTAL_ATTACHMENTS_BYTES)} en total).
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Pinned Launch Footer inside Configurator */}
            <div className="p-4 border-t border-[#CBD5E1] bg-white space-y-2.5 shrink-0">
              {excludedRecipients.length > 0 && (
                <div className="p-2.5 rounded-lg border border-[#FCD34D] bg-[#FFFBEB] text-[11px] text-[#92400E] flex items-start gap-2">
                  <Ban className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>
                    <strong className="font-semibold tabular-nums">
                      {excludedRecipients.length}
                    </strong>{' '}
                    {excludedRecipients.length === 1
                      ? 'contacto marcado como "No enviar" será omitido.'
                      : 'contactos marcados como "No enviar" serán omitidos.'}
                  </span>
                </div>
              )}

              {liveValidation && !liveValidation.valid && (
                <div className="p-2.5 rounded-lg border border-[#DC2626] bg-white text-[11px] text-[#DC2626] space-y-1">
                  <div className="font-semibold flex items-center justify-between gap-2">
                    <span>
                      Bloqueado: {liveValidation.issues.length} contacto(s) con{' '}
                      {liveValidation.totalMissingCells} celda(s) vacías
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setValidationErrorModal(liveValidation)}
                    className="font-semibold underline text-[#DC2626] hover:opacity-80"
                  >
                    Ver exactamente dónde falta llenar
                  </button>
                </div>
              )}

              {!isGmailConnected && (
                <div className="p-2.5 rounded-lg border border-[#CBD5E1] bg-white text-[11px] text-[#475569] flex items-center justify-between gap-2">
                  <span>Conecta Google Gmail para enviar</span>
                  <button
                    type="button"
                    onClick={onGoToConnection}
                    className="font-semibold text-[#0F172A] underline shrink-0"
                  >
                    Conexión
                  </button>
                </div>
              )}

              {/* Safe Send Speed Selector */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-[#475569]">
                  <span>Velocidad de despacho</span>
                  <span className="font-mono text-[#0F172A] font-medium tabular-nums">
                    {totalEstimatedSeconds >= 60
                      ? `${Math.floor(totalEstimatedSeconds / 60)}m ${Math.round(totalEstimatedSeconds % 60)}s`
                      : `${totalEstimatedSeconds} s`}{' '}
                    est.
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1 p-0.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
                  {CADENCE_OPTIONS.map((opt) => (
                    <button
                      key={opt.ms}
                      type="button"
                      disabled={queue.isRunning}
                      onClick={() => setCadenceMs(opt.ms)}
                      title={`${opt.label} (${opt.desc})`}
                      className={`py-1 px-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                        cadenceMs === opt.ms
                          ? 'bg-white text-[#0F172A] font-semibold border border-[#CBD5E1] shadow-xs'
                          : 'text-[#64748B] hover:text-[#0F172A] border border-transparent'
                      }`}
                    >
                      {opt.ms / 1000}s
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between text-[12px]">
                <span className="text-[#475569]">
                  Destinatarios activos ({resolvedRecipients.length})
                </span>
                <span className="text-[11px] text-[#64748B]">
                  {cadenceMs === 1500
                    ? 'Rápido'
                    : cadenceMs === 3000
                      ? 'Recomendado'
                      : 'Anti-spam'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!selectedTemplate || resolvedRecipients.length === 0}
                  onClick={() => setPreviewModalOpen(true)}
                  className="h-9 inline-flex items-center justify-center gap-1.5 px-2.5 text-[12px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#0F172A] disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Eye className="h-3.5 w-3.5 shrink-0" />
                  <span>Vista previa</span>
                </button>
                <button
                  type="button"
                  disabled={!selectedTemplate}
                  onClick={() => setTestModalOpen(true)}
                  className="h-9 inline-flex items-center justify-center gap-1.5 px-2.5 text-[12px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#0F172A] disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5 shrink-0" />
                  <span>Enviar prueba</span>
                </button>
              </div>

              <button
                type="button"
                disabled={
                  isLaunching ||
                  queue.isRunning ||
                  resolvedRecipients.length === 0 ||
                  !selectedTemplateId
                }
                onClick={requestStartDispatch}
                className="w-full h-10 inline-flex items-center justify-center gap-2 px-4 text-[13px] font-semibold text-white bg-[#0F172A] border border-[#0F172A] rounded-lg hover:bg-[#1E293B] disabled:opacity-40 transition-colors cursor-pointer"
              >
                <I8SendPlane className="h-4 w-4" />
                {queue.isRunning
                  ? `Enviando (${overallProgressPercent}%)...`
                  : isLaunching
                    ? 'Programando...'
                    : 'Iniciar envío secuencial'}
              </button>
            </div>
          </aside>
        )}

        {/* RIGHT COLUMN: Collapsible Summary + Live Timeline / Errors / Pending / Internal Audit */}
        <section className="flex-1 flex flex-col min-w-0 min-h-0 bg-white overflow-hidden">
          <div className="px-6 py-3.5 bg-white border-b border-[#CBD5E1] shrink-0 space-y-3">
            {/* Collapsible KPI Summary */}
            <div>
              <button
                type="button"
                onClick={() => setKpiOpen((v) => !v)}
                className="flex items-center gap-1.5 text-[12px] font-semibold text-[#475569] hover:text-[#0F172A]"
              >
                {kpiOpen ? (
                  <I8ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <I8ChevronRight className="h-3.5 w-3.5" />
                )}
                <span>Resumen del lote</span>
                {!kpiOpen && (
                  <span className="font-mono text-[11px] text-[#64748B] tabular-nums ml-1">
                    · {deliveredJobs.length} OK · {errorJobs.length} err ·{' '}
                    {notArrivedJobs.length} pendientes
                  </span>
                )}
              </button>

              {kpiOpen && (
                <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#CBD5E1] border border-[#CBD5E1] rounded-lg bg-white px-2 py-2">
                  <div className="px-3 py-1 bg-white">
                    <div className="text-[11px] text-[#64748B]">Entregados</div>
                    <div className="font-mono text-[20px] font-semibold text-[#16A34A] tabular-nums">
                      {deliveredJobs.length}
                    </div>
                  </div>
                  <div className="px-3 py-1 bg-white">
                    <div className="text-[11px] text-[#64748B]">
                      Errores de envío
                    </div>
                    <div className="font-mono text-[20px] font-semibold text-[#DC2626] tabular-nums">
                      {errorJobs.length}
                    </div>
                  </div>
                  <div className="px-3 py-1 bg-white">
                    <div className="text-[11px] text-[#64748B]">
                      Aún no llegan
                    </div>
                    <div className="font-mono text-[20px] font-semibold text-[#D97706] tabular-nums">
                      {notArrivedJobs.length}
                    </div>
                  </div>
                  <div className="px-3 py-1 bg-white">
                    <div className="text-[11px] text-[#64748B]">
                      Auditorías en BD
                    </div>
                    <div className="font-mono text-[20px] font-semibold text-[#0F172A] tabular-nums">
                      {auditLogs.length}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Live Overall Campaign Progress + Current Job Countdown */}
            {(queue.isRunning || queue.isPaused) && queue.jobs.length > 0 && (
              <div className="p-3.5 rounded-lg border border-[#0F172A] bg-white space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                  <div className="flex items-center gap-2 min-w-0">
                    <I8Clock className="h-4 w-4 shrink-0" />
                    <span className="font-semibold text-[#0F172A] truncate">
                      {queue.isPaused
                        ? 'Campaña pausada'
                        : currentJob
                          ? `Enviando a ${currentJob.recipientName}`
                          : 'Procesando lote...'}
                    </span>
                    {currentJob && (
                      <span className="font-mono text-[11px] text-[#64748B] truncate">
                        {currentJob.recipientEmail}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5 font-mono text-[12px] tabular-nums shrink-0">
                    <span className="text-[#475569]">
                      {processedJobsCount}/{queue.jobs.length} ({overallProgressPercent}%)
                    </span>
                    <span className="font-semibold text-[#0F172A]">
                      {queue.isPaused
                        ? 'PAUSADO'
                        : `${(remainingMs / 1000).toFixed(1)} s`}
                    </span>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="h-2 w-full rounded-full bg-[#F1F5F9] border border-[#E2E8F0] overflow-hidden">
                    <div
                      className="h-full bg-[#0F172A] transition-transform duration-200 origin-left"
                      style={{
                        transform: `scaleX(${Math.max(0.01, overallProgressPercent / 100)})`,
                      }}
                    />
                  </div>
                  {currentJob && !queue.isPaused && (
                    <div className="h-1 w-full rounded-full bg-[#F1F5F9] overflow-hidden">
                      <div
                        className="h-full bg-[#2563EB] transition-all duration-100"
                        style={{ width: `${countdownProgress}%` }}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Campaign Completed Summary Banner */}
            {isQueueCompleted && (
              <div className="p-3.5 rounded-lg border border-[#16A34A] bg-[#F0FDF4] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0 text-[13px]">
                  <I8SuccessCircle className="h-4 w-4 shrink-0" />
                  <span className="font-semibold text-[#0F172A]">
                    Lote {queue.activeCampaignId} completado:
                  </span>
                  <span className="font-mono text-[12px] tabular-nums text-[#15803D] font-semibold">
                    {deliveredJobs.length} entregados
                  </span>
                  {errorJobs.length > 0 && (
                    <>
                      <span className="text-[#CBD5E1]" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono text-[12px] tabular-nums text-[#DC2626] font-semibold">
                        {errorJobs.length} fallidos
                      </span>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {errorJobs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => requestRetryJobs(errorJobs)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-semibold text-white bg-[#DC2626] rounded-lg hover:bg-[#B91C1C] cursor-pointer whitespace-nowrap"
                    >
                      <I8Refresh className="h-3.5 w-3.5" />
                      Reintentar fallidos
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const campaignLogs = auditLogs.filter(
                        (l) => l.campaignId === queue.activeCampaignId,
                      );
                      exportAuditLogsToExcel(
                        campaignLogs.length > 0 ? campaignLogs : auditLogs,
                      );
                      onNotify('Reporte del lote exportado a Excel.', 'success');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#0F172A] cursor-pointer whitespace-nowrap"
                  >
                    <I8Download className="h-3.5 w-3.5" />
                    Exportar reporte
                  </button>
                </div>
              </div>
            )}

            {/* Segmented Navigation Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-white border border-[#CBD5E1] rounded-lg">
                <button
                  type="button"
                  onClick={() => setActiveTab('timeline')}
                  className={`px-3 py-1.5 text-[12px] font-medium rounded-md transition-colors whitespace-nowrap bg-white ${
                    activeTab === 'timeline'
                      ? 'text-[#0F172A] font-semibold border border-[#0F172A]'
                      : 'text-[#64748B] hover:text-[#0F172A] border border-transparent'
                  }`}
                >
                  Línea de tiempo ({queue.jobs.length})
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('errors')}
                  className={`px-3 py-1.5 text-[12px] font-medium rounded-md transition-colors whitespace-nowrap bg-white ${
                    activeTab === 'errors'
                      ? 'text-[#DC2626] font-semibold border border-[#DC2626]'
                      : 'text-[#64748B] hover:text-[#0F172A] border border-transparent'
                  }`}
                >
                  Errores de envío ({errorJobs.length})
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('in_transit')}
                  className={`px-3 py-1.5 text-[12px] font-medium rounded-md transition-colors whitespace-nowrap bg-white ${
                    activeTab === 'in_transit'
                      ? 'text-[#D97706] font-semibold border border-[#D97706]'
                      : 'text-[#64748B] hover:text-[#0F172A] border border-transparent'
                  }`}
                >
                  Aún no llegan ({notArrivedJobs.length})
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('campaigns')}
                  className={`px-3 py-1.5 text-[12px] font-medium rounded-md transition-colors whitespace-nowrap bg-white ${
                    activeTab === 'campaigns'
                      ? 'text-[#0F172A] font-semibold border border-[#0F172A]'
                      : 'text-[#64748B] hover:text-[#0F172A] border border-transparent'
                  }`}
                >
                  Campañas ({combinedCampaignHistory.length})
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('audit')}
                  className={`px-3 py-1.5 text-[12px] font-medium rounded-md transition-colors whitespace-nowrap bg-white ${
                    activeTab === 'audit'
                      ? 'text-[#0F172A] font-semibold border border-[#0F172A]'
                      : 'text-[#64748B] hover:text-[#0F172A] border border-transparent'
                  }`}
                >
                  Auditoría interna ({auditLogs.length})
                </button>
              </div>

              {activeTab === 'audit' && auditLogs.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    exportAuditLogsToExcel(filteredAuditLogs);
                    onNotify(
                      'Registro de auditoría exportado a Excel.',
                      'success',
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#0F172A] whitespace-nowrap shrink-0"
                >
                  <I8Download className="h-4 w-4" />
                  Exportar auditoría
                </button>
              )}
            </div>
          </div>

          {/* Tab Content Body */}
          <div className="flex-1 overflow-y-auto p-6 bg-white">
            {activeTab === 'timeline' && (
              <>
                {queue.jobs.length === 0 ? (
                  <div className="bg-white border border-[#CBD5E1] rounded-xl p-12 text-center">
                    <I8Clock className="h-9 w-9 mx-auto" />
                    <h3 className="mt-3 text-[15px] font-semibold text-[#0F172A]">
                      Línea de tiempo sin envíos activos
                    </h3>
                    <p className="mt-1 text-[13px] text-[#64748B] max-w-md mx-auto">
                      Conecta tu cuenta de Google Gmail en Conexión, elige carpetas o destinatarios, selecciona una plantilla e inicia el envío secuencial cada 1.5 segundos.
                    </p>
                  </div>
                ) : (
                  <div className="bg-white border border-[#CBD5E1] rounded-xl p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-5 border-b border-[#E2E8F0]">
                      <div className="text-[13px] text-[#475569]">
                        <span className="font-mono font-semibold text-[#0F172A]">
                          {queue.activeCampaignId}
                        </span>
                        <span className="mx-2 text-[#CBD5E1]">·</span>
                        <span>
                          Plantilla:{' '}
                          <strong className="font-semibold text-[#0F172A]">
                            {queue.activeTemplateName}
                          </strong>{' '}
                          <span className="font-mono text-[12px] text-[#64748B]">
                            ({queue.activeTemplateId})
                          </span>
                        </span>
                      </div>
                      <div className="font-mono text-[12px] text-[#64748B] tabular-nums">
                        Inicio: {formatClock(queue.startedAt)}
                      </div>
                    </div>

                    <ol className="relative space-y-4">
                      {queue.jobs.map((job, idx) => {
                        const isLast = idx === queue.jobs.length - 1;
                        return (
                          <li key={job.id} className="relative pl-9">
                            {!isLast && (
                              <span
                                aria-hidden="true"
                                className="absolute left-[11px] top-7 bottom-[-20px] w-px bg-[#CBD5E1]"
                              />
                            )}

                            <span className="absolute left-0 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-white border border-[#CBD5E1]">
                              {job.status === 'entregado' && (
                                <I8SuccessCircle className="h-4 w-4" />
                              )}
                              {job.status === 'error' && (
                                <I8ErrorCircle className="h-4 w-4" />
                              )}
                              {job.status === 'en_transito' && (
                                <I8WarningTriangle className="h-4 w-4" />
                              )}
                              {job.status === 'enviando' && (
                                <I8Clock className="h-4 w-4" />
                              )}
                              {job.status === 'pendiente' && (
                                <span className="font-mono text-[10px] font-semibold text-[#64748B] tabular-nums">
                                  {idx + 1}
                                </span>
                              )}
                            </span>

                            <div className="p-3.5 rounded-lg border border-[#CBD5E1] bg-white flex flex-wrap items-start justify-between gap-3">
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2 text-[13px]">
                                  <span className="font-semibold text-[#0F172A]">
                                    {job.recipientName}
                                  </span>
                                  <span className="font-mono text-[12px] text-[#334155]">
                                    {job.recipientEmail || '(Sin correo)'}
                                  </span>
                                  <span
                                    className="text-[#CBD5E1]"
                                    aria-hidden="true"
                                  >
                                    ·
                                  </span>
                                  <span className="text-[12px] text-[#64748B]">
                                    {job.folderName}
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 text-[12px]">
                                  <span
                                    className={`font-medium ${
                                      job.status === 'entregado'
                                        ? 'text-[#16A34A]'
                                        : job.status === 'error'
                                          ? 'text-[#DC2626]'
                                          : job.status === 'en_transito'
                                            ? 'text-[#D97706]'
                                            : job.status === 'enviando'
                                              ? 'text-[#0F172A]'
                                              : 'text-[#64748B]'
                                    }`}
                                  >
                                    {job.status === 'entregado'
                                      ? 'Enviado y auditado'
                                      : job.status === 'error'
                                        ? 'Error de envío'
                                        : job.status === 'en_transito'
                                          ? 'En tránsito — aún sin confirmación'
                                          : job.status === 'enviando'
                                            ? 'Enviando (cadencia 1.5 s)'
                                            : `En espera · turno #${idx + 1}`}
                                  </span>
                                  <span
                                    className="text-[#CBD5E1]"
                                    aria-hidden="true"
                                  >
                                    ·
                                  </span>
                                  <span className="font-mono text-[#64748B] tabular-nums">
                                    Intento #{job.attempt}
                                  </span>
                                  {job.auditId && (
                                    <>
                                      <span
                                        className="text-[#CBD5E1]"
                                        aria-hidden="true"
                                      >
                                        ·
                                      </span>
                                      <span className="font-mono text-[#475569]">
                                        Auditoría {job.auditId}
                                      </span>
                                    </>
                                  )}
                                </div>

                                {job.errorMessage && (
                                  <p className="text-[12px] text-[#DC2626]">
                                    {job.errorMessage}
                                  </p>
                                )}
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <span className="font-mono text-[12px] text-[#64748B] tabular-nums">
                                  {job.dispatchedAt
                                    ? formatClock(job.dispatchedAt)
                                    : job.status === 'enviando'
                                      ? `${(remainingMs / 1000).toFixed(1)} s`
                                      : `+${(
                                          (queue.jobs
                                            .slice(0, idx + 1)
                                            .filter((j) => j.status === 'pendiente')
                                            .length) * activeQueueCadenceSec
                                        ).toFixed(1).replace(/\.0$/, '')} s`}
                                </span>

                                {job.status === 'error' && (
                                  <button
                                    type="button"
                                    onClick={() => requestRetryJobs([job])}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-medium text-[#DC2626] bg-white border border-[#FCA5A5] rounded-md hover:border-[#DC2626]"
                                  >
                                    <I8Refresh className="h-3.5 w-3.5" />
                                    Reenviar
                                  </button>
                                )}
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                )}
              </>
            )}

            {activeTab === 'errors' && (
              <div className="space-y-4">
                {errorJobs.length === 0 ? (
                  <div className="bg-white border border-[#CBD5E1] rounded-xl p-12 text-center">
                    <I8SuccessCircle className="h-9 w-9 mx-auto" />
                    <h3 className="mt-3 text-[15px] font-semibold text-[#0F172A]">
                      Sin errores de envío registrados en el lote actual
                    </h3>
                    <p className="mt-1 text-[13px] text-[#64748B]">
                      Cuando un correo falle por formato, rechazo o sesión expirada, aparecerá aquí para corregirlo y reenviarlo.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#FCA5A5] rounded-xl px-5 py-3.5">
                      <div className="text-[13px] text-[#334155]">
                        <strong className="font-semibold text-[#DC2626] tabular-nums">
                          {errorJobs.length} correos no entregados
                        </strong>
                        <span className="mx-2 text-[#CBD5E1]">·</span>
                        <span className="text-[#64748B]">
                          Corrige el correo y reenvía respetando la cola de 1.5 s.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => requestRetryJobs(errorJobs)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-white bg-[#DC2626] border border-[#DC2626] rounded-lg hover:bg-[#B91C1C] whitespace-nowrap shrink-0"
                      >
                        <I8Refresh className="h-4 w-4" />
                        Reenviar todos ({errorJobs.length})
                      </button>
                    </div>

                    <div className="space-y-3">
                      {errorJobs.map((job) => {
                        const isFixing = fixingRecipientId === job.id;
                        return (
                          <div
                            key={job.id}
                            className="bg-white border border-[#CBD5E1] rounded-xl p-4 space-y-3"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="space-y-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-2 text-[14px]">
                                  <I8ErrorCircle className="h-4 w-4 shrink-0" />
                                  <span className="font-semibold text-[#0F172A]">
                                    {job.recipientName}
                                  </span>
                                  <span className="font-mono text-[12px] text-[#DC2626]">
                                    {job.recipientEmail || '(Correo vacío)'}
                                  </span>
                                </div>
                                <p className="text-[13px] text-[#475569]">
                                  {job.errorMessage}
                                </p>
                                <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#64748B] font-mono tabular-nums">
                                  <span>Plantilla: {job.templateId}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>Intento #{job.attempt}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>Hora: {formatClock(job.dispatchedAt)}</span>
                                  {job.auditId && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span>{job.auditId}</span>
                                    </>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFixingRecipientId(isFixing ? null : job.id);
                                    setFixingEmailValue(job.recipientEmail);
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#0F172A]"
                                >
                                  <I8Edit className="h-4 w-4" />
                                  Corregir
                                </button>
                                <button
                                  type="button"
                                  onClick={() => requestRetryJobs([job])}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-white bg-[#0F172A] border border-[#0F172A] rounded-lg hover:bg-[#1E293B]"
                                >
                                  <I8Refresh className="h-4 w-4" />
                                  Reenviar
                                </button>
                              </div>
                            </div>

                            {isFixing && (
                              <div className="pt-3 border-t border-[#E2E8F0] flex flex-wrap items-center gap-2">
                                <input
                                  type="email"
                                  value={fixingEmailValue}
                                  onChange={(e) =>
                                    setFixingEmailValue(e.target.value)
                                  }
                                  placeholder="nuevo.correo@empresa.com"
                                  className="flex-1 min-w-[220px] h-9 px-3 text-[13px] font-mono bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F172A]"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleSaveFixedEmailAndRetry(job)
                                  }
                                  className="h-9 px-3.5 text-[12px] font-medium text-white bg-[#0F172A] rounded-lg hover:bg-[#1E293B] whitespace-nowrap"
                                >
                                  Guardar y reenviar (1.5 s)
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}

            {activeTab === 'in_transit' && (
              <div className="space-y-4">
                {notArrivedJobs.length === 0 ? (
                  <div className="bg-white border border-[#CBD5E1] rounded-xl p-12 text-center">
                    <I8FileCheck className="h-9 w-9 mx-auto" />
                    <h3 className="mt-3 text-[15px] font-semibold text-[#0F172A]">
                      No hay correos pendientes ni en tránsito
                    </h3>
                    <p className="mt-1 text-[13px] text-[#64748B]">
                      Todos los envíos despachados ya recibieron confirmación definitiva o fueron auditados.
                    </p>
                  </div>
                ) : (
                  <div className="bg-white border border-[#CBD5E1] rounded-xl overflow-hidden">
                    <div className="px-5 py-3.5 bg-white border-b border-[#CBD5E1] text-[13px] text-[#D97706] flex flex-wrap items-center justify-between gap-2">
                      <span>
                        <strong className="font-semibold tabular-nums">
                          {inTransitOnlyCount} en tránsito sin acuse
                        </strong>{' '}
                        ·{' '}
                        <span className="tabular-nums text-[#64748B]">
                          {notArrivedJobs.length - inTransitOnlyCount} aún en cola de 1.5 s
                        </span>
                      </span>
                    </div>

                    <div className="divide-y divide-[#E2E8F0] bg-white">
                      {notArrivedJobs.map((job) => (
                        <div
                          key={job.id}
                          className="px-5 py-4 flex flex-wrap items-center justify-between gap-4 bg-white"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-[13px]">
                              <span className="font-semibold text-[#0F172A]">
                                {job.recipientName}
                              </span>
                              <span className="font-mono text-[12px] text-[#334155]">
                                {job.recipientEmail}
                              </span>
                            </div>
                            <div className="text-[12px] text-[#64748B] flex flex-wrap items-center gap-2">
                              <span
                                className={
                                  job.status === 'en_transito'
                                    ? 'text-[#D97706] font-medium'
                                    : 'text-[#0F172A] font-medium'
                                }
                              >
                                {job.status === 'en_transito'
                                  ? 'Despachado — esperando confirmación del servidor destino'
                                  : job.status === 'enviando'
                                    ? 'En proceso dentro de la ventana de 1.5 segundos'
                                    : 'Pendiente en cola secuencial'}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                Plantilla {job.templateId}
                              </span>
                            </div>
                          </div>

                          {job.status === 'en_transito' && (
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleConfirmTransit(job, 'entregado')
                                }
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-[12px] font-medium text-[#16A34A] bg-white border border-[#86EFAC] rounded-lg hover:border-[#16A34A]"
                              >
                                <I8UserCheck className="h-4 w-4" />
                                Confirmar llegada
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleConfirmTransit(job, 'error')
                                }
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-[12px] font-medium text-[#DC2626] bg-white border border-[#FCA5A5] rounded-lg hover:border-[#DC2626]"
                              >
                                Marcar no entregado
                              </button>
                              <button
                                type="button"
                                onClick={() => requestRetryJobs([job])}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-[12px] font-medium text-white bg-[#0F172A] rounded-lg hover:bg-[#1E293B]"
                              >
                                <I8Refresh className="h-4 w-4" />
                                Reenviar
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'campaigns' && (
              <div className="space-y-4">
                {combinedCampaignHistory.length === 0 ? (
                  <div className="bg-white border border-[#CBD5E1] rounded-xl p-12 text-center">
                    <History className="h-9 w-9 mx-auto text-[#64748B]" />
                    <h3 className="mt-3 text-[15px] font-semibold text-[#0F172A]">
                      Aún no hay campañas en el historial
                    </h3>
                    <p className="mt-1 text-[13px] text-[#64748B] max-w-md mx-auto">
                      Cada envío masivo se guarda aquí con su plantilla, firma,
                      carpetas, adjuntos y tasa de entrega para que puedas
                      repetirlo con un clic.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {combinedCampaignHistory.map((camp) => {
                      const processed =
                        camp.sentCount + camp.errorCount + camp.inTransitCount;
                      const total = Math.max(camp.totalRecipients, processed, 1);
                      const successPct = Math.round(
                        (camp.sentCount / total) * 100,
                      );
                      const statusLabel =
                        camp.status === 'en_curso'
                          ? 'En curso'
                          : camp.status === 'pausada'
                            ? 'Pausada'
                            : camp.status === 'cancelada'
                              ? 'Detenida'
                              : 'Completada';
                      const statusClasses =
                        camp.status === 'en_curso'
                          ? 'text-[#1D4ED8] border-[#93C5FD] bg-[#EFF6FF]'
                          : camp.status === 'pausada'
                            ? 'text-[#B45309] border-[#FCD34D] bg-[#FFFBEB]'
                            : camp.status === 'cancelada'
                              ? 'text-[#DC2626] border-[#FCA5A5] bg-[#FEF2F2]'
                              : 'text-[#166534] border-[#86EFAC] bg-[#F0FDF4]';

                      return (
                        <div
                          key={camp.id}
                          className="bg-white border border-[#CBD5E1] rounded-xl p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-[13px] font-bold text-[#0F172A]">
                                  {camp.id}
                                </span>
                                <span
                                  className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${statusClasses}`}
                                >
                                  {statusLabel}
                                </span>
                                <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                                  {formatDateTime(camp.startedAt)}
                                </span>
                                {camp.senderEmail && (
                                  <span className="font-mono text-[11px] text-[#475569]">
                                    · {camp.senderEmail}
                                  </span>
                                )}
                              </div>

                              <div className="text-[13px] text-[#0F172A]">
                                <span className="font-semibold">
                                  {camp.templateName || camp.templateId}
                                </span>{' '}
                                <span className="font-mono text-[11px] text-[#64748B]">
                                  ({camp.templateId})
                                </span>
                                <span className="mx-2 text-[#CBD5E1]">·</span>
                                <span className="text-[12px] text-[#475569]">
                                  Firma:{' '}
                                  <strong className="font-medium text-[#0F172A]">
                                    {camp.signatureName ?? 'Sin firma'}
                                  </strong>
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#64748B]">
                                {camp.folderNames.length > 0 && (
                                  <span>
                                    Carpetas:{' '}
                                    <strong className="font-medium text-[#334155]">
                                      {camp.folderNames.join(', ')}
                                    </strong>
                                  </span>
                                )}
                                {camp.skippedExcludedCount > 0 && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#FFFBEB] border border-[#FCD34D] text-[#B45309] font-medium">
                                    <Ban className="h-3 w-3" />
                                    {camp.skippedExcludedCount} excluidos
                                    omitidos
                                  </span>
                                )}
                                {camp.attachmentNames.length > 0 && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F8FAFC] border border-[#CBD5E1] text-[#334155] font-medium">
                                    <Paperclip className="h-3 w-3" />
                                    {camp.attachmentNames.join(', ')}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleRepeatCampaign(camp)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#0F172A]"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Repetir configuración
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAuditSearch(camp.id);
                                  setAuditStatusFilter('all');
                                  setActiveTab('audit');
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#0F172A]"
                              >
                                <I8AuditShield className="h-3.5 w-3.5" />
                                Ver auditoría
                              </button>
                              {!camp.isLegacy && (
                                <button
                                  type="button"
                                  disabled={deletingCampaignId === camp.id}
                                  onClick={() =>
                                    void handleDeleteCampaign(camp.id)
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[12px] font-medium text-[#DC2626] bg-white border border-[#FCA5A5] rounded-lg hover:border-[#DC2626] disabled:opacity-45"
                                  aria-label={`Eliminar campaña ${camp.id}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Delivery metrics & progress bar */}
                          <div className="pt-2 border-t border-[#E2E8F0] space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] font-mono tabular-nums">
                              <div className="flex flex-wrap items-center gap-3">
                                <span className="text-[#0F172A]">
                                  Total: <strong>{camp.totalRecipients}</strong>
                                </span>
                                <span className="text-[#16A34A]">
                                  Entregados: <strong>{camp.sentCount}</strong>
                                </span>
                                <span className="text-[#DC2626]">
                                  Errores: <strong>{camp.errorCount}</strong>
                                </span>
                                {camp.inTransitCount > 0 && (
                                  <span className="text-[#D97706]">
                                    En tránsito:{' '}
                                    <strong>{camp.inTransitCount}</strong>
                                  </span>
                                )}
                              </div>
                              <span className="font-semibold text-[#0F172A]">
                                {successPct}% entregados
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-[#F1F5F9] overflow-hidden">
                              <div
                                className="h-full bg-[#16A34A] transition-all"
                                style={{ width: `${successPct}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'audit' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="relative flex-1 min-w-[220px] max-w-sm">
                    <I8Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                      placeholder="Buscar por ID auditoría, correo o ID plantilla..."
                      className="w-full h-9 pl-9 pr-3 text-[13px] bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F172A]"
                    />
                  </div>

                  <div className="inline-flex items-center gap-1 p-1 bg-white border border-[#CBD5E1] rounded-lg">
                    {(
                      [
                        ['all', 'Todos'],
                        ['exito', 'Éxito'],
                        ['error', 'Error'],
                        ['en_transito', 'En tránsito'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setAuditStatusFilter(val)}
                        className={`px-2.5 py-1 text-[12px] font-medium rounded-md transition-colors bg-white ${
                          auditStatusFilter === val
                            ? 'text-[#0F172A] font-semibold border border-[#0F172A]'
                            : 'text-[#64748B] hover:text-[#0F172A] border border-transparent'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredAuditLogs.length === 0 ? (
                  <div className="bg-white border border-[#CBD5E1] rounded-xl p-12 text-center">
                    <I8AuditShield className="h-9 w-9 mx-auto" />
                    <h3 className="mt-3 text-[15px] font-semibold text-[#0F172A]">
                      Sin registros en la auditoría interna
                    </h3>
                    <p className="mt-1 text-[13px] text-[#64748B]">
                      Cada correo procesado genera automáticamente un registro auditable con fecha, destinatario, ID de plantilla y verificación técnica.
                    </p>
                  </div>
                ) : (
                  <div className="bg-white border border-[#CBD5E1] rounded-xl overflow-x-auto">
                    <table className="w-full text-left text-[12px] border-collapse min-w-[900px] bg-white">
                      <thead className="bg-white border-b-2 border-[#CBD5E1] text-[#0F172A]">
                        <tr>
                          <th className="px-3.5 py-2.5 font-semibold border-r border-[#E2E8F0]">
                            ID
                          </th>
                          <th className="px-3.5 py-2.5 font-semibold border-r border-[#E2E8F0]">
                            Timestamp
                          </th>
                          <th className="px-3.5 py-2.5 font-semibold border-r border-[#E2E8F0]">
                            Destinatario
                          </th>
                          <th className="px-3.5 py-2.5 font-semibold border-r border-[#E2E8F0]">
                            ID Plantilla
                          </th>
                          <th className="px-3.5 py-2.5 font-semibold border-r border-[#E2E8F0]">
                            Estado
                          </th>
                          <th className="px-3.5 py-2.5 font-semibold text-right border-r border-[#E2E8F0]">
                            Retraso
                          </th>
                          <th className="px-3.5 py-2.5 font-semibold">
                            Verificación interna
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0] bg-white">
                        {filteredAuditLogs.map((log) => (
                          <tr key={log.id} className="bg-white">
                            <td className="px-3.5 py-2.5 font-mono text-[#64748B] whitespace-nowrap border-r border-[#E2E8F0]">
                              {log.id}
                            </td>
                            <td className="px-3.5 py-2.5 font-mono tabular-nums text-[#334155] whitespace-nowrap border-r border-[#E2E8F0]">
                              {formatDateTime(log.timestamp)}
                            </td>
                            <td className="px-3.5 py-2.5 border-r border-[#E2E8F0]">
                              <div className="font-medium text-[#0F172A]">
                                {log.recipientName}
                              </div>
                              <div className="font-mono text-[11px] text-[#64748B]">
                                {log.recipientEmail || '(Vacío)'}
                              </div>
                            </td>
                            <td className="px-3.5 py-2.5 whitespace-nowrap border-r border-[#E2E8F0]">
                              <div className="font-mono font-medium text-[#0F172A]">
                                {log.templateId}
                              </div>
                              <div className="text-[11px] text-[#64748B] truncate max-w-[160px]">
                                {log.templateName}
                              </div>
                            </td>
                            <td className="px-3.5 py-2.5 whitespace-nowrap border-r border-[#E2E8F0]">
                              <span
                                className={`font-semibold ${
                                  log.status === 'exito'
                                    ? 'text-[#16A34A]'
                                    : log.status === 'en_transito'
                                      ? 'text-[#D97706]'
                                      : 'text-[#DC2626]'
                                }`}
                              >
                                {log.status === 'exito'
                                  ? 'Éxito'
                                  : log.status === 'en_transito'
                                    ? 'En tránsito'
                                    : 'Error'}
                              </span>
                              <div className="font-mono text-[11px] text-[#64748B] tabular-nums">
                                Intento #{log.attempt}
                              </div>
                            </td>
                            <td className="px-3.5 py-2.5 font-mono tabular-nums text-right text-[#334155] whitespace-nowrap border-r border-[#E2E8F0]">
                              {(log.delayAppliedMs / 1000).toFixed(1)} s
                            </td>
                            <td className="px-3.5 py-2.5">
                              <div className="font-mono text-[11px] text-[#0F172A]">
                                {log.checks.smtpCode}
                              </div>
                              <div className="mt-0.5 text-[11px] text-[#64748B]">
                                Sintaxis:{' '}
                                {log.checks.emailSyntaxValid ? 'OK' : 'Fallo'} ·
                                Destino:{' '}
                                {log.checks.domainReachable ? 'OK' : 'Fallo'} ·
                                Vars:{' '}
                                {log.checks.templateVariablesResolved
                                  ? 'OK'
                                  : 'Pendiente'}
                              </div>
                              {log.errorMessage && (
                                <div className="mt-0.5 text-[11px] text-[#DC2626]">
                                  {log.errorMessage}
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Explicit User Confirmation Modal before dispatching real emails via Gmail */}
      {pendingConfirmation && gmailAccount && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-send-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4"
        >
          <div className="w-full max-w-lg bg-white border border-[#94A3B8] rounded-xl overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 bg-white border-b border-[#CBD5E1] flex items-center justify-between">
              <h3
                id="confirm-send-modal-title"
                className="text-[15px] font-bold text-[#0F172A]"
              >
                {pendingConfirmation.kind === 'campaign'
                  ? 'Confirmar envío de correos vía Gmail'
                  : 'Confirmar reenvío de correos vía Gmail'}
              </h3>
              <button
                type="button"
                disabled={isLaunching}
                onClick={() => setPendingConfirmation(null)}
                className="p-1 rounded bg-white border border-transparent hover:border-[#CBD5E1]"
                aria-label="Cerrar confirmación"
              >
                <I8Close className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 bg-white space-y-3.5 text-[13px] text-[#334155]">
              <p>
                Estás por despachar{' '}
                <strong className="font-bold text-[#0F172A] tabular-nums">
                  {pendingConfirmation.recipientCount}{' '}
                  {pendingConfirmation.recipientCount === 1
                    ? 'correo electrónico real'
                    : 'correos electrónicos reales'}
                </strong>{' '}
                usando tu cuenta conectada de Google Gmail, con cadencia fija de
                1.5 segundos entre cada correo y auditoría interna automática.
              </p>

              <div className="p-3.5 rounded-lg border border-[#CBD5E1] bg-white space-y-1.5 text-[12px]">
                <div className="flex justify-between gap-2">
                  <span className="text-[#64748B]">Cuenta remitente:</span>
                  <span className="font-mono font-semibold text-[#0F172A]">
                    {gmailAccount.email}
                  </span>
                </div>
                {pendingConfirmation.kind === 'campaign' && (
                  <>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#64748B]">Plantilla:</span>
                      <span className="font-medium text-[#0F172A] truncate">
                        {pendingConfirmation.templateId} ·{' '}
                        {pendingConfirmation.templateName}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#64748B]">Firma:</span>
                      <span className="font-medium text-[#0F172A] truncate">
                        {pendingConfirmation.signatureName ?? 'Sin firma'}
                      </span>
                    </div>
                    {pendingConfirmation.attachmentNames.length > 0 && (
                      <div className="flex justify-between gap-2">
                        <span className="text-[#64748B]">Adjuntos:</span>
                        <span className="font-medium text-[#0F172A] truncate">
                          {pendingConfirmation.attachmentNames.join(', ')}
                        </span>
                      </div>
                    )}
                    {pendingConfirmation.skippedExcludedCount > 0 && (
                      <div className="flex justify-between gap-2 text-[#B45309]">
                        <span>Excluidos omitidos:</span>
                        <span className="font-semibold tabular-nums">
                          {pendingConfirmation.skippedExcludedCount}
                        </span>
                      </div>
                    )}
                  </>
                )}
                <div className="flex justify-between gap-2">
                  <span className="text-[#64748B]">Duración estimada:</span>
                  <span className="font-mono text-[#0F172A] tabular-nums">
                    {pendingConfirmation.estimatedSeconds >= 60
                      ? `${Math.floor(pendingConfirmation.estimatedSeconds / 60)}m ${pendingConfirmation.estimatedSeconds % 60}s`
                      : `${pendingConfirmation.estimatedSeconds} s`}
                  </span>
                </div>
              </div>

              <div className="border border-[#E2E8F0] rounded-lg divide-y divide-[#E2E8F0] bg-white">
                {pendingConfirmation.previewRecipients.map((r, i) => (
                  <div
                    key={`${r.email}-${i}`}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-[12px] bg-white"
                  >
                    <span className="font-medium text-[#0F172A] truncate">
                      {r.name}
                    </span>
                    <span className="font-mono text-[#64748B] truncate">
                      {r.email}
                    </span>
                  </div>
                ))}
                {pendingConfirmation.recipientCount >
                  pendingConfirmation.previewRecipients.length && (
                  <div className="px-3 py-1.5 text-[11px] text-[#64748B] bg-white">
                    +{' '}
                    {pendingConfirmation.recipientCount -
                      pendingConfirmation.previewRecipients.length}{' '}
                    destinatarios adicionales
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 bg-white border-t border-[#CBD5E1] flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isLaunching}
                onClick={() => setPendingConfirmation(null)}
                className="px-3.5 py-2 text-[13px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#0F172A]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isLaunching}
                onClick={() => void handleConfirmPendingAction()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold text-white bg-[#0F172A] border border-[#0F172A] rounded-lg hover:bg-[#1E293B] disabled:opacity-50"
              >
                <I8SendPlane className="h-4 w-4" />
                {isLaunching ? 'Iniciando...' : 'Confirmar y enviar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Blocking Error Modal: Missing required template fields across 1 or more recipients */}
      {validationErrorModal && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="missing-fields-error-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4"
        >
          <div className="w-full max-w-2xl max-h-[85vh] flex flex-col bg-white border-2 border-[#DC2626] rounded-xl overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 bg-white border-b border-[#CBD5E1] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <I8ErrorCircle className="h-5 w-5 shrink-0" />
                <h3
                  id="missing-fields-error-title"
                  className="text-[15px] font-bold text-[#DC2626] truncate"
                >
                  Error de envío — Faltan campos por llenar
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setValidationErrorModal(null)}
                className="p-1 rounded bg-white border border-transparent hover:border-[#CBD5E1]"
                aria-label="Cerrar error de envío"
              >
                <I8Close className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 bg-white space-y-4 overflow-y-auto flex-1">
              <div className="p-3.5 rounded-lg border border-[#FCA5A5] bg-white text-[13px] text-[#0F172A] leading-relaxed">
                <strong className="font-bold text-[#DC2626]">
                  No se envió ningún correo.
                </strong>{' '}
                La plantilla seleccionada requiere campos que están vacíos en{' '}
                <strong className="font-semibold tabular-nums">
                  {validationErrorModal.issues.length}{' '}
                  {validationErrorModal.issues.length === 1
                    ? 'registro'
                    : 'registros'}
                </strong>{' '}
                ({validationErrorModal.totalMissingCells}{' '}
                {validationErrorModal.totalMissingCells === 1
                  ? 'celda sin llenar'
                  : 'celdas sin llenar'}
                ). Completa todos los espacios indicados abajo antes de volver a
                enviar.
              </div>

              <div className="border border-[#CBD5E1] rounded-lg overflow-hidden bg-white">
                <table className="w-full text-left text-[12px] border-collapse bg-white">
                  <thead className="bg-white border-b-2 border-[#CBD5E1] text-[#0F172A]">
                    <tr>
                      <th className="px-3.5 py-2.5 font-semibold border-r border-[#E2E8F0] w-16">
                        Fila
                      </th>
                      <th className="px-3.5 py-2.5 font-semibold border-r border-[#E2E8F0]">
                        Usuario y carpeta
                      </th>
                      <th className="px-3.5 py-2.5 font-semibold">
                        Lugares donde falta llenar
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] bg-white">
                    {validationErrorModal.issues.map((issue) => (
                      <tr key={issue.userId} className="bg-white align-top">
                        <td className="px-3.5 py-2.5 font-mono font-semibold text-[#0F172A] tabular-nums border-r border-[#E2E8F0] whitespace-nowrap">
                          #{issue.rowNumber}
                        </td>
                        <td className="px-3.5 py-2.5 border-r border-[#E2E8F0]">
                          <div className="font-semibold text-[#0F172A]">
                            {issue.fullName}
                          </div>
                          <div className="font-mono text-[11px] text-[#64748B]">
                            {issue.email || '(Sin correo)'}
                          </div>
                          <div className="text-[11px] text-[#475569] mt-0.5">
                            Carpeta: {issue.folderNames.join(', ')}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5">
                          <div className="flex flex-wrap gap-1.5">
                            {issue.missingFields.map((mf, idx) => (
                              <span
                                key={`${issue.userId}-${mf.token}-${idx}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#DC2626] bg-white text-[#DC2626] text-[11px] font-medium"
                              >
                                {mf.columnLetter && (
                                  <span className="font-mono font-bold">
                                    Col. {mf.columnLetter}
                                  </span>
                                )}
                                <span>{mf.label}</span>
                                <span className="font-mono text-[10px] opacity-80">
                                  ({mf.token})
                                </span>
                              </span>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-white border-t border-[#CBD5E1] flex flex-wrap items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setValidationErrorModal(null)}
                className="px-3.5 py-2 text-[13px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#0F172A]"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => {
                  const missingMap: Record<string, string[]> = {};
                  for (const issue of validationErrorModal.issues) {
                    const keys = issue.missingFields
                      .map((m) => m.fieldKey)
                      .filter((k): k is NonNullable<typeof k> => Boolean(k));
                    if (keys.length > 0) {
                      missingMap[issue.userId] = keys;
                    }
                  }
                  setValidationErrorModal(null);
                  onFixMissingFields(missingMap);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold text-white bg-[#0F172A] border border-[#0F172A] rounded-lg hover:bg-[#1E293B]"
              >
                <I8Edit className="h-4 w-4" />
                Ir a llenar celdas faltantes
              </button>
            </div>
          </div>
        </div>
      )}
      {previewModalOpen && selectedTemplate && effectiveTemplate && (
        <RecipientPreviewModal
          recipients={resolvedRecipients}
          templateName={selectedTemplate.name}
          subject={effectiveTemplate.subject}
          combinedBody={effectiveTemplate.body}
          signatureName={selectedSignature ? selectedSignature.name : null}
          attachments={attachments}
          onClose={() => setPreviewModalOpen(false)}
        />
      )}
      {testModalOpen && selectedTemplate && (
        <TestEmailModal
          templateName={selectedTemplate.name}
          subject={selectedTemplate.subject}
          body={selectedTemplate.body}
          signature={selectedSignature}
          users={resolvedRecipients.length > 0 ? resolvedRecipients : users}
          initialSampleUserId={resolvedRecipients[0]?.id ?? users[0]?.id}
          initialAttachments={attachments}
          gmailAccount={gmailAccount}
          gmailToken={gmailToken}
          onConnectGmail={onConnectGmail}
          onClose={() => setTestModalOpen(false)}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
