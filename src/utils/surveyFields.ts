import type { SurveyFieldKey } from '../types';

export interface SurveyFieldDefinition {
  key: SurveyFieldKey;
  label: string;
  placeholder: string;
  inputType: 'text' | 'email' | 'tel' | 'textarea';
  maxLength: number;
  defaultIncluded: boolean;
  defaultRequired: boolean;
  lockedRequired?: boolean;
}

export const SURVEY_FIELD_CATALOG: SurveyFieldDefinition[] = [
  {
    key: 'fullName',
    label: 'Nombre completo',
    placeholder: 'Ej. María López Hernández',
    inputType: 'text',
    maxLength: 160,
    defaultIncluded: true,
    defaultRequired: true,
  },
  {
    key: 'email',
    label: 'Correo electrónico',
    placeholder: 'Ej. maria@correo.com',
    inputType: 'email',
    maxLength: 254,
    defaultIncluded: true,
    defaultRequired: true,
    lockedRequired: true,
  },
  {
    key: 'phone',
    label: 'Teléfono',
    placeholder: 'Ej. +52 55 1234 5678',
    inputType: 'tel',
    maxLength: 60,
    defaultIncluded: true,
    defaultRequired: false,
  },
  {
    key: 'company',
    label: 'Empresa / Institución',
    placeholder: 'Ej. Fundación ULEP',
    inputType: 'text',
    maxLength: 160,
    defaultIncluded: true,
    defaultRequired: false,
  },
  {
    key: 'role',
    label: 'Cargo / Puesto',
    placeholder: 'Ej. Coordinador general',
    inputType: 'text',
    maxLength: 120,
    defaultIncluded: true,
    defaultRequired: false,
  },
  {
    key: 'department',
    label: 'Departamento / Área',
    placeholder: 'Ej. Operaciones',
    inputType: 'text',
    maxLength: 120,
    defaultIncluded: false,
    defaultRequired: false,
  },
  {
    key: 'city',
    label: 'Ciudad',
    placeholder: 'Ej. Ciudad de México',
    inputType: 'text',
    maxLength: 120,
    defaultIncluded: false,
    defaultRequired: false,
  },
  {
    key: 'country',
    label: 'País',
    placeholder: 'Ej. México',
    inputType: 'text',
    maxLength: 120,
    defaultIncluded: false,
    defaultRequired: false,
  },
  {
    key: 'address',
    label: 'Dirección',
    placeholder: 'Calle, número, colonia...',
    inputType: 'text',
    maxLength: 260,
    defaultIncluded: false,
    defaultRequired: false,
  },
  {
    key: 'documentId',
    label: 'Documento / Matrícula / ID',
    placeholder: 'Ej. CURP, RFC o folio',
    inputType: 'text',
    maxLength: 100,
    defaultIncluded: false,
    defaultRequired: false,
  },
  {
    key: 'customField1',
    label: 'Dato adicional 1',
    placeholder: 'Información adicional 1',
    inputType: 'text',
    maxLength: 250,
    defaultIncluded: false,
    defaultRequired: false,
  },
  {
    key: 'customField2',
    label: 'Dato adicional 2',
    placeholder: 'Información adicional 2',
    inputType: 'text',
    maxLength: 250,
    defaultIncluded: false,
    defaultRequired: false,
  },
  {
    key: 'customField3',
    label: 'Dato adicional 3',
    placeholder: 'Información adicional 3',
    inputType: 'text',
    maxLength: 250,
    defaultIncluded: false,
    defaultRequired: false,
  },
  {
    key: 'notes',
    label: 'Comentarios o notas',
    placeholder: 'Escribe algún comentario adicional...',
    inputType: 'textarea',
    maxLength: 1000,
    defaultIncluded: false,
    defaultRequired: false,
  },
];

export const SURVEY_FIELD_KEYS_SET = new Set<SurveyFieldKey>(
  SURVEY_FIELD_CATALOG.map((f) => f.key),
);

export const DEFAULT_SURVEY_FIELDS: SurveyFieldKey[] = SURVEY_FIELD_CATALOG.filter(
  (f) => f.defaultIncluded,
).map((f) => f.key);

export const DEFAULT_SURVEY_REQUIRED_FIELDS: SurveyFieldKey[] =
  SURVEY_FIELD_CATALOG.filter((f) => f.defaultRequired).map((f) => f.key);

export const PUBLIC_SURVEY_BASE_URL = 'https://correosmasivos.fundacionulep.fun/';

export function isPrivateDevHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.startsWith('ais-dev-') ||
    host.startsWith('ais-pre-')
  );
}

export function getPublicSurveyTokenFromLocation(): string | null {
  if (typeof window === 'undefined') return null;

  // 1. Check query string (?encuesta=ENC-... or ?ENCUESTA=...)
  const searchParams = new URLSearchParams(window.location.search);
  for (const [key, val] of searchParams.entries()) {
    const normalizedKey = key.trim().toLowerCase();
    if (normalizedKey === 'encuesta' || normalizedKey === 'survey') {
      const cleaned = val.trim();
      if (cleaned.length > 0) return cleaned;
    }
  }

  // 2. Check hash (#encuesta=ENC-... or #/encuesta/ENC-...)
  const rawHash = window.location.hash.replace(/^#\/?/, '').trim();
  if (rawHash) {
    const hashPathMatch = rawHash.match(/^encuesta\/([a-zA-Z0-9_\-]+)/i);
    if (hashPathMatch?.[1]) return hashPathMatch[1];

    const hashParams = new URLSearchParams(
      rawHash.includes('?') ? rawHash.split('?')[1] : rawHash,
    );
    for (const [key, val] of hashParams.entries()) {
      const normalizedKey = key.trim().toLowerCase();
      if (normalizedKey === 'encuesta' || normalizedKey === 'survey') {
        const cleaned = val.trim();
        if (cleaned.length > 0) return cleaned;
      }
    }
  }

  // 3. Check pathname (/encuesta/ENC-...)
  const pathMatch = window.location.pathname.match(
    /\/encuesta\/([a-zA-Z0-9_\-]+)/i,
  );
  if (pathMatch?.[1]) return pathMatch[1];

  return null;
}

export function buildSurveyShareUrl(
  surveyId: string,
  overrideBaseUrl?: string,
): string {
  let base = PUBLIC_SURVEY_BASE_URL;
  if (overrideBaseUrl && /^https?:\/\//i.test(overrideBaseUrl.trim())) {
    base = overrideBaseUrl.trim();
  } else if (typeof window !== 'undefined' && !isPrivateDevHost()) {
    base = `${window.location.origin}${window.location.pathname}`;
  }
  const url = new URL(base);
  url.search = '';
  url.hash = '';
  url.searchParams.set('encuesta', surveyId);
  return url.toString();
}

export function buildLocalPreviewSurveyUrl(surveyId: string): string {
  const base =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : PUBLIC_SURVEY_BASE_URL;
  const url = new URL(base);
  url.search = '';
  url.hash = '';
  url.searchParams.set('encuesta', surveyId);
  return url.toString();
}
