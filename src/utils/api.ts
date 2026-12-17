import type {
  ClientUser,
  EmailAttachment,
  EmailSignature,
  EmailTemplate,
  Folder,
  SurveyFieldKey,
} from '../types';
import {
  clientDispatchEngine,
  sendEmailViaBrowserGmail,
} from './clientDispatchEngine';
import {
  assignContactsToFoldersDocs,
  bulkDeleteContactsDocs,
  bulkImportContactsDocs,
  bulkSetContactsExcludedDocs,
  createCampaignDoc,
  createContactDoc,
  createFolderDoc,
  createSignatureDoc,
  createSurveyDoc,
  createTemplateDoc,
  deleteCampaignDoc,
  deleteContactDoc,
  deleteFolderDoc,
  deleteSignatureDoc,
  deleteSurveyDoc,
  deleteTemplateDoc,
  getCachedWorkspaceData,
  mergeDuplicateContactsDocs,
  setActiveSignatureDoc,
  updateContactDoc,
  updateFolderDoc,
  updateSignatureDoc,
  updateSurveyDoc,
  updateTemplateDoc,
} from './firestoreDb';
import { trackSave } from './saveStatus';
import { getActiveSignature } from './signatureHtml';

export const api = {
  // Users (Persisted in Cloud Firestore with automatic save status feedback)
  createUser: (payload: Partial<ClientUser>) =>
    trackSave(() => createContactDoc(payload), {
      saving: 'Guardando usuario...',
      saved: 'Usuario guardado',
      error: 'No se pudo guardar el usuario',
    }),
  updateUser: (id: string, payload: Partial<ClientUser>) =>
    trackSave(() => updateContactDoc(id, payload), {
      saving: 'Guardando cambios...',
      saved: 'Cambios guardados',
      error: 'No se pudieron guardar los cambios',
    }),
  deleteUser: (id: string) =>
    trackSave(() => deleteContactDoc(id), {
      saving: 'Guardando eliminación...',
      saved: 'Registro eliminado y guardado',
      error: 'No se pudo eliminar el registro',
    }),
  bulkImportUsers: (
    rows: Array<Partial<ClientUser>>,
    folderIds: string[] | null,
  ) =>
    trackSave(() => bulkImportContactsDocs(rows, folderIds), {
      saving: 'Guardando registros importados...',
      saved: 'Registros importados y guardados',
      error: 'No se pudieron guardar los registros importados',
    }),
  assignUsersToFolder: (
    userIds: string[],
    folderIds: string[],
    mode: 'replace' | 'add' = 'replace',
  ) =>
    trackSave(() => assignContactsToFoldersDocs(userIds, folderIds, mode), {
      saving: 'Guardando asignación de carpetas...',
      saved: 'Carpetas guardadas',
      error: 'No se pudo guardar la asignación de carpetas',
    }),
  bulkDeleteUsers: (userIds: string[]) =>
    trackSave(() => bulkDeleteContactsDocs(userIds), {
      saving: 'Eliminando registros...',
      saved: 'Cambios guardados',
      error: 'No se pudieron eliminar los registros',
    }),
  setUsersExcluded: (userIds: string[], excluded: boolean) =>
    trackSave(() => bulkSetContactsExcludedDocs(userIds, excluded), {
      saving: excluded
        ? 'Marcando como No enviar...'
        : 'Reactivando envíos...',
      saved: excluded
        ? 'Contactos añadidos a lista de excluidos'
        : 'Contactos reactivados para envío',
      error: 'No se pudo actualizar la lista de excluidos',
    }),
  mergeDuplicateContacts: (
    primaryId: string,
    mergedPatch: Partial<ClientUser>,
    duplicateIdsToDelete: string[],
  ) =>
    trackSave(
      () =>
        mergeDuplicateContactsDocs(
          primaryId,
          mergedPatch,
          duplicateIdsToDelete,
        ),
      {
        saving: 'Fusionando duplicados...',
        saved: 'Duplicados fusionados y limpiados',
        error: 'No se pudieron fusionar los duplicados',
      },
    ),

  // Folders (Persisted in Cloud Firestore)
  createFolder: (payload: Partial<Folder>) =>
    trackSave(() => createFolderDoc(payload), {
      saving: 'Guardando carpeta...',
      saved: 'Carpeta guardada',
      error: 'No se pudo guardar la carpeta',
    }),
  updateFolder: (id: string, payload: Partial<Folder>) =>
    trackSave(() => updateFolderDoc(id, payload), {
      saving: 'Guardando carpeta...',
      saved: 'Carpeta guardada',
      error: 'No se pudo guardar la carpeta',
    }),
  deleteFolder: (id: string) =>
    trackSave(() => deleteFolderDoc(id), {
      saving: 'Eliminando carpeta...',
      saved: 'Carpeta eliminada y guardada',
      error: 'No se pudo eliminar la carpeta',
    }),

  // Templates (Persisted in Cloud Firestore)
  createTemplate: (payload: Partial<EmailTemplate>) =>
    trackSave(() => createTemplateDoc(payload), {
      saving: 'Guardando plantilla...',
      saved: 'Plantilla guardada',
      error: 'No se pudo guardar la plantilla',
    }),
  updateTemplate: (id: string, payload: Partial<EmailTemplate>) =>
    trackSave(() => updateTemplateDoc(id, payload), {
      saving: 'Guardando plantilla...',
      saved: 'Plantilla guardada',
      error: 'No se pudo guardar la plantilla',
    }),
  deleteTemplate: (id: string) =>
    trackSave(() => deleteTemplateDoc(id), {
      saving: 'Eliminando plantilla...',
      saved: 'Plantilla eliminada',
      error: 'No se pudo eliminar la plantilla',
    }),

  // Signatures (Firmas de correo — persisted in Cloud Firestore)
  createSignature: (payload: Partial<EmailSignature>) =>
    trackSave(() => createSignatureDoc(payload), {
      saving: 'Guardando firma...',
      saved: 'Firma guardada',
      error: 'No se pudo guardar la firma',
    }),
  updateSignature: (id: string, payload: Partial<EmailSignature>) =>
    trackSave(() => updateSignatureDoc(id, payload), {
      saving: 'Guardando firma...',
      saved: 'Firma guardada',
      error: 'No se pudo guardar la firma',
    }),
  setActiveSignature: (signatureId: string | null) =>
    trackSave(() => setActiveSignatureDoc(signatureId), {
      saving: 'Actualizando firma en correos...',
      saved: signatureId
        ? 'Firma activa actualizada'
        : 'Correos configurados sin firma',
      error: 'No se pudo actualizar la firma activa',
    }),
  deleteSignature: (id: string) =>
    trackSave(() => deleteSignatureDoc(id), {
      saving: 'Eliminando firma...',
      saved: 'Firma eliminada',
      error: 'No se pudo eliminar la firma',
    }),

  // Surveys (Encuesta unique registration links)
  createSurvey: (payload: {
    title: string;
    description?: string;
    fields: SurveyFieldKey[];
    requiredFields: SurveyFieldKey[];
    folderIds?: string[];
    maxUses?: number;
    expiresAt: string;
  }) =>
    trackSave(() => createSurveyDoc(payload), {
      saving: 'Creando enlace de encuesta...',
      saved: 'Encuesta creada y guardada',
      error: 'No se pudo crear la encuesta',
    }),
  updateSurvey: (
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
  ) =>
    trackSave(() => updateSurveyDoc(id, payload), {
      saving: 'Guardando encuesta...',
      saved: 'Encuesta actualizada',
      error: 'No se pudo actualizar la encuesta',
    }),
  deleteSurvey: (id: string) =>
    trackSave(() => deleteSurveyDoc(id), {
      saving: 'Eliminando encuesta...',
      saved: 'Encuesta eliminada',
      error: 'No se pudo eliminar la encuesta',
    }),

  deleteCampaign: (id: string) =>
    trackSave(() => deleteCampaignDoc(id), {
      saving: 'Eliminando campaña del historial...',
      saved: 'Campaña eliminada',
      error: 'No se pudo eliminar la campaña',
    }),

  // Dispatch Engine (100% browser-native Gmail API dispatch — works on GitHub Pages & locally)
  startDispatch: async (
    payload: {
      userIds: string[];
      folderIds: string[];
      templateId: string;
      signatureId?: string | null;
      attachments?: EmailAttachment[];
      includeSubfolders?: boolean;
      intervalMs?: number;
      senderEmail?: string | null;
    },
    accessToken: string,
  ): Promise<{
    campaignId: string;
    totalQueued: number;
    skippedExcludedCount: number;
  }> => {
    const cached = getCachedWorkspaceData();
    const template =
      cached.templates.find((t) => t.id === payload.templateId) ?? null;
    const signature =
      payload.signatureId === undefined
        ? getActiveSignature(cached.signatures)
        : payload.signatureId
          ? cached.signatures.find((s) => s.id === payload.signatureId) ?? null
          : null;
    const result = clientDispatchEngine.startCampaign({
      ...payload,
      accessToken,
      users: cached.users,
      folders: cached.folders,
      template,
      signature,
      attachments: payload.attachments,
    });

    if (template) {
      const folderNames = payload.folderIds
        .map((fid) => cached.folders.find((f) => f.id === fid)?.name)
        .filter((n): n is string => Boolean(n));
      try {
        await createCampaignDoc({
          id: result.campaignId,
          templateId: template.id,
          templateName: template.name,
          signatureId: signature?.id ?? null,
          signatureName: signature?.name ?? null,
          folderIds: payload.folderIds,
          folderNames,
          userIds: payload.userIds,
          includeSubfolders: payload.includeSubfolders !== false,
          attachmentNames: (payload.attachments ?? []).map((a) => a.name),
          senderEmail: payload.senderEmail ?? '',
          totalRecipients: result.totalQueued,
          skippedExcludedCount: result.skippedExcludedCount,
          startedAt: new Date().toISOString(),
        });
      } catch (err) {
        console.error('No se pudo registrar el historial de campaña:', err);
      }
    }

    return result;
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
      signatures: cached.signatures,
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
      attachments?: EmailAttachment[];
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
      attachments: payload.attachments,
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
