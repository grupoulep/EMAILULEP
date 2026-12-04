import { useState } from 'react';
import type { GmailAccountInfo } from '../types';
import { api } from '../utils/api';
import {
  I8AuditShield,
  I8ChevronDown,
  I8ChevronRight,
  I8Close,
  I8Disconnect,
  I8GmailConnect,
  I8Refresh,
  I8SendPlane,
  I8SuccessCircle,
} from './Icons8';

interface ConnectionPanelProps {
  gmailAccount: GmailAccountInfo | null;
  gmailToken: string | null;
  isConnecting: boolean;
  onConnect: () => Promise<void>;
  onDisconnect: () => Promise<void>;
  onGoToSend: () => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

function GoogleLogoMark() {
  return (
    <svg
      version="1.1"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      className="h-5 w-5 shrink-0 block"
      aria-hidden="true"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
      <path fill="none" d="M0 0h48v48H0z" />
    </svg>
  );
}

export function ConnectionPanel({
  gmailAccount,
  gmailToken,
  isConnecting,
  onConnect,
  onDisconnect,
  onGoToSend,
  onNotify,
}: ConnectionPanelProps) {
  const [testDrawerOpen, setTestDrawerOpen] = useState(false);
  const [detailsDrawerOpen, setDetailsDrawerOpen] = useState(false);

  const [testTo, setTestTo] = useState(gmailAccount?.email ?? '');
  const [testSubject, setTestSubject] = useState('Prueba de envío de correo');
  const [testBody, setTestBody] = useState(
    'Hola,\n\nEste es un correo de prueba para verificar que la cuenta de Google Gmail está conectada correctamente.',
  );
  const [showConfirmTestModal, setShowConfirmTestModal] = useState(false);
  const [isSendingTest, setIsSendingTest] = useState(false);

  const isConnected = Boolean(gmailAccount && gmailToken);

  const handleOpenConfirmTest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isConnected) {
      onNotify('Conecta primero tu cuenta de Google Gmail.', 'error');
      return;
    }
    const target = (testTo || gmailAccount?.email || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(target)) {
      onNotify('Ingresa un correo electrónico válido para la prueba.', 'error');
      return;
    }
    setTestTo(target);
    setShowConfirmTestModal(true);
  };

  const handleConfirmSendTest = async () => {
    if (!gmailToken || !gmailAccount) return;
    setIsSendingTest(true);
    try {
      const res = await api.sendTestGmail(
        {
          to: testTo.trim(),
          subject: testSubject.trim() || 'Prueba de envío',
          body: testBody.trim(),
          senderEmail: gmailAccount.email,
        },
        gmailToken,
      );
      setShowConfirmTestModal(false);
      onNotify(
        `Correo de prueba enviado a ${testTo.trim()} (ID ${res.messageId}).`,
        'success',
      );
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'No se pudo enviar el correo de prueba.',
        'error',
      );
    } finally {
      setIsSendingTest(false);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-white">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 px-6 py-3.5 bg-white border-b border-[#CBD5E1] shrink-0">
        <div className="min-w-0 pl-10 lg:pl-0">
          <h1 className="text-[19px] font-bold tracking-tight text-[#0F172A]">
            Conexión
          </h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-[#64748B]">
            <span>Google Gmail para envío de correos</span>
            <span aria-hidden="true">·</span>
            <span
              className={`font-medium ${
                isConnected ? 'text-[#16A34A]' : 'text-[#64748B]'
              }`}
            >
              {isConnected ? `Conectado (${gmailAccount?.email})` : 'Sin conectar'}
            </span>
          </div>
        </div>

        {isConnected && (
          <button
            type="button"
            onClick={onGoToSend}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0F172A] border border-[#0F172A] rounded-lg hover:bg-[#1E293B] transition-colors whitespace-nowrap shrink-0"
          >
            <I8SendPlane className="h-4 w-4" />
            Ir a Enviar
          </button>
        )}
      </header>

      {/* Main White Body */}
      <div className="flex-1 overflow-y-auto bg-white p-6">
        <div className="max-w-3xl mx-auto space-y-5">
          {/* Primary Google Gmail Connection Block */}
          <section className="bg-white border border-[#CBD5E1] rounded-xl overflow-hidden">
            <div className="px-6 py-4 bg-white border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <I8GmailConnect className="h-7 w-7 shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-[15px] font-bold text-[#0F172A]">
                    Cuenta de envío Google Gmail
                  </h2>
                  <p className="text-[12px] text-[#64748B]">
                    Conecta la cuenta desde la cual saldrán los correos electrónicos
                  </p>
                </div>
              </div>

              <span
                className={`px-2.5 py-1 text-[12px] font-semibold rounded-md border bg-white ${
                  isConnected
                    ? 'border-[#16A34A] text-[#16A34A]'
                    : 'border-[#CBD5E1] text-[#64748B]'
                }`}
              >
                {isConnected ? 'Conectado' : 'Desconectado'}
              </span>
            </div>

            <div className="p-6 bg-white space-y-5">
              {isConnected && gmailAccount ? (
                <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-lg border border-[#CBD5E1] bg-white">
                  <div className="flex items-center gap-3.5 min-w-0">
                    {gmailAccount.photoURL ? (
                      <img
                        src={gmailAccount.photoURL}
                        alt={gmailAccount.displayName || gmailAccount.email}
                        referrerPolicy="no-referrer"
                        className="h-11 w-11 rounded-full border border-[#CBD5E1] object-cover shrink-0"
                      />
                    ) : (
                      <div className="h-11 w-11 rounded-full border border-[#CBD5E1] bg-white flex items-center justify-center text-[15px] font-bold text-[#0F172A] shrink-0">
                        {(gmailAccount.displayName || gmailAccount.email || 'G')
                          .charAt(0)
                          .toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <I8SuccessCircle className="h-4 w-4 shrink-0" />
                        <span className="text-[14px] font-bold text-[#0F172A] truncate">
                          {gmailAccount.displayName || 'Cuenta de Google'}
                        </span>
                      </div>
                      <div className="font-mono text-[13px] text-[#475569] truncate">
                        {gmailAccount.email}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isConnecting}
                      onClick={() => void onConnect()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#0F172A] transition-colors disabled:opacity-50"
                    >
                      <I8Refresh className="h-4 w-4" />
                      Cambiar cuenta
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDisconnect()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-medium text-[#DC2626] bg-white border border-[#FCA5A5] rounded-lg hover:border-[#DC2626] transition-colors"
                    >
                      <I8Disconnect className="h-4 w-4" />
                      Desconectar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="text-[13px] text-[#475569] leading-relaxed">
                    Inicia sesión con tu cuenta de Google Gmail y otorga el permiso
                    de envío para despachar correos directamente desde tu dirección,
                    respetando la cola secuencial de 1.5 segundos y el registro de
                    auditoría interna.
                  </p>

                  {/* Official Google Sign-In Button style on pure white */}
                  <div>
                    <button
                      type="button"
                      disabled={isConnecting}
                      onClick={() => void onConnect()}
                      className="inline-flex items-center gap-3 h-11 px-5 rounded-lg bg-white border border-[#94A3B8] hover:border-[#0F172A] text-[#0F172A] text-[14px] font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      <GoogleLogoMark />
                      <span>
                        {isConnecting
                          ? 'Conectando con Google...'
                          : 'Conectar con Google Gmail'}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Collapsible Accordion 1: Prueba rápida de envío */}
          <section className="bg-white border border-[#CBD5E1] rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => {
                if (!testDrawerOpen && !testTo && gmailAccount?.email) {
                  setTestTo(gmailAccount.email);
                }
                setTestDrawerOpen((v) => !v);
              }}
              className="w-full px-6 py-3.5 bg-white flex items-center justify-between gap-3 text-left border-b border-transparent hover:border-[#E2E8F0] transition-colors"
            >
              <span className="flex items-center gap-2 text-[14px] font-semibold text-[#0F172A]">
                {testDrawerOpen ? (
                  <I8ChevronDown className="h-4 w-4 shrink-0" />
                ) : (
                  <I8ChevronRight className="h-4 w-4 shrink-0" />
                )}
                Probar envío de correo
              </span>
              <span className="text-[12px] text-[#64748B]">
                {testDrawerOpen ? 'Ocultar' : 'Desplegar'}
              </span>
            </button>

            {testDrawerOpen && (
              <form
                onSubmit={handleOpenConfirmTest}
                className="px-6 py-5 bg-white border-t border-[#E2E8F0] space-y-3.5"
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="test-email-to"
                      className="block text-[12px] font-semibold text-[#334155] mb-1"
                    >
                      Correo destinatario de prueba
                    </label>
                    <input
                      id="test-email-to"
                      type="email"
                      required
                      value={testTo}
                      onChange={(e) => setTestTo(e.target.value)}
                      placeholder={
                        gmailAccount?.email || 'destinatario@ejemplo.com'
                      }
                      className="w-full h-9 px-3 text-[13px] font-mono bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="test-email-subject"
                      className="block text-[12px] font-semibold text-[#334155] mb-1"
                    >
                      Asunto
                    </label>
                    <input
                      id="test-email-subject"
                      type="text"
                      required
                      value={testSubject}
                      onChange={(e) => setTestSubject(e.target.value)}
                      className="w-full h-9 px-3 text-[13px] bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="test-email-body"
                    className="block text-[12px] font-semibold text-[#334155] mb-1"
                  >
                    Mensaje de prueba
                  </label>
                  <textarea
                    id="test-email-body"
                    rows={3}
                    value={testBody}
                    onChange={(e) => setTestBody(e.target.value)}
                    className="w-full p-3 text-[13px] bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={!isConnected || isSendingTest}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0F172A] border border-[#0F172A] rounded-lg hover:bg-[#1E293B] disabled:opacity-40 transition-colors"
                  >
                    <I8SendPlane className="h-4 w-4" />
                    Enviar prueba
                  </button>
                </div>
              </form>
            )}
          </section>

          {/* Collapsible Accordion 2: Seguridad y permisos */}
          <section className="bg-white border border-[#CBD5E1] rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setDetailsDrawerOpen((v) => !v)}
              className="w-full px-6 py-3.5 bg-white flex items-center justify-between gap-3 text-left"
            >
              <span className="flex items-center gap-2 text-[14px] font-semibold text-[#0F172A]">
                {detailsDrawerOpen ? (
                  <I8ChevronDown className="h-4 w-4 shrink-0" />
                ) : (
                  <I8ChevronRight className="h-4 w-4 shrink-0" />
                )}
                Detalles de permisos y sesión
              </span>
              <span className="text-[12px] text-[#64748B]">
                {detailsDrawerOpen ? 'Ocultar' : 'Desplegar'}
              </span>
            </button>

            {detailsDrawerOpen && (
              <div className="px-6 py-4 bg-white border-t border-[#E2E8F0] divide-y divide-[#E2E8F0] text-[13px]">
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <span className="text-[#475569]">Permiso solicitado</span>
                  <span className="font-mono text-[12px] text-[#0F172A]">
                    Solo envío de correo (gmail.send)
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <span className="text-[#475569]">Almacenamiento de sesión</span>
                  <span className="text-[#0F172A] font-medium">
                    En memoria (se borra al desconectar o recargar)
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <span className="text-[#475569]">Control de despacho</span>
                  <span className="inline-flex items-center gap-1.5 text-[#0F172A] font-medium">
                    <I8AuditShield className="h-4 w-4" />
                    Cadencia fija 1.5 s + auditoría interna
                  </span>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Explicit Confirmation Modal before sending test email via Gmail */}
      {showConfirmTestModal && gmailAccount && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-test-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4"
        >
          <div className="w-full max-w-md bg-white border border-[#94A3B8] rounded-xl overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 bg-white border-b border-[#CBD5E1] flex items-center justify-between">
              <h3
                id="confirm-test-title"
                className="text-[15px] font-bold text-[#0F172A]"
              >
                Confirmar envío de correo de prueba
              </h3>
              <button
                type="button"
                onClick={() => setShowConfirmTestModal(false)}
                className="p-1 rounded border border-transparent hover:border-[#CBD5E1]"
                aria-label="Cerrar diálogo"
              >
                <I8Close className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 bg-white space-y-3 text-[13px] text-[#334155]">
              <p>
                Se enviará un correo electrónico real desde tu cuenta conectada de
                Google Gmail:
              </p>
              <div className="p-3 rounded-lg border border-[#CBD5E1] bg-white space-y-1.5 text-[12px]">
                <div className="flex justify-between gap-2">
                  <span className="text-[#64748B]">Remitente:</span>
                  <span className="font-mono font-medium text-[#0F172A]">
                    {gmailAccount.email}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#64748B]">Destinatario:</span>
                  <span className="font-mono font-medium text-[#0F172A]">
                    {testTo}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#64748B]">Asunto:</span>
                  <span className="font-medium text-[#0F172A] truncate">
                    {testSubject}
                  </span>
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-white border-t border-[#CBD5E1] flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isSendingTest}
                onClick={() => setShowConfirmTestModal(false)}
                className="px-3.5 py-2 text-[13px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#0F172A]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSendingTest}
                onClick={() => void handleConfirmSendTest()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold text-white bg-[#0F172A] border border-[#0F172A] rounded-lg hover:bg-[#1E293B] disabled:opacity-50"
              >
                <I8SendPlane className="h-4 w-4" />
                {isSendingTest ? 'Enviando...' : 'Confirmar y enviar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
