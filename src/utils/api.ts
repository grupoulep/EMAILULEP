import type { ClientUser, EmailTemplate, Folder } from '../types';
import {
  clientDispatchEngine,
  sendEmailViaBrowserGmail,
} from './clientDispatchEngine';
import {
  assignContactsToFoldersDocs,
  bulkDeleteContactsDocs,
  bulkImportContactsDocs,
  createContactDoc,
  createFolderDoc,
  createTemplateDoc,
  deleteContactDoc,
  deleteFolderDoc,
  deleteTemplateDoc,
  getCachedWorkspaceData,
  updateContactDoc,
  updateFolderDoc,
  updateTemplateDoc,
} from './firestoreDb';

export const api = {
  // Users (Persisted in Cloud Firestore)
  createUser: (payload: Partial<ClientUser>) => createContactDoc(payload),
  updateUser: (id: string, payload: Partial<ClientUser>) =>
    updateContactDoc(id, payload),
  deleteUser: (id: string) => deleteContactDoc(id),
  bulkImportUsers: (
    rows: Array<Partial<ClientUser>>,
    folderIds: string[] | null,
  ) => bulkImportContactsDocs(rows, folderIds),
  assignUsersToFolder: (
    userIds: string[],
    folderIds: string[],
    mode: 'replace' | 'add' = 'replace',
  ) => assignContactsToFoldersDocs(userIds, folderIds, mode),
  bulkDeleteUsers: (userIds: string[]) => bulkDeleteContactsDocs(userIds),

  // Folders (Persisted in Cloud Firestore)
  createFolder: (payload: Partial<Folder>) => createFolderDoc(payload),
  updateFolder: (id: string, payload: Partial<Folder>) =>
    updateFolderDoc(id, payload),
  deleteFolder: (id: string) => deleteFolderDoc(id),

  // Templates (Persisted in Cloud Firestore)
  createTemplate: (payload: Partial<EmailTemplate>) =>
    createTemplateDoc(payload),
  updateTemplate: (id: string, payload: Partial<EmailTemplate>) =>
    updateTemplateDoc(id, payload),
  deleteTemplate: (id: string) => deleteTemplateDoc(id),

  // Dispatch Engine (100% browser-native Gmail API dispatch — works on GitHub Pages & locally)
  startDispatch: async (
    payload: {
      userIds: string[];
      folderIds: string[];
      templateId: string;
      includeSubfolders?: boolean;
      senderEmail?: string | null;
    },
    accessToken: string,
  ): Promise<{ campaignId: string; totalQueued: number }> => {
    const cached = getCachedWorkspaceData();
    const template =
      cached.templates.find((t) => t.id === payload.templateId) ?? null;
    return clientDispatchEngine.startCampaign({
      ...payload,
      accessToken,
      users: cached.users,
      folders: cached.folders,
      template,
    });
  },
  retryJobs: async (
    jobIds: string[] | undefined,
    accessToken: string,
    senderEmail?: string | null,
  ): Promise<{ retriedCount: number }> => {
    const cached = getCachedWorkspaceData();
    return clientDispatchEngine.retryJobs(jobIds, accessToken, senderEmail, {
      users: cached.users,
      folders: cached.folders,
      templates: cached.templates,
    });
  },
  pauseDispatch: async (): Promise<{ ok: boolean }> => {
    clientDispatchEngine.pause();
    return { ok: true };
  },
  resumeDispatch: async (
    accessToken: string,
    senderEmail?: string | null,
  ): Promise<{ ok: boolean }> => {
    clientDispatchEngine.resume(accessToken, senderEmail);
    return { ok: true };
  },
  cancelDispatch: async (): Promise<{ ok: boolean }> => {
    clientDispatchEngine.cancelPending();
    return { ok: true };
  },
  disconnectGmailServer: async (): Promise<{ ok: boolean }> => {
    clientDispatchEngine.clearSessionAuth();
    return { ok: true };
  },
  sendTestGmail: async (
    payload: {
      to: string;
      subject: string;
      body: string;
      senderEmail?: string | null;
    },
    accessToken: string,
  ): Promise<{ ok: boolean; messageId: string }> => {
    const recipient = String(payload.to ?? '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(recipient)) {
      throw new Error('Ingresa un correo electrónico de destino válido.');
    }

    const result = await sendEmailViaBrowserGmail({
      accessToken,
      to: recipient,
      subject:
        String(payload.subject ?? '').trim() || 'Prueba de conexión de correo',
      body:
        String(payload.body ?? '').trim() ||
        'Correo de verificación enviado correctamente desde la cuenta conectada.',
      fromEmail: payload.senderEmail,
    });

    if (!result.ok) {
      throw new Error(
        result.errorMessage || 'No se pudo enviar el correo de prueba.',
      );
    }

    return { ok: true, messageId: result.messageId ?? 'OK' };
  },
  confirmTransit: async (jobId: string, outcome: 'entregado' | 'error') => {
    return clientDispatchEngine.confirmInTransitJob(jobId, outcome);
  },
};
