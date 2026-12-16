import { useMemo, useRef, useState } from 'react';
import { CheckCircle2, Paperclip, Send, X } from 'lucide-react';
import type {
  ClientUser,
  EmailAttachment,
  EmailSignature,
  GmailAccountInfo,
} from '../types';
import { api } from '../utils/api';
import {
  filesToEmailAttachments,
  formatBytes,
  MAX_ATTACHMENTS_COUNT,
} from '../utils/attachments';
import { appendSignatureToEmailBody } from '../utils/signatureHtml';
import { resolveTemplateText } from '../utils/templateVariables';
import { I8Close, I8GmailConnect } from './Icons8';

interface TestEmailModalProps {
  templateName: string;
  subject: string;
  body: string;
  signature: EmailSignature | null;
  users: ClientUser[];
  initialSampleUserId?: string;
  initialAttachments?: EmailAttachment[];
  gmailAccount: GmailAccountInfo | null;
  gmailToken: string | null;
  onConnectGmail?: () => Promise<void>;
  onClose: () => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export function TestEmailModal({
  templateName,
  subject,
  body,
  signature,
  users,
  initialSampleUserId,
  initialAttachments = [],
  gmailAccount,
  gmailToken,
  onConnectGmail,
  onClose,
  onNotify,
}: TestEmailModalProps) {
  const [recipientEmail, setRecipientEmail] = useState<string>(
    gmailAccount?.email ?? '',
  );
  const [sampleUserId, setSampleUserId] = useState<string>(
    initialSampleUserId || users[0]?.id || '',
  );
  const [prefixSubject, setPrefixSubject] = useState(true);
  const [attachments, setAttachments] =
    useState<EmailAttachment[]>(initialAttachments);
  const [isSending, setIsSending] = useState(false);
  const [sentMessageId, setSentMessageId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isGmailConnected = Boolean(gmailAccount && gmailToken);

  const sampleUser = useMemo(
    () => users.find((u) => u.id === sampleUserId) ?? users[0],
    [users, sampleUserId],
  );

  const resolvedSubject = useMemo(() => {
    const base = resolveTemplateText(subject || '(Sin asunto)', sampleUser ?? {}, true);
    return prefixSubject ? `[PRUEBA] ${base}` : base;
  }, [subject, sampleUser, prefixSubject]);

  const resolvedBody = useMemo(() => {
    const combined = appendSignatureToEmailBody(body, signature?.body ?? null);
    return resolveTemplateText(combined, sampleUser ?? {}, true);
  }, [body, signature, sampleUser]);

  const handleAttachFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    e.target.value = '';
    if (!files || files.length === 0) return;

    const { added, errors } = await filesToEmailAttachments(files, attachments);
    if (added.length > 0) {
      setAttachments((prev) => [...prev, ...added]);
    }
    if (errors.length > 0) {
      onNotify(errors[0], 'error');
    }
  };

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gmailToken || !gmailAccount) {
      onNotify('Conecta tu cuenta de Google Gmail primero.', 'error');
      return;
    }
    const cleanTo = recipientEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanTo)) {
      onNotify('Ingresa un correo electrónico de destino válido.', 'error');
      return;
    }

    setIsSending(true);
    setSentMessageId(null);
    try {
      const res = await api.sendTestGmail(
        {
          to: cleanTo,
          subject: resolvedSubject,
          body: resolvedBody,
          senderEmail: gmailAccount.email,
          attachments,
        },
        gmailToken,
      );
      setSentMessageId(res.messageId);
      onNotify(`Correo de prueba enviado correctamente a ${cleanTo}.`, 'success');
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'No se pudo enviar el correo de prueba.',
        'error',
      );
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="test-email-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4"
    >
      <form
        onSubmit={handleSendTest}
        className="w-full max-w-lg bg-white border border-[#94A3B8] rounded-xl overflow-hidden shadow-xl"
      >
        <div className="px-5 py-3.5 bg-white border-b border-[#CBD5E1] flex items-center justify-between gap-3">
          <div>
            <h3
              id="test-email-modal-title"
              className="text-[15px] font-bold text-[#0F172A]"
            >
              Enviar correo de prueba
            </h3>
            <p className="text-[12px] text-[#64748B]">
              Verifica en tu bandeja real de Gmail cómo llega el diseño, campos y firma.
            </p>
          </div>
          <button
            type="button"
            disabled={isSending}
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white border border-transparent hover:border-[#CBD5E1]"
            aria-label="Cerrar correo de prueba"
          >
            <I8Close className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 bg-white text-[13px]">
          {!isGmailConnected && (
            <div className="p-3.5 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#991B1B]">
              <span>Debes conectar tu cuenta de Gmail para enviar pruebas reales.</span>
              {onConnectGmail && (
                <button
                  type="button"
                  onClick={() => void onConnectGmail()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-semibold text-[#0F172A] bg-white border border-[#0F172A] rounded-lg hover:bg-[#F8FAFC]"
                >
                  <I8GmailConnect className="h-3.5 w-3.5" />
                  Conectar Gmail
                </button>
              )}
            </div>
          )}

          <div>
            <label
              htmlFor="test-email-to"
              className="block text-[12px] font-semibold text-[#0F172A] mb-1"
            >
              Correo donde recibirás la prueba
            </label>
            <input
              id="test-email-to"
              type="email"
              required
              value={recipientEmail}
              onChange={(e) => setRecipientEmail(e.target.value)}
              placeholder="tu-correo@gmail.com"
              className="w-full h-9 px-3 text-[13px] font-mono bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
            />
          </div>

          {users.length > 0 && (
            <div>
              <label
                htmlFor="test-email-sample-user"
                className="block text-[12px] font-semibold text-[#0F172A] mb-1"
              >
                Datos de contacto de ejemplo (para variables como {'{{nombre}}'})
              </label>
              <select
                id="test-email-sample-user"
                value={sampleUserId}
                onChange={(e) => setSampleUserId(e.target.value)}
                className="w-full h-9 px-2.5 text-[12px] bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
              >
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName || u.email} ({u.company || 'Sin empresa'})
                  </option>
                ))}
              </select>
            </div>
          )}

          <label className="inline-flex items-center gap-2 text-[12px] text-[#334155] cursor-pointer">
            <input
              type="checkbox"
              checked={prefixSubject}
              onChange={(e) => setPrefixSubject(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#0F172A]"
            />
            <span>Agregar prefijo [PRUEBA] al asunto</span>
          </label>

          {/* Optional attachments inside test modal */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold text-[#0F172A]">
                Adjuntos ({attachments.length}/{MAX_ATTACHMENTS_COUNT})
              </span>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                onChange={(e) => void handleAttachFiles(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={attachments.length >= MAX_ATTACHMENTS_COUNT}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 text-[12px] font-medium text-[#1D4ED8] hover:underline disabled:opacity-40"
              >
                <Paperclip className="h-3.5 w-3.5" />
                <span>Adjuntar archivo</span>
              </button>
            </div>

            {attachments.length > 0 && (
              <div className="space-y-1">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[12px]"
                  >
                    <span className="truncate text-[#0F172A] font-medium">
                      {att.name}{' '}
                      <span className="text-[#64748B] font-normal">
                        ({formatBytes(att.sizeBytes)})
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setAttachments((prev) =>
                          prev.filter((item) => item.id !== att.id),
                        )
                      }
                      className="text-[#64748B] hover:text-[#DC2626] p-0.5"
                      aria-label={`Quitar ${att.name}`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Summary card */}
          <div className="p-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] space-y-1 text-[12px]">
            <div className="flex justify-between gap-2">
              <span className="text-[#64748B]">Plantilla:</span>
              <span className="font-medium text-[#0F172A] truncate">
                {templateName || 'Borrador actual'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#64748B]">Asunto final:</span>
              <span className="font-medium text-[#0F172A] truncate">
                {resolvedSubject}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#64748B]">Firma incluida:</span>
              <span className="font-medium text-[#0F172A] truncate">
                {signature ? signature.name : 'Sin firma'}
              </span>
            </div>
          </div>

          {sentMessageId && (
            <div className="p-3 rounded-lg border border-[#86EFAC] bg-[#F0FDF4] flex items-center gap-2 text-[12px] text-[#166534]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                Enviado a <strong>{recipientEmail}</strong> (ID Gmail:{' '}
                <span className="font-mono">{sentMessageId}</span>). Revisa tu bandeja.
              </span>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-white border-t border-[#CBD5E1] flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={isSending}
            onClick={onClose}
            className="px-3.5 py-2 text-[13px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#0F172A]"
          >
            Cerrar
          </button>
          <button
            type="submit"
            disabled={isSending || !isGmailConnected}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold text-white bg-[#0F172A] border border-[#0F172A] rounded-lg hover:bg-[#1E293B] disabled:opacity-45"
          >
            <Send className="h-3.5 w-3.5" />
            {isSending ? 'Enviando prueba...' : 'Enviar prueba ahora'}
          </button>
        </div>
      </form>
    </div>
  );
}
