import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  increment,
  initializeFirestore,
  serverTimestamp,
  Timestamp,
  writeBatch,
  type DocumentData,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { SurveyFieldKey, SurveyLink } from '../types';
import { SURVEY_FIELD_KEYS_SET } from './surveyFields';

const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
const SURVEY_TOKEN_PATTERN = /^[a-zA-Z0-9_\-]{12,128}$/;

let cachedPublicDb: Firestore | null = null;

function getPublicFirestore(): Firestore {
  if (cachedPublicDb) return cachedPublicDb;
  const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  try {
    cachedPublicDb = initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId,
    );
  } catch {
    cachedPublicDb = getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
  return cachedPublicDb;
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

function normalizeFolderIds(rawIds: unknown): string[] {
  if (!Array.isArray(rawIds)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawIds) {
    const id = String(item ?? '').trim();
    if (!id || !ID_PATTERN.test(id) || id.length > 128) continue;
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
      if (out.length >= 50) break;
    }
  }
  return out;
}

function mapPublicSurveyDoc(data: DocumentData, docId: string): SurveyLink {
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

function makePublicContactId(): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const suffix = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `USR-ENC-${Date.now().toString(36).toUpperCase()}-${suffix}`;
}

export interface PublicSurveyRecord {
  survey: SurveyLink;
  ownerId: string;
}

/**
 * Fetches a single public survey by its unguessable token without requiring any login or Firebase Auth.
 */
export async function fetchPublicSurvey(
  surveyId: string,
): Promise<PublicSurveyRecord | null> {
  const cleanId = String(surveyId ?? '').trim();
  if (!SURVEY_TOKEN_PATTERN.test(cleanId)) {
    return null;
  }
  const db = getPublicFirestore();
  const ref = doc(db, 'surveys', cleanId);
  let snap;
  try {
    snap = await getDocFromServer(ref);
  } catch {
    snap = await getDoc(ref);
  }
  if (!snap.exists()) {
    return null;
  }
  const data = snap.data();
  const ownerId = String(data.ownerId ?? '').trim();
  if (!ownerId || !ID_PATTERN.test(ownerId)) {
    return null;
  }
  return {
    survey: mapPublicSurveyDoc(data, snap.id),
    ownerId,
  };
}

/**
 * Submits a public respondent's registration without authentication.
 * Atomically creates the contact and increments survey usesCount by +1.
 */
export async function submitPublicSurvey(params: {
  surveyId: string;
  ownerId: string;
  folderIds: string[];
  values: Partial<Record<SurveyFieldKey, string>>;
}): Promise<{ contactId: string }> {
  const cleanSurveyId = String(params.surveyId ?? '').trim();
  if (!SURVEY_TOKEN_PATTERN.test(cleanSurveyId)) {
    throw new Error('El enlace de la encuesta no es válido.');
  }
  const email = clampTrimmed(params.values.email, 254);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    throw new Error('Ingresa un correo electrónico válido.');
  }

  const db = getPublicFirestore();
  const contactId = makePublicContactId();
  const safeFolderIds = normalizeFolderIds(params.folderIds);

  const batch = writeBatch(db);
  batch.set(doc(db, 'contacts', contactId), {
    id: contactId,
    ownerId: params.ownerId,
    surveyId: cleanSurveyId,
    fullName: clampTrimmed(params.values.fullName, 160),
    email,
    company: clampTrimmed(params.values.company, 160),
    phone: clampTrimmed(params.values.phone, 60),
    role: clampTrimmed(params.values.role, 120),
    department: clampTrimmed(params.values.department, 120),
    city: clampTrimmed(params.values.city, 120),
    country: clampTrimmed(params.values.country, 120),
    address: clampTrimmed(params.values.address, 260),
    documentId: clampTrimmed(params.values.documentId, 100),
    customField1: clampTrimmed(params.values.customField1, 250),
    customField2: clampTrimmed(params.values.customField2, 250),
    customField3: clampTrimmed(params.values.customField3, 250),
    folderIds: safeFolderIds,
    status: 'activo',
    notes: clampTrimmed(params.values.notes, 1000),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'surveys', cleanSurveyId), {
    usesCount: increment(1),
    updatedAt: serverTimestamp(),
  });
  await batch.commit();

  return { contactId };
}
