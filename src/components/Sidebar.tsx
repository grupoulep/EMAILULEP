import { useState } from 'react';
import type { GmailAccountInfo, QueueState, SidebarSection } from '../types';
import {
  I8BrandMail,
  I8Close,
  I8FolderTree,
  I8GmailConnect,
  I8Menu,
  I8PanelClose,
  I8PanelOpen,
  I8SendPlane,
  I8Signature,
  I8SurveyLink,
  I8TemplateDoc,
  I8UsersSheet,
} from './Icons8';

interface SidebarProps {
  activeSection: SidebarSection;
  onSelectSection: (section: SidebarSection) => void;
  userCount: number;
  surveyCount: number;
  folderCount: number;
  templateCount: number;
  signatureCount: number;
  hasActiveSignature: boolean;
  queue: QueueState;
  gmailAccount: GmailAccountInfo | null;
  mobileOpen: boolean;
  onToggleMobile: () => void;
}

export function Sidebar({
  activeSection,
  onSelectSection,
  userCount,
  surveyCount,
  folderCount,
  templateCount,
  signatureCount,
  hasActiveSignature,
  queue,
  gmailAccount,
  mobileOpen,
  onToggleMobile,
}: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);

  const completedCount = queue.jobs.filter(
    (j) =>
      j.status === 'entregado' ||
      j.status === 'error' ||
      j.status === 'en_transito',
  ).length;
  const totalQueueCount = queue.jobs.length;
  const errorCount = queue.jobs.filter((j) => j.status === 'error').length;

  const navItems: Array<{
    id: SidebarSection;
    label: string;
    Icon: typeof I8UsersSheet;
    meta: string;
    isAlert?: boolean;
    isPositive?: boolean;
  }> = [
    {
      id: 'registrar',
      label: 'Registrar usuarios',
      Icon: I8UsersSheet,
      meta: String(userCount),
    },
    {
      id: 'encuesta',
      label: 'Encuesta',
      Icon: I8SurveyLink,
      meta: String(surveyCount),
    },
    {
      id: 'carpetas',
      label: 'Carpetas',
      Icon: I8FolderTree,
      meta: String(folderCount),
    },
    {
      id: 'plantillas',
      label: 'Plantillas',
      Icon: I8TemplateDoc,
      meta: String(templateCount),
    },
    {
      id: 'firmas',
      label: 'Firmas',
      Icon: I8Signature,
      meta: hasActiveSignature ? 'Activa' : String(signatureCount),
      isPositive: hasActiveSignature,
    },
    {
      id: 'enviar',
      label: 'Enviar',
      Icon: I8SendPlane,
      meta: queue.isRunning
        ? `${completedCount}/${totalQueueCount}`
        : errorCount > 0
          ? `${errorCount} err`
          : totalQueueCount > 0
            ? String(totalQueueCount)
            : '0',
      isAlert: errorCount > 0 && !queue.isRunning,
    },
    {
      id: 'conexion',
      label: 'Conexión',
      Icon: I8GmailConnect,
      meta: gmailAccount ? 'Activo' : 'Conectar',
      isPositive: Boolean(gmailAccount),
    },
  ];

  const handleSelect = (id: SidebarSection) => {
    onSelectSection(id);
    if (mobileOpen) onToggleMobile();
  };

  const renderSidebarBody = (isCompact: boolean) => (
    <div className="flex h-full flex-col bg-white border-r border-[#CBD5E1] select-none">
      {/* Brand mark & desktop collapse toggle */}
      <div
        className={`flex h-15 items-center border-b border-[#CBD5E1] bg-white shrink-0 ${
          isCompact ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        {!isCompact && (
          <div className="flex items-center gap-2.5 min-w-0">
            <I8BrandMail className="h-7 w-7 shrink-0" />
            <span className="font-[family-name:var(--font-display)] text-[16px] font-bold tracking-tight text-[#0F172A] whitespace-nowrap">
              EMAIL ULEP
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          title={isCompact ? 'Desplegar menú lateral' : 'Contraer menú lateral'}
          aria-label={
            isCompact ? 'Desplegar menú lateral' : 'Contraer menú lateral'
          }
          className="hidden lg:inline-flex p-1.5 bg-white border border-transparent hover:border-[#CBD5E1] rounded-md transition-colors"
        >
          {isCompact ? (
            <I8PanelOpen className="h-4.5 w-4.5" />
          ) : (
            <I8PanelClose className="h-4.5 w-4.5" />
          )}
        </button>

        <button
          type="button"
          onClick={onToggleMobile}
          className="lg:hidden p-1.5 rounded-md bg-white border border-transparent hover:border-[#CBD5E1]"
          aria-label="Cerrar menú"
        >
          <I8Close className="h-5 w-5" />
        </button>
      </div>

      {/* Main 5 Navigation Sections */}
      <nav
        aria-label="Secciones principales"
        className={`flex-1 py-4 space-y-1.5 overflow-y-auto bg-white ${
          isCompact ? 'px-2' : 'px-3'
        }`}
      >
        {navItems.map((item) => {
          const { Icon } = item;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              title={isCompact ? `${item.label} (${item.meta})` : undefined}
              onClick={() => handleSelect(item.id)}
              className={`w-full flex items-center rounded-lg text-[14px] font-medium border transition-colors duration-150 bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A] ${
                isCompact
                  ? 'justify-center p-2.5'
                  : 'justify-between gap-3 px-3 py-2.5'
              } ${
                isActive
                  ? 'text-[#0F172A] font-semibold border-[#0F172A]'
                  : 'text-[#475569] border-transparent hover:text-[#0F172A] hover:border-[#CBD5E1]'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="h-5 w-5 shrink-0" />
                {!isCompact && (
                  <span className="truncate whitespace-nowrap">
                    {item.label}
                  </span>
                )}
              </span>
              {!isCompact && (
                <span
                  className={`font-mono text-[11px] tabular-nums shrink-0 ${
                    item.isPositive
                      ? 'text-[#16A34A] font-semibold'
                      : item.isAlert
                        ? 'text-[#DC2626] font-medium'
                        : isActive
                          ? 'text-[#0F172A]'
                          : 'text-[#64748B]'
                  }`}
                >
                  {item.meta}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Live Queue Summary */}
      {(queue.isRunning || queue.isPaused) && !isCompact && (
        <div className="mx-3 mb-4 p-3 rounded-lg border border-[#CBD5E1] bg-white">
          <div className="flex items-center justify-between text-[12px] font-medium text-[#0F172A]">
            <span>{queue.isPaused ? 'Cola en pausa' : 'Envío en curso'}</span>
            <span className="font-mono tabular-nums text-[#0F172A]">
              {completedCount}/{totalQueueCount}
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full rounded-full border border-[#CBD5E1] bg-white overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#1E3A8A] via-[#2563EB] to-[#38BDF8] transition-all duration-300"
              style={{
                width: `${
                  totalQueueCount > 0
                    ? Math.round((completedCount / totalQueueCount) * 100)
                    : 0
                }%`,
              }}
            />
          </div>
          <div className="mt-1.5 text-[11px] text-[#64748B] font-mono tabular-nums">
            Intervalo fijo: 1.5 s / correo
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      <button
        type="button"
        onClick={onToggleMobile}
        className="lg:hidden fixed top-3 left-3 z-40 flex h-10 w-10 items-center justify-center rounded-lg bg-white border border-[#CBD5E1]"
        aria-label="Abrir navegación"
      >
        <I8Menu className="h-5 w-5" />
      </button>

      <aside
        className={`hidden lg:block shrink-0 h-screen sticky top-0 bg-white transition-[width] duration-150 ${
          collapsed ? 'w-[60px]' : 'w-[244px]'
        }`}
      >
        {renderSidebarBody(collapsed)}
      </aside>

      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-900/35"
            onClick={onToggleMobile}
          />
          <aside className="relative w-[264px] max-w-[82vw] h-full z-10 bg-white">
            {renderSidebarBody(false)}
          </aside>
        </div>
      )}
    </>
  );
}
