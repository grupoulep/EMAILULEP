import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Link2,
  Mail,
  PenTool,
  Search,
  Send,
  User,
  X,
} from 'lucide-react';
import type {
  ClientUser,
  EmailSignature,
  EmailTemplate,
  Folder,
  SidebarSection,
} from '../types';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  users: ClientUser[];
  folders: Folder[];
  templates: EmailTemplate[];
  signatures: EmailSignature[];
  onNavigate: (section: SidebarSection) => void;
  onSelectContact: (user: ClientUser) => void;
  onSendToContact: (user: ClientUser) => void;
  onOpenFolderInSheet: (folderId: string) => void;
  onSendToFolder: (folderId: string) => void;
  onOpenTemplate: (templateId: string) => void;
  onUseTemplateInSend: (templateId: string) => void;
}

interface CommandItem {
  id: string;
  group: 'Acciones' | 'Contactos' | 'Carpetas' | 'Plantillas' | 'Firmas';
  title: string;
  subtitle: string;
  icon: 'send' | 'users' | 'folder' | 'template' | 'signature' | 'survey' | 'mail' | 'user';
  onRun: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
}

export function CommandPalette({
  isOpen,
  onClose,
  users,
  folders,
  templates,
  signatures,
  onNavigate,
  onSelectContact,
  onSendToContact,
  onOpenFolderInSheet,
  onSendToFolder,
  onOpenTemplate,
  onUseTemplateInSend,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  const items = useMemo<CommandItem[]>(() => {
    const q = query.trim().toLowerCase();
    const list: CommandItem[] = [];

    const quickActions: CommandItem[] = [
      {
        id: 'act-send',
        group: 'Acciones',
        title: 'Iniciar nuevo envío de correos',
        subtitle: 'Configurar destinatarios, plantilla, firma y adjuntos',
        icon: 'send',
        onRun: () => {
          onNavigate('enviar');
          onClose();
        },
      },
      {
        id: 'act-users',
        group: 'Acciones',
        title: 'Ir a Base de contactos (Excel)',
        subtitle: `${users.length} contactos registrados`,
        icon: 'users',
        onRun: () => {
          onNavigate('registrar');
          onClose();
        },
      },
      {
        id: 'act-templates',
        group: 'Acciones',
        title: 'Crear o editar plantillas de correo',
        subtitle: `${templates.length} plantillas guardadas`,
        icon: 'template',
        onRun: () => {
          onNavigate('plantillas');
          onClose();
        },
      },
      {
        id: 'act-signatures',
        group: 'Acciones',
        title: 'Gestionar firmas de correo',
        subtitle: `${signatures.length} firmas configuradas`,
        icon: 'signature',
        onRun: () => {
          onNavigate('firmas');
          onClose();
        },
      },
      {
        id: 'act-surveys',
        group: 'Acciones',
        title: 'Crear enlace de encuesta de registro',
        subtitle: 'Captura nuevos contactos automáticamente',
        icon: 'survey',
        onRun: () => {
          onNavigate('encuesta');
          onClose();
        },
      },
      {
        id: 'act-connection',
        group: 'Acciones',
        title: 'Configurar conexión Google Gmail',
        subtitle: 'Conectar cuenta o enviar correo de prueba',
        icon: 'mail',
        onRun: () => {
          onNavigate('conexion');
          onClose();
        },
      },
    ];

    for (const action of quickActions) {
      if (
        !q ||
        action.title.toLowerCase().includes(q) ||
        action.subtitle.toLowerCase().includes(q)
      ) {
        list.push(action);
      }
    }

    const matchedFolders = folders
      .filter(
        (f) =>
          !q ||
          f.name.toLowerCase().includes(q) ||
          f.description.toLowerCase().includes(q),
      )
      .slice(0, q ? 8 : 3);
    for (const folder of matchedFolders) {
      const count = users.filter((u) => u.folderIds.includes(folder.id)).length;
      list.push({
        id: `fld-${folder.id}`,
        group: 'Carpetas',
        title: folder.name,
        subtitle: `${count} ${count === 1 ? 'contacto' : 'contactos'}`,
        icon: 'folder',
        onRun: () => {
          onOpenFolderInSheet(folder.id);
          onClose();
        },
        secondaryLabel: 'Enviar a carpeta',
        onSecondary: () => {
          onSendToFolder(folder.id);
          onClose();
        },
      });
    }

    const matchedTemplates = templates
      .filter(
        (t) =>
          !q ||
          t.name.toLowerCase().includes(q) ||
          t.subject.toLowerCase().includes(q),
      )
      .slice(0, q ? 8 : 3);
    for (const tpl of matchedTemplates) {
      list.push({
        id: `tpl-${tpl.id}`,
        group: 'Plantillas',
        title: tpl.name,
        subtitle: tpl.subject || tpl.id,
        icon: 'template',
        onRun: () => {
          onOpenTemplate(tpl.id);
          onClose();
        },
        secondaryLabel: 'Usar en envío',
        onSecondary: () => {
          onUseTemplateInSend(tpl.id);
          onClose();
        },
      });
    }

    if (q) {
      const matchedUsers = users
        .filter(
          (u) =>
            u.fullName.toLowerCase().includes(q) ||
            u.email.toLowerCase().includes(q) ||
            u.company.toLowerCase().includes(q) ||
            u.phone.toLowerCase().includes(q),
        )
        .slice(0, 8);
      for (const user of matchedUsers) {
        list.push({
          id: `usr-${user.id}`,
          group: 'Contactos',
          title: user.fullName || 'Sin nombre',
          subtitle: `${user.email || 'Sin correo'}${user.company ? ` · ${user.company}` : ''}`,
          icon: 'user',
          onRun: () => {
            onSelectContact(user);
            onClose();
          },
          secondaryLabel: 'Enviar correo',
          onSecondary: () => {
            onSendToContact(user);
            onClose();
          },
        });
      }

      const matchedSignatures = signatures
        .filter((s) => s.name.toLowerCase().includes(q))
        .slice(0, 4);
      for (const sig of matchedSignatures) {
        list.push({
          id: `sig-${sig.id}`,
          group: 'Firmas',
          title: sig.name,
          subtitle: sig.isDefault ? 'Firma activa en correos' : 'Firma guardada',
          icon: 'signature',
          onRun: () => {
            onNavigate('firmas');
            onClose();
          },
        });
      }
    }

    return list;
  }, [
    query,
    users,
    folders,
    templates,
    signatures,
    onNavigate,
    onSelectContact,
    onSendToContact,
    onOpenFolderInSheet,
    onSendToFolder,
    onOpenTemplate,
    onUseTemplateInSend,
    onClose,
  ]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          items.length > 0 ? (prev + 1) % items.length : 0,
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          items.length > 0 ? (prev - 1 + items.length) % items.length : 0,
        );
      } else if (e.key === 'Enter' && items[selectedIndex]) {
        e.preventDefault();
        items[selectedIndex].onRun();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, items, selectedIndex, onClose]);

  if (!isOpen) return null;

  const renderIcon = (icon: CommandItem['icon']) => {
    switch (icon) {
      case 'send':
        return <Send className="h-4 w-4 text-[#0F172A] shrink-0" />;
      case 'users':
        return <FileSpreadsheet className="h-4 w-4 text-[#475569] shrink-0" />;
      case 'folder':
        return <FolderOpen className="h-4 w-4 text-[#475569] shrink-0" />;
      case 'template':
        return <FileText className="h-4 w-4 text-[#475569] shrink-0" />;
      case 'signature':
        return <PenTool className="h-4 w-4 text-[#475569] shrink-0" />;
      case 'survey':
        return <Link2 className="h-4 w-4 text-[#475569] shrink-0" />;
      case 'mail':
        return <Mail className="h-4 w-4 text-[#475569] shrink-0" />;
      case 'user':
        return <User className="h-4 w-4 text-[#475569] shrink-0" />;
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Buscador rápido de plataforma"
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/35 pt-[10vh] px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white border border-[#94A3B8] rounded-xl overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[#E2E8F0]">
          <Search className="h-4 w-4 text-[#64748B] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar contactos, carpetas, plantillas o acciones..."
            className="flex-1 text-[14px] text-[#0F172A] placeholder:text-[#94A3B8] bg-white focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar buscador"
            className="p-1 text-[#64748B] hover:text-[#0F172A] rounded cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[58vh] overflow-y-auto py-2">
          {items.length === 0 ? (
            <div className="px-5 py-8 text-center text-[13px] text-[#64748B]">
              No se encontraron resultados para “{query}”.
            </div>
          ) : (
            items.map((item, idx) => {
              const isSelected = idx === selectedIndex;
              const showGroupHeader =
                idx === 0 || items[idx - 1].group !== item.group;
              return (
                <div key={item.id}>
                  {showGroupHeader && (
                    <div className="px-4 pt-2 pb-1 text-[11px] font-semibold text-[#64748B]">
                      {item.group}
                    </div>
                  )}
                  <div
                    onMouseEnter={() => setSelectedIndex(idx)}
                    className={`mx-2 px-3 py-2 rounded-lg flex items-center justify-between gap-3 transition-colors ${
                      isSelected ? 'bg-[#F1F5F9]' : 'bg-white'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={item.onRun}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      {renderIcon(item.icon)}
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-[#0F172A] truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-[#64748B] truncate">
                          {item.subtitle}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.secondaryLabel && item.onSecondary && (
                        <button
                          type="button"
                          onClick={item.onSecondary}
                          className="px-2.5 py-1 text-[11px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-md hover:border-[#0F172A] whitespace-nowrap cursor-pointer"
                        >
                          {item.secondaryLabel}
                        </button>
                      )}
                      {isSelected && (
                        <ArrowRight className="h-3.5 w-3.5 text-[#0F172A]" />
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between text-[11px] text-[#64748B]">
          <span>Usa ↑ ↓ para navegar · Enter para abrir</span>
          <span className="font-mono">ESC para cerrar</span>
        </div>
      </div>
    </div>
  );
}
