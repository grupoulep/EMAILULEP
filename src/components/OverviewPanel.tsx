import { useMemo } from 'react';
import {
  ArrowRight,
  Check,
  FileSpreadsheet,
  FolderOpen,
  Link2,
  Mail,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type {
  AuditLogEntry,
  CampaignRecord,
  ClientUser,
  EmailSignature,
  EmailTemplate,
  Folder,
  GmailAccountInfo,
  QueueState,
  SidebarSection,
  SurveyLink,
} from '../types';
import { analyzeContactHygiene } from '../utils/contactHygiene';
import { getActiveSignature } from '../utils/signatureHtml';

interface OverviewPanelProps {
  users: ClientUser[];
  folders: Folder[];
  templates: EmailTemplate[];
  signatures: EmailSignature[];
  surveys: SurveyLink[];
  campaigns: CampaignRecord[];
  auditLogs: AuditLogEntry[];
  queue: QueueState;
  gmailAccount: GmailAccountInfo | null;
  gmailToken: string | null;
  onNavigate: (section: SidebarSection) => void;
  onConnectGmail: () => Promise<void>;
  onOpenHygieneIssues: () => void;
  onOpenTemplateInEditor: (templateId: string) => void;
  onUseTemplateInSend: (templateId: string) => void;
  onRepeatCampaignInSend: (campaign: CampaignRecord) => void;
  onOpenCommandPalette: () => void;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'short',
  })} · ${d.toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

export function OverviewPanel({
  users,
  folders,
  templates,
  signatures,
  surveys,
  campaigns,
  auditLogs,
  queue,
  gmailAccount,
  gmailToken,
  onNavigate,
  onConnectGmail,
  onOpenHygieneIssues,
  onOpenTemplateInEditor,
  onUseTemplateInSend,
  onRepeatCampaignInSend,
  onOpenCommandPalette,
}: OverviewPanelProps) {
  const isGmailConnected = Boolean(gmailAccount && gmailToken);
  const activeSignature = useMemo(
    () => getActiveSignature(signatures),
    [signatures],
  );

  const hygiene = useMemo(() => analyzeContactHygiene(users), [users]);

  const sendableUsersCount = useMemo(
    () =>
      users.filter(
        (u) => !u.excluded && EMAIL_REGEX.test((u.email ?? '').trim()),
      ).length,
    [users],
  );

  const excludedCount = useMemo(
    () => users.filter((u) => Boolean(u.excluded)).length,
    [users],
  );

  const activeSurveysCount = useMemo(
    () =>
      surveys.filter(
        (s) =>
          s.isActive &&
          new Date(s.expiresAt).getTime() > Date.now() &&
          (s.maxUses === 0 || s.usesCount < s.maxUses),
      ).length,
    [surveys],
  );

  const deliveryStats = useMemo(() => {
    const total = auditLogs.length;
    const delivered = auditLogs.filter((l) => l.status === 'exito').length;
    const failed = auditLogs.filter((l) => l.status === 'error').length;
    const rate = total > 0 ? Math.round((delivered / total) * 100) : null;
    return { total, delivered, failed, rate };
  }, [auditLogs]);

  const recentCampaigns = useMemo(() => {
    const existingIds = new Set(campaigns.map((c) => c.id));
    const legacyGroups = new Map<string, AuditLogEntry[]>();

    for (const log of auditLogs) {
      if (!log.campaignId || existingIds.has(log.campaignId)) continue;
      const list = legacyGroups.get(log.campaignId) ?? [];
      list.push(log);
      legacyGroups.set(log.campaignId, list);
    }

    const synthesized: CampaignRecord[] = [];
    for (const [campaignId, logs] of legacyGroups.entries()) {
      const sorted = [...logs].sort((a, b) =>
        a.timestamp.localeCompare(b.timestamp),
      );
      const first = sorted[0];
      const last = sorted[sorted.length - 1];
      synthesized.push({
        id: campaignId,
        templateId: first.templateId,
        templateName: first.templateName,
        signatureId: null,
        signatureName: null,
        folderIds: [],
        folderNames: Array.from(
          new Set(
            logs
              .map((l) => l.folderName)
              .filter((n) => Boolean(n) && n !== 'Sin carpeta'),
          ),
        ),
        userIds: Array.from(new Set(logs.map((l) => l.recipientId))),
        includeSubfolders: true,
        attachmentNames: [],
        senderEmail: '',
        totalRecipients: logs.length,
        sentCount: logs.filter((l) => l.status === 'exito').length,
        errorCount: logs.filter((l) => l.status === 'error').length,
        inTransitCount: logs.filter((l) => l.status === 'en_transito').length,
        skippedExcludedCount: 0,
        status: 'completada',
        startedAt: first.timestamp,
        completedAt: last.timestamp,
        createdAt: first.timestamp,
        updatedAt: last.timestamp,
      });
    }

    return [...campaigns, ...synthesized]
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .slice(0, 6);
  }, [campaigns, auditLogs]);

  const workflowSteps = useMemo(() => {
    const step1Done = sendableUsersCount > 0;
    const step2Done = folders.length > 0;
    const step3Done = templates.length > 0;
    const step4Done = Boolean(activeSignature);
    const step5Done = isGmailConnected;

    const steps = [
      {
        num: '01',
        title: 'Base de contactos',
        detail: step1Done
          ? `${sendableUsersCount} listos para envío`
          : 'Registra o importa desde Excel',
        done: step1Done,
        actionLabel: step1Done ? 'Administrar' : 'Registrar',
        onClick: () => onNavigate('registrar'),
      },
      {
        num: '02',
        title: 'Carpetas y segmentos',
        detail: step2Done
          ? `${folders.length} ${folders.length === 1 ? 'carpeta' : 'carpetas'} organizadas`
          : 'Agrupa contactos por campaña',
        done: step2Done,
        actionLabel: step2Done ? 'Ver carpetas' : 'Crear carpeta',
        onClick: () => onNavigate('carpetas'),
      },
      {
        num: '03',
        title: 'Plantilla de correo',
        detail: step3Done
          ? `${templates.length} ${templates.length === 1 ? 'plantilla guardada' : 'plantillas guardadas'}`
          : 'Diseña con variables e imágenes',
        done: step3Done,
        actionLabel: step3Done ? 'Editar' : 'Crear plantilla',
        onClick: () => onNavigate('plantillas'),
      },
      {
        num: '04',
        title: 'Firma corporativa',
        detail: activeSignature
          ? `Activa: ${activeSignature.name}`
          : signatures.length > 0
            ? `${signatures.length} guardadas (sin activar)`
            : 'Opcional · personaliza el cierre',
        done: step4Done,
        actionLabel: activeSignature ? 'Cambiar' : 'Configurar',
        onClick: () => onNavigate('firmas'),
      },
      {
        num: '05',
        title: 'Conexión Gmail',
        detail: isGmailConnected
          ? gmailAccount?.email || 'Cuenta conectada'
          : 'Autoriza tu cuenta para despachar',
        done: step5Done,
        actionLabel: isGmailConnected ? 'Ir a Enviar' : 'Conectar ahora',
        onClick: () => {
          if (isGmailConnected) {
            onNavigate('enviar');
          } else {
            void onConnectGmail();
          }
        },
      },
    ];

    const firstPendingIdx = steps.findIndex((s) => !s.done);
    return steps.map((s, idx) => ({
      ...s,
      isNext: idx === firstPendingIdx,
    }));
  }, [
    sendableUsersCount,
    folders.length,
    templates.length,
    activeSignature,
    signatures.length,
    isGmailConnected,
    gmailAccount?.email,
    onNavigate,
    onConnectGmail,
  ]);

  const completedStepsCount = workflowSteps.filter((s) => s.done).length;
  const hygieneIssueCount =
    hygiene.duplicateGroups.length + hygiene.invalidEmailIds.size;

  const queueProcessed = queue.jobs.filter(
    (j) =>
      j.status === 'entregado' ||
      j.status === 'error' ||
      j.status === 'en_transito',
  ).length;
  const queuePercent =
    queue.jobs.length > 0
      ? Math.round((queueProcessed / queue.jobs.length) * 100)
      : 0;

  return (
    <div className="flex flex-col h-full min-h-0 bg-white">
      {/* Top Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 px-6 py-3.5 bg-white border-b border-[#CBD5E1] shrink-0">
        <div className="min-w-0 pl-10 lg:pl-0">
          <h1 className="text-[19px] font-bold tracking-tight text-[#0F172A]">
            Centro de control
          </h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-[#64748B]">
            <span>Flujo completo de gestión y envío</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-[#0F172A] font-medium">
              {completedStepsCount}/5 pasos listos
            </span>
            {isGmailConnected && gmailAccount?.email && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[#16A34A] font-medium">
                  {gmailAccount.email}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="inline-flex items-center gap-2 h-9 px-3 text-[12px] font-medium text-[#475569] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#0F172A] hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Search className="h-3.5 w-3.5" />
            <span>Buscar en plataforma</span>
            <kbd className="hidden sm:inline-block font-mono text-[10px] text-[#64748B] border border-[#E2E8F0] rounded px-1 py-0.5">
              Ctrl K
            </kbd>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('enviar')}
            className="inline-flex items-center gap-1.5 h-9 px-4 text-[13px] font-semibold text-white bg-[#0F172A] border border-[#0F172A] rounded-lg hover:bg-[#1E293B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Nuevo envío</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto bg-white p-6">
        <div className="max-w-6xl mx-auto space-y-6">
          {/* Live Active Queue Banner (only when running or paused) */}
          {(queue.isRunning || queue.isPaused) && queue.jobs.length > 0 && (
            <section className="border border-[#0F172A] rounded-xl p-4 bg-white flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                  <div className="font-semibold text-[#0F172A]">
                    {queue.isPaused
                      ? 'Envío pausado'
                      : 'Envío masivo en ejecución'}{' '}
                    <span className="font-mono text-[12px] text-[#64748B] font-normal">
                      · {queue.activeCampaignId} · {queue.activeTemplateName}
                    </span>
                  </div>
                  <div className="font-mono text-[12px] font-semibold tabular-nums text-[#0F172A]">
                    {queueProcessed}/{queue.jobs.length} ({queuePercent}%)
                  </div>
                </div>
                <div className="w-full h-2 rounded-full bg-[#F1F5F9] border border-[#E2E8F0] overflow-hidden">
                  <div
                    className="h-full bg-[#0F172A] transition-transform duration-200 origin-left"
                    style={{ transform: `scaleX(${queuePercent / 100})` }}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('enviar')}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 text-[12px] font-semibold text-white bg-[#0F172A] rounded-lg hover:bg-[#1E293B] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Ver progreso en vivo</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </section>
          )}

          {/* 4-Column Operational KPI Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#CBD5E1] border border-[#CBD5E1] rounded-xl bg-white">
            <div className="p-4">
              <div className="text-[12px] text-[#64748B]">
                Contactos enviables
              </div>
              <div className="mt-1 font-mono text-[26px] font-bold text-[#0F172A] tabular-nums leading-tight">
                {sendableUsersCount}
              </div>
              <div className="mt-1 text-[11px] text-[#64748B] font-mono tabular-nums">
                {users.length} total
                {excludedCount > 0 ? ` · ${excludedCount} excluidos` : ''}
              </div>
            </div>

            <div className="p-4">
              <div className="text-[12px] text-[#64748B]">
                Plantillas y firmas
              </div>
              <div className="mt-1 font-mono text-[26px] font-bold text-[#0F172A] tabular-nums leading-tight">
                {templates.length}
              </div>
              <div className="mt-1 text-[11px] text-[#64748B] truncate">
                {activeSignature
                  ? `Firma activa: ${activeSignature.name}`
                  : `${signatures.length} firmas · sin firma activa`}
              </div>
            </div>

            <div className="p-4">
              <div className="text-[12px] text-[#64748B]">
                Carpetas y encuestas
              </div>
              <div className="mt-1 font-mono text-[26px] font-bold text-[#0F172A] tabular-nums leading-tight">
                {folders.length}
              </div>
              <div className="mt-1 text-[11px] text-[#64748B] font-mono tabular-nums">
                {activeSurveysCount}{' '}
                {activeSurveysCount === 1
                  ? 'encuesta activa'
                  : 'encuestas activas'}
              </div>
            </div>

            <div className="p-4">
              <div className="text-[12px] text-[#64748B]">
                Entregas auditadas
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-mono text-[26px] font-bold text-[#16A34A] tabular-nums leading-tight">
                  {deliveryStats.delivered}
                </span>
                {deliveryStats.rate !== null && (
                  <span className="font-mono text-[12px] font-semibold text-[#0F172A] tabular-nums">
                    {deliveryStats.rate}% éxito
                  </span>
                )}
              </div>
              <div className="mt-1 text-[11px] text-[#64748B] font-mono tabular-nums">
                {deliveryStats.total} registros · {deliveryStats.failed} errores
              </div>
            </div>
          </section>

          {/* 5-Step Guided Workflow Checklist */}
          <section className="border border-[#CBD5E1] rounded-xl bg-white overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-bold text-[#0F172A]">
                  Ruta operativa de envío
                </h2>
                <p className="text-[12px] text-[#64748B]">
                  Completa estos pasos para lanzar campañas personalizadas sin
                  errores
                </p>
              </div>
              <span className="font-mono text-[12px] font-semibold tabular-nums text-[#0F172A]">
                {Math.round((completedStepsCount / 5) * 100)}% completado
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-5 divide-y md:divide-y-0 md:divide-x divide-[#E2E8F0]">
              {workflowSteps.map((step) => (
                <div
                  key={step.num}
                  className={`p-4 flex flex-col justify-between gap-3 ${
                    step.isNext ? 'bg-[#F8FAFC]' : 'bg-white'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-[#64748B] tabular-nums">
                        {step.num}
                      </span>
                      {step.done ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#16A34A]">
                          <Check className="h-3.5 w-3.5" />
                          Listo
                        </span>
                      ) : step.isNext ? (
                        <span className="text-[11px] font-semibold text-[#1D4ED8]">
                          Siguiente
                        </span>
                      ) : (
                        <span className="text-[11px] text-[#64748B]">
                          Pendiente
                        </span>
                      )}
                    </div>
                    <h3 className="text-[13px] font-semibold text-[#0F172A]">
                      {step.title}
                    </h3>
                    <p className="text-[12px] text-[#64748B] leading-snug break-words">
                      {step.detail}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={step.onClick}
                    className={`w-full h-8 inline-flex items-center justify-center gap-1.5 px-2.5 text-[12px] font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                      step.isNext
                        ? 'bg-[#0F172A] text-white border-[#0F172A] hover:bg-[#1E293B]'
                        : 'bg-white text-[#0F172A] border-[#CBD5E1] hover:border-[#0F172A]'
                    }`}
                  >
                    <span>{step.actionLabel}</span>
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Hygiene Diagnostic Callout (only shown if issues exist) */}
          {hygieneIssueCount > 0 && (
            <section className="border border-[#FCD34D] bg-[#FFFBEB] rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <ShieldAlert className="h-5 w-5 text-[#B45309] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-[#92400E]">
                    Se detectaron oportunidades de limpieza en tu base de
                    contactos
                  </div>
                  <div className="text-[12px] text-[#92400E] mt-0.5 flex flex-wrap items-center gap-2">
                    {hygiene.duplicateGroups.length > 0 && (
                      <span>
                        {hygiene.duplicateGroups.length}{' '}
                        {hygiene.duplicateGroups.length === 1
                          ? 'correo duplicado'
                          : 'correos duplicados'}
                      </span>
                    )}
                    {hygiene.duplicateGroups.length > 0 &&
                      hygiene.invalidEmailIds.size > 0 && (
                        <span aria-hidden="true">·</span>
                      )}
                    {hygiene.invalidEmailIds.size > 0 && (
                      <span>
                        {hygiene.invalidEmailIds.size}{' '}
                        {hygiene.invalidEmailIds.size === 1
                          ? 'correo con formato inválido'
                          : 'correos con formato inválido'}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenHygieneIssues}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 text-[12px] font-semibold text-[#92400E] bg-white border border-[#D97706] rounded-lg hover:bg-[#FEF3C7] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Revisar y limpiar</span>
              </button>
            </section>
          )}

          {/* Quick Actions + Two-Column Operational Activity */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            {/* Recent Campaigns (2 cols) */}
            <section className="lg:col-span-2 border border-[#CBD5E1] rounded-xl bg-white overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-bold text-[#0F172A]">
                    Campañas recientes
                  </h2>
                  <p className="text-[12px] text-[#64748B]">
                    Reutiliza configuraciones previas en un solo clic
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('enviar')}
                  className="text-[12px] font-semibold text-[#0F172A] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Ver historial completo
                </button>
              </div>

              {recentCampaigns.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <Mail className="h-8 w-8 text-[#94A3B8] mx-auto" />
                  <h3 className="text-[14px] font-semibold text-[#0F172A]">
                    Todavía no has enviado ninguna campaña
                  </h3>
                  <p className="text-[12px] text-[#64748B] max-w-sm mx-auto">
                    Cuando inicies tu primer envío secuencial, aquí verás las
                    entregas, errores y podrás repetir el lote con un clic.
                  </p>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => onNavigate('enviar')}
                      className="inline-flex items-center gap-1.5 h-9 px-4 text-[12px] font-semibold text-white bg-[#0F172A] rounded-lg hover:bg-[#1E293B] cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>Preparar primer envío</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] text-[11px] font-semibold text-[#64748B]">
                        <th className="py-2.5 px-4">Campaña y plantilla</th>
                        <th className="py-2.5 px-3 text-right">Entregados</th>
                        <th className="py-2.5 px-3 text-right">Errores</th>
                        <th className="py-2.5 px-3">Fecha</th>
                        <th className="py-2.5 px-4 text-right">Acción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0] text-[12px]">
                      {recentCampaigns.map((camp) => (
                        <tr
                          key={camp.id}
                          className="hover:bg-[#F8FAFC] transition-colors"
                        >
                          <td className="py-2.5 px-4 max-w-[260px]">
                            <div className="font-semibold text-[#0F172A] truncate">
                              {camp.templateName || camp.templateId}
                            </div>
                            <div className="font-mono text-[11px] text-[#64748B] truncate">
                              {camp.id}
                              {camp.folderNames.length > 0
                                ? ` · ${camp.folderNames.join(', ')}`
                                : ''}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#16A34A]">
                            {camp.sentCount}/{camp.totalRecipients}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                              camp.errorCount > 0
                                ? 'text-[#DC2626] font-semibold'
                                : 'text-[#64748B]'
                            }`}
                          >
                            {camp.errorCount}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-[#64748B] whitespace-nowrap tabular-nums">
                            {formatShortDate(camp.startedAt)}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => onRepeatCampaignInSend(camp)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-md hover:border-[#0F172A] whitespace-nowrap cursor-pointer"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>Repetir</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Right Column: Quick Shortcuts & Recent Templates */}
            <section className="space-y-5">
              <div className="border border-[#CBD5E1] rounded-xl bg-white overflow-hidden">
                <div className="px-4 py-3 border-b border-[#E2E8F0]">
                  <h2 className="text-[14px] font-bold text-[#0F172A]">
                    Accesos rápidos
                  </h2>
                </div>
                <div className="divide-y divide-[#E2E8F0]">
                  <button
                    type="button"
                    onClick={() => onNavigate('registrar')}
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#F8FAFC] transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5 text-[13px] font-medium text-[#0F172A]">
                      <FileSpreadsheet className="h-4 w-4 text-[#475569] shrink-0" />
                      <span>Importar o editar contactos</span>
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-[#94A3B8] shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('carpetas')}
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#F8FAFC] transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5 text-[13px] font-medium text-[#0F172A]">
                      <FolderOpen className="h-4 w-4 text-[#475569] shrink-0" />
                      <span>Organizar carpetas</span>
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-[#94A3B8] shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('encuesta')}
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#F8FAFC] transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5 text-[13px] font-medium text-[#0F172A]">
                      <Link2 className="h-4 w-4 text-[#475569] shrink-0" />
                      <span>Generar enlace de encuesta</span>
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-[#94A3B8] shrink-0" />
                  </button>
                </div>
              </div>

              <div className="border border-[#CBD5E1] rounded-xl bg-white overflow-hidden">
                <div className="px-4 py-3 border-b border-[#E2E8F0] flex items-center justify-between">
                  <h2 className="text-[14px] font-bold text-[#0F172A]">
                    Plantillas listas
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('plantillas')}
                    className="text-[11px] font-semibold text-[#475569] hover:text-[#0F172A] cursor-pointer"
                  >
                    Ver todas
                  </button>
                </div>
                {templates.length === 0 ? (
                  <div className="p-4 text-[12px] text-[#64748B]">
                    Aún no tienes plantillas guardadas.
                  </div>
                ) : (
                  <div className="divide-y divide-[#E2E8F0]">
                    {templates.slice(0, 4).map((tpl) => (
                      <div
                        key={tpl.id}
                        className="px-4 py-2.5 flex items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenTemplateInEditor(tpl.id)}
                          className="min-w-0 text-left flex-1 group cursor-pointer"
                        >
                          <div className="text-[13px] font-medium text-[#0F172A] group-hover:underline truncate">
                            {tpl.name}
                          </div>
                          <div className="text-[11px] text-[#64748B] truncate">
                            {tpl.subject}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onUseTemplateInSend(tpl.id)}
                          className="px-2.5 py-1 text-[11px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-md hover:border-[#0F172A] whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Usar
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
