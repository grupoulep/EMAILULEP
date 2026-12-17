import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Query,
  type QuerySnapshot,
} from 'firebase/firestore';
import type {
  AuditLogEntry,
  CampaignRecord,
  CampaignStatus,
  ClientStatus,
  ClientUser,
  EmailSignature,
  EmailTemplate,
  Folder,
  SurveyFieldKey,
  SurveyLink,
} from '../types';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { SURVEY_FIELD_KEYS_SET } from './surveyFields';

const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const MAX_FOLDER_IDS = 50;
const MAX_RICH_HTML_BYTES = 700000;

// In-memory snapshot mirrors for local lookups & sequential ID generation
let cachedFolders: Folder[] = [];
let cachedUsers: ClientUser[] = [];
let cachedTemplates: EmailTemplate[] = [];
let cachedSignatures: EmailSignature[] = [];
let cachedSurveys: SurveyLink[] = [];
let cachedCampaigns: CampaignRecord[] = [];
let cachedAuditLogs: AuditLogEntry[] = [];
const pendingAuditSaveIds = new Set<string>();
const workspaceListeners = new Set<(data: WorkspaceSnapshot) => void>();

function emitWorkspaceSnapshot(): void {
  const snapshot: WorkspaceSnapshot = {
    folders: [...cachedFolders],
    users: [...cachedUsers],
    templates: [...cachedTemplates],
    signatures: [...cachedSignatures],
    surveys: [...cachedSurveys],
    campaigns: [...cachedCampaigns],
    auditLogs: [...cachedAuditLogs],
  };
  for (const listener of workspaceListeners) {
    listener(snapshot);
  }
}

function upsertById<T extends { id: string }>(
  list: T[],
  item: T,
  sortFn: (a: T, b: T) => number,
): T[] {
  const idx = list.findIndex((entry) => entry.id === item.id);
  const next =
    idx >= 0
      ? list.map((entry, i) => (i === idx ? item : entry))
      : [...list, item];
  return next.sort(sortFn);
}

function requireUid(): string {
  const user = auth.currentUser;
  if (!user?.uid) {
    throw new Error('Debes iniciar sesión con Google para guardar cambios en la nube.');
  }
  if (user.emailVerified === false) {
    throw new Error(
      'Tu cuenta de Google necesita correo verificado para guardar cambios en la base de datos.',
    );
  }
  return user.uid;
}

function clampString(value: unknown, maxLen: number): string {
  return String(value ?? '').slice(0, maxLen);
}

function clampTrimmed(value: unknown, maxLen: number): string {
  return String(value ?? '').trim().slice(0, maxLen);
}

function validateRichHtmlSize(raw: unknown, label: string): string {
  const html = String(raw ?? '');
  const utf8Bytes = new TextEncoder().encode(html).length;
  if (html.length > 750000 || utf8Bytes > MAX_RICH_HTML_BYTES) {
    throw new Error(
      `${label} supera el límite de 700 KB de la base de datos en la nube. Reduce el tamaño o cantidad de imágenes incrustadas.`,
    );
  }
  return html;
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val.length > 0) {
    return val;
  }
  return new Date().toISOString();
}

function normalizeStatus(raw: unknown): ClientStatus {
  const val = String(raw ?? '').toLowerCase();
  if (val === 'pendiente' || val === 'inactivo') return val;
  return 'activo';
}

function normalizeAccentColor(raw: unknown): string {
  const val = String(raw ?? '').trim();
  return HEX_COLOR_PATTERN.test(val) ? val : '#1D4ED8';
}

function normalizeFolderIds(
  rawIds: unknown,
  validFolderIds?: Set<string>,
): string[] {
  if (!Array.isArray(rawIds)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawIds) {
    const id = String(item ?? '').trim();
    if (!id || !ID_PATTERN.test(id) || id.length > 128) continue;
    if (validFolderIds && !validFolderIds.has(id)) continue;
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
      if (out.length >= MAX_FOLDER_IDS) break;
    }
  }
  return out;
}

function makeUniqueId(prefix: string, existingIds: string[]): string {
  let maxNum = 0;
  for (const id of existingIds) {
    const match = id.match(/^([A-Z]+)-(\d+)$/);
    if (match && match[1] === prefix) {
      const num = Number.parseInt(match[2], 10);
      if (num > maxNum) maxNum = num;
    }
  }
  const padLength = prefix === 'AUD' ? 5 : prefix === 'USR' ? 4 : 3;
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}-${String(maxNum + 1).padStart(padLength, '0')}-${suffix}`;
}

function mapFolderDoc(data: DocumentData, docId: string): Folder {
  return {
    id: String(data.id ?? docId),
    name: String(data.name ?? ''),
    description: String(data.description ?? ''),
    parentId: typeof data.parentId === 'string' ? data.parentId : null,
    accentColor: normalizeAccentColor(data.accentColor),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapContactDoc(data: DocumentData, docId: string): ClientUser {
  return {
    id: String(data.id ?? docId),
    fullName: String(data.fullName ?? ''),
    email: String(data.email ?? ''),
    company: String(data.company ?? ''),
    phone: String(data.phone ?? ''),
    role: String(data.role ?? ''),
    department: String(data.department ?? ''),
    city: String(data.city ?? ''),
    country: String(data.country ?? ''),
    address: String(data.address ?? ''),
    documentId: String(data.documentId ?? ''),
    customField1: String(data.customField1 ?? ''),
    customField2: String(data.customField2 ?? ''),
    customField3: String(data.customField3 ?? ''),
    folderIds: Array.isArray(data.folderIds)
      ? data.folderIds.map((x) => String(x)).filter(Boolean)
      : [],
    status: normalizeStatus(data.status),
    excluded: Boolean(data.excluded),
    notes: String(data.notes ?? ''),
    surveyId: typeof data.surveyId === 'string' ? data.surveyId : null,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function normalizeSurveyFields(raw: unknown): SurveyFieldKey[] {
  if (!Array.isArray(raw)) return ['fullName', 'email'];
  const seen = new Set<SurveyFieldKey>();
  const out: SurveyFieldKey[] = [];
  for (const item of raw) {
    const key = String(item ?? '') as SurveyFieldKey;
    if (SURVEY_FIELD_KEYS_SET.has(key) && !seen.has(key)) {
      seen.add(key);
      out.push(key);
      if (out.length >= 14) break;
    }
  }
  if (!seen.has('email')) {
    out.unshift('email');
  }
  return out;
}

function normalizeSurveyRequiredFields(
  raw: unknown,
  includedFields: SurveyFieldKey[],
): SurveyFieldKey[] {
  const includedSet = new Set<SurveyFieldKey>(includedFields);
  const out: SurveyFieldKey[] = [];
  const seen = new Set<SurveyFieldKey>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const key = String(item ?? '') as SurveyFieldKey;
      if (includedSet.has(key) && !seen.has(key)) {
        seen.add(key);
        out.push(key);
      }
    }
  }
  if (includedSet.has('email') && !seen.has('email')) {
    out.unshift('email');
  }
  return out;
}

function mapSurveyDoc(data: DocumentData, docId: string): SurveyLink {
  const fields = normalizeSurveyFields(data.fields);
  const requiredFields = normalizeSurveyRequiredFields(
    data.requiredFields,
    fields,
  );
  const rawMaxUses = Number(data.maxUses ?? 0);
  const maxUses =
    Number.isFinite(rawMaxUses) && rawMaxUses >= 0
      ? Math.min(100000, Math.trunc(rawMaxUses))
      : 0;
  const rawUsesCount = Number(data.usesCount ?? 0);
  const usesCount =
    Number.isFinite(rawUsesCount) && rawUsesCount >= 0
      ? Math.min(1000000, Math.trunc(rawUsesCount))
      : 0;
  return {
    id: String(data.id ?? docId),
    title: String(data.title ?? 'Registro de datos'),
    description: String(data.description ?? ''),
    fields,
    requiredFields,
    folderIds: normalizeFolderIds(data.folderIds),
    isActive: data.isActive !== false,
    maxUses,
    usesCount,
    expiresAt: toIsoString(data.expiresAt),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapTemplateDoc(data: DocumentData, docId: string): EmailTemplate {
  return {
    id: String(data.id ?? docId),
    name: String(data.name ?? ''),
    subject: String(data.subject ?? ''),
    body: String(data.body ?? ''),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapSignatureDoc(data: DocumentData, docId: string): EmailSignature {
  return {
    id: String(data.id ?? docId),
    name: String(data.name ?? ''),
    body: String(data.body ?? ''),
    isDefault: Boolean(data.isDefault),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapAuditDoc(data: DocumentData, docId: string): AuditLogEntry {
  const checks = (data.checks ?? {}) as Record<string, unknown>;
  const rawStatus = String(data.status ?? 'error');
  const status: AuditLogEntry['status'] =
    rawStatus === 'exito' || rawStatus === 'en_transito' ? rawStatus : 'error';

  return {
    id: String(data.id ?? docId),
    campaignId: String(data.campaignId ?? ''),
    jobId: String(data.jobId ?? ''),
    recipientId: String(data.recipientId ?? ''),
    recipientName: String(data.recipientName ?? ''),
    recipientEmail: String(data.recipientEmail ?? ''),
    folderName: String(data.folderName ?? 'Sin carpeta'),
    templateId: String(data.templateId ?? ''),
    templateName: String(data.templateName ?? ''),
    status,
    attempt: Number(data.attempt ?? 1),
    timestamp: String(data.timestamp ?? toIsoString(data.createdAt)),
    delayAppliedMs: Number(data.delayAppliedMs ?? 1500),
    errorMessage:
      typeof data.errorMessage === 'string' ? data.errorMessage : null,
    checks: {
      emailSyntaxValid: Boolean(checks.emailSyntaxValid),
      domainReachable: Boolean(checks.domainReachable),
      templateVariablesResolved: Boolean(checks.templateVariablesResolved),
      cadenceIntervalMs: Number(checks.cadenceIntervalMs ?? 1500),
      smtpCode: String(checks.smtpCode ?? ''),
      payloadBytes: Number(checks.payloadBytes ?? 0),
    },
  };
}

function mapCampaignDoc(data: DocumentData, docId: string): CampaignRecord {
  const rawStatus = String(data.status ?? 'completada');
  const status: CampaignStatus =
    rawStatus === 'en_curso' ||
    rawStatus === 'pausada' ||
    rawStatus === 'cancelada'
      ? rawStatus
      : 'completada';
  return {
    id: String(data.id ?? docId),
    templateId: String(data.templateId ?? ''),
    templateName: String(data.templateName ?? ''),
    signatureId: typeof data.signatureId === 'string' ? data.signatureId : null,
    signatureName:
      typeof data.signatureName === 'string' ? data.signatureName : null,
    folderIds: normalizeFolderIds(data.folderIds),
    folderNames: Array.isArray(data.folderNames)
      ? data.folderNames.map((x) => clampString(x, 120)).slice(0, 50)
      : [],
    userIds: Array.isArray(data.userIds)
      ? data.userIds
          .map((x) => String(x).trim())
          .filter((id) => Boolean(id) && ID_PATTERN.test(id) && id.length <= 128)
          .slice(0, 200)
      : [],
    includeSubfolders: data.includeSubfolders !== false,
    attachmentNames: Array.isArray(data.attachmentNames)
      ? data.attachmentNames.map((x) => clampString(x, 200)).slice(0, 10)
      : [],
    senderEmail: String(data.senderEmail ?? ''),
    totalRecipients: Math.max(0, Number(data.totalRecipients ?? 0)),
    sentCount: Math.max(0, Number(data.sentCount ?? 0)),
    errorCount: Math.max(0, Number(data.errorCount ?? 0)),
    inTransitCount: Math.max(0, Number(data.inTransitCount ?? 0)),
    skippedExcludedCount: Math.max(0, Number(data.skippedExcludedCount ?? 0)),
    status,
    startedAt: String(data.startedAt ?? toIsoString(data.createdAt)),
    completedAt: typeof data.completedAt === 'string' ? data.completedAt : null,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export interface WorkspaceSnapshot {
  folders: Folder[];
  users: ClientUser[];
  templates: EmailTemplate[];
  signatures: EmailSignature[];
  surveys: SurveyLink[];
  campaigns: CampaignRecord[];
  auditLogs: AuditLogEntry[];
}

export interface WorkspaceLoadProgress {
  percent: number;
  loadedCount: number;
  totalCount: number;
  currentLabel: string;
  isSyncingBackground: boolean;
}

export function getCachedWorkspaceData(): WorkspaceSnapshot {
  return {
    folders: cachedFolders,
    users: cachedUsers,
    templates: cachedTemplates,
    signatures: cachedSignatures,
    surveys: cachedSurveys,
    campaigns: cachedCampaigns,
    auditLogs: cachedAuditLogs,
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

async function fetchCollectionFast(
  q: Query<DocumentData>,
  timeoutMs = 5500,
): Promise<{ snap: QuerySnapshot<DocumentData>; fromServer: boolean }> {
  try {
    const snap = await withTimeout(getDocsFromServer(q), timeoutMs);
    return { snap, fromServer: true };
  } catch {
    // Fallback to cache-first getDocs so offline or slow links never stall
    const snap = await withTimeout(getDocs(q), 3000);
    return { snap, fromServer: !snap.metadata.fromCache };
  }
}

export function subscribeWorkspaceData(
  ownerId: string,
  onUpdate: (data: WorkspaceSnapshot) => void,
  onError?: (err: Error) => void,
  onProgress?: (progress: WorkspaceLoadProgress) => void,
): () => void {
  let isDisposed = false;
  let hasEmittedInitial = false;

  const collectionsMeta = [
    { key: 'folders', label: 'Carpetas' },
    { key: 'contacts', label: 'Contactos' },
    { key: 'templates', label: 'Plantillas' },
    { key: 'signatures', label: 'Firmas de correo' },
    { key: 'surveys', label: 'Encuestas' },
    { key: 'campaigns', label: 'Historial de envíos' },
    { key: 'auditLogs', label: 'Registro de auditoría' },
  ] as const;

  type CollectionKey = (typeof collectionsMeta)[number]['key'];
  const totalCount = collectionsMeta.length;
  const loadedKeys = new Set<CollectionKey>();
  const serverSyncedKeys = new Set<CollectionKey>();

  workspaceListeners.add(onUpdate);

  const reportProgress = (labelOverride?: string) => {
    if (isDisposed || !onProgress) return;
    const loadedCount = loadedKeys.size;
    // Map initial 7 collections across 25% -> 100% (1% -> 24% is auth hydration)
    const percent =
      loadedCount >= totalCount
        ? 100
        : Math.min(96, Math.round(25 + (loadedCount / totalCount) * 72));
    const nextPending = collectionsMeta.find((c) => !loadedKeys.has(c.key));
    const currentLabel =
      labelOverride ??
      (loadedCount >= totalCount
        ? 'Datos sincronizados'
        : `Cargando ${nextPending?.label.toLowerCase() ?? 'datos'}...`);
    onProgress({
      percent,
      loadedCount,
      totalCount,
      currentLabel,
      isSyncingBackground:
        loadedCount >= totalCount && serverSyncedKeys.size < totalCount,
    });
  };

  const emitIfReady = () => {
    if (isDisposed) return;
    if (hasEmittedInitial || loadedKeys.size >= totalCount) {
      hasEmittedInitial = true;
      emitWorkspaceSnapshot();
    }
  };

  const markCollectionLoaded = (
    key: CollectionKey,
    fromServer: boolean,
    label?: string,
  ) => {
    if (isDisposed) return;
    loadedKeys.add(key);
    if (fromServer) {
      serverSyncedKeys.add(key);
    }
    reportProgress(label);
    emitIfReady();
  };

  const handleErr = (err: unknown, path: CollectionKey) => {
    if (isDisposed) return;
    markCollectionLoaded(path, false);
    try {
      handleFirestoreError(err, OperationType.LIST, path);
    } catch (wrapped) {
      onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  };

  const applyFolders = (snap: QuerySnapshot<DocumentData>) => {
    if (snap.metadata.fromCache && snap.empty && cachedFolders.length > 0) return;
    cachedFolders = snap.docs
      .map((d) => mapFolderDoc(d.data(), d.id))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  };

  const applyContacts = (snap: QuerySnapshot<DocumentData>) => {
    if (snap.metadata.fromCache && snap.empty && cachedUsers.length > 0) return;
    cachedUsers = snap.docs
      .map((d) => mapContactDoc(d.data(), d.id))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  };

  const applyTemplates = (snap: QuerySnapshot<DocumentData>) => {
    if (snap.metadata.fromCache && snap.empty && cachedTemplates.length > 0) return;
    cachedTemplates = snap.docs
      .map((d) => mapTemplateDoc(d.data(), d.id))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  };

  const applySignatures = (snap: QuerySnapshot<DocumentData>) => {
    if (snap.metadata.fromCache && snap.empty && cachedSignatures.length > 0) return;
    cachedSignatures = snap.docs
      .map((d) => mapSignatureDoc(d.data(), d.id))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  };

  const applySurveys = (snap: QuerySnapshot<DocumentData>) => {
    if (snap.metadata.fromCache && snap.empty && cachedSurveys.length > 0) return;
    cachedSurveys = snap.docs
      .map((d) => mapSurveyDoc(d.data(), d.id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  };

  const applyCampaigns = (snap: QuerySnapshot<DocumentData>) => {
    if (snap.metadata.fromCache && snap.empty && cachedCampaigns.length > 0) return;
    cachedCampaigns = snap.docs
      .map((d) => mapCampaignDoc(d.data(), d.id))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  };

  const applyAuditLogs = (snap: QuerySnapshot<DocumentData>) => {
    if (snap.metadata.fromCache && snap.empty && cachedAuditLogs.length > 0) return;
    cachedAuditLogs = snap.docs
      .map((d) => mapAuditDoc(d.data(), d.id))
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  };

  const qFolders = query(
    collection(db, 'folders'),
    where('ownerId', '==', ownerId),
    limit(500),
  );
  const qContacts = query(
    collection(db, 'contacts'),
    where('ownerId', '==', ownerId),
    limit(5000),
  );
  const qTemplates = query(
    collection(db, 'templates'),
    where('ownerId', '==', ownerId),
    limit(300),
  );
  const qSignatures = query(
    collection(db, 'signatures'),
    where('ownerId', '==', ownerId),
    limit(100),
  );
  const qSurveys = query(
    collection(db, 'surveys'),
    where('ownerId', '==', ownerId),
    limit(200),
  );
  const qCampaigns = query(
    collection(db, 'campaigns'),
    where('ownerId', '==', ownerId),
    limit(300),
  );
  const qAudit = query(
    collection(db, 'auditLogs'),
    where('ownerId', '==', ownerId),
    limit(500),
  );

  // Initial progress kick-off
  reportProgress('Conectando con la nube...');

  // Phase 1: Fast parallel server fetch (unary RPC — resolves in ~200-500ms without WebChannel handshake stalls)
  const fastFetchSpecs: Array<{
    key: CollectionKey;
    label: string;
    q: Query<DocumentData>;
    apply: (snap: QuerySnapshot<DocumentData>) => void;
  }> = [
    { key: 'folders', label: 'Carpetas cargadas', q: qFolders, apply: applyFolders },
    { key: 'contacts', label: 'Contactos cargados', q: qContacts, apply: applyContacts },
    { key: 'templates', label: 'Plantillas cargadas', q: qTemplates, apply: applyTemplates },
    { key: 'signatures', label: 'Firmas cargadas', q: qSignatures, apply: applySignatures },
    { key: 'surveys', label: 'Encuestas cargadas', q: qSurveys, apply: applySurveys },
    { key: 'campaigns', label: 'Historial cargado', q: qCampaigns, apply: applyCampaigns },
    { key: 'auditLogs', label: 'Auditoría cargada', q: qAudit, apply: applyAuditLogs },
  ];

  for (const spec of fastFetchSpecs) {
    void fetchCollectionFast(spec.q)
      .then(({ snap, fromServer }) => {
        if (isDisposed) return;
        spec.apply(snap);
        markCollectionLoaded(spec.key, fromServer);
      })
      .catch((err) => {
        // Ignore timeout here since live onSnapshot will still deliver data continuously
        if (err instanceof Error && err.message === 'timeout') {
          markCollectionLoaded(spec.key, false);
          return;
        }
        handleErr(err, spec.key);
      });
  }

  // Phase 2: Continuous real-time listeners so data keeps syncing live even after the page finishes loading
  const unsubFolders = onSnapshot(
    qFolders,
    (snap) => {
      if (isDisposed) return;
      // Do not mark initial load complete solely on an empty local-cache snapshot before server replies
      if (snap.metadata.fromCache && snap.empty && !hasEmittedInitial) return;
      applyFolders(snap);
      markCollectionLoaded('folders', !snap.metadata.fromCache);
    },
    (err) => handleErr(err, 'folders'),
  );

  const unsubContacts = onSnapshot(
    qContacts,
    (snap) => {
      if (isDisposed) return;
      if (snap.metadata.fromCache && snap.empty && !hasEmittedInitial) return;
      applyContacts(snap);
      markCollectionLoaded('contacts', !snap.metadata.fromCache);
    },
    (err) => handleErr(err, 'contacts'),
  );

  const unsubTemplates = onSnapshot(
    qTemplates,
    (snap) => {
      if (isDisposed) return;
      if (snap.metadata.fromCache && snap.empty && !hasEmittedInitial) return;
      applyTemplates(snap);
      markCollectionLoaded('templates', !snap.metadata.fromCache);
    },
    (err) => handleErr(err, 'templates'),
  );

  const unsubSignatures = onSnapshot(
    qSignatures,
    (snap) => {
      if (isDisposed) return;
      if (snap.metadata.fromCache && snap.empty && !hasEmittedInitial) return;
      applySignatures(snap);
      markCollectionLoaded('signatures', !snap.metadata.fromCache);
    },
    (err) => handleErr(err, 'signatures'),
  );

  const unsubSurveys = onSnapshot(
    qSurveys,
    (snap) => {
      if (isDisposed) return;
      if (snap.metadata.fromCache && snap.empty && !hasEmittedInitial) return;
      applySurveys(snap);
      markCollectionLoaded('surveys', !snap.metadata.fromCache);
    },
    (err) => handleErr(err, 'surveys'),
  );

  const unsubCampaigns = onSnapshot(
    qCampaigns,
    (snap) => {
      if (isDisposed) return;
      if (snap.metadata.fromCache && snap.empty && !hasEmittedInitial) return;
      applyCampaigns(snap);
      markCollectionLoaded('campaigns', !snap.metadata.fromCache);
    },
    (err) => handleErr(err, 'campaigns'),
  );

  const unsubAudit = onSnapshot(
    qAudit,
    (snap) => {
      if (isDisposed) return;
      if (snap.metadata.fromCache && snap.empty && !hasEmittedInitial) return;
      applyAuditLogs(snap);
      markCollectionLoaded('auditLogs', !snap.metadata.fromCache);
    },
    (err) => handleErr(err, 'auditLogs'),
  );

  // Safety fallback: even on extreme network degradation, enter the app after 6s while background listeners keep syncing
  const initialFallbackTimer = setTimeout(() => {
    if (!isDisposed && !hasEmittedInitial) {
      for (const meta of collectionsMeta) {
        loadedKeys.add(meta.key);
      }
      hasEmittedInitial = true;
      reportProgress('Sincronizando en segundo plano...');
      emitWorkspaceSnapshot();
    }
  }, 6000);

  return () => {
    isDisposed = true;
    clearTimeout(initialFallbackTimer);
    workspaceListeners.delete(onUpdate);
    unsubFolders();
    unsubContacts();
    unsubTemplates();
    unsubSignatures();
    unsubSurveys();
    unsubCampaigns();
    unsubAudit();
    cachedFolders = [];
    cachedUsers = [];
    cachedTemplates = [];
    cachedSignatures = [];
    cachedSurveys = [];
    cachedCampaigns = [];
    cachedAuditLogs = [];
    pendingAuditSaveIds.clear();
  };
}

// --- FOLDERS CRUD ---
export async function createFolderDoc(
  payload: Partial<Folder>,
): Promise<Folder> {
  const ownerId = requireUid();
  const name = clampTrimmed(payload.name, 120);
  if (!name) {
    throw new Error('El nombre de la carpeta es obligatorio.');
  }

  const id = makeUniqueId(
    'CAR',
    cachedFolders.map((f) => f.id),
  );
  const validFolderIds = new Set(cachedFolders.map((f) => f.id));
  const parentId =
    payload.parentId && validFolderIds.has(payload.parentId)
      ? payload.parentId
      : null;
  const description = clampTrimmed(payload.description, 500);
  const accentColor = normalizeAccentColor(payload.accentColor);
  const nowIso = new Date().toISOString();

  const path = `folders/${id}`;
  try {
    await setDoc(doc(db, 'folders', id), {
      id,
      ownerId,
      name,
      description,
      parentId,
      accentColor,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  const created: Folder = {
    id,
    name,
    description,
    parentId,
    accentColor,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  cachedFolders = upsertById(cachedFolders, created, (a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  emitWorkspaceSnapshot();
  return created;
}

export async function updateFolderDoc(
  id: string,
  payload: Partial<Folder>,
): Promise<Folder> {
  requireUid();
  const existing = cachedFolders.find((f) => f.id === id);
  const nowIso = new Date().toISOString();

  const updates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  let nextName = existing?.name ?? '';
  let nextDescription = existing?.description ?? '';
  let nextParentId = existing?.parentId ?? null;
  let nextAccentColor = existing?.accentColor ?? '#1D4ED8';

  if (payload.name !== undefined) {
    const trimmed = clampTrimmed(payload.name, 120);
    if (trimmed) {
      nextName = trimmed;
      updates.name = trimmed;
    }
  }
  if (payload.description !== undefined) {
    nextDescription = clampTrimmed(payload.description, 500);
    updates.description = nextDescription;
  }
  if (payload.parentId !== undefined) {
    const validFolderIds = new Set(cachedFolders.map((f) => f.id));
    nextParentId =
      payload.parentId &&
      payload.parentId !== id &&
      validFolderIds.has(payload.parentId)
        ? payload.parentId
        : null;
    updates.parentId = nextParentId;
  }
  if (payload.accentColor !== undefined) {
    nextAccentColor = normalizeAccentColor(payload.accentColor);
    updates.accentColor = nextAccentColor;
  }

  const path = `folders/${id}`;
  try {
    await updateDoc(doc(db, 'folders', id), updates);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  const updated: Folder = {
    id,
    name: nextName,
    description: nextDescription,
    parentId: nextParentId,
    accentColor: nextAccentColor,
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
  };
  cachedFolders = upsertById(cachedFolders, updated, (a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  emitWorkspaceSnapshot();
  return updated;
}

export async function deleteFolderDoc(
  targetId: string,
): Promise<{ deleted: boolean }> {
  requireUid();
  const childFolders = cachedFolders.filter((f) => f.parentId === targetId);
  const affectedUsers = cachedUsers.filter((u) =>
    u.folderIds.includes(targetId),
  );

  // Batch updates in chunks of 400
  const operations: Array<() => Promise<void>> = [];
  const allMods: Array<
    | { type: 'folder'; id: string }
    | { type: 'contact'; id: string; nextFolderIds: string[] }
  > = [
    ...childFolders.map((f) => ({ type: 'folder' as const, id: f.id })),
    ...affectedUsers.map((u) => ({
      type: 'contact' as const,
      id: u.id,
      nextFolderIds: u.folderIds.filter((fid) => fid !== targetId),
    })),
  ];

  for (let i = 0; i < allMods.length; i += 400) {
    const chunk = allMods.slice(i, i + 400);
    operations.push(async () => {
      const batch = writeBatch(db);
      for (const op of chunk) {
        if (op.type === 'folder') {
          batch.update(doc(db, 'folders', op.id), {
            parentId: null,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.update(doc(db, 'contacts', op.id), {
            folderIds: op.nextFolderIds,
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
    });
  }

  const path = `folders/${targetId}`;
  try {
    for (const runChunk of operations) {
      await runChunk();
    }
    await deleteDoc(doc(db, 'folders', targetId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }

  cachedFolders = cachedFolders
    .filter((f) => f.id !== targetId)
    .map((f) => (f.parentId === targetId ? { ...f, parentId: null } : f));
  cachedUsers = cachedUsers.map((u) =>
    u.folderIds.includes(targetId)
      ? { ...u, folderIds: u.folderIds.filter((fid) => fid !== targetId) }
      : u,
  );
  emitWorkspaceSnapshot();

  return { deleted: true };
}

// --- CONTACTS (CLIENT USERS) CRUD ---
export async function createContactDoc(
  payload: Partial<ClientUser>,
): Promise<ClientUser> {
  const ownerId = requireUid();
  const id = makeUniqueId(
    'USR',
    cachedUsers.map((u) => u.id),
  );
  const validFolderIds = new Set(cachedFolders.map((f) => f.id));
  const folderIds = normalizeFolderIds(payload.folderIds, validFolderIds);
  const fullName = clampTrimmed(payload.fullName, 160);
  const email = clampTrimmed(payload.email, 254);
  const company = clampTrimmed(payload.company, 160);
  const phone = clampTrimmed(payload.phone, 60);
  const role = clampTrimmed(payload.role, 120);
  const department = clampTrimmed(payload.department, 120);
  const city = clampTrimmed(payload.city, 120);
  const country = clampTrimmed(payload.country, 120);
  const address = clampTrimmed(payload.address, 260);
  const documentId = clampTrimmed(payload.documentId, 100);
  const customField1 = clampTrimmed(payload.customField1, 250);
  const customField2 = clampTrimmed(payload.customField2, 250);
  const customField3 = clampTrimmed(payload.customField3, 250);
  const status = normalizeStatus(payload.status);
  const excluded = Boolean(payload.excluded);
  const notes = clampTrimmed(payload.notes, 1000);
  const nowIso = new Date().toISOString();

  const path = `contacts/${id}`;
  try {
    await setDoc(doc(db, 'contacts', id), {
      id,
      ownerId,
      fullName,
      email,
      company,
      phone,
      role,
      department,
      city,
      country,
      address,
      documentId,
      customField1,
      customField2,
      customField3,
      folderIds,
      status,
      excluded,
      notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  const created: ClientUser = {
    id,
    fullName,
    email,
    company,
    phone,
    role,
    department,
    city,
    country,
    address,
    documentId,
    customField1,
    customField2,
    customField3,
    folderIds,
    status,
    excluded,
    notes,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  cachedUsers = upsertById(cachedUsers, created, (a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  emitWorkspaceSnapshot();
  return created;
}

export async function updateContactDoc(
  id: string,
  payload: Partial<ClientUser>,
): Promise<ClientUser> {
  requireUid();
  const existing = cachedUsers.find((u) => u.id === id);
  const nowIso = new Date().toISOString();

  const updates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  const next: ClientUser = existing
    ? { ...existing, updatedAt: nowIso }
    : {
        id,
        fullName: '',
        email: '',
        company: '',
        phone: '',
        role: '',
        department: '',
        city: '',
        country: '',
        address: '',
        documentId: '',
        customField1: '',
        customField2: '',
        customField3: '',
        folderIds: [],
        status: 'activo',
        excluded: false,
        notes: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

  if (payload.fullName !== undefined) {
    next.fullName = clampString(payload.fullName, 160);
    updates.fullName = next.fullName;
  }
  if (payload.email !== undefined) {
    next.email = clampTrimmed(payload.email, 254);
    updates.email = next.email;
  }
  if (payload.company !== undefined) {
    next.company = clampString(payload.company, 160);
    updates.company = next.company;
  }
  if (payload.phone !== undefined) {
    next.phone = clampString(payload.phone, 60);
    updates.phone = next.phone;
  }
  if (payload.role !== undefined) {
    next.role = clampString(payload.role, 120);
    updates.role = next.role;
  }
  if (payload.department !== undefined) {
    next.department = clampString(payload.department, 120);
    updates.department = next.department;
  }
  if (payload.city !== undefined) {
    next.city = clampString(payload.city, 120);
    updates.city = next.city;
  }
  if (payload.country !== undefined) {
    next.country = clampString(payload.country, 120);
    updates.country = next.country;
  }
  if (payload.address !== undefined) {
    next.address = clampString(payload.address, 260);
    updates.address = next.address;
  }
  if (payload.documentId !== undefined) {
    next.documentId = clampString(payload.documentId, 100);
    updates.documentId = next.documentId;
  }
  if (payload.customField1 !== undefined) {
    next.customField1 = clampString(payload.customField1, 250);
    updates.customField1 = next.customField1;
  }
  if (payload.customField2 !== undefined) {
    next.customField2 = clampString(payload.customField2, 250);
    updates.customField2 = next.customField2;
  }
  if (payload.customField3 !== undefined) {
    next.customField3 = clampString(payload.customField3, 250);
    updates.customField3 = next.customField3;
  }
  if (payload.folderIds !== undefined) {
    const validFolderIds = new Set(cachedFolders.map((f) => f.id));
    next.folderIds = normalizeFolderIds(payload.folderIds, validFolderIds);
    updates.folderIds = next.folderIds;
  }
  if (payload.status !== undefined) {
    next.status = normalizeStatus(payload.status);
    updates.status = next.status;
  }
  if (payload.excluded !== undefined) {
    next.excluded = Boolean(payload.excluded);
    updates.excluded = next.excluded;
  }
  if (payload.notes !== undefined) {
    next.notes = clampString(payload.notes, 1000);
    updates.notes = next.notes;
  }

  const path = `contacts/${id}`;
  try {
    await updateDoc(doc(db, 'contacts', id), updates);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  cachedUsers = upsertById(cachedUsers, next, (a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  emitWorkspaceSnapshot();
  return next;
}

export async function deleteContactDoc(
  id: string,
): Promise<{ deleted: boolean }> {
  requireUid();
  const path = `contacts/${id}`;
  try {
    await deleteDoc(doc(db, 'contacts', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
  cachedUsers = cachedUsers.filter((u) => u.id !== id);
  emitWorkspaceSnapshot();
  return { deleted: true };
}

export async function bulkImportContactsDocs(
  rows: Array<Partial<ClientUser> & { folderId?: string | null }>,
  folderIds: string[] | null,
): Promise<{ importedCount: number; users: ClientUser[] }> {
  const ownerId = requireUid();
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('No se recibieron registros para importar.');
  }

  const resolveTokens = (tokens: string[]): string[] => {
    const resolved: string[] = [];
    for (const rawToken of tokens) {
      const token = rawToken.trim();
      if (!token) continue;
      const byId = cachedFolders.find((f) => f.id === token);
      const byName = cachedFolders.find(
        (f) => f.name.toLowerCase() === token.toLowerCase(),
      );
      const matchId = byId?.id ?? byName?.id;
      if (matchId && !resolved.includes(matchId)) {
        resolved.push(matchId);
        if (resolved.length >= MAX_FOLDER_IDS) break;
      }
    }
    return resolved;
  };

  const overrideFolderIds = Array.isArray(folderIds)
    ? resolveTokens(folderIds)
    : null;

  const existingIds = cachedUsers.map((u) => u.id);
  const nowIso = new Date().toISOString();
  const created: ClientUser[] = [];

  for (const row of rows) {
    const fullName = clampTrimmed(row.fullName, 160);
    const email = clampTrimmed(row.email, 254);
    if (!fullName && !email) continue;

    let resolvedFolders: string[] = [];
    if (overrideFolderIds !== null) {
      resolvedFolders = [...overrideFolderIds];
    } else if (Array.isArray(row.folderIds) && row.folderIds.length > 0) {
      resolvedFolders = resolveTokens(row.folderIds);
    } else if (row.folderId) {
      resolvedFolders = resolveTokens(String(row.folderId).split(/[,;]/));
    }

    const id = makeUniqueId('USR', existingIds);
    existingIds.push(id);

    created.push({
      id,
      fullName: fullName || 'Sin nombre',
      email,
      company: clampTrimmed(row.company, 160),
      phone: clampTrimmed(row.phone, 60),
      role: clampTrimmed(row.role, 120),
      department: clampTrimmed(row.department, 120),
      city: clampTrimmed(row.city, 120),
      country: clampTrimmed(row.country, 120),
      address: clampTrimmed(row.address, 260),
      documentId: clampTrimmed(row.documentId, 100),
      customField1: clampTrimmed(row.customField1, 250),
      customField2: clampTrimmed(row.customField2, 250),
      customField3: clampTrimmed(row.customField3, 250),
      folderIds: resolvedFolders,
      status: normalizeStatus(row.status),
      excluded: Boolean(row.excluded),
      notes: clampTrimmed(row.notes, 1000),
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  try {
    for (let i = 0; i < created.length; i += 400) {
      const chunk = created.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const u of chunk) {
        batch.set(doc(db, 'contacts', u.id), {
          id: u.id,
          ownerId,
          fullName: u.fullName,
          email: u.email,
          company: u.company,
          phone: u.phone,
          role: u.role,
          department: u.department,
          city: u.city,
          country: u.country,
          address: u.address,
          documentId: u.documentId,
          customField1: u.customField1,
          customField2: u.customField2,
          customField3: u.customField3,
          folderIds: u.folderIds,
          status: u.status,
          excluded: Boolean(u.excluded),
          notes: u.notes,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'contacts');
  }

  for (const u of created) {
    cachedUsers = upsertById(cachedUsers, u, (a, b) =>
      a.createdAt.localeCompare(b.createdAt),
    );
  }
  emitWorkspaceSnapshot();

  return { importedCount: created.length, users: created };
}

export async function assignContactsToFoldersDocs(
  userIds: string[],
  folderIds: string[],
  mode: 'replace' | 'add' = 'replace',
): Promise<{ updated: number }> {
  requireUid();
  if (!Array.isArray(userIds) || userIds.length === 0) {
    throw new Error('Debes seleccionar al menos un usuario.');
  }

  const validFolderIds = new Set(cachedFolders.map((f) => f.id));
  const cleanTargetIds = normalizeFolderIds(folderIds, validFolderIds);
  const targets = cachedUsers.filter((u) => userIds.includes(u.id));
  const nextFolderMap = new Map<string, string[]>();

  for (const user of targets) {
    const nextFolderIds =
      mode === 'add'
        ? normalizeFolderIds(
            [...user.folderIds, ...cleanTargetIds],
            validFolderIds,
          )
        : [...cleanTargetIds];
    nextFolderMap.set(user.id, nextFolderIds);
  }

  try {
    for (let i = 0; i < targets.length; i += 400) {
      const chunk = targets.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const user of chunk) {
        batch.update(doc(db, 'contacts', user.id), {
          folderIds: nextFolderMap.get(user.id) ?? [],
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'contacts');
  }

  const nowIso = new Date().toISOString();
  cachedUsers = cachedUsers.map((u) =>
    nextFolderMap.has(u.id)
      ? { ...u, folderIds: nextFolderMap.get(u.id) ?? [], updatedAt: nowIso }
      : u,
  );
  emitWorkspaceSnapshot();

  return { updated: targets.length };
}

export async function bulkDeleteContactsDocs(
  userIds: string[],
): Promise<{ deletedCount: number }> {
  requireUid();
  if (!Array.isArray(userIds) || userIds.length === 0) {
    throw new Error('Debes seleccionar al menos un usuario.');
  }

  try {
    for (let i = 0; i < userIds.length; i += 400) {
      const chunk = userIds.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const id of chunk) {
        batch.delete(doc(db, 'contacts', id));
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'contacts');
  }

  const deletedSet = new Set(userIds);
  cachedUsers = cachedUsers.filter((u) => !deletedSet.has(u.id));
  emitWorkspaceSnapshot();

  return { deletedCount: userIds.length };
}

export async function bulkSetContactsExcludedDocs(
  userIds: string[],
  excluded: boolean,
): Promise<{ updatedCount: number }> {
  requireUid();
  if (!Array.isArray(userIds) || userIds.length === 0) {
    throw new Error('Debes seleccionar al menos un contacto.');
  }

  const targets = cachedUsers.filter(
    (u) => userIds.includes(u.id) && Boolean(u.excluded) !== excluded,
  );
  if (targets.length === 0) {
    return { updatedCount: 0 };
  }

  try {
    for (let i = 0; i < targets.length; i += 400) {
      const chunk = targets.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const user of chunk) {
        batch.update(doc(db, 'contacts', user.id), {
          excluded,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'contacts');
  }

  const targetIds = new Set(targets.map((t) => t.id));
  const nowIso = new Date().toISOString();
  cachedUsers = cachedUsers.map((u) =>
    targetIds.has(u.id) ? { ...u, excluded, updatedAt: nowIso } : u,
  );
  emitWorkspaceSnapshot();

  return { updatedCount: targets.length };
}

export async function mergeDuplicateContactsDocs(
  primaryId: string,
  mergedPatch: Partial<ClientUser>,
  duplicateIdsToDelete: string[],
): Promise<{ mergedCount: number }> {
  requireUid();
  const primary = cachedUsers.find((u) => u.id === primaryId);
  if (!primary) {
    throw new Error('Contacto principal no encontrado.');
  }
  const cleanDeleteIds = duplicateIdsToDelete.filter((id) => id !== primaryId);
  const validFolderIds = new Set(cachedFolders.map((f) => f.id));
  const nowIso = new Date().toISOString();
  const nextPrimary: ClientUser = { ...primary, updatedAt: nowIso };

  const updates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (mergedPatch.fullName !== undefined) {
    nextPrimary.fullName = clampString(mergedPatch.fullName, 160);
    updates.fullName = nextPrimary.fullName;
  }
  if (mergedPatch.email !== undefined) {
    nextPrimary.email = clampTrimmed(mergedPatch.email, 254);
    updates.email = nextPrimary.email;
  }
  if (mergedPatch.company !== undefined) {
    nextPrimary.company = clampString(mergedPatch.company, 160);
    updates.company = nextPrimary.company;
  }
  if (mergedPatch.phone !== undefined) {
    nextPrimary.phone = clampString(mergedPatch.phone, 60);
    updates.phone = nextPrimary.phone;
  }
  if (mergedPatch.role !== undefined) {
    nextPrimary.role = clampString(mergedPatch.role, 120);
    updates.role = nextPrimary.role;
  }
  if (mergedPatch.department !== undefined) {
    nextPrimary.department = clampString(mergedPatch.department, 120);
    updates.department = nextPrimary.department;
  }
  if (mergedPatch.city !== undefined) {
    nextPrimary.city = clampString(mergedPatch.city, 120);
    updates.city = nextPrimary.city;
  }
  if (mergedPatch.country !== undefined) {
    nextPrimary.country = clampString(mergedPatch.country, 120);
    updates.country = nextPrimary.country;
  }
  if (mergedPatch.address !== undefined) {
    nextPrimary.address = clampString(mergedPatch.address, 260);
    updates.address = nextPrimary.address;
  }
  if (mergedPatch.documentId !== undefined) {
    nextPrimary.documentId = clampString(mergedPatch.documentId, 100);
    updates.documentId = nextPrimary.documentId;
  }
  if (mergedPatch.customField1 !== undefined) {
    nextPrimary.customField1 = clampString(mergedPatch.customField1, 250);
    updates.customField1 = nextPrimary.customField1;
  }
  if (mergedPatch.customField2 !== undefined) {
    nextPrimary.customField2 = clampString(mergedPatch.customField2, 250);
    updates.customField2 = nextPrimary.customField2;
  }
  if (mergedPatch.customField3 !== undefined) {
    nextPrimary.customField3 = clampString(mergedPatch.customField3, 250);
    updates.customField3 = nextPrimary.customField3;
  }
  if (mergedPatch.folderIds !== undefined) {
    nextPrimary.folderIds = normalizeFolderIds(
      mergedPatch.folderIds,
      validFolderIds,
    );
    updates.folderIds = nextPrimary.folderIds;
  }
  if (mergedPatch.excluded !== undefined) {
    nextPrimary.excluded = Boolean(mergedPatch.excluded);
    updates.excluded = nextPrimary.excluded;
  }
  if (mergedPatch.notes !== undefined) {
    nextPrimary.notes = clampString(mergedPatch.notes, 1000);
    updates.notes = nextPrimary.notes;
  }

  const deletedBatchIds = cleanDeleteIds.slice(0, 390);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'contacts', primaryId), updates);
    for (const delId of deletedBatchIds) {
      batch.delete(doc(db, 'contacts', delId));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `contacts/${primaryId}`);
  }

  const deletedSet = new Set(deletedBatchIds);
  cachedUsers = cachedUsers
    .filter((u) => !deletedSet.has(u.id))
    .map((u) => (u.id === primaryId ? nextPrimary : u));
  emitWorkspaceSnapshot();

  return { mergedCount: cleanDeleteIds.length };
}

// --- TEMPLATES CRUD ---
export async function createTemplateDoc(
  payload: Partial<EmailTemplate>,
): Promise<EmailTemplate> {
  const ownerId = requireUid();
  const name = clampTrimmed(payload.name, 160);
  const subject = clampTrimmed(payload.subject, 300);
  const body = validateRichHtmlSize(payload.body, 'La plantilla');

  if (!name) {
    throw new Error('Debes asignar un nombre a la plantilla.');
  }
  if (!subject) {
    throw new Error('El asunto del correo es obligatorio.');
  }

  const id = makeUniqueId(
    'PLT',
    cachedTemplates.map((t) => t.id),
  );
  const nowIso = new Date().toISOString();
  const path = `templates/${id}`;

  try {
    await setDoc(doc(db, 'templates', id), {
      id,
      ownerId,
      name,
      subject,
      body,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  const created: EmailTemplate = {
    id,
    name,
    subject,
    body,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  cachedTemplates = upsertById(cachedTemplates, created, (a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  emitWorkspaceSnapshot();
  return created;
}

export async function updateTemplateDoc(
  id: string,
  payload: Partial<EmailTemplate>,
): Promise<EmailTemplate> {
  requireUid();
  const existing = cachedTemplates.find((t) => t.id === id);
  const nowIso = new Date().toISOString();

  const updates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  const next: EmailTemplate = existing
    ? { ...existing, updatedAt: nowIso }
    : {
        id,
        name: '',
        subject: '',
        body: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

  if (payload.name !== undefined) {
    const trimmed = clampTrimmed(payload.name, 160);
    if (trimmed) {
      next.name = trimmed;
      updates.name = trimmed;
    }
  }
  if (payload.subject !== undefined) {
    const trimmed = clampTrimmed(payload.subject, 300);
    if (trimmed) {
      next.subject = trimmed;
      updates.subject = trimmed;
    }
  }
  if (payload.body !== undefined) {
    next.body = validateRichHtmlSize(payload.body, 'La plantilla');
    updates.body = next.body;
  }

  const path = `templates/${id}`;
  try {
    await updateDoc(doc(db, 'templates', id), updates);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  cachedTemplates = upsertById(cachedTemplates, next, (a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  emitWorkspaceSnapshot();
  return next;
}

export async function deleteTemplateDoc(
  id: string,
): Promise<{ deleted: boolean }> {
  requireUid();
  const path = `templates/${id}`;
  try {
    await deleteDoc(doc(db, 'templates', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
  cachedTemplates = cachedTemplates.filter((t) => t.id !== id);
  emitWorkspaceSnapshot();
  return { deleted: true };
}

// --- SIGNATURES (FIRMAS DE CORREO) CRUD ---
export async function createSignatureDoc(
  payload: Partial<EmailSignature>,
): Promise<EmailSignature> {
  const ownerId = requireUid();
  const name = clampTrimmed(payload.name, 160);
  const body = validateRichHtmlSize(payload.body, 'La firma');
  const isDefault = Boolean(payload.isDefault);

  if (!name) {
    throw new Error('Debes asignar un nombre a la firma antes de guardarla.');
  }

  const id = makeUniqueId(
    'FIR',
    cachedSignatures.map((s) => s.id),
  );
  const nowIso = new Date().toISOString();
  const path = `signatures/${id}`;

  try {
    if (isDefault) {
      const batch = writeBatch(db);
      for (const existingSig of cachedSignatures) {
        if (existingSig.isDefault) {
          batch.update(doc(db, 'signatures', existingSig.id), {
            isDefault: false,
            updatedAt: serverTimestamp(),
          });
        }
      }
      batch.set(doc(db, 'signatures', id), {
        id,
        ownerId,
        name,
        body,
        isDefault: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await setDoc(doc(db, 'signatures', id), {
        id,
        ownerId,
        name,
        body,
        isDefault: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  const created: EmailSignature = {
    id,
    name,
    body,
    isDefault,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  if (isDefault) {
    cachedSignatures = cachedSignatures.map((s) =>
      s.isDefault ? { ...s, isDefault: false, updatedAt: nowIso } : s,
    );
  }
  cachedSignatures = upsertById(cachedSignatures, created, (a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  emitWorkspaceSnapshot();
  return created;
}

export async function updateSignatureDoc(
  id: string,
  payload: Partial<EmailSignature>,
): Promise<EmailSignature> {
  requireUid();
  const existing = cachedSignatures.find((s) => s.id === id);
  const nowIso = new Date().toISOString();

  const updates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  const next: EmailSignature = existing
    ? { ...existing, updatedAt: nowIso }
    : {
        id,
        name: '',
        body: '',
        isDefault: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

  if (payload.name !== undefined) {
    const trimmed = clampTrimmed(payload.name, 160);
    if (trimmed) {
      next.name = trimmed;
      updates.name = trimmed;
    }
  }
  if (payload.body !== undefined) {
    next.body = validateRichHtmlSize(payload.body, 'La firma');
    updates.body = next.body;
  }
  if (payload.isDefault !== undefined) {
    next.isDefault = Boolean(payload.isDefault);
    updates.isDefault = next.isDefault;
  }

  const path = `signatures/${id}`;
  try {
    if (payload.isDefault === true) {
      const batch = writeBatch(db);
      for (const other of cachedSignatures) {
        if (other.id !== id && other.isDefault) {
          batch.update(doc(db, 'signatures', other.id), {
            isDefault: false,
            updatedAt: serverTimestamp(),
          });
        }
      }
      batch.update(doc(db, 'signatures', id), updates);
      await batch.commit();
    } else {
      await updateDoc(doc(db, 'signatures', id), updates);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  if (payload.isDefault === true) {
    cachedSignatures = cachedSignatures.map((other) =>
      other.id !== id && other.isDefault
        ? { ...other, isDefault: false, updatedAt: nowIso }
        : other,
    );
  }
  cachedSignatures = upsertById(cachedSignatures, next, (a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  emitWorkspaceSnapshot();
  return next;
}

export async function setActiveSignatureDoc(
  signatureId: string | null,
): Promise<{ activeSignatureId: string | null }> {
  requireUid();
  if (signatureId !== null && !cachedSignatures.some((s) => s.id === signatureId)) {
    throw new Error('La firma seleccionada no existe.');
  }

  const batch = writeBatch(db);
  let hasChanges = false;
  const nowIso = new Date().toISOString();

  for (const sig of cachedSignatures) {
    const shouldBeDefault = signatureId !== null && sig.id === signatureId;
    if (sig.isDefault !== shouldBeDefault) {
      batch.update(doc(db, 'signatures', sig.id), {
        isDefault: shouldBeDefault,
        updatedAt: serverTimestamp(),
      });
      hasChanges = true;
    }
  }

  if (hasChanges) {
    const path = signatureId ? `signatures/${signatureId}` : 'signatures';
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
    cachedSignatures = cachedSignatures.map((sig) => {
      const shouldBeDefault = signatureId !== null && sig.id === signatureId;
      return sig.isDefault !== shouldBeDefault
        ? { ...sig, isDefault: shouldBeDefault, updatedAt: nowIso }
        : sig;
    });
    emitWorkspaceSnapshot();
  }

  return { activeSignatureId: signatureId };
}

export async function deleteSignatureDoc(
  id: string,
): Promise<{ deleted: boolean }> {
  requireUid();
  const path = `signatures/${id}`;
  try {
    await deleteDoc(doc(db, 'signatures', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
  cachedSignatures = cachedSignatures.filter((s) => s.id !== id);
  emitWorkspaceSnapshot();
  return { deleted: true };
}

// --- CAMPAIGNS HISTORY CRUD ---
export async function createCampaignDoc(payload: {
  id: string;
  templateId: string;
  templateName: string;
  signatureId: string | null;
  signatureName: string | null;
  folderIds: string[];
  folderNames: string[];
  userIds: string[];
  includeSubfolders: boolean;
  attachmentNames: string[];
  senderEmail: string;
  totalRecipients: number;
  skippedExcludedCount: number;
  startedAt: string;
}): Promise<CampaignRecord> {
  const ownerId = requireUid();
  const safeId = clampTrimmed(payload.id, 128);
  if (!safeId || !ID_PATTERN.test(safeId)) {
    throw new Error('ID de campaña inválido.');
  }

  const validFolderIds = new Set(cachedFolders.map((f) => f.id));
  const folderIds = normalizeFolderIds(payload.folderIds, validFolderIds);
  const folderNames = payload.folderNames
    .map((n) => clampTrimmed(n, 120))
    .filter(Boolean)
    .slice(0, 50);
  const userIds = payload.userIds
    .map((uid) => String(uid).trim())
    .filter((uid) => Boolean(uid) && ID_PATTERN.test(uid) && uid.length <= 128)
    .slice(0, 200);
  const attachmentNames = payload.attachmentNames
    .map((n) => clampTrimmed(n, 200))
    .filter(Boolean)
    .slice(0, 10);

  const templateId = clampTrimmed(payload.templateId || 'PLT-000', 128) || 'PLT-000';
  const templateName = clampString(payload.templateName, 160);
  const signatureId =
    payload.signatureId && ID_PATTERN.test(payload.signatureId)
      ? clampTrimmed(payload.signatureId, 128)
      : null;
  const signatureName =
    payload.signatureName !== null
      ? clampString(payload.signatureName, 160)
      : null;
  const senderEmail = clampTrimmed(payload.senderEmail, 254);
  const totalRecipients = Math.max(
    0,
    Math.min(100000, Math.trunc(payload.totalRecipients || 0)),
  );
  const skippedExcludedCount = Math.max(
    0,
    Math.min(100000, Math.trunc(payload.skippedExcludedCount || 0)),
  );
  const startedAt = clampTrimmed(
    payload.startedAt || new Date().toISOString(),
    64,
  );
  const nowIso = new Date().toISOString();
  const path = `campaigns/${safeId}`;

  try {
    await setDoc(doc(db, 'campaigns', safeId), {
      id: safeId,
      ownerId,
      templateId,
      templateName,
      signatureId,
      signatureName,
      folderIds,
      folderNames,
      userIds,
      includeSubfolders: Boolean(payload.includeSubfolders),
      attachmentNames,
      senderEmail,
      totalRecipients,
      sentCount: 0,
      errorCount: 0,
      inTransitCount: 0,
      skippedExcludedCount,
      status: 'en_curso',
      startedAt,
      completedAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  const created: CampaignRecord = {
    id: safeId,
    templateId,
    templateName,
    signatureId,
    signatureName,
    folderIds,
    folderNames,
    userIds,
    includeSubfolders: Boolean(payload.includeSubfolders),
    attachmentNames,
    senderEmail,
    totalRecipients,
    sentCount: 0,
    errorCount: 0,
    inTransitCount: 0,
    skippedExcludedCount,
    status: 'en_curso',
    startedAt,
    completedAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  cachedCampaigns = upsertById(cachedCampaigns, created, (a, b) =>
    b.startedAt.localeCompare(a.startedAt),
  );
  emitWorkspaceSnapshot();
  return created;
}

export async function updateCampaignProgressDoc(
  campaignId: string,
  payload: {
    sentCount: number;
    errorCount: number;
    inTransitCount: number;
    status: CampaignStatus;
    completedAt: string | null;
  },
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || !auth.currentUser?.emailVerified) return;
  if (!campaignId || !ID_PATTERN.test(campaignId)) return;
  if (!cachedCampaigns.some((c) => c.id === campaignId)) return;

  const sentCount = Math.max(0, Math.min(100000, Math.trunc(payload.sentCount)));
  const errorCount = Math.max(0, Math.min(100000, Math.trunc(payload.errorCount)));
  const inTransitCount = Math.max(
    0,
    Math.min(100000, Math.trunc(payload.inTransitCount)),
  );
  const completedAt = payload.completedAt
    ? clampTrimmed(payload.completedAt, 64)
    : null;

  const path = `campaigns/${campaignId}`;
  try {
    await updateDoc(doc(db, 'campaigns', campaignId), {
      sentCount,
      errorCount,
      inTransitCount,
      status: payload.status,
      completedAt,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  const nowIso = new Date().toISOString();
  cachedCampaigns = cachedCampaigns.map((c) =>
    c.id === campaignId
      ? {
          ...c,
          sentCount,
          errorCount,
          inTransitCount,
          status: payload.status,
          completedAt,
          updatedAt: nowIso,
        }
      : c,
  );
  emitWorkspaceSnapshot();
}

export async function deleteCampaignDoc(
  id: string,
): Promise<{ deleted: boolean }> {
  requireUid();
  const path = `campaigns/${id}`;
  try {
    await deleteDoc(doc(db, 'campaigns', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
  cachedCampaigns = cachedCampaigns.filter((c) => c.id !== id);
  emitWorkspaceSnapshot();
  return { deleted: true };
}

// --- AUDIT LOGS (APPEND-ONLY) ---
export async function persistAuditLogs(entries: AuditLogEntry[]): Promise<void> {
  const ownerId = auth.currentUser?.uid;
  if (!ownerId || !auth.currentUser?.emailVerified) return;

  const existingIds = new Set(cachedAuditLogs.map((a) => a.id));
  const toSave = entries.filter(
    (entry) =>
      entry.id &&
      ID_PATTERN.test(entry.id) &&
      !existingIds.has(entry.id) &&
      !pendingAuditSaveIds.has(entry.id),
  );

  for (const entry of toSave) {
    pendingAuditSaveIds.add(entry.id);
    const safeId = clampTrimmed(entry.id, 128);
    const path = `auditLogs/${safeId}`;
    try {
      await setDoc(doc(db, 'auditLogs', safeId), {
        id: safeId,
        ownerId,
        campaignId: clampTrimmed(entry.campaignId || 'CMP-000', 128) || 'CMP-000',
        jobId: clampTrimmed(entry.jobId || 'JOB-000', 128) || 'JOB-000',
        recipientId: clampTrimmed(entry.recipientId || 'USR-000', 128) || 'USR-000',
        recipientName: clampString(entry.recipientName, 160),
        recipientEmail: clampString(entry.recipientEmail, 254),
        folderName: clampString(entry.folderName || 'Sin carpeta', 300),
        templateId: clampTrimmed(entry.templateId || 'PLT-000', 128) || 'PLT-000',
        templateName: clampString(entry.templateName, 160),
        status:
          entry.status === 'exito' || entry.status === 'en_transito'
            ? entry.status
            : 'error',
        attempt: Math.max(1, Math.min(100, Math.trunc(entry.attempt || 1))),
        timestamp: clampTrimmed(
          entry.timestamp || new Date().toISOString(),
          64,
        ),
        delayAppliedMs: Math.max(
          0,
          Math.min(600000, Math.trunc(entry.delayAppliedMs || 1500)),
        ),
        errorMessage:
          entry.errorMessage !== null && entry.errorMessage !== undefined
            ? clampString(entry.errorMessage, 500)
            : null,
        checks: {
          emailSyntaxValid: Boolean(entry.checks?.emailSyntaxValid),
          domainReachable: Boolean(entry.checks?.domainReachable),
          templateVariablesResolved: Boolean(
            entry.checks?.templateVariablesResolved,
          ),
          cadenceIntervalMs: Math.max(
            0,
            Math.min(600000, Math.trunc(entry.checks?.cadenceIntervalMs || 1500)),
          ),
          smtpCode: clampString(entry.checks?.smtpCode ?? '', 200),
          payloadBytes: Math.max(
            0,
            Math.min(5000000, Math.trunc(entry.checks?.payloadBytes || 0)),
          ),
        },
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      pendingAuditSaveIds.delete(entry.id);
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }
}

// --- SURVEY LINKS (ENCUESTA) CRUD ---
function makeSecureSurveyToken(): string {
  const bytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `ENC-${hex}`;
}

export async function createSurveyDoc(payload: {
  title: string;
  description?: string;
  fields: SurveyFieldKey[];
  requiredFields: SurveyFieldKey[];
  folderIds?: string[];
  maxUses?: number;
  expiresAt: string;
}): Promise<SurveyLink> {
  const ownerId = requireUid();
  const title = clampTrimmed(payload.title, 160);
  if (!title) {
    throw new Error('Debes ingresar un título para la encuesta.');
  }

  const expiresDate = new Date(payload.expiresAt);
  if (Number.isNaN(expiresDate.getTime()) || expiresDate.getTime() <= Date.now()) {
    throw new Error('La vigencia debe ser una fecha y hora futura.');
  }

  const id = makeSecureSurveyToken();
  const description = clampTrimmed(payload.description, 600);
  const fields = normalizeSurveyFields(payload.fields);
  const requiredFields = normalizeSurveyRequiredFields(
    payload.requiredFields,
    fields,
  );
  const validFolderIds = new Set(cachedFolders.map((f) => f.id));
  const folderIds = normalizeFolderIds(payload.folderIds, validFolderIds);
  const rawMaxUses = Number(payload.maxUses ?? 0);
  const maxUses =
    Number.isFinite(rawMaxUses) && rawMaxUses >= 0
      ? Math.min(100000, Math.trunc(rawMaxUses))
      : 0;
  const nowIso = new Date().toISOString();

  const path = `surveys/${id}`;
  try {
    await setDoc(doc(db, 'surveys', id), {
      id,
      ownerId,
      title,
      description,
      fields,
      requiredFields,
      folderIds,
      isActive: true,
      maxUses,
      usesCount: 0,
      expiresAt: Timestamp.fromDate(expiresDate),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  const created: SurveyLink = {
    id,
    title,
    description,
    fields,
    requiredFields,
    folderIds,
    isActive: true,
    maxUses,
    usesCount: 0,
    expiresAt: expiresDate.toISOString(),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  cachedSurveys = upsertById(cachedSurveys, created, (a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  emitWorkspaceSnapshot();
  return created;
}

export async function updateSurveyDoc(
  id: string,
  payload: Partial<{
    title: string;
    description: string;
    fields: SurveyFieldKey[];
    requiredFields: SurveyFieldKey[];
    folderIds: string[];
    isActive: boolean;
    maxUses: number;
    expiresAt: string;
  }>,
): Promise<SurveyLink> {
  requireUid();
  const existing = cachedSurveys.find((s) => s.id === id);
  const nowIso = new Date().toISOString();

  const updates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  const next: SurveyLink = existing
    ? { ...existing, updatedAt: nowIso }
    : {
        id,
        title: 'Encuesta',
        description: '',
        fields: ['fullName', 'email'],
        requiredFields: ['email'],
        folderIds: [],
        isActive: true,
        maxUses: 0,
        usesCount: 0,
        expiresAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

  if (payload.title !== undefined) {
    const trimmed = clampTrimmed(payload.title, 160);
    if (trimmed) {
      next.title = trimmed;
      updates.title = trimmed;
    }
  }
  if (payload.description !== undefined) {
    next.description = clampTrimmed(payload.description, 600);
    updates.description = next.description;
  }
  if (payload.fields !== undefined) {
    next.fields = normalizeSurveyFields(payload.fields);
    updates.fields = next.fields;
    next.requiredFields = normalizeSurveyRequiredFields(
      payload.requiredFields ?? next.requiredFields,
      next.fields,
    );
    updates.requiredFields = next.requiredFields;
  } else if (payload.requiredFields !== undefined) {
    next.requiredFields = normalizeSurveyRequiredFields(
      payload.requiredFields,
      next.fields,
    );
    updates.requiredFields = next.requiredFields;
  }
  if (payload.folderIds !== undefined) {
    const validFolderIds = new Set(cachedFolders.map((f) => f.id));
    next.folderIds = normalizeFolderIds(payload.folderIds, validFolderIds);
    updates.folderIds = next.folderIds;
  }
  if (payload.isActive !== undefined) {
    next.isActive = Boolean(payload.isActive);
    updates.isActive = next.isActive;
  }
  if (payload.maxUses !== undefined) {
    const parsedMax = Number(payload.maxUses);
    next.maxUses =
      Number.isFinite(parsedMax) && parsedMax >= 0
        ? Math.min(100000, Math.trunc(parsedMax))
        : 0;
    updates.maxUses = next.maxUses;
  }
  if (payload.expiresAt !== undefined) {
    const expiresDate = new Date(payload.expiresAt);
    if (Number.isNaN(expiresDate.getTime())) {
      throw new Error('Fecha de vigencia inválida.');
    }
    next.expiresAt = expiresDate.toISOString();
    updates.expiresAt = Timestamp.fromDate(expiresDate);
  }

  const path = `surveys/${id}`;
  try {
    await updateDoc(doc(db, 'surveys', id), updates);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  cachedSurveys = upsertById(cachedSurveys, next, (a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  emitWorkspaceSnapshot();
  return next;
}

export async function deleteSurveyDoc(id: string): Promise<{ deleted: boolean }> {
  requireUid();
  const path = `surveys/${id}`;
  try {
    await deleteDoc(doc(db, 'surveys', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
  cachedSurveys = cachedSurveys.filter((s) => s.id !== id);
  emitWorkspaceSnapshot();
  return { deleted: true };
}
