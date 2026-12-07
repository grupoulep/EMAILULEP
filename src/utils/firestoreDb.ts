import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import type {
  AuditLogEntry,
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

// In-memory snapshot mirrors for local lookups & sequential ID generation
let cachedFolders: Folder[] = [];
let cachedUsers: ClientUser[] = [];
let cachedTemplates: EmailTemplate[] = [];
let cachedSignatures: EmailSignature[] = [];
let cachedSurveys: SurveyLink[] = [];
let cachedAuditLogs: AuditLogEntry[] = [];
const pendingAuditSaveIds = new Set<string>();

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Debes iniciar sesión para guardar cambios.');
  }
  return uid;
}

function clampString(value: unknown, maxLen: number): string {
  return String(value ?? '').slice(0, maxLen);
}

function clampTrimmed(value: unknown, maxLen: number): string {
  return String(value ?? '').trim().slice(0, maxLen);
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

export interface WorkspaceSnapshot {
  folders: Folder[];
  users: ClientUser[];
  templates: EmailTemplate[];
  signatures: EmailSignature[];
  surveys: SurveyLink[];
  auditLogs: AuditLogEntry[];
}

export function getCachedWorkspaceData(): WorkspaceSnapshot {
  return {
    folders: cachedFolders,
    users: cachedUsers,
    templates: cachedTemplates,
    signatures: cachedSignatures,
    surveys: cachedSurveys,
    auditLogs: cachedAuditLogs,
  };
}

export function subscribeWorkspaceData(
  ownerId: string,
  onUpdate: (data: WorkspaceSnapshot) => void,
  onError?: (err: Error) => void,
): () => void {
  let foldersLoaded = false;
  let contactsLoaded = false;
  let templatesLoaded = false;
  let signaturesLoaded = false;
  let surveysLoaded = false;
  let auditLoaded = false;

  const emitIfReady = () => {
    if (
      foldersLoaded &&
      contactsLoaded &&
      templatesLoaded &&
      signaturesLoaded &&
      surveysLoaded &&
      auditLoaded
    ) {
      onUpdate({
        folders: cachedFolders,
        users: cachedUsers,
        templates: cachedTemplates,
        signatures: cachedSignatures,
        surveys: cachedSurveys,
        auditLogs: cachedAuditLogs,
      });
    }
  };

  const handleErr = (err: unknown, path: string) => {
    try {
      handleFirestoreError(err, OperationType.LIST, path);
    } catch (wrapped) {
      onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  };

  const unsubFolders = onSnapshot(
    query(collection(db, 'folders'), where('ownerId', '==', ownerId)),
    (snap) => {
      cachedFolders = snap.docs
        .map((d) => mapFolderDoc(d.data(), d.id))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      foldersLoaded = true;
      emitIfReady();
    },
    (err) => handleErr(err, 'folders'),
  );

  const unsubContacts = onSnapshot(
    query(collection(db, 'contacts'), where('ownerId', '==', ownerId)),
    (snap) => {
      cachedUsers = snap.docs
        .map((d) => mapContactDoc(d.data(), d.id))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      contactsLoaded = true;
      emitIfReady();
    },
    (err) => handleErr(err, 'contacts'),
  );

  const unsubTemplates = onSnapshot(
    query(collection(db, 'templates'), where('ownerId', '==', ownerId)),
    (snap) => {
      cachedTemplates = snap.docs
        .map((d) => mapTemplateDoc(d.data(), d.id))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      templatesLoaded = true;
      emitIfReady();
    },
    (err) => handleErr(err, 'templates'),
  );

  const unsubSignatures = onSnapshot(
    query(collection(db, 'signatures'), where('ownerId', '==', ownerId)),
    (snap) => {
      cachedSignatures = snap.docs
        .map((d) => mapSignatureDoc(d.data(), d.id))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      signaturesLoaded = true;
      emitIfReady();
    },
    (err) => handleErr(err, 'signatures'),
  );

  const unsubSurveys = onSnapshot(
    query(collection(db, 'surveys'), where('ownerId', '==', ownerId)),
    (snap) => {
      cachedSurveys = snap.docs
        .map((d) => mapSurveyDoc(d.data(), d.id))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      surveysLoaded = true;
      emitIfReady();
    },
    (err) => handleErr(err, 'surveys'),
  );

  const unsubAudit = onSnapshot(
    query(collection(db, 'auditLogs'), where('ownerId', '==', ownerId)),
    (snap) => {
      cachedAuditLogs = snap.docs
        .map((d) => mapAuditDoc(d.data(), d.id))
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      auditLoaded = true;
      emitIfReady();
    },
    (err) => handleErr(err, 'auditLogs'),
  );

  return () => {
    unsubFolders();
    unsubContacts();
    unsubTemplates();
    unsubSignatures();
    unsubSurveys();
    unsubAudit();
    cachedFolders = [];
    cachedUsers = [];
    cachedTemplates = [];
    cachedSignatures = [];
    cachedSurveys = [];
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

  return {
    id,
    name,
    description,
    parentId,
    accentColor,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function updateFolderDoc(
  id: string,
  payload: Partial<Folder>,
): Promise<Folder> {
  requireUid();
  const existing = cachedFolders.find((f) => f.id === id);
  if (!existing) {
    throw new Error('Carpeta no encontrada.');
  }

  const updates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  let nextName = existing.name;
  let nextDescription = existing.description;
  let nextParentId = existing.parentId;
  let nextAccentColor = existing.accentColor;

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

  return {
    ...existing,
    name: nextName,
    description: nextDescription,
    parentId: nextParentId,
    accentColor: nextAccentColor,
    updatedAt: new Date().toISOString(),
  };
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
      notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  return {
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
    notes,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function updateContactDoc(
  id: string,
  payload: Partial<ClientUser>,
): Promise<ClientUser> {
  requireUid();
  const existing = cachedUsers.find((u) => u.id === id);
  if (!existing) {
    throw new Error('Contacto no encontrado.');
  }

  const updates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  const next: ClientUser = { ...existing, updatedAt: new Date().toISOString() };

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

  try {
    for (let i = 0; i < targets.length; i += 400) {
      const chunk = targets.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const user of chunk) {
        const nextFolderIds =
          mode === 'add'
            ? normalizeFolderIds(
                [...user.folderIds, ...cleanTargetIds],
                validFolderIds,
              )
            : [...cleanTargetIds];
        batch.update(doc(db, 'contacts', user.id), {
          folderIds: nextFolderIds,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'contacts');
  }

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

  return { deletedCount: userIds.length };
}

// --- TEMPLATES CRUD ---
export async function createTemplateDoc(
  payload: Partial<EmailTemplate>,
): Promise<EmailTemplate> {
  const ownerId = requireUid();
  const name = clampTrimmed(payload.name, 160);
  const subject = clampTrimmed(payload.subject, 300);
  const body = clampString(payload.body, 750000);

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

  return {
    id,
    name,
    subject,
    body,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function updateTemplateDoc(
  id: string,
  payload: Partial<EmailTemplate>,
): Promise<EmailTemplate> {
  requireUid();
  const existing = cachedTemplates.find((t) => t.id === id);
  if (!existing) {
    throw new Error('Plantilla no encontrada.');
  }

  const updates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  const next: EmailTemplate = {
    ...existing,
    updatedAt: new Date().toISOString(),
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
    next.body = clampString(payload.body, 750000);
    updates.body = next.body;
  }

  const path = `templates/${id}`;
  try {
    await updateDoc(doc(db, 'templates', id), updates);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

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
  return { deleted: true };
}

// --- SIGNATURES (FIRMAS DE CORREO) CRUD ---
export async function createSignatureDoc(
  payload: Partial<EmailSignature>,
): Promise<EmailSignature> {
  const ownerId = requireUid();
  const name = clampTrimmed(payload.name, 160);
  const body = clampString(payload.body, 750000);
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

  return {
    id,
    name,
    body,
    isDefault,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function updateSignatureDoc(
  id: string,
  payload: Partial<EmailSignature>,
): Promise<EmailSignature> {
  requireUid();
  const existing = cachedSignatures.find((s) => s.id === id);
  if (!existing) {
    throw new Error('Firma no encontrada.');
  }

  const updates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  const next: EmailSignature = {
    ...existing,
    updatedAt: new Date().toISOString(),
  };

  if (payload.name !== undefined) {
    const trimmed = clampTrimmed(payload.name, 160);
    if (trimmed) {
      next.name = trimmed;
      updates.name = trimmed;
    }
  }
  if (payload.body !== undefined) {
    next.body = clampString(payload.body, 750000);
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

  return {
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
  if (!existing) {
    throw new Error('Encuesta no encontrada.');
  }

  const updates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  const next: SurveyLink = {
    ...existing,
    updatedAt: new Date().toISOString(),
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
  return { deleted: true };
}
