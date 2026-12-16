import type { ClientUser } from '../types';

export const STRICT_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const DOMAIN_TYPO_MAP: Record<string, string> = {
  'gmial.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gmai.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.cm': 'gmail.com',
  'gmail.om': 'gmail.com',
  'gemail.com': 'gmail.com',
  'hotmial.com': 'hotmail.com',
  'hotmal.com': 'hotmail.com',
  'hotmai.com': 'hotmail.com',
  'hotmail.con': 'hotmail.com',
  'hotmail.co': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'outllok.com': 'outlook.com',
  'outlook.con': 'outlook.com',
  'yaho.com': 'yahoo.com',
  'yahoo.con': 'yahoo.com',
  'yhoo.com': 'yahoo.com',
  'iclud.com': 'icloud.com',
  'icloud.con': 'icloud.com',
  'live.con': 'live.com',
};

export interface DuplicateGroup {
  key: string;
  reason: 'email' | 'phone';
  matchValue: string;
  contacts: ClientUser[];
}

export interface EmailIssueItem {
  user: ClientUser;
  reason: 'missing' | 'invalid_format' | 'domain_typo';
  message: string;
  suggestedEmail: string | null;
}

export interface ContactHygieneReport {
  duplicateGroups: DuplicateGroup[];
  duplicateContactIds: Set<string>;
  extraDuplicateCount: number;
  emailIssues: EmailIssueItem[];
  invalidEmailIds: Set<string>;
  totalIssues: number;
}

export function normalizePhoneDigits(phone: string): string {
  return String(phone ?? '').replace(/\D/g, '');
}

export function detectEmailSuggestion(rawEmail: string): {
  reason: 'missing' | 'invalid_format' | 'domain_typo' | null;
  message: string;
  suggestedEmail: string | null;
} {
  const trimmed = String(rawEmail ?? '').trim();
  if (!trimmed) {
    return {
      reason: 'missing',
      message: 'Sin correo electrónico registrado',
      suggestedEmail: null,
    };
  }

  // Whitespace inside email address
  if (/\s/.test(trimmed)) {
    const collapsed = trimmed.replace(/\s+/g, '');
    return {
      reason: 'invalid_format',
      message: 'Contiene espacios dentro del correo',
      suggestedEmail: STRICT_EMAIL_REGEX.test(collapsed) ? collapsed : null,
    };
  }

  // Common comma instead of dot
  if (trimmed.includes(',')) {
    const fixed = trimmed.replace(/,/g, '.');
    return {
      reason: 'invalid_format',
      message: 'Usa coma (,) en lugar de punto (.)',
      suggestedEmail: STRICT_EMAIL_REGEX.test(fixed) ? fixed : null,
    };
  }

  if (!STRICT_EMAIL_REGEX.test(trimmed)) {
    return {
      reason: 'invalid_format',
      message: 'Formato de correo inválido',
      suggestedEmail: null,
    };
  }

  const atIndex = trimmed.lastIndexOf('@');
  const localPart = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1).toLowerCase();

  if (DOMAIN_TYPO_MAP[domain]) {
    return {
      reason: 'domain_typo',
      message: `Posible error en dominio (@${domain})`,
      suggestedEmail: `${localPart}@${DOMAIN_TYPO_MAP[domain]}`,
    };
  }

  return { reason: null, message: '', suggestedEmail: null };
}

export function countFilledFields(user: ClientUser): number {
  const fields: Array<keyof ClientUser> = [
    'fullName',
    'email',
    'company',
    'phone',
    'role',
    'department',
    'city',
    'country',
    'address',
    'documentId',
    'customField1',
    'customField2',
    'customField3',
    'notes',
  ];
  let count = 0;
  for (const key of fields) {
    if (String(user[key] ?? '').trim().length > 0) {
      count += 1;
    }
  }
  if (user.folderIds.length > 0) count += 1;
  return count;
}

export function buildMergedContactPlan(contacts: ClientUser[]): {
  primary: ClientUser;
  mergedPatch: Partial<ClientUser>;
  duplicateIds: string[];
} {
  // Prefer contact with valid email, most filled fields, and oldest creation date
  const sorted = [...contacts].sort((a, b) => {
    const aValid = STRICT_EMAIL_REGEX.test(a.email.trim()) ? 1 : 0;
    const bValid = STRICT_EMAIL_REGEX.test(b.email.trim()) ? 1 : 0;
    if (bValid !== aValid) return bValid - aValid;

    const diff = countFilledFields(b) - countFilledFields(a);
    if (diff !== 0) return diff;

    return a.createdAt.localeCompare(b.createdAt);
  });

  const primary = sorted[0];
  const others = sorted.slice(1);

  const pickBest = (field: keyof ClientUser): string => {
    const first = String(primary[field] ?? '').trim();
    if (first) return first;
    for (const dup of others) {
      const candidate = String(dup[field] ?? '').trim();
      if (candidate) return candidate;
    }
    return '';
  };

  const mergedFolders = Array.from(
    new Set(contacts.flatMap((c) => c.folderIds)),
  );

  // Preserve opt-out exclusion if ANY copy was marked "No enviar"
  const mergedExcluded = contacts.some((c) => Boolean(c.excluded));

  // Combine distinct notes
  const distinctNotes = Array.from(
    new Set(
      contacts
        .map((c) => c.notes.trim())
        .filter((note) => note.length > 0),
    ),
  ).join(' | ');

  const mergedPatch: Partial<ClientUser> = {
    fullName: pickBest('fullName'),
    email: pickBest('email'),
    company: pickBest('company'),
    phone: pickBest('phone'),
    role: pickBest('role'),
    department: pickBest('department'),
    city: pickBest('city'),
    country: pickBest('country'),
    address: pickBest('address'),
    documentId: pickBest('documentId'),
    customField1: pickBest('customField1'),
    customField2: pickBest('customField2'),
    customField3: pickBest('customField3'),
    folderIds: mergedFolders,
    excluded: mergedExcluded,
    notes: distinctNotes.slice(0, 1000),
  };

  return {
    primary,
    mergedPatch,
    duplicateIds: others.map((c) => c.id),
  };
}

export function analyzeContactHygiene(users: ClientUser[]): ContactHygieneReport {
  const emailBuckets = new Map<string, ClientUser[]>();
  const phoneBuckets = new Map<string, ClientUser[]>();
  const emailIssues: EmailIssueItem[] = [];
  const invalidEmailIds = new Set<string>();

  for (const user of users) {
    const normEmail = user.email.trim().toLowerCase();
    if (normEmail) {
      const bucket = emailBuckets.get(normEmail) ?? [];
      bucket.push(user);
      emailBuckets.set(normEmail, bucket);
    }

    const normPhone = normalizePhoneDigits(user.phone);
    if (normPhone.length >= 7) {
      const bucket = phoneBuckets.get(normPhone) ?? [];
      bucket.push(user);
      phoneBuckets.set(normPhone, bucket);
    }

    const check = detectEmailSuggestion(user.email);
    if (check.reason) {
      emailIssues.push({
        user,
        reason: check.reason,
        message: check.message,
        suggestedEmail: check.suggestedEmail,
      });
      invalidEmailIds.add(user.id);
    }
  }

  const duplicateGroups: DuplicateGroup[] = [];
  const duplicateContactIds = new Set<string>();
  const alreadyGroupedByEmail = new Set<string>();

  for (const [normEmail, group] of emailBuckets.entries()) {
    if (group.length >= 2) {
      duplicateGroups.push({
        key: `email:${normEmail}`,
        reason: 'email',
        matchValue: normEmail,
        contacts: group,
      });
      for (const c of group) {
        duplicateContactIds.add(c.id);
        alreadyGroupedByEmail.add(c.id);
      }
    }
  }

  for (const [normPhone, group] of phoneBuckets.entries()) {
    const remaining = group.filter((c) => !alreadyGroupedByEmail.has(c.id));
    if (remaining.length >= 2) {
      duplicateGroups.push({
        key: `phone:${normPhone}`,
        reason: 'phone',
        matchValue: remaining[0].phone.trim() || normPhone,
        contacts: remaining,
      });
      for (const c of remaining) {
        duplicateContactIds.add(c.id);
      }
    }
  }

  const extraDuplicateCount = duplicateGroups.reduce(
    (sum, g) => sum + (g.contacts.length - 1),
    0,
  );

  return {
    duplicateGroups,
    duplicateContactIds,
    extraDuplicateCount,
    emailIssues,
    invalidEmailIds,
    totalIssues: duplicateGroups.length + emailIssues.length,
  };
}
