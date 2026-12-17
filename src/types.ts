export type SidebarSection =
  | 'inicio'
  | 'registrar'
  | 'encuesta'
  | 'carpetas'
  | 'plantillas'
  | 'firmas'
  | 'enviar'
  | 'conexion';

export interface GmailAccountInfo {
  email: string;
  displayName: string | null;
  photoURL: string | null;
}

export type ClientStatus = 'activo' | 'pendiente' | 'inactivo';

export type SurveyFieldKey =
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

export interface SurveyLink {
  id: string;
  title: string;
  description: string;
  fields: SurveyFieldKey[];
  requiredFields: SurveyFieldKey[];
  folderIds: string[];
  isActive: boolean;
  maxUses: number;
  usesCount: number;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface Folder {
  id: string;
  name: string;
  description: string;
  parentId: string | null;
  accentColor: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClientUser {
  id: string;
  fullName: string;
  email: string;
  company: string;
  phone: string;
  role: string;
  department: string;
  city: string;
  country: string;
  address: string;
  documentId: string;
  customField1: string;
  customField2: string;
  customField3: string;
  folderIds: string[];
  status: ClientStatus;
  excluded?: boolean;
  notes: string;
  surveyId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EmailAttachment {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  base64Data: string;
}

export type CampaignStatus = 'en_curso' | 'completada' | 'pausada' | 'cancelada';

export interface CampaignRecord {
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
  sentCount: number;
  errorCount: number;
  inTransitCount: number;
  skippedExcludedCount: number;
  status: CampaignStatus;
  startedAt: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EmailTemplate {
  id: string;
  name: string;
  subject: string;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmailSignature {
  id: string;
  name: string;
  body: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export type DispatchItemStatus =
  | 'pendiente'
  | 'enviando'
  | 'en_transito'
  | 'entregado'
  | 'error';

export interface AuditChecks {
  emailSyntaxValid: boolean;
  domainReachable: boolean;
  templateVariablesResolved: boolean;
  cadenceIntervalMs: number;
  smtpCode: string;
  payloadBytes: number;
}

export interface AuditLogEntry {
  id: string;
  campaignId: string;
  jobId: string;
  recipientId: string;
  recipientName: string;
  recipientEmail: string;
  folderName: string;
  templateId: string;
  templateName: string;
  status: 'exito' | 'error' | 'en_transito';
  attempt: number;
  timestamp: string;
  delayAppliedMs: number;
  errorMessage: string | null;
  checks: AuditChecks;
}

export interface DispatchJob {
  id: string;
  campaignId: string;
  recipientId: string;
  recipientName: string;
  recipientEmail: string;
  company: string;
  folderName: string;
  templateId: string;
  templateName: string;
  signatureId?: string | null;
  attachments?: EmailAttachment[];
  resolvedSubject: string;
  resolvedBody: string;
  status: DispatchItemStatus;
  attempt: number;
  scheduledAt: string | null;
  dispatchedAt: string | null;
  deliveredAt: string | null;
  errorMessage: string | null;
  auditId: string | null;
}

export interface QueueState {
  isRunning: boolean;
  isPaused: boolean;
  activeCampaignId: string | null;
  activeTemplateId: string | null;
  activeTemplateName: string | null;
  currentJobId: string | null;
  intervalMs: number;
  nextDispatchAt: string | null;
  startedAt: string | null;
  jobs: DispatchJob[];
}

export interface AppDatabaseState {
  folders: Folder[];
  users: ClientUser[];
  templates: EmailTemplate[];
  signatures: EmailSignature[];
  queue: QueueState;
  auditLogs: AuditLogEntry[];
}
