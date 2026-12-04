import type { ClientUser, EmailTemplate, Folder } from '../types.ts';

export type TemplateUserFieldKey =
  | 'fullName'
  | 'email'
  | 'company'
  | 'phone'
  | 'role'
  | 'department'
  | 'city'
  | 'country'
  | 'address'
  | 'documentId'
  | 'customField1'
  | 'customField2'
  | 'customField3'
  | 'notes';

export interface TemplateVariableDef {
  key: TemplateUserFieldKey;
  token: string;
  canonicalName: string;
  aliases: string[];
  label: string;
  columnLetter: string;
  sampleValue: string;
}

export const TEMPLATE_VARIABLES: TemplateVariableDef[] = [
  {
    key: 'fullName',
    token: '{{nombre}}',
    canonicalName: 'nombre',
    aliases: ['nombre', 'nombre_completo', 'nombrecompleto'],
    label: 'Nombre',
    columnLetter: 'A',
    sampleValue: 'Nombre de ejemplo',
  },
  {
    key: 'email',
    token: '{{correo}}',
    canonicalName: 'correo',
    aliases: ['correo', 'email', 'correo_electronico'],
    label: 'Correo electrónico',
    columnLetter: 'B',
    sampleValue: 'correo@ejemplo.com',
  },
  {
    key: 'company',
    token: '{{empresa}}',
    canonicalName: 'empresa',
    aliases: ['empresa', 'compania', 'organizacion'],
    label: 'Empresa',
    columnLetter: 'C',
    sampleValue: 'Empresa Ejemplo',
  },
  {
    key: 'phone',
    token: '{{telefono}}',
    canonicalName: 'telefono',
    aliases: ['telefono', 'tel', 'celular', 'movil'],
    label: 'Teléfono',
    columnLetter: 'D',
    sampleValue: '+52 55 0000 0000',
  },
  {
    key: 'role',
    token: '{{cargo}}',
    canonicalName: 'cargo',
    aliases: ['cargo', 'puesto', 'rol'],
    label: 'Cargo',
    columnLetter: 'E',
    sampleValue: 'Gerente',
  },
  {
    key: 'department',
    token: '{{departamento}}',
    canonicalName: 'departamento',
    aliases: ['departamento', 'area', 'depto'],
    label: 'Departamento',
    columnLetter: 'F',
    sampleValue: 'Operaciones',
  },
  {
    key: 'city',
    token: '{{ciudad}}',
    canonicalName: 'ciudad',
    aliases: ['ciudad', 'localidad', 'municipio'],
    label: 'Ciudad',
    columnLetter: 'G',
    sampleValue: 'Ciudad de México',
  },
  {
    key: 'country',
    token: '{{pais}}',
    canonicalName: 'pais',
    aliases: ['pais'],
    label: 'País',
    columnLetter: 'H',
    sampleValue: 'México',
  },
  {
    key: 'address',
    token: '{{direccion}}',
    canonicalName: 'direccion',
    aliases: ['direccion', 'domicilio'],
    label: 'Dirección',
    columnLetter: 'I',
    sampleValue: 'Av. Reforma 123',
  },
  {
    key: 'documentId',
    token: '{{documento}}',
    canonicalName: 'documento',
    aliases: ['documento', 'identificacion', 'dni', 'rfc', 'curp', 'folio', 'id_documento'],
    label: 'Documento / ID',
    columnLetter: 'J',
    sampleValue: 'DOC-001',
  },
  {
    key: 'customField1',
    token: '{{extra1}}',
    canonicalName: 'extra1',
    aliases: ['extra1', 'campo1', 'dato1', 'dato_extra_1'],
    label: 'Dato extra 1',
    columnLetter: 'K',
    sampleValue: 'Dato 1',
  },
  {
    key: 'customField2',
    token: '{{extra2}}',
    canonicalName: 'extra2',
    aliases: ['extra2', 'campo2', 'dato2', 'dato_extra_2'],
    label: 'Dato extra 2',
    columnLetter: 'L',
    sampleValue: 'Dato 2',
  },
  {
    key: 'customField3',
    token: '{{extra3}}',
    canonicalName: 'extra3',
    aliases: ['extra3', 'campo3', 'dato3', 'dato_extra_3'],
    label: 'Dato extra 3',
    columnLetter: 'M',
    sampleValue: 'Dato 3',
  },
  {
    key: 'notes',
    token: '{{notas}}',
    canonicalName: 'notas',
    aliases: ['notas', 'nota', 'observaciones'],
    label: 'Notas',
    columnLetter: 'P',
    sampleValue: 'Observación de ejemplo',
  },
];

function normalizeTokenName(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const ALIAS_MAP = new Map<string, TemplateVariableDef>();
for (const def of TEMPLATE_VARIABLES) {
  for (const alias of def.aliases) {
    ALIAS_MAP.set(normalizeTokenName(alias), def);
  }
}

export function findVariableByTokenName(
  tokenName: string,
): TemplateVariableDef | null {
  return ALIAS_MAP.get(normalizeTokenName(tokenName)) ?? null;
}

export function extractTemplatePlaceholders(
  subject: string,
  body: string,
): Array<{ rawToken: string; name: string; def: TemplateVariableDef | null }> {
  const combined = `${subject}\n${body}`;
  const regex = /\{\{\s*([^{}]+?)\s*\}\}/g;
  const seen = new Set<string>();
  const results: Array<{
    rawToken: string;
    name: string;
    def: TemplateVariableDef | null;
  }> = [];

  let match: RegExpExecArray | null;
  while ((match = regex.exec(combined)) !== null) {
    const inner = match[1].trim();
    const norm = normalizeTokenName(inner);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    const def = findVariableByTokenName(norm);
    results.push({
      rawToken: def ? def.token : `{{${inner}}}`,
      name: inner,
      def,
    });
  }
  return results;
}

export interface MissingFieldDetail {
  fieldKey: TemplateUserFieldKey | null;
  token: string;
  label: string;
  columnLetter: string | null;
  reason: string;
}

export interface RecipientValidationIssue {
  userId: string;
  rowNumber: number;
  fullName: string;
  email: string;
  folderNames: string[];
  missingFields: MissingFieldDetail[];
}

export interface CampaignValidationResult {
  valid: boolean;
  usedVariables: Array<{
    rawToken: string;
    label: string;
    known: boolean;
  }>;
  issues: RecipientValidationIssue[];
  totalMissingCells: number;
}

export function validateCampaignRecipients(
  recipients: ClientUser[],
  template: Pick<EmailTemplate, 'subject' | 'body'>,
  folders: Array<Pick<Folder, 'id' | 'name'>>,
  allUsersOrder?: ClientUser[],
): CampaignValidationResult {
  const placeholders = extractTemplatePlaceholders(
    template.subject,
    template.body,
  );
  const folderMap = new Map(folders.map((f) => [f.id, f.name]));
  const rowIndexMap = new Map<string, number>();
  const sourceOrder = allUsersOrder ?? recipients;
  sourceOrder.forEach((u, idx) => rowIndexMap.set(u.id, idx + 1));

  const issues: RecipientValidationIssue[] = [];
  let totalMissingCells = 0;

  for (let i = 0; i < recipients.length; i++) {
    const user = recipients[i];
    const missingFields: MissingFieldDetail[] = [];
    const flaggedKeys = new Set<string>();

    // Always verify recipient email is filled
    if (!String(user.email ?? '').trim()) {
      flaggedKeys.add('email');
      missingFields.push({
        fieldKey: 'email',
        token: '{{correo}}',
        label: 'Correo electrónico',
        columnLetter: 'B',
        reason: 'Celda vacía',
      });
    }

    for (const ph of placeholders) {
      if (!ph.def) {
        missingFields.push({
          fieldKey: null,
          token: ph.rawToken,
          label: `Campo "${ph.name}"`,
          columnLetter: null,
          reason: 'Variable no registrada en la tabla de usuarios',
        });
        continue;
      }

      if (flaggedKeys.has(ph.def.key)) continue;
      const val = String(user[ph.def.key] ?? '').trim();
      if (!val) {
        flaggedKeys.add(ph.def.key);
        missingFields.push({
          fieldKey: ph.def.key,
          token: ph.def.token,
          label: ph.def.label,
          columnLetter: ph.def.columnLetter,
          reason: 'Celda vacía',
        });
      }
    }

    if (missingFields.length > 0) {
      totalMissingCells += missingFields.length;
      const folderNames = (user.folderIds ?? [])
        .map((fid) => folderMap.get(fid))
        .filter((n): n is string => Boolean(n));

      issues.push({
        userId: user.id,
        rowNumber: rowIndexMap.get(user.id) ?? i + 1,
        fullName: user.fullName || 'Sin nombre',
        email: user.email || '',
        folderNames: folderNames.length > 0 ? folderNames : ['Sin carpeta'],
        missingFields,
      });
    }
  }

  return {
    valid: issues.length === 0,
    usedVariables: placeholders.map((p) => ({
      rawToken: p.rawToken,
      label: p.def ? p.def.label : p.name,
      known: Boolean(p.def),
    })),
    issues,
    totalMissingCells,
  };
}

export function resolveTemplateText(
  text: string,
  user: Partial<ClientUser>,
  useSampleFallback = false,
): string {
  return text.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (fullMatch, innerName) => {
    const def = findVariableByTokenName(String(innerName));
    if (!def) return fullMatch;
    const rawVal = String(user[def.key] ?? '').trim();
    if (rawVal) return rawVal;
    return useSampleFallback ? def.sampleValue : '';
  });
}
