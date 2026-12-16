import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  GitMerge,
  MailWarning,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import type { ClientUser, Folder } from '../types';
import { api } from '../utils/api';
import {
  buildMergedContactPlan,
  countFilledFields,
  STRICT_EMAIL_REGEX,
  type ContactHygieneReport,
  type DuplicateGroup,
} from '../utils/contactHygiene';
import { I8Close } from './Icons8';

interface ContactHygieneModalProps {
  report: ContactHygieneReport;
  folders: Folder[];
  onClose: () => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export function ContactHygieneModal({
  report,
  folders,
  onClose,
  onNotify,
}: ContactHygieneModalProps) {
  const [activeTab, setActiveTab] = useState<'duplicates' | 'emails'>(
    report.duplicateGroups.length > 0 ? 'duplicates' : 'emails',
  );
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [inlineEmails, setInlineEmails] = useState<Record<string, string>>({});

  const folderNameMap = useMemo(
    () => new Map(folders.map((f) => [f.id, f.name])),
    [folders],
  );

  const handleMergeGroup = async (group: DuplicateGroup) => {
    setBusyKey(group.key);
    try {
      const plan = buildMergedContactPlan(group.contacts);
      await api.mergeDuplicateContacts(
        plan.primary.id,
        plan.mergedPatch,
        plan.duplicateIds,
      );
      onNotify(
        `Duplicados de "${group.matchValue}" fusionados en 1 registro completo.`,
        'success',
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudieron fusionar.',
        'error',
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleMergeAllDuplicates = async () => {
    if (report.duplicateGroups.length === 0) return;
    setBusyKey('__all__');
    let mergedTotal = 0;
    try {
      for (const group of report.duplicateGroups) {
        const plan = buildMergedContactPlan(group.contacts);
        await api.mergeDuplicateContacts(
          plan.primary.id,
          plan.mergedPatch,
          plan.duplicateIds,
        );
        mergedTotal += plan.duplicateIds.length;
      }
      onNotify(
        `Limpieza completada: ${mergedTotal} registro(s) duplicado(s) fusionados.`,
        'success',
      );
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Error durante la fusión masiva de duplicados.',
        'error',
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleFixEmail = async (user: ClientUser, nextEmail: string) => {
    const clean = nextEmail.trim();
    if (!STRICT_EMAIL_REGEX.test(clean)) {
      onNotify('Escribe un correo electrónico válido antes de guardar.', 'error');
      return;
    }
    setBusyKey(user.id);
    try {
      await api.updateUser(user.id, { email: clean });
      setInlineEmails((prev) => {
        const copy = { ...prev };
        delete copy[user.id];
        return copy;
      });
      onNotify(`Correo corregido para ${user.fullName || clean}.`, 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudo corregir el correo.',
        'error',
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteUser = async (user: ClientUser) => {
    setBusyKey(user.id);
    try {
      await api.deleteUser(user.id);
      onNotify(`Registro "${user.fullName || user.email || user.id}" eliminado.`, 'info');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudo eliminar el registro.',
        'error',
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleApplyAllSuggestions = async () => {
    const fixable = report.emailIssues.filter((item) => item.suggestedEmail);
    if (fixable.length === 0) return;
    setBusyKey('__fix_all_typos__');
    try {
      for (const item of fixable) {
        if (item.suggestedEmail) {
          await api.updateUser(item.user.id, { email: item.suggestedEmail });
        }
      }
      onNotify(
        `${fixable.length} correo(s) corregido(s) automáticamente.`,
        'success',
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Error al corregir correos.',
        'error',
      );
    } finally {
      setBusyKey(null);
    }
  };

  const fixableSuggestionsCount = report.emailIssues.filter(
    (item) => item.suggestedEmail,
  ).length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="hygiene-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4"
    >
      <div className="w-full max-w-3xl max-h-[86vh] flex flex-col bg-white border border-[#94A3B8] rounded-xl overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-5 py-3.5 bg-white border-b border-[#CBD5E1] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3
              id="hygiene-modal-title"
              className="text-[16px] font-bold text-[#0F172A] flex items-center gap-2"
            >
              <Sparkles className="h-4 w-4 text-[#2563EB]" />
              <span>Revisión de duplicados y correos inválidos</span>
            </h3>
            <p className="text-[12px] text-[#64748B] mt-0.5">
              Detecta contactos repetidos y correos mal escritos antes de enviar campañas.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white border border-transparent hover:border-[#CBD5E1]"
            aria-label="Cerrar revisión"
          >
            <I8Close className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs & Quick Global Action */}
        <div className="px-5 py-2.5 bg-white border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="inline-flex items-center p-1 bg-white border border-[#CBD5E1] rounded-lg gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('duplicates')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] rounded-md transition-colors ${
                activeTab === 'duplicates'
                  ? 'bg-[#0F172A] text-white font-semibold'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>Duplicados ({report.duplicateGroups.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('emails')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] rounded-md transition-colors ${
                activeTab === 'emails'
                  ? 'bg-[#0F172A] text-white font-semibold'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              <MailWarning className="h-3.5 w-3.5" />
              <span>Correos con error ({report.emailIssues.length})</span>
            </button>
          </div>

          {activeTab === 'duplicates' && report.duplicateGroups.length > 0 && (
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => void handleMergeAllDuplicates()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-semibold text-white bg-[#0F172A] rounded-lg hover:bg-[#1E293B] disabled:opacity-45"
            >
              <GitMerge className="h-3.5 w-3.5" />
              {busyKey === '__all__'
                ? 'Fusionando...'
                : `Fusionar todos (${report.extraDuplicateCount} repetidos)`}
            </button>
          )}

          {activeTab === 'emails' && fixableSuggestionsCount > 0 && (
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => void handleApplyAllSuggestions()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-45"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {busyKey === '__fix_all_typos__'
                ? 'Corrigiendo...'
                : `Corregir sugerencias (${fixableSuggestionsCount})`}
            </button>
          )}
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 bg-white space-y-3">
          {activeTab === 'duplicates' ? (
            report.duplicateGroups.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <CheckCircle2 className="h-10 w-10 text-[#16A34A] mx-auto" />
                <div className="text-[15px] font-semibold text-[#0F172A]">
                  Sin contactos duplicados
                </div>
                <p className="text-[13px] text-[#64748B]">
                  No se detectaron correos ni teléfonos repetidos en tu base.
                </p>
              </div>
            ) : (
              report.duplicateGroups.map((group) => {
                const plan = buildMergedContactPlan(group.contacts);
                const isBusy = busyKey === group.key || busyKey === '__all__';
                return (
                  <div
                    key={group.key}
                    className="border border-[#CBD5E1] rounded-xl overflow-hidden bg-white"
                  >
                    <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-[#D97706] mr-2">
                          {group.reason === 'email'
                            ? 'Correo repetido'
                            : 'Teléfono repetido'}
                        </span>
                        <span className="font-mono text-[12px] font-semibold text-[#0F172A]">
                          {group.matchValue}
                        </span>
                        <span className="ml-2 text-[11px] text-[#64748B]">
                          ({group.contacts.length} registros)
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => void handleMergeGroup(group)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-semibold text-[#0F172A] bg-white border border-[#0F172A] rounded-lg hover:bg-[#0F172A] hover:text-white disabled:opacity-45 transition-colors"
                      >
                        <GitMerge className="h-3.5 w-3.5" />
                        {isBusy ? 'Fusionando...' : 'Fusionar y conservar datos'}
                      </button>
                    </div>

                    <div className="divide-y divide-[#E2E8F0]">
                      {group.contacts.map((contact) => {
                        const isPrimary = contact.id === plan.primary.id;
                        const folderLabels = contact.folderIds
                          .map((fid) => folderNameMap.get(fid))
                          .filter(Boolean)
                          .join(', ');
                        return (
                          <div
                            key={contact.id}
                            className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-[#0F172A]">
                                  {contact.fullName || 'Sin nombre'}
                                </span>
                                {isPrimary ? (
                                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#DCFCE7] text-[#15803D]">
                                    Se conserva (principal)
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#FEF3C7] text-[#B45309]">
                                    Se fusiona y elimina
                                  </span>
                                )}
                                {contact.excluded && (
                                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#FEE2E2] text-[#DC2626]">
                                    No enviar
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[#64748B] flex flex-wrap items-center gap-2">
                                <span className="font-mono">
                                  {contact.email || 'Sin correo'}
                                </span>
                                {contact.company && (
                                  <span>· {contact.company}</span>
                                )}
                                {contact.phone && (
                                  <span className="font-mono">
                                    · {contact.phone}
                                  </span>
                                )}
                                {folderLabels && (
                                  <span>· Carpetas: {folderLabels}</span>
                                )}
                              </div>
                            </div>
                            <span className="text-[11px] text-[#64748B] tabular-nums shrink-0">
                              {countFilledFields(contact)} campos llenos
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )
          ) : report.emailIssues.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <CheckCircle2 className="h-10 w-10 text-[#16A34A] mx-auto" />
              <div className="text-[15px] font-semibold text-[#0F172A]">
                Todos los correos tienen formato válido
              </div>
              <p className="text-[13px] text-[#64748B]">
                No se encontraron direcciones vacías, inválidas ni errores de dominio.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {report.emailIssues.map((item) => {
                const draftVal =
                  inlineEmails[item.user.id] ?? item.user.email ?? '';
                const isBusy =
                  busyKey === item.user.id || busyKey === '__fix_all_typos__';
                return (
                  <div
                    key={item.user.id}
                    className="p-3.5 border border-[#CBD5E1] rounded-xl bg-white flex flex-col gap-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[#0F172A]">
                          {item.user.fullName || 'Sin nombre'}
                          {item.user.company && (
                            <span className="ml-1.5 text-[12px] font-normal text-[#64748B]">
                              · {item.user.company}
                            </span>
                          )}
                        </div>
                        <div className="text-[12px] text-[#DC2626] font-medium">
                          {item.message}
                        </div>
                      </div>

                      {item.suggestedEmail && (
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() =>
                            void handleFixEmail(item.user, item.suggestedEmail!)
                          }
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-semibold text-[#1D4ED8] bg-[#EFF6FF] border border-[#93C5FD] rounded-lg hover:bg-[#DBEAFE] disabled:opacity-45"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>Corregir a {item.suggestedEmail}</span>
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="email"
                        value={draftVal}
                        onChange={(e) =>
                          setInlineEmails((prev) => ({
                            ...prev,
                            [item.user.id]: e.target.value,
                          }))
                        }
                        placeholder="nuevo@correo.com"
                        className="flex-1 min-w-[220px] h-9 px-3 text-[12px] font-mono bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleFixEmail(item.user, draftVal)}
                        className="h-9 px-3 text-[12px] font-semibold text-white bg-[#0F172A] rounded-lg hover:bg-[#1E293B] disabled:opacity-45"
                      >
                        Guardar correo
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDeleteUser(item.user)}
                        title="Eliminar este registro"
                        className="h-9 px-2.5 inline-flex items-center gap-1 text-[12px] font-medium text-[#DC2626] bg-white border border-[#FCA5A5] rounded-lg hover:border-[#DC2626] disabled:opacity-45"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-white border-t border-[#CBD5E1] flex items-center justify-between gap-2 shrink-0">
          <span className="text-[12px] text-[#64748B]">
            Al fusionar duplicados se combinan carpetas y campos faltantes automáticamente.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-[13px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#0F172A]"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
