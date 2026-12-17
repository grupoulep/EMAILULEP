import type { User } from 'firebase/auth';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CommandPalette } from './components/CommandPalette';
import { ConnectionPanel } from './components/ConnectionPanel';
import { FoldersPanel } from './components/FoldersPanel';
import {
  GoogleIconGradientDefs,
  I8BrandMail,
  I8Clock,
  I8Close,
  I8ErrorCircle,
  I8InfoCircle,
  I8SuccessCircle,
} from './components/Icons8';
import { OverviewPanel } from './components/OverviewPanel';
import { PublicSurveyView } from './components/PublicSurveyView';
import { RegisterUsersPanel } from './components/RegisterUsersPanel';
import { SendPanel } from './components/SendPanel';
import { Sidebar } from './components/Sidebar';
import { SignaturesPanel } from './components/SignaturesPanel';
import { SurveyPanel } from './components/SurveyPanel';
import { TemplatesPanel } from './components/TemplatesPanel';
import { WorkspaceLoader } from './components/WorkspaceLoader';
import type {
  AuditLogEntry,
  CampaignRecord,
  GmailAccountInfo,
  QueueState,
  SidebarSection,
} from './types';
import { api } from './utils/api';
import { clientDispatchEngine } from './utils/clientDispatchEngine';
import { formatUserFriendlyFirestoreError } from './utils/firebase';
import {
  persistAuditLogs,
  subscribeWorkspaceData,
  updateCampaignProgressDoc,
  type WorkspaceLoadProgress,
  type WorkspaceSnapshot,
} from './utils/firestoreDb';
import {
  clearGmailAccessToken,
  connectGmailAccount,
  disconnectGmailAccount,
  initGmailAuth,
} from './utils/gmailAuth';
import {
  dismissSaveStatus,
  hasPendingCloudWrites,
  subscribeSaveStatus,
  type SaveStatusSnapshot,
} from './utils/saveStatus';
import { getActiveSignature } from './utils/signatureHtml';
import { getPublicSurveyTokenFromLocation } from './utils/surveyFields';

interface ToastNotification {
  id: number;
  message: string;
  tone: 'success' | 'error' | 'info';
}

const EMPTY_QUEUE: QueueState = {
  isRunning: false,
  isPaused: false,
  activeCampaignId: null,
  activeTemplateId: null,
  activeTemplateName: null,
  currentJobId: null,
  intervalMs: 1500,
  nextDispatchAt: null,
  startedAt: null,
  jobs: [],
};

function mergeAuditLogs(
  persisted: AuditLogEntry[],
  sessionLogs: AuditLogEntry[],
): AuditLogEntry[] {
  const byId = new Map<string, AuditLogEntry>();
  for (const item of persisted) {
    byId.set(item.id, item);
  }
  for (const item of sessionLogs) {
    if (!byId.has(item.id)) {
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values()).sort((a, b) =>
    b.timestamp.localeCompare(a.timestamp),
  );
}


export default function App() {
  const [publicSurveyToken] = useState<string | null>(() =>
    getPublicSurveyTokenFromLocation(),
  );

  // Exclusive survey link mode: ONLY renders the survey form — zero access to the rest of the platform
  if (publicSurveyToken) {
    return <PublicSurveyView surveyId={publicSurveyToken} />;
  }

  return <MainWorkspace />;
}

function MainWorkspace() {
  const [activeSection, setActiveSection] =
    useState<SidebarSection>('inicio');
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);

  const [workspaceData, setWorkspaceData] = useState<WorkspaceSnapshot | null>(
    null,
  );
  const [loadProgress, setLoadProgress] = useState<WorkspaceLoadProgress>({
    percent: 1,
    loadedCount: 0,
    totalCount: 7,
    currentLabel: 'Verificando sesión...',
    isSyncingBackground: false,
  });
  const [loaderCompleted, setLoaderCompleted] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [queueState, setQueueState] = useState<QueueState>(EMPTY_QUEUE);
  const [sessionAuditLogs, setSessionAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);

  const [sheetFolderFilter, setSheetFolderFilter] = useState<string | null>(
    null,
  );
  const [sheetSearchQuery, setSheetSearchQuery] = useState<string>('');
  const [sheetQuickFilter, setSheetQuickFilter] = useState<
    'all' | 'excluded' | 'issues'
  >('all');
  const [sheetNavNonce, setSheetNavNonce] = useState(0);
  const [templateInitialId, setTemplateInitialId] = useState<string | null>(
    null,
  );
  const [templateNavNonce, setTemplateNavNonce] = useState(0);
  const [sendFolderPreselect, setSendFolderPreselect] = useState<string | null>(
    null,
  );
  const [sendUserIdsPreselect, setSendUserIdsPreselect] = useState<
    string[] | null
  >(null);
  const [sendTemplatePreselect, setSendTemplatePreselect] = useState<
    string | null
  >(null);
  const [sendCampaignPreselect, setSendCampaignPreselect] =
    useState<CampaignRecord | null>(null);
  const [missingCellsHighlight, setMissingCellsHighlight] = useState<Record<
    string,
    string[]
  > | null>(null);
  const [toast, setToast] = useState<ToastNotification | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatusSnapshot>({
    state: 'idle',
    message: '',
    updatedAt: 0,
  });

  useEffect(() => {
    return subscribeSaveStatus(setSaveStatus);
  }, []);

  const queueIsRunningRef = useRef(false);
  queueIsRunningRef.current = queueState.isRunning;

  // Warn before closing/reloading if a cloud write or live email campaign is still running
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasPendingCloudWrites() || queueIsRunningRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  // Global Ctrl+K / Cmd+K shortcut for instant search & navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Google Gmail client-side session (access token kept strictly in memory)
  const [gmailAccount, setGmailAccount] = useState<GmailAccountInfo | null>(
    null,
  );
  const [gmailToken, setGmailToken] = useState<string | null>(null);
  const [isConnectingGmail, setIsConnectingGmail] = useState(false);
  const lastCampaignSyncKeyRef = useRef<string>('');

  const notify = useCallback(
    (message: string, tone: 'success' | 'error' | 'info' = 'info') => {
      const id = Date.now();
      setToast({ id, message, tone });
      setTimeout(() => {
        setToast((current) => (current?.id === id ? null : current));
      }, 4200);
    },
    [],
  );

  useEffect(() => {
    const unsubscribe = initGmailAuth(({ user, account, token }) => {
      setAuthUser(user);
      setGmailAccount(account);
      setGmailToken(token);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  const handleConnectGmail = useCallback(async () => {
    setIsConnectingGmail(true);
    try {
      const result = await connectGmailAccount();
      setAuthUser(result.user);
      setGmailAccount(result.account);
      setGmailToken(result.accessToken);
      notify(
        `Cuenta conectada: ${result.account.email || 'Google'}.`,
        'success',
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo conectar la cuenta.';
      if (!msg.includes('popup-closed-by-user')) {
        notify(msg, 'error');
      }
    } finally {
      setIsConnectingGmail(false);
    }
  }, [notify]);

  const handleDisconnectGmail = useCallback(async () => {
    try {
      clearGmailAccessToken();
      await api.disconnectGmailServer().catch(() => {});
      setGmailAccount(null);
      setGmailToken(null);
      notify('Sesión de envío desconectada.', 'info');
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : 'No se pudo desconectar la cuenta.',
        'error',
      );
    }
  }, [notify]);

  const handleSignOutWorkspace = useCallback(async () => {
    try {
      await api.disconnectGmailServer().catch(() => {});
      await disconnectGmailAccount();
      setGmailAccount(null);
      setGmailToken(null);
      setWorkspaceData(null);
      setLoaderCompleted(false);
      notify('Sesión cerrada correctamente.', 'info');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'No se pudo cerrar sesión.',
        'error',
      );
    }
  }, [notify]);

  const authUid = authUser?.uid ?? null;
  const hasWorkspaceDataRef = useRef(false);
  hasWorkspaceDataRef.current = Boolean(workspaceData);

  const handleRetryLoad = useCallback(() => {
    setLoadError(null);
    setWorkspaceData(null);
    setLoaderCompleted(false);
    setLoadProgress({
      percent: 12,
      loadedCount: 0,
      totalCount: 7,
      currentLabel: 'Reconectando con la nube...',
      isSyncingBackground: false,
    });
    setReloadNonce((n) => n + 1);
  }, []);

  // Subscribe to persistent workspace data keyed by primitive UID so reconnecting Gmail never tears down listeners or wipes cache
  useEffect(() => {
    if (!authReady) return;
    if (!authUid) {
      setWorkspaceData(null);
      setLoaderCompleted(false);
      setLoadError(null);
      return;
    }

    setLoadError(null);
    setLoadProgress({
      percent: 25,
      loadedCount: 0,
      totalCount: 7,
      currentLabel: 'Conectando con la nube...',
      isSyncingBackground: false,
    });
    const unsubscribe = subscribeWorkspaceData(
      authUid,
      (snapshot) => {
        setWorkspaceData(snapshot);
        setLoadError(null);
      },
      (err) => {
        const friendly = formatUserFriendlyFirestoreError(
          err,
          'No se pudo sincronizar la información de tu cuenta con la nube.',
        );
        setLoadError(friendly);
        if (hasWorkspaceDataRef.current) {
          notify(friendly, 'error');
        }
      },
      (progress) => {
        setLoadProgress(progress);
      },
    );

    return () => unsubscribe();
  }, [authReady, authUid, reloadNonce, notify]);

  // Subscribe to live client dispatch queue events and persist completed audit logs & campaign metrics
  useEffect(() => {
    if (!authUid) return;
    return clientDispatchEngine.subscribe(({ queue, auditLogs }) => {
      setQueueState(queue);
      if (auditLogs.length > 0) {
        setSessionAuditLogs(auditLogs);
        void persistAuditLogs(auditLogs).catch(() => {});
      }

      if (queue.activeCampaignId && queue.jobs.length > 0) {
        const sentCount = queue.jobs.filter(
          (j) => j.status === 'entregado',
        ).length;
        const errorCount = queue.jobs.filter(
          (j) => j.status === 'error',
        ).length;
        const inTransitCount = queue.jobs.filter(
          (j) => j.status === 'en_transito',
        ).length;
        const pendingCount = queue.jobs.filter(
          (j) => j.status === 'pendiente' || j.status === 'enviando',
        ).length;
        const processedCount = sentCount + errorCount + inTransitCount;

        const status = queue.isPaused
          ? 'pausada'
          : queue.isRunning
            ? 'en_curso'
            : pendingCount > 0
              ? 'cancelada'
              : 'completada';
        const isTerminal = status === 'completada' || status === 'cancelada';

        // Persist on terminal state, pause, or every 5 completed jobs to keep Firestore writes low
        const shouldSync =
          isTerminal ||
          status === 'pausada' ||
          (processedCount > 0 && processedCount % 5 === 0);

        if (shouldSync) {
          const syncKey = `${queue.activeCampaignId}:${sentCount}:${errorCount}:${inTransitCount}:${status}`;
          if (lastCampaignSyncKeyRef.current !== syncKey) {
            lastCampaignSyncKeyRef.current = syncKey;
            void updateCampaignProgressDoc(queue.activeCampaignId, {
              sentCount,
              errorCount,
              inTransitCount,
              status,
              completedAt: isTerminal ? new Date().toISOString() : null,
            }).catch(() => {});
          }
        }
      }
    });
  }, [authUid]);

  // Initial auth hydration with real 1–100% progress bar
  if (!authReady) {
    return (
      <WorkspaceLoader
        phase="auth"
        targetPercent={22}
        loadedCount={0}
        totalCount={7}
        statusLabel="Verificando sesión de Google..."
        isDataReady={false}
        onRetry={() => window.location.reload()}
      />
    );
  }

  // Sign-in screen so every user's contacts, folders, and templates stay private & persisted
  if (!authUser) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white p-6">
        <GoogleIconGradientDefs />
        <div className="max-w-md w-full bg-white border border-[#CBD5E1] rounded-2xl p-8 text-center space-y-6">
          <div className="flex flex-col items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-white border border-[#CBD5E1] flex items-center justify-center">
              <I8BrandMail className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-[20px] font-bold tracking-tight text-[#0F172A]">
                EMAIL ULEP
              </h1>
              <p className="text-[13px] text-[#475569] leading-relaxed">
                Inicia sesión con tu cuenta de Google para acceder a tus
                contactos, carpetas, plantillas y envíos guardados de forma
                permanente.
              </p>
            </div>
          </div>

          <div className="border-t border-[#E2E8F0] pt-5 space-y-3">
            <button
              type="button"
              onClick={() => void handleConnectGmail()}
              disabled={isConnectingGmail}
              className="w-full h-11 inline-flex items-center justify-center gap-3 px-5 rounded-lg bg-white border border-[#0F172A] text-[#0F172A] text-[14px] font-medium hover:border-[#0F172A] hover:shadow-sm disabled:opacity-50 transition-all cursor-pointer"
            >
              <svg
                viewBox="0 0 24 24"
                className="w-5 h-5 shrink-0"
                aria-hidden="true"
              >
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                />
              </svg>
              <span>
                {isConnectingGmail
                  ? 'Conectando cuenta...'
                  : 'Continuar con Google'}
              </span>
            </button>
          </div>
        </div>

        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 right-5 z-50 max-w-md flex items-center gap-2.5 px-4 py-3 rounded-lg bg-white border border-[#94A3B8] text-[#0F172A] text-[13px] shadow-lg"
          >
            {toast.tone === 'error' ? (
              <I8ErrorCircle className="h-4 w-4 shrink-0" />
            ) : (
              <I8InfoCircle className="h-4 w-4 shrink-0" />
            )}
            <span className="leading-snug">{toast.message}</span>
          </div>
        )}
      </div>
    );
  }

  if (loadError && !workspaceData) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white p-6">
        <GoogleIconGradientDefs />
        <div className="max-w-md w-full bg-white border border-[#CBD5E1] rounded-xl p-6 text-center space-y-3">
          <I8ErrorCircle className="h-9 w-9 mx-auto" />
          <h1 className="text-[16px] font-bold text-[#0F172A]">
            No se pudo cargar tu espacio de trabajo
          </h1>
          <p className="text-[13px] text-[#475569]">
            {loadError || 'Verifica tu conexión e intenta nuevamente.'}
          </p>
          <button
            type="button"
            onClick={handleRetryLoad}
            className="px-4 py-2 text-[13px] font-medium text-white bg-[#0F172A] rounded-lg hover:bg-[#1E293B] cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  if (!workspaceData || !loaderCompleted) {
    return (
      <WorkspaceLoader
        phase="data"
        targetPercent={workspaceData ? 100 : loadProgress.percent}
        loadedCount={loadProgress.loadedCount}
        totalCount={loadProgress.totalCount}
        statusLabel={
          workspaceData ? '¡Datos listos!' : loadProgress.currentLabel
        }
        isDataReady={Boolean(workspaceData)}
        onComplete={() => setLoaderCompleted(true)}
        onRetry={handleRetryLoad}
      />
    );
  }

  const mergedAuditLogs = mergeAuditLogs(
    workspaceData.auditLogs,
    sessionAuditLogs,
  );
  const activeSignature = getActiveSignature(workspaceData.signatures);
  const senderAccount: GmailAccountInfo | null =
    gmailAccount ??
    (authUser
      ? {
          email: authUser.email ?? '',
          displayName: authUser.displayName,
          photoURL: authUser.photoURL,
        }
      : null);

  return (
    <div className="min-h-screen h-screen flex bg-white text-[#0F172A] overflow-hidden">
      <GoogleIconGradientDefs />

      <Sidebar
        activeSection={activeSection}
        onSelectSection={(sec) => {
          setActiveSection(sec);
          if (sec !== 'registrar') {
            setSheetFolderFilter(null);
            setSheetSearchQuery('');
            setSheetQuickFilter('all');
          }
        }}
        userCount={workspaceData.users.length}
        surveyCount={
          workspaceData.surveys.filter(
            (s) =>
              s.isActive &&
              new Date(s.expiresAt).getTime() > Date.now() &&
              (s.maxUses === 0 || s.usesCount < s.maxUses),
          ).length
        }
        folderCount={workspaceData.folders.length}
        templateCount={workspaceData.templates.length}
        signatureCount={workspaceData.signatures.length}
        hasActiveSignature={Boolean(activeSignature)}
        queue={queueState}
        gmailAccount={gmailAccount}
        accountEmail={authUser?.email ?? null}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        onSignOut={() => void handleSignOutWorkspace()}
        mobileOpen={mobileMenuOpen}
        onToggleMobile={() => setMobileMenuOpen((v) => !v)}
      />

      <main className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden bg-white">
        {activeSection === 'inicio' && (
          <OverviewPanel
            users={workspaceData.users}
            folders={workspaceData.folders}
            templates={workspaceData.templates}
            signatures={workspaceData.signatures}
            surveys={workspaceData.surveys}
            campaigns={workspaceData.campaigns}
            auditLogs={mergedAuditLogs}
            queue={queueState}
            gmailAccount={gmailAccount}
            gmailToken={gmailToken}
            onNavigate={(sec) => setActiveSection(sec)}
            onConnectGmail={handleConnectGmail}
            onOpenHygieneIssues={() => {
              setMissingCellsHighlight(null);
              setSheetFolderFilter('all');
              setSheetSearchQuery('');
              setSheetQuickFilter('issues');
              setSheetNavNonce((n) => n + 1);
              setActiveSection('registrar');
            }}
            onOpenTemplateInEditor={(templateId) => {
              setTemplateInitialId(templateId);
              setTemplateNavNonce((n) => n + 1);
              setActiveSection('plantillas');
            }}
            onUseTemplateInSend={(templateId) => {
              setSendTemplatePreselect(templateId);
              setActiveSection('enviar');
            }}
            onRepeatCampaignInSend={(campaign) => {
              setSendCampaignPreselect(campaign);
              setActiveSection('enviar');
            }}
            onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          />
        )}

        {activeSection === 'registrar' && (
          <RegisterUsersPanel
            key={`${sheetFolderFilter ?? 'all'}-${sheetNavNonce}`}
            users={workspaceData.users}
            folders={workspaceData.folders}
            initialFolderFilter={sheetFolderFilter ?? 'all'}
            initialSearchQuery={sheetSearchQuery}
            initialQuickFilter={sheetQuickFilter}
            highlightMissingCells={missingCellsHighlight}
            onClearMissingHighlight={() => setMissingCellsHighlight(null)}
            onOpenSurvey={() => setActiveSection('encuesta')}
            onSendToUsers={(userIds) => {
              setSendUserIdsPreselect(userIds);
              setActiveSection('enviar');
            }}
            onNotify={notify}
          />
        )}

        {activeSection === 'encuesta' && (
          <SurveyPanel
            surveys={workspaceData.surveys}
            folders={workspaceData.folders}
            users={workspaceData.users}
            onGoToUsers={() => setActiveSection('registrar')}
            onNotify={notify}
          />
        )}

        {activeSection === 'carpetas' && (
          <FoldersPanel
            folders={workspaceData.folders}
            users={workspaceData.users}
            onOpenFolderInSheet={(folderId) => {
              setMissingCellsHighlight(null);
              setSheetSearchQuery('');
              setSheetQuickFilter('all');
              setSheetFolderFilter(folderId);
              setSheetNavNonce((n) => n + 1);
              setActiveSection('registrar');
            }}
            onSendToFolder={(folderId) => {
              setSendFolderPreselect(folderId);
              setActiveSection('enviar');
            }}
            onNotify={notify}
          />
        )}

        {activeSection === 'plantillas' && (
          <TemplatesPanel
            key={`tpl-${templateNavNonce}`}
            templates={workspaceData.templates}
            signatures={workspaceData.signatures}
            users={workspaceData.users}
            initialTemplateId={templateInitialId}
            senderAccount={senderAccount}
            gmailAccount={gmailAccount}
            gmailToken={gmailToken}
            onConnectGmail={handleConnectGmail}
            onGoToSignatures={() => setActiveSection('firmas')}
            onUseInSend={(templateId) => {
              setSendTemplatePreselect(templateId);
              setActiveSection('enviar');
            }}
            onNotify={notify}
          />
        )}

        {activeSection === 'firmas' && (
          <SignaturesPanel
            signatures={workspaceData.signatures}
            users={workspaceData.users}
            senderAccount={senderAccount}
            onGoToSend={() => setActiveSection('enviar')}
            onNotify={notify}
          />
        )}

        {activeSection === 'enviar' && (
          <SendPanel
            users={workspaceData.users}
            folders={workspaceData.folders}
            templates={workspaceData.templates}
            signatures={workspaceData.signatures}
            campaigns={workspaceData.campaigns}
            queue={queueState}
            auditLogs={mergedAuditLogs}
            preselectedFolderId={sendFolderPreselect}
            onClearPreselectedFolder={() => setSendFolderPreselect(null)}
            preselectedUserIds={sendUserIdsPreselect}
            onClearPreselectedUsers={() => setSendUserIdsPreselect(null)}
            preselectedTemplateId={sendTemplatePreselect}
            onClearPreselectedTemplate={() => setSendTemplatePreselect(null)}
            preselectedCampaign={sendCampaignPreselect}
            onClearPreselectedCampaign={() => setSendCampaignPreselect(null)}
            onGoToTemplates={() => setActiveSection('plantillas')}
            onGoToSignatures={() => setActiveSection('firmas')}
            onGoToConnection={() => setActiveSection('conexion')}
            onFixMissingFields={(missingMap) => {
              setSheetFolderFilter('all');
              setSheetSearchQuery('');
              setSheetQuickFilter('all');
              setMissingCellsHighlight(missingMap);
              setSheetNavNonce((n) => n + 1);
              setActiveSection('registrar');
            }}
            gmailAccount={gmailAccount}
            gmailToken={gmailToken}
            onConnectGmail={handleConnectGmail}
            onNotify={notify}
          />
        )}

        {activeSection === 'conexion' && (
          <ConnectionPanel
            gmailAccount={gmailAccount}
            gmailToken={gmailToken}
            isConnecting={isConnectingGmail}
            onConnect={handleConnectGmail}
            onDisconnect={handleDisconnectGmail}
            onGoToSend={() => setActiveSection('enviar')}
            onNotify={notify}
          />
        )}
      </main>

      <CommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        users={workspaceData.users}
        folders={workspaceData.folders}
        templates={workspaceData.templates}
        signatures={workspaceData.signatures}
        onNavigate={(sec) => setActiveSection(sec)}
        onSelectContact={(user) => {
          setMissingCellsHighlight(null);
          setSheetFolderFilter('all');
          setSheetQuickFilter('all');
          setSheetSearchQuery(user.email || user.fullName);
          setSheetNavNonce((n) => n + 1);
          setActiveSection('registrar');
        }}
        onSendToContact={(user) => {
          setSendUserIdsPreselect([user.id]);
          setActiveSection('enviar');
        }}
        onOpenFolderInSheet={(folderId) => {
          setMissingCellsHighlight(null);
          setSheetSearchQuery('');
          setSheetQuickFilter('all');
          setSheetFolderFilter(folderId);
          setSheetNavNonce((n) => n + 1);
          setActiveSection('registrar');
        }}
        onSendToFolder={(folderId) => {
          setSendFolderPreselect(folderId);
          setActiveSection('enviar');
        }}
        onOpenTemplate={(templateId) => {
          setTemplateInitialId(templateId);
          setTemplateNavNonce((n) => n + 1);
          setActiveSection('plantillas');
        }}
        onUseTemplateInSend={(templateId) => {
          setSendTemplatePreselect(templateId);
          setActiveSection('enviar');
        }}
      />

      {/* Small Persistent-Feedback Auto-Save or Background Sync Message */}
      {(saveStatus.state !== 'idle' || loadProgress.isSyncingBackground) && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white text-[12px] font-medium shadow-md border transition-opacity ${
            saveStatus.state === 'error'
              ? 'border-[#DC2626] text-[#DC2626]'
              : saveStatus.state === 'saved'
                ? 'border-[#16A34A] text-[#0F172A]'
                : 'border-[#2563EB] text-[#0F172A]'
          }`}
        >
          {(saveStatus.state === 'saving' ||
            (saveStatus.state === 'idle' &&
              loadProgress.isSyncingBackground)) && (
            <I8Clock className="h-3.5 w-3.5 shrink-0 animate-spin" />
          )}
          {saveStatus.state === 'saved' && (
            <I8SuccessCircle className="h-3.5 w-3.5 shrink-0" />
          )}
          {saveStatus.state === 'error' && (
            <I8ErrorCircle className="h-3.5 w-3.5 shrink-0" />
          )}
          <span className="whitespace-nowrap">
            {saveStatus.state !== 'idle'
              ? saveStatus.message
              : 'Sincronizando datos con la nube...'}
          </span>
          {saveStatus.state === 'error' && (
            <button
              type="button"
              onClick={dismissSaveStatus}
              className="ml-1 hover:opacity-80 shrink-0"
              aria-label="Cerrar mensaje de guardado"
            >
              <I8Close className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-md flex items-center gap-2.5 px-4 py-3 rounded-lg bg-white border border-[#94A3B8] text-[#0F172A] text-[13px] shadow-lg"
        >
          {toast.tone === 'success' && (
            <I8SuccessCircle className="h-4 w-4 shrink-0" />
          )}
          {toast.tone === 'error' && (
            <I8ErrorCircle className="h-4 w-4 shrink-0" />
          )}
          {toast.tone === 'info' && (
            <I8InfoCircle className="h-4 w-4 shrink-0" />
          )}
          <span className="leading-snug">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="ml-2 hover:opacity-80 shrink-0"
            aria-label="Cerrar aviso"
          >
            <I8Close className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
