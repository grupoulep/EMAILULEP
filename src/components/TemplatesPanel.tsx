import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  I8AlignCenter,
  I8AlignJustify,
  I8AlignLeft,
  I8AlignRight,
  I8Bold,
  I8Braces,
  I8ChevronDown,
  I8ChevronRight,
  I8ClearFormat,
  I8Close,
  I8Code,
  I8Columns,
  I8Copy,
  I8CtaButton,
  I8Edit,
  I8Eye,
  I8Highlighter,
  I8Italic,
  I8Link,
  I8List,
  I8ListOrdered,
  I8Minus,
  I8Palette,
  I8PanelClose,
  I8PanelOpen,
  I8Plus,
  I8Redo,
  I8Save,
  I8Strike,
  I8TemplateDoc,
  I8Trash,
  I8Type,
  I8Underline,
  I8Undo,
} from './Icons8';
import {
  AlertOctagon,
  Archive,
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  FolderInput,
  Forward,
  Lock,
  Mail,
  Monitor,
  MoreVertical,
  Printer,
  Reply,
  Search,
  Smartphone,
  Star,
  Trash2,
} from 'lucide-react';
import type { ClientUser, EmailTemplate, GmailAccountInfo } from '../types';
import { api } from '../utils/api';
import {
  resolveTemplateText,
  TEMPLATE_VARIABLES,
} from '../utils/templateVariables';

type TemplateViewMode = 'editor' | 'code' | 'preview';
type OpenDropdown =
  | 'typography'
  | 'colors'
  | 'alignment'
  | 'insert'
  | 'variables'
  | 'snippets'
  | 'link'
  | 'cta'
  | null;

const FONT_FAMILIES = [
  { label: 'Sans (Arial)', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Moderna (Jakarta)', value: "'Plus Jakarta Sans', Arial, sans-serif" },
  { label: 'Verdana', value: 'Verdana, Geneva, sans-serif' },
  { label: 'Serif (Georgia)', value: 'Georgia, Times New Roman, serif' },
  { label: 'Monospace', value: "'Courier New', Courier, monospace" },
];

const FONT_SIZES = [
  { label: '12 px · Pequeña', value: '12px' },
  { label: '14 px · Normal', value: '14px' },
  { label: '16 px · Lectura', value: '16px' },
  { label: '18 px · Destacada', value: '18px' },
  { label: '22 px · Subtítulo', value: '22px' },
  { label: '26 px · Título', value: '26px' },
  { label: '32 px · Portada', value: '32px' },
];

const TEXT_COLORS = [
  { label: 'Negro pizarra', hex: '#0F172A' },
  { label: 'Gris medio', hex: '#475569' },
  { label: 'Azul corporativo', hex: '#1D4ED8' },
  { label: 'Verde esmeralda', hex: '#16A34A' },
  { label: 'Ámbar', hex: '#D97706' },
  { label: 'Rojo carmesí', hex: '#DC2626' },
  { label: 'Violeta', hex: '#7C3AED' },
  { label: 'Blanco', hex: '#FFFFFF' },
];

const HIGHLIGHT_COLORS = [
  { label: 'Sin resaltado', hex: 'transparent' },
  { label: 'Amarillo suave', hex: '#FEF08A' },
  { label: 'Azul claro', hex: '#DBEAFE' },
  { label: 'Verde claro', hex: '#DCFCE7' },
  { label: 'Ámbar suave', hex: '#FEF3C7' },
  { label: 'Rosa suave', hex: '#FCE7F3' },
  { label: 'Gris claro', hex: '#F1F5F9' },
];

const HTML_SNIPPETS: Array<{ label: string; desc: string; code: string }> = [
  {
    label: 'Plantilla base completa',
    desc: 'Encabezado, cuerpo, botón CTA y pie',
    code: `<div style="max-width:600px;margin:0 auto;font-family:Arial,Helvetica,sans-serif;color:#0F172A;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:10px;overflow:hidden;">
  <div style="background:#0F172A;color:#FFFFFF;padding:24px 28px;">
    <h1 style="margin:0;font-size:22px;font-weight:700;">Comunicado para {{empresa}}</h1>
    <p style="margin:6px 0 0;font-size:13px;color:#CBD5E1;">Atención: {{nombre}} · {{cargo}}</p>
  </div>
  <div style="padding:28px;font-size:15px;line-height:1.65;color:#334155;">
    <p style="margin:0 0 14px;">Hola <strong>{{nombre}}</strong>,</p>
    <p style="margin:0 0 18px;">Compartimos la actualización correspondiente a tu cuenta registrada con el correo <strong>{{correo}}</strong>.</p>
    <p style="margin:24px 0;">
      <a href="https://ejemplo.com" style="display:inline-block;padding:12px 22px;background:#1D4ED8;color:#FFFFFF;text-decoration:none;font-weight:600;border-radius:6px;font-size:14px;">Ver detalles</a>
    </p>
    <p style="margin:0;">Saludos cordiales,<br/><strong>Equipo de Gestión</strong></p>
  </div>
  <div style="background:#F8FAFC;padding:16px 28px;border-top:1px solid #E2E8F0;font-size:12px;color:#64748B;">
    Contacto registrado: {{telefono}} · {{empresa}}
  </div>
</div>`,
  },
  {
    label: 'Encabezado corporativo',
    desc: 'Bloque superior oscuro con título',
    code: `<div style="background:#0F172A;color:#FFFFFF;padding:20px 24px;border-radius:8px;margin-bottom:16px;">
  <h2 style="margin:0;font-size:20px;font-weight:700;">Título principal — {{empresa}}</h2>
  <p style="margin:6px 0 0;font-size:13px;color:#CBD5E1;">Resumen ejecutivo para {{nombre}}</p>
</div>`,
  },
  {
    label: 'Botón de acción (CTA)',
    desc: 'Botón estilizado compatible con correo',
    code: `<p style="margin:18px 0;">
  <a href="https://ejemplo.com" style="display:inline-block;padding:11px 22px;background:#1D4ED8;color:#FFFFFF;text-decoration:none;font-weight:600;border-radius:6px;font-size:14px;">Confirmar solicitud</a>
</p>`,
  },
  {
    label: 'Caja destacada',
    desc: 'Aviso resaltado en azul claro',
    code: `<div style="background:#EFF6FF;border:1px solid #BFDBFE;border-radius:8px;padding:14px 18px;margin:16px 0;color:#1E3A8A;font-size:14px;">
  <strong>Nota importante:</strong> Recuerda confirmar tus datos ({{correo}} / {{telefono}}) antes del cierre del mes.
</div>`,
  },
  {
    label: 'Tabla de 2 columnas',
    desc: 'Resumen estructurado de datos',
    code: `<table width="100%" cellpadding="10" cellspacing="0" style="border-collapse:collapse;border:1px solid #E2E8F0;margin:16px 0;font-size:13px;">
  <tr style="background:#F8FAFC;">
    <th align="left" style="border-bottom:1px solid #E2E8F0;color:#475569;">Concepto</th>
    <th align="left" style="border-bottom:1px solid #E2E8F0;color:#475569;">Detalle</th>
  </tr>
  <tr>
    <td style="border-bottom:1px solid #E2E8F0;">Empresa</td>
    <td style="border-bottom:1px solid #E2E8F0;"><strong>{{empresa}}</strong></td>
  </tr>
  <tr>
    <td>Contacto</td>
    <td>{{nombre}} ({{cargo}})</td>
  </tr>
</table>`,
  },
  {
    label: 'Separador horizontal',
    desc: 'Línea divisora limpia',
    code: `<hr style="border:none;border-top:1px solid #E2E8F0;margin:20px 0;" />`,
  },
];

function isHtmlMarkup(text: string): boolean {
  return /<\/?[a-z][\s\S]*?>/i.test(text);
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function plainTextToHtml(text: string): string {
  if (!text.trim()) return '';
  if (isHtmlMarkup(text)) return text;
  return text
    .split(/\n{2,}/)
    .map(
      (block) =>
        `<p style="margin:0 0 12px;">${escapeHtmlText(block).replace(/\n/g, '<br/>')}</p>`,
    )
    .join('\n');
}

function sanitizeEmailHtml(html: string): string {
  return html
    .replace(
      /<(script|iframe|object|embed|form|meta|link|base)[^>]*>[\s\S]*?<\/\1>/gi,
      '',
    )
    .replace(/<(script|iframe|object|embed|form|meta|link|base)[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
}

function isSafeUrl(url: string): boolean {
  const trimmed = url.trim();
  return /^(https?:\/\/|mailto:|tel:|#)/i.test(trimmed);
}

function previewResolve(text: string, sample?: ClientUser): string {
  return resolveTemplateText(text, sample ?? {}, true);
}

function buildEmailPreviewDoc(
  rawBody: string,
  sample?: ClientUser,
  gmailSeamless = false,
): string {
  const resolved = previewResolve(rawBody, sample);
  const contentHtml = resolved.trim()
    ? isHtmlMarkup(resolved)
      ? sanitizeEmailHtml(resolved)
      : `<div style="white-space:pre-wrap;">${escapeHtmlText(resolved)}</div>`
    : `<p style="color:#5F6368;font-style:italic;">Escribe contenido en el editor visual o en Código HTML para visualizarlo aquí.</p>`;

  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <style>
      body {
        margin: 0;
        padding: ${gmailSeamless ? '4px 0 16px 0' : '20px'};
        font-family: Arial, Helvetica, sans-serif;
        font-size: 14px;
        line-height: 1.55;
        color: ${gmailSeamless ? '#222222' : '#1E293B'};
        background: #FFFFFF;
        word-break: break-word;
      }
      img { max-width: 100%; height: auto; }
      a { color: #1155CC; }
      ul, ol { padding-left: 22px; margin: 8px 0; }
      h1, h2, h3, p { margin-top: 0; }
    </style>
  </head>
  <body>${contentHtml}</body>
</html>`;
}

function getInitials(label: string): string {
  const cleaned = label.trim();
  if (!cleaned) return 'U';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

interface TemplatesPanelProps {
  templates: EmailTemplate[];
  users: ClientUser[];
  senderAccount?: GmailAccountInfo | null;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export function TemplatesPanel({
  templates,
  users,
  senderAccount = null,
  onNotify,
}: TemplatesPanelProps) {
  const [selectedId, setSelectedId] = useState<string | '__new__'>(
    templates[0]?.id ?? '__new__',
  );
  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [viewMode, setViewMode] = useState<TemplateViewMode>('editor');
  const [codeSplitPreview, setCodeSplitPreview] = useState(true);
  const [previewUserId, setPreviewUserId] = useState<string>(users[0]?.id ?? '');
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>(
    'desktop',
  );
  const [showGmailDetails, setShowGmailDetails] = useState(false);
  const [previewStarred, setPreviewStarred] = useState(false);
  const [previewReplyMode, setPreviewReplyMode] = useState<
    'reply' | 'forward' | null
  >(null);
  const [isSaving, setIsSaving] = useState(false);

  // Collapsible layout panels
  const [repoOpen, setRepoOpen] = useState(false);
  const [metaOpen, setMetaOpen] = useState(true);
  const [openDropdown, setOpenDropdown] = useState<OpenDropdown>(null);

  // Formatting state
  const [selectedFontFamily, setSelectedFontFamily] = useState(
    FONT_FAMILIES[0].value,
  );
  const [selectedFontSize, setSelectedFontSize] = useState('14px');
  const [textColor, setTextColor] = useState('#0F172A');
  const [highlightColor, setHighlightColor] = useState('#FEF08A');

  // Inline link & CTA form states
  const [linkText, setLinkText] = useState('');
  const [linkUrl, setLinkUrl] = useState('https://');
  const [ctaText, setCtaText] = useState('Ver información');
  const [ctaUrl, setCtaUrl] = useState('https://');
  const [ctaBg, setCtaBg] = useState('#1D4ED8');

  const codeTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const visualEditorRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const toolbarWrapRef = useRef<HTMLDivElement | null>(null);
  const lastSyncedTemplateIdRef = useRef<string | null>(null);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isAutoSavingRef = useRef(false);

  // Close dropdowns when clicking outside toolbar
  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (
        toolbarWrapRef.current &&
        !toolbarWrapRef.current.contains(event.target as Node)
      ) {
        setOpenDropdown(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const activeTemplate = useMemo(
    () =>
      selectedId === '__new__'
        ? null
        : templates.find((t) => t.id === selectedId) ?? null,
    [templates, selectedId],
  );

  // Sync fields ONLY when switching to a different template (prevents cursor reset during auto-save)
  useEffect(() => {
    if (selectedId === '__new__') {
      if (lastSyncedTemplateIdRef.current !== '__new__') {
        lastSyncedTemplateIdRef.current = '__new__';
        setOpenDropdown(null);
        setName('');
        setSubject('');
        setBody('');
        setMetaOpen(true);
        if (visualEditorRef.current) {
          visualEditorRef.current.innerHTML = '';
        }
      }
      return;
    }

    const found = templates.find((t) => t.id === selectedId);
    if (found) {
      if (lastSyncedTemplateIdRef.current !== found.id) {
        lastSyncedTemplateIdRef.current = found.id;
        setOpenDropdown(null);
        setName(found.name);
        setSubject(found.subject);
        setBody(found.body);
        if (visualEditorRef.current) {
          visualEditorRef.current.innerHTML = sanitizeEmailHtml(
            plainTextToHtml(found.body),
          );
        }
      }
    } else if (templates.length > 0) {
      setSelectedId(templates[0].id);
    } else {
      setSelectedId('__new__');
    }
  }, [selectedId, templates]);

  useEffect(() => {
    if (viewMode === 'editor' && visualEditorRef.current) {
      visualEditorRef.current.innerHTML = sanitizeEmailHtml(
        plainTextToHtml(body),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode]);

  const sampleUser = useMemo(
    () => users.find((u) => u.id === previewUserId) ?? users[0],
    [users, previewUserId],
  );

  const previewDoc = useMemo(
    () => buildEmailPreviewDoc(body, sampleUser, false),
    [body, sampleUser],
  );

  const gmailPreviewDoc = useMemo(
    () => buildEmailPreviewDoc(body, sampleUser, true),
    [body, sampleUser],
  );

  const previewMeta = useMemo(() => {
    const senderEmail = senderAccount?.email?.trim() || 'grupoulep@gmail.com';
    const senderName =
      senderAccount?.displayName?.trim() ||
      (senderEmail.includes('@') ? 'EMAIL ULEP' : senderEmail);
    const senderDomain = senderEmail.includes('@')
      ? senderEmail.split('@')[1]
      : 'gmail.com';
    const recipientName = sampleUser?.fullName?.trim() || 'Destinatario de prueba';
    const recipientEmail =
      sampleUser?.email?.trim() || 'destinatario@ejemplo.com';
    const resolvedSubject = previewResolve(subject || '(Sin asunto)', sampleUser);
    const now = new Date();
    const shortTime = now.toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const fullDate = now.toLocaleString('es-ES', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    return {
      senderEmail,
      senderName,
      senderDomain,
      senderPhoto: senderAccount?.photoURL ?? null,
      senderInitials: getInitials(senderName),
      recipientName,
      recipientEmail,
      recipientInitials: getInitials(recipientName),
      resolvedSubject,
      shortTime,
      fullDate,
    };
  }, [senderAccount, sampleUser, subject]);

  const isDirty = useMemo(() => {
    if (selectedId === '__new__') {
      return Boolean(name.trim() || subject.trim() || body.trim());
    }
    if (!activeTemplate) return false;
    return (
      name !== activeTemplate.name ||
      subject !== activeTemplate.subject ||
      body !== activeTemplate.body
    );
  }, [selectedId, activeTemplate, name, subject, body]);

  const saveSelection = useCallback(() => {
    const sel = window.getSelection();
    const editorEl = visualEditorRef.current;
    if (!sel || sel.rangeCount === 0 || !editorEl) return;
    const range = sel.getRangeAt(0);
    if (editorEl.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
    }
  }, []);

  const restoreSelection = useCallback(() => {
    const editorEl = visualEditorRef.current;
    if (!editorEl) return;
    editorEl.focus();
    const sel = window.getSelection();
    if (!sel) return;
    if (savedRangeRef.current) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
  }, []);

  const syncVisualToState = useCallback(() => {
    if (!visualEditorRef.current) return;
    setBody(visualEditorRef.current.innerHTML);
  }, []);

  const execVisualCommand = useCallback(
    (command: string, value?: string) => {
      restoreSelection();
      document.execCommand('styleWithCSS', false, 'true');
      document.execCommand(command, false, value);
      syncVisualToState();
      saveSelection();
    },
    [restoreSelection, syncVisualToState, saveSelection],
  );

  const applyFontSize = (pxValue: string) => {
    setSelectedFontSize(pxValue);
    restoreSelection();
    const editorEl = visualEditorRef.current;
    if (!editorEl) return;

    document.execCommand('styleWithCSS', false, 'false');
    document.execCommand('fontSize', false, '7');

    const fontTags = editorEl.querySelectorAll('font[size="7"]');
    if (fontTags.length > 0) {
      fontTags.forEach((fontEl) => {
        const span = document.createElement('span');
        span.style.fontSize = pxValue;
        span.innerHTML = fontEl.innerHTML;
        fontEl.replaceWith(span);
      });
    } else {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        const span = document.createElement('span');
        span.style.fontSize = pxValue;
        span.innerHTML = '\u200B';
        range.insertNode(span);
        range.setStart(span.firstChild!, 1);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }

    syncVisualToState();
    saveSelection();
  };

  const applyFontFamily = (family: string) => {
    setSelectedFontFamily(family);
    execVisualCommand('fontName', family);
  };

  const applyTextColor = (hex: string) => {
    setTextColor(hex);
    execVisualCommand('foreColor', hex);
  };

  const applyHighlightColor = (hex: string) => {
    setHighlightColor(hex);
    execVisualCommand('hiliteColor', hex);
  };

  const insertHtmlAtVisualCaret = (htmlFragment: string) => {
    restoreSelection();
    document.execCommand('insertHTML', false, htmlFragment);
    syncVisualToState();
    saveSelection();
  };

  const handleInsertLink = () => {
    const url = linkUrl.trim();
    if (!isSafeUrl(url)) {
      onNotify('Usa una URL válida (https://, http:// o mailto:).', 'error');
      return;
    }
    const label = escapeHtmlText(linkText.trim() || url);
    insertHtmlAtVisualCaret(
      `<a href="${escapeHtmlText(url)}" style="color:#1D4ED8;text-decoration:underline;">${label}</a>`,
    );
    setLinkText('');
    setLinkUrl('https://');
    setOpenDropdown(null);
  };

  const handleInsertCta = () => {
    const url = ctaUrl.trim();
    if (!isSafeUrl(url)) {
      onNotify('Usa una URL válida (https:// o mailto:) para el botón.', 'error');
      return;
    }
    const label = escapeHtmlText(ctaText.trim() || 'Abrir enlace');
    insertHtmlAtVisualCaret(
      `<p style="margin:16px 0;"><a href="${escapeHtmlText(url)}" style="display:inline-block;padding:11px 22px;background:${ctaBg};color:#FFFFFF;text-decoration:none;font-weight:600;border-radius:6px;font-size:14px;">${label}</a></p>`,
    );
    setOpenDropdown(null);
  };

  const insertIntoCodeTextarea = (snippet: string) => {
    const textarea = codeTextareaRef.current;
    if (!textarea) {
      setBody((prev) => (prev ? `${prev}\n${snippet}` : snippet));
      return;
    }
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const next = `${body.slice(0, start)}${snippet}${body.slice(end)}`;
    setBody(next);
    requestAnimationFrame(() => {
      textarea.focus();
      const pos = start + snippet.length;
      textarea.setSelectionRange(pos, pos);
    });
  };

  const insertVariable = (token: string) => {
    if (viewMode === 'code') {
      insertIntoCodeTextarea(token);
    } else if (viewMode === 'editor') {
      insertHtmlAtVisualCaret(token);
    }
    setOpenDropdown(null);
  };

  const handleSwitchMode = (nextMode: TemplateViewMode) => {
    if (viewMode === 'editor' && visualEditorRef.current) {
      setBody(visualEditorRef.current.innerHTML);
    }
    setOpenDropdown(null);
    setViewMode(nextMode);
  };

  const performSave = useCallback(
    async (silent = false) => {
      if (!name.trim() || !subject.trim()) return;
      if (isAutoSavingRef.current) return;

      const latestBody =
        viewMode === 'editor' && visualEditorRef.current
          ? visualEditorRef.current.innerHTML
          : body;

      isAutoSavingRef.current = true;
      setIsSaving(true);
      try {
        if (selectedId === '__new__') {
          const created = await api.createTemplate({
            name: name.trim(),
            subject: subject.trim(),
            body: latestBody,
          });
          lastSyncedTemplateIdRef.current = created.id;
          setSelectedId(created.id);
          if (!silent) {
            onNotify(
              `Plantilla "${created.name}" (${created.id}) guardada y disponible para envío.`,
              'success',
            );
          }
        } else {
          const updated = await api.updateTemplate(selectedId, {
            name: name.trim(),
            subject: subject.trim(),
            body: latestBody,
          });
          if (!silent) {
            onNotify(`Plantilla "${updated.name}" actualizada.`, 'success');
          }
        }
      } catch (err) {
        if (!silent) {
          onNotify(
            err instanceof Error
              ? err.message
              : 'No se pudo guardar la plantilla.',
            'error',
          );
        }
      } finally {
        isAutoSavingRef.current = false;
        setIsSaving(false);
      }
    },
    [name, subject, body, viewMode, selectedId, onNotify],
  );

  // Automatic debounced save whenever name, subject, or body changes
  useEffect(() => {
    if (!isDirty) return;
    if (!name.trim() || !subject.trim()) return;

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = setTimeout(() => {
      autoSaveTimerRef.current = null;
      void performSave(true);
    }, 900);

    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [isDirty, name, subject, body, performSave]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    if (!name.trim()) {
      setMetaOpen(true);
      onNotify(
        'Debes asignar un nombre a la plantilla antes de guardarla.',
        'error',
      );
      return;
    }
    if (!subject.trim()) {
      setMetaOpen(true);
      onNotify('Escribe el asunto del correo electrónico.', 'error');
      return;
    }
    await performSave(false);
  };

  const handleDuplicate = async () => {
    if (!activeTemplate) return;
    try {
      const copy = await api.createTemplate({
        name: `${activeTemplate.name} (Copia)`,
        subject: activeTemplate.subject,
        body: activeTemplate.body,
      });
      setSelectedId(copy.id);
      onNotify(`Plantilla duplicada como "${copy.name}".`, 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Error al duplicar plantilla.',
        'error',
      );
    }
  };

  const handleDelete = async () => {
    if (!activeTemplate) return;
    try {
      await api.deleteTemplate(activeTemplate.id);
      const remaining = templates.filter((t) => t.id !== activeTemplate.id);
      setSelectedId(remaining[0]?.id ?? '__new__');
      onNotify(`Plantilla "${activeTemplate.name}" eliminada.`, 'info');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Error al eliminar plantilla.',
        'error',
      );
    }
  };

  const codeLineCount = useMemo(
    () => (body ? body.split('\n').length : 1),
    [body],
  );

  const toggleDropdown = (key: OpenDropdown) => {
    setOpenDropdown((prev) => (prev === key ? null : key));
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-white">
      {/* Compact Header with Collapsible Repository Toggle & Quick Selector */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-white border-b border-[#CBD5E1] shrink-0">
        <div className="flex flex-wrap items-center gap-3 min-w-0 pl-10 lg:pl-0">
          <button
            type="button"
            onClick={() => setRepoOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-[13px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] hover:border-[#0F172A] rounded-lg transition-colors whitespace-nowrap shrink-0"
            title={
              repoOpen
                ? 'Ocultar lista de plantillas'
                : 'Desplegar lista de plantillas'
            }
          >
            {repoOpen ? (
              <I8PanelClose className="h-4 w-4" />
            ) : (
              <I8PanelOpen className="h-4 w-4" />
            )}
            <span>Plantillas ({templates.length})</span>
          </button>

          {/* Compact template selector when repository panel is collapsed */}
          {!repoOpen && (
            <select
              aria-label="Seleccionar plantilla guardada"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="h-9 max-w-[260px] px-2.5 text-[13px] font-medium bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
            >
              {selectedId === '__new__' && (
                <option value="__new__">Borrador nuevo sin guardar</option>
              )}
              {templates.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.id} · {tpl.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setSelectedId('__new__');
            setMetaOpen(true);
            setViewMode('editor');
          }}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-[13px] font-medium text-white bg-[#0F172A] border border-[#0F172A] rounded-lg hover:bg-[#1E293B] transition-colors whitespace-nowrap shrink-0"
        >
          <I8Plus className="h-4 w-4" />
          Nueva plantilla
        </button>
      </header>

      {/* Main Workspace with Collapsible Left Repository */}
      <div className="flex-1 flex min-h-0 overflow-hidden bg-white">
        {repoOpen && (
          <aside className="w-[270px] shrink-0 border-r border-[#CBD5E1] bg-white overflow-y-auto p-3.5">
            <div className="flex items-center justify-between px-2 mb-2">
              <span className="text-[12px] font-semibold text-[#64748B]">
                Repositorio guardado
              </span>
              <button
                type="button"
                onClick={() => setRepoOpen(false)}
                className="p-1 rounded bg-white border border-transparent hover:border-[#CBD5E1]"
                aria-label="Ocultar repositorio"
              >
                <I8Close className="h-4 w-4" />
              </button>
            </div>

            {selectedId === '__new__' && (
              <div className="mb-2 px-3 py-2 rounded-lg bg-white border border-[#0F172A] text-[12px] font-semibold text-[#0F172A]">
                Borrador sin guardar
              </div>
            )}

            {templates.length === 0 ? (
              <div className="px-3 py-8 text-center text-[13px] text-[#64748B]">
                Sin plantillas guardadas.
              </div>
            ) : (
              <div className="space-y-1.5">
                {templates.map((tpl) => {
                  const active = selectedId === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setSelectedId(tpl.id)}
                      className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors border bg-white ${
                        active
                          ? 'border-[#0F172A]'
                          : 'border-[#E2E8F0] hover:border-[#94A3B8]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-medium text-[#64748B]">
                          {tpl.id}
                        </span>
                        <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                          {new Date(tpl.updatedAt).toLocaleDateString('es-ES')}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[13px] font-semibold text-[#0F172A] truncate">
                        {tpl.name}
                      </div>
                      <div className="mt-0.5 text-[12px] text-[#64748B] truncate">
                        {tpl.subject}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </aside>
        )}

        {/* Right Editor, Code & Live Preview */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-white overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="w-full max-w-6xl mx-auto p-5 space-y-4 bg-white"
          >
            {/* Mode Switcher & Save Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex p-1 bg-white border border-[#CBD5E1] rounded-lg">
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('editor')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 bg-white ${
                      viewMode === 'editor'
                        ? 'text-[#0F172A] font-semibold border border-[#0F172A]'
                        : 'text-[#64748B] hover:text-[#0F172A] border border-transparent'
                    }`}
                  >
                    <I8Edit className="h-4 w-4" />
                    Editor
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('code')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 bg-white ${
                      viewMode === 'code'
                        ? 'text-[#0F172A] font-semibold border border-[#0F172A]'
                        : 'text-[#64748B] hover:text-[#0F172A] border border-transparent'
                    }`}
                  >
                    <I8Code className="h-4 w-4" />
                    Código HTML
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('preview')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 bg-white ${
                      viewMode === 'preview'
                        ? 'text-[#0F172A] font-semibold border border-[#0F172A]'
                        : 'text-[#64748B] hover:text-[#0F172A] border border-transparent'
                    }`}
                  >
                    <I8Eye className="h-4 w-4" />
                    Vista previa
                  </button>
                </div>

                {activeTemplate && (
                  <span className="font-mono text-[12px] text-[#64748B]">
                    {activeTemplate.id}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {activeTemplate && (
                  <>
                    <button
                      type="button"
                      onClick={handleDuplicate}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-[12px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#0F172A] whitespace-nowrap shrink-0"
                    >
                      <I8Copy className="h-4 w-4" />
                      Duplicar
                    </button>
                    <button
                      type="button"
                      onClick={handleDelete}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-[12px] font-medium text-[#DC2626] bg-white border border-[#FCA5A5] rounded-lg hover:border-[#DC2626] whitespace-nowrap shrink-0"
                    >
                      <I8Trash className="h-4 w-4" />
                      Eliminar
                    </button>
                  </>
                )}

                <button
                  type="submit"
                  disabled={isSaving || (!isDirty && selectedId !== '__new__')}
                  className="inline-flex items-center gap-2 px-4 py-2 text-[13px] font-medium text-white bg-[#0F172A] border border-[#0F172A] rounded-lg hover:bg-[#1E293B] disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <I8Save className="h-4 w-4" />
                  {isSaving
                    ? 'Guardando...'
                    : selectedId === '__new__'
                      ? 'Guardar plantilla'
                      : 'Guardar cambios'}
                </button>
              </div>
            </div>

            {viewMode !== 'preview' ? (
              <div className="bg-white border border-[#CBD5E1] rounded-xl overflow-visible">
                {/* Collapsible Template Name & Subject Drawer */}
                <div className="border-b border-[#CBD5E1] bg-white rounded-t-xl">
                  <button
                    type="button"
                    onClick={() => setMetaOpen((v) => !v)}
                    className="w-full px-5 py-3 flex items-center justify-between gap-3 text-left bg-white rounded-t-xl"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {metaOpen ? (
                        <I8ChevronDown className="h-4 w-4 shrink-0" />
                      ) : (
                        <I8ChevronRight className="h-4 w-4 shrink-0" />
                      )}
                      <span className="text-[13px] font-semibold text-[#0F172A] whitespace-nowrap">
                        Nombre y asunto
                      </span>
                      {!metaOpen && (
                        <span className="text-[12px] text-[#64748B] truncate">
                          · {name || 'Sin nombre'} — {subject || 'Sin asunto'}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-[#64748B] whitespace-nowrap shrink-0">
                      {metaOpen ? 'Ocultar' : 'Desplegar'}
                    </span>
                  </button>

                  {metaOpen && (
                    <div className="px-5 pb-4 pt-1 grid grid-cols-1 md:grid-cols-2 gap-3.5 bg-white">
                      <div>
                        <label
                          htmlFor="tpl-name"
                          className="block text-[12px] font-semibold text-[#475569] mb-1"
                        >
                          Nombre de la plantilla
                        </label>
                        <input
                          id="tpl-name"
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Ej. Confirmación de Factura Mensual"
                          className="w-full h-9 px-3 text-[13px] bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F172A]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="tpl-subject"
                          className="block text-[12px] font-semibold text-[#475569] mb-1"
                        >
                          Asunto del correo
                        </label>
                        <input
                          id="tpl-subject"
                          type="text"
                          required
                          value={subject}
                          onChange={(e) => setSubject(e.target.value)}
                          placeholder="Ej. Actualización de cuenta — {{empresa}}"
                          className="w-full h-9 px-3 text-[13px] bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F172A]"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Editor / Code Toolbar Wrapper (all heavy groups are dropdowns) */}
                <div ref={toolbarWrapRef} className="bg-white">
                  {viewMode === 'editor' && (
                    <>
                      <div className="bg-white border-b border-[#CBD5E1] px-3 py-2 flex flex-wrap items-center gap-1.5 relative">
                        {/* Dropdown 1: Tipografía y tamaño */}
                        <div className="relative">
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => toggleDropdown('typography')}
                            className={`h-8 px-2.5 inline-flex items-center gap-1.5 text-[12px] font-medium rounded-md border transition-colors whitespace-nowrap bg-white ${
                              openDropdown === 'typography'
                                ? 'border-[#0F172A] text-[#0F172A]'
                                : 'border-[#CBD5E1] text-[#0F172A] hover:border-[#0F172A]'
                            }`}
                          >
                            <I8Type className="h-4 w-4" />
                            <span className="tabular-nums">{selectedFontSize}</span>
                            <I8ChevronDown className="h-3 w-3" />
                          </button>

                          {openDropdown === 'typography' && (
                            <div className="absolute left-0 top-full mt-1.5 z-30 w-64 bg-white border border-[#94A3B8] rounded-lg shadow-xl p-3 space-y-3">
                              <div>
                                <div className="text-[11px] font-semibold text-[#64748B] mb-1">
                                  Tipo de letra
                                </div>
                                <div className="space-y-0.5">
                                  {FONT_FAMILIES.map((f) => (
                                    <button
                                      key={f.value}
                                      type="button"
                                      onMouseDown={(e) => e.preventDefault()}
                                      onClick={() => {
                                        applyFontFamily(f.value);
                                        setOpenDropdown(null);
                                      }}
                                      style={{ fontFamily: f.value }}
                                      className={`w-full text-left px-2.5 py-1.5 text-[13px] rounded-md border transition-colors bg-white ${
                                        selectedFontFamily === f.value
                                          ? 'border-[#0F172A] text-[#0F172A] font-semibold'
                                          : 'border-transparent text-[#334155] hover:border-[#CBD5E1]'
                                      }`}
                                    >
                                      {f.label}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div className="pt-2 border-t border-[#E2E8F0]">
                                <div className="text-[11px] font-semibold text-[#64748B] mb-1.5">
                                  Tamaño de letra
                                </div>
                                <div className="grid grid-cols-2 gap-1">
                                  {FONT_SIZES.map((s) => (
                                    <button
                                      key={s.value}
                                      type="button"
                                      onMouseDown={(e) => e.preventDefault()}
                                      onClick={() => {
                                        applyFontSize(s.value);
                                        setOpenDropdown(null);
                                      }}
                                      className={`text-left px-2 py-1 text-[12px] rounded-md tabular-nums border transition-colors ${
                                        selectedFontSize === s.value
                                          ? 'bg-[#0F172A] text-white border-[#0F172A] font-medium'
                                          : 'bg-white text-[#334155] border-transparent hover:border-[#CBD5E1]'
                                      }`}
                                    >
                                      {s.label}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Compact Direct Style Buttons: B I U S */}
                        <div className="inline-flex items-center bg-white border border-[#CBD5E1] rounded-md overflow-hidden">
                          <button
                            type="button"
                            title="Negrita"
                            aria-label="Negrita"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => execVisualCommand('bold')}
                            className="h-8 w-8 inline-flex items-center justify-center bg-white border-r border-[#E2E8F0] hover:opacity-75"
                          >
                            <I8Bold className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            title="Cursiva"
                            aria-label="Cursiva"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => execVisualCommand('italic')}
                            className="h-8 w-8 inline-flex items-center justify-center bg-white border-r border-[#E2E8F0] hover:opacity-75"
                          >
                            <I8Italic className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            title="Subrayado"
                            aria-label="Subrayado"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => execVisualCommand('underline')}
                            className="h-8 w-8 inline-flex items-center justify-center bg-white border-r border-[#E2E8F0] hover:opacity-75"
                          >
                            <I8Underline className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            title="Tachado"
                            aria-label="Tachado"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => execVisualCommand('strikeThrough')}
                            className="h-8 w-8 inline-flex items-center justify-center bg-white hover:opacity-75"
                          >
                            <I8Strike className="h-4 w-4" />
                          </button>
                        </div>

                        {/* Dropdown 2: Colores (texto + resaltado) */}
                        <div className="relative">
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => toggleDropdown('colors')}
                            className={`h-8 px-2.5 inline-flex items-center gap-1.5 text-[12px] font-medium rounded-md border transition-colors whitespace-nowrap bg-white ${
                              openDropdown === 'colors'
                                ? 'border-[#0F172A] text-[#0F172A]'
                                : 'border-[#CBD5E1] text-[#0F172A] hover:border-[#0F172A]'
                            }`}
                          >
                            <I8Palette className="h-4 w-4" />
                            <span
                              className="h-3 w-3 rounded-xs border border-[#94A3B8]"
                              style={{ backgroundColor: textColor }}
                            />
                            <span>Colores</span>
                            <I8ChevronDown className="h-3 w-3" />
                          </button>

                          {openDropdown === 'colors' && (
                            <div className="absolute left-0 top-full mt-1.5 z-30 w-64 bg-white border border-[#94A3B8] rounded-lg shadow-xl p-3 space-y-3">
                              <div>
                                <div className="flex items-center justify-between mb-1.5">
                                  <span className="text-[11px] font-semibold text-[#64748B]">
                                    Color de letra
                                  </span>
                                  <input
                                    type="color"
                                    aria-label="Color personalizado de texto"
                                    value={textColor}
                                    onChange={(e) => applyTextColor(e.target.value)}
                                    className="h-5 w-7 p-0 border border-[#CBD5E1] rounded cursor-pointer bg-white"
                                  />
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {TEXT_COLORS.map((c) => (
                                    <button
                                      key={c.hex}
                                      type="button"
                                      title={c.label}
                                      onMouseDown={(e) => e.preventDefault()}
                                      onClick={() => {
                                        applyTextColor(c.hex);
                                        setOpenDropdown(null);
                                      }}
                                      className={`h-6 w-6 rounded-full border border-[#CBD5E1] hover:scale-110 transition-transform ${
                                        textColor === c.hex
                                          ? 'ring-2 ring-offset-1 ring-offset-white ring-[#0F172A]'
                                          : ''
                                      }`}
                                      style={{ backgroundColor: c.hex }}
                                    />
                                  ))}
                                </div>
                              </div>

                              <div className="pt-2.5 border-t border-[#E2E8F0]">
                                <div className="flex items-center justify-between mb-1.5">
                                  <span className="text-[11px] font-semibold text-[#64748B] inline-flex items-center gap-1">
                                    <I8Highlighter className="h-3.5 w-3.5" />
                                    Color de resaltado
                                  </span>
                                  <input
                                    type="color"
                                    aria-label="Color personalizado de resaltado"
                                    value={
                                      highlightColor === 'transparent'
                                        ? '#FEF08A'
                                        : highlightColor
                                    }
                                    onChange={(e) =>
                                      applyHighlightColor(e.target.value)
                                    }
                                    className="h-5 w-7 p-0 border border-[#CBD5E1] rounded cursor-pointer bg-white"
                                  />
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {HIGHLIGHT_COLORS.map((c) => (
                                    <button
                                      key={c.hex}
                                      type="button"
                                      title={c.label}
                                      onMouseDown={(e) => e.preventDefault()}
                                      onClick={() => {
                                        applyHighlightColor(c.hex);
                                        setOpenDropdown(null);
                                      }}
                                      className={`h-6 w-6 rounded-full border border-[#CBD5E1] hover:scale-110 transition-transform ${
                                        highlightColor === c.hex
                                          ? 'ring-2 ring-offset-1 ring-offset-white ring-[#0F172A]'
                                          : ''
                                      }`}
                                      style={{
                                        backgroundColor:
                                          c.hex === 'transparent'
                                            ? '#FFFFFF'
                                            : c.hex,
                                      }}
                                    />
                                  ))}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Dropdown 3: Alineación y listas */}
                        <div className="relative">
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => toggleDropdown('alignment')}
                            className={`h-8 px-2.5 inline-flex items-center gap-1.5 text-[12px] font-medium rounded-md border transition-colors whitespace-nowrap bg-white ${
                              openDropdown === 'alignment'
                                ? 'border-[#0F172A] text-[#0F172A]'
                                : 'border-[#CBD5E1] text-[#0F172A] hover:border-[#0F172A]'
                            }`}
                          >
                            <I8AlignLeft className="h-4 w-4" />
                            <span>Párrafo</span>
                            <I8ChevronDown className="h-3 w-3" />
                          </button>

                          {openDropdown === 'alignment' && (
                            <div className="absolute left-0 top-full mt-1.5 z-30 w-48 bg-white border border-[#94A3B8] rounded-lg shadow-xl p-1.5 space-y-0.5">
                              {[
                                {
                                  label: 'Alinear izquierda',
                                  cmd: 'justifyLeft',
                                  Icon: I8AlignLeft,
                                },
                                {
                                  label: 'Centrar',
                                  cmd: 'justifyCenter',
                                  Icon: I8AlignCenter,
                                },
                                {
                                  label: 'Alinear derecha',
                                  cmd: 'justifyRight',
                                  Icon: I8AlignRight,
                                },
                                {
                                  label: 'Justificar',
                                  cmd: 'justifyFull',
                                  Icon: I8AlignJustify,
                                },
                                {
                                  label: 'Lista con viñetas',
                                  cmd: 'insertUnorderedList',
                                  Icon: I8List,
                                },
                                {
                                  label: 'Lista numerada',
                                  cmd: 'insertOrderedList',
                                  Icon: I8ListOrdered,
                                },
                              ].map(({ label, cmd, Icon }) => (
                                <button
                                  key={cmd}
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => {
                                    execVisualCommand(cmd);
                                    setOpenDropdown(null);
                                  }}
                                  className="w-full flex items-center gap-2 px-2.5 py-1.5 text-[12px] text-[#0F172A] bg-white border border-transparent hover:border-[#CBD5E1] rounded-md"
                                >
                                  <Icon className="h-4 w-4 shrink-0" />
                                  {label}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Dropdown 4: Insertar elementos (Enlace, Botón, Separador) */}
                        <div className="relative">
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => toggleDropdown('insert')}
                            className={`h-8 px-2.5 inline-flex items-center gap-1.5 text-[12px] font-medium rounded-md border transition-colors whitespace-nowrap bg-white ${
                              openDropdown === 'insert' ||
                              openDropdown === 'link' ||
                              openDropdown === 'cta'
                                ? 'border-[#0F172A] text-[#0F172A]'
                                : 'border-[#CBD5E1] text-[#0F172A] hover:border-[#0F172A]'
                            }`}
                          >
                            <I8Plus className="h-4 w-4" />
                            <span>Insertar</span>
                            <I8ChevronDown className="h-3 w-3" />
                          </button>

                          {openDropdown === 'insert' && (
                            <div className="absolute left-0 top-full mt-1.5 z-30 w-48 bg-white border border-[#94A3B8] rounded-lg shadow-xl p-1.5 space-y-0.5">
                              <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => setOpenDropdown('link')}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 text-[12px] text-[#0F172A] bg-white border border-transparent hover:border-[#CBD5E1] rounded-md"
                              >
                                <I8Link className="h-4 w-4 shrink-0" />
                                Enlace web
                              </button>
                              <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => setOpenDropdown('cta')}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 text-[12px] text-[#0F172A] bg-white border border-transparent hover:border-[#CBD5E1] rounded-md"
                              >
                                <I8CtaButton className="h-4 w-4 shrink-0" />
                                Botón CTA
                              </button>
                              <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => {
                                  insertHtmlAtVisualCaret(
                                    '<hr style="border:none;border-top:1px solid #CBD5E1;margin:16px 0;" />',
                                  );
                                  setOpenDropdown(null);
                                }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 text-[12px] text-[#0F172A] bg-white border border-transparent hover:border-[#CBD5E1] rounded-md"
                              >
                                <I8Minus className="h-4 w-4 shrink-0" />
                                Línea divisora
                              </button>
                            </div>
                          )}

                          {openDropdown === 'link' && (
                            <div className="absolute left-0 top-full mt-1.5 z-30 w-72 bg-white border border-[#94A3B8] rounded-lg shadow-xl p-3 space-y-2.5">
                              <div className="flex items-center justify-between text-[12px] font-semibold text-[#0F172A]">
                                <span>Insertar enlace</span>
                                <button
                                  type="button"
                                  onClick={() => setOpenDropdown(null)}
                                  className="p-0.5 rounded bg-white border border-transparent hover:border-[#CBD5E1]"
                                >
                                  <I8Close className="h-4 w-4" />
                                </button>
                              </div>
                              <input
                                type="text"
                                value={linkText}
                                onChange={(e) => setLinkText(e.target.value)}
                                placeholder="Texto visible"
                                className="w-full h-8 px-2.5 text-[12px] bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F172A]"
                              />
                              <input
                                type="url"
                                value={linkUrl}
                                onChange={(e) => setLinkUrl(e.target.value)}
                                placeholder="https://tu-sitio.com"
                                className="w-full h-8 px-2.5 text-[12px] font-mono bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F172A]"
                              />
                              <button
                                type="button"
                                onClick={handleInsertLink}
                                className="w-full h-8 text-[12px] font-medium text-white bg-[#0F172A] rounded-md hover:bg-[#1E293B]"
                              >
                                Insertar enlace
                              </button>
                            </div>
                          )}

                          {openDropdown === 'cta' && (
                            <div className="absolute left-0 top-full mt-1.5 z-30 w-72 bg-white border border-[#94A3B8] rounded-lg shadow-xl p-3 space-y-2.5">
                              <div className="flex items-center justify-between text-[12px] font-semibold text-[#0F172A]">
                                <span>Insertar botón CTA</span>
                                <button
                                  type="button"
                                  onClick={() => setOpenDropdown(null)}
                                  className="p-0.5 rounded bg-white border border-transparent hover:border-[#CBD5E1]"
                                >
                                  <I8Close className="h-4 w-4" />
                                </button>
                              </div>
                              <input
                                type="text"
                                value={ctaText}
                                onChange={(e) => setCtaText(e.target.value)}
                                placeholder="Texto del botón"
                                className="w-full h-8 px-2.5 text-[12px] bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F172A]"
                              />
                              <input
                                type="url"
                                value={ctaUrl}
                                onChange={(e) => setCtaUrl(e.target.value)}
                                placeholder="https://tu-sitio.com"
                                className="w-full h-8 px-2.5 text-[12px] font-mono bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F172A]"
                              />
                              <div className="flex items-center justify-between text-[12px] text-[#475569]">
                                <span>Color del botón</span>
                                <input
                                  type="color"
                                  value={ctaBg}
                                  onChange={(e) => setCtaBg(e.target.value)}
                                  className="h-6 w-9 p-0 border border-[#CBD5E1] rounded cursor-pointer bg-white"
                                />
                              </div>
                              <button
                                type="button"
                                onClick={handleInsertCta}
                                className="w-full h-8 text-[12px] font-medium text-white bg-[#0F172A] rounded-md hover:bg-[#1E293B]"
                              >
                                Insertar botón
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Dropdown 5: Campos dinámicos */}
                        <div className="relative">
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => toggleDropdown('variables')}
                            className={`h-8 px-2.5 inline-flex items-center gap-1.5 text-[12px] font-medium rounded-md border transition-colors whitespace-nowrap bg-white ${
                              openDropdown === 'variables'
                                ? 'border-[#0F172A] text-[#0F172A]'
                                : 'border-[#CBD5E1] text-[#0F172A] hover:border-[#0F172A]'
                            }`}
                          >
                            <I8Braces className="h-4 w-4" />
                            <span>Campos</span>
                            <I8ChevronDown className="h-3 w-3" />
                          </button>

                          {openDropdown === 'variables' && (
                            <div className="absolute left-0 top-full mt-1.5 z-30 w-64 max-h-72 overflow-y-auto bg-white border border-[#94A3B8] rounded-lg shadow-xl p-1.5 space-y-0.5">
                              {TEMPLATE_VARIABLES.map((v) => (
                                <button
                                  key={v.token}
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => insertVariable(v.token)}
                                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-[12px] text-[#0F172A] bg-white border border-transparent hover:border-[#CBD5E1] rounded-md"
                                >
                                  <span className="truncate">{v.label}</span>
                                  <span className="font-mono text-[11px] text-[#64748B] shrink-0">
                                    {v.token}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Undo / Redo / Clear Formatting */}
                        <div className="ml-auto inline-flex items-center gap-0.5">
                          <button
                            type="button"
                            title="Deshacer"
                            aria-label="Deshacer"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => execVisualCommand('undo')}
                            className="h-8 w-8 inline-flex items-center justify-center rounded-md bg-white border border-transparent hover:border-[#CBD5E1]"
                          >
                            <I8Undo className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            title="Rehacer"
                            aria-label="Rehacer"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => execVisualCommand('redo')}
                            className="h-8 w-8 inline-flex items-center justify-center rounded-md bg-white border border-transparent hover:border-[#CBD5E1]"
                          >
                            <I8Redo className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            title="Quitar formato"
                            aria-label="Quitar formato"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => execVisualCommand('removeFormat')}
                            className="h-8 w-8 inline-flex items-center justify-center rounded-md bg-white border border-transparent hover:border-[#CBD5E1]"
                          >
                            <I8ClearFormat className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      {/* ContentEditable Visual Canvas on pure white */}
                      <div className="p-4 bg-white">
                        <div
                          ref={visualEditorRef}
                          contentEditable
                          suppressContentEditableWarning
                          onInput={() => {
                            syncVisualToState();
                            saveSelection();
                          }}
                          onKeyUp={saveSelection}
                          onMouseUp={saveSelection}
                          onBlur={saveSelection}
                          role="textbox"
                          aria-multiline="true"
                          aria-label="Contenido visual del correo"
                          className="min-h-[380px] max-h-[60vh] overflow-y-auto p-6 text-[14px] leading-relaxed text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0F172A] [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_a]:text-[#1D4ED8] [&_a]:underline"
                        />
                      </div>
                    </>
                  )}

                  {/* MODE B: HTML CODE EDITOR ON PURE WHITE WITH COMPACT DROPDOWNS */}
                  {viewMode === 'code' && (
                    <>
                      <div className="bg-white border-b border-[#CBD5E1] px-3 py-2 flex flex-wrap items-center justify-between gap-2 relative">
                        <div className="flex flex-wrap items-center gap-2">
                          {/* Snippets Dropdown */}
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => toggleDropdown('snippets')}
                              className={`h-8 px-2.5 inline-flex items-center gap-1.5 text-[12px] font-medium rounded-md border transition-colors whitespace-nowrap bg-white ${
                                openDropdown === 'snippets'
                                  ? 'border-[#0F172A] text-[#0F172A]'
                                  : 'border-[#CBD5E1] text-[#0F172A] hover:border-[#0F172A]'
                              }`}
                            >
                              <I8Code className="h-4 w-4" />
                              <span>Bloques HTML</span>
                              <I8ChevronDown className="h-3 w-3" />
                            </button>

                            {openDropdown === 'snippets' && (
                              <div className="absolute left-0 top-full mt-1.5 z-30 w-64 bg-white border border-[#94A3B8] rounded-lg shadow-xl p-1.5 space-y-0.5">
                                {HTML_SNIPPETS.map((s) => (
                                  <button
                                    key={s.label}
                                    type="button"
                                    onClick={() => {
                                      insertIntoCodeTextarea(s.code);
                                      setOpenDropdown(null);
                                    }}
                                    className="w-full text-left px-2.5 py-2 rounded-md bg-white border border-transparent hover:border-[#CBD5E1]"
                                  >
                                    <div className="text-[12px] font-semibold text-[#0F172A]">
                                      {s.label}
                                    </div>
                                    <div className="text-[11px] text-[#64748B]">
                                      {s.desc}
                                    </div>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Dynamic Variables Dropdown */}
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => toggleDropdown('variables')}
                              className={`h-8 px-2.5 inline-flex items-center gap-1.5 text-[12px] font-medium rounded-md border transition-colors whitespace-nowrap bg-white ${
                                openDropdown === 'variables'
                                  ? 'border-[#0F172A] text-[#0F172A]'
                                  : 'border-[#CBD5E1] text-[#0F172A] hover:border-[#0F172A]'
                              }`}
                            >
                              <I8Braces className="h-4 w-4" />
                              <span>Campos</span>
                              <I8ChevronDown className="h-3 w-3" />
                            </button>

                            {openDropdown === 'variables' && (
                              <div className="absolute left-0 top-full mt-1.5 z-30 w-64 max-h-72 overflow-y-auto bg-white border border-[#94A3B8] rounded-lg shadow-xl p-1.5 space-y-0.5">
                                {TEMPLATE_VARIABLES.map((v) => (
                                  <button
                                    key={v.token}
                                    type="button"
                                    onClick={() => insertVariable(v.token)}
                                    className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-[12px] text-[#0F172A] bg-white border border-transparent hover:border-[#CBD5E1] rounded-md"
                                  >
                                    <span className="truncate">{v.label}</span>
                                    <span className="font-mono text-[11px] text-[#64748B] shrink-0">
                                      {v.token}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setCodeSplitPreview((v) => !v)}
                          className={`inline-flex items-center gap-1.5 h-8 px-2.5 text-[12px] font-medium rounded-md border transition-colors whitespace-nowrap bg-white ${
                            codeSplitPreview
                              ? 'text-[#0F172A] font-semibold border-[#0F172A]'
                              : 'text-[#64748B] border-[#CBD5E1] hover:border-[#0F172A]'
                          }`}
                        >
                          <I8Columns className="h-4 w-4" />
                          Vista dividida
                        </button>
                      </div>

                      <div
                        className={`grid grid-cols-1 overflow-hidden bg-white ${
                          codeSplitPreview
                            ? 'lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#CBD5E1]'
                            : ''
                        }`}
                      >
                        <div className="bg-white flex flex-col">
                          <textarea
                            id="tpl-code-body"
                            ref={codeTextareaRef}
                            rows={18}
                            spellCheck={false}
                            value={body}
                            onChange={(e) => setBody(e.target.value)}
                            placeholder={
                              '<div style="font-family:Arial,sans-serif;color:#0F172A;">\n  <h2>Hola {{nombre}}</h2>\n  <p>Escribe tu correo en código HTML aquí...</p>\n</div>'
                            }
                            className="w-full flex-1 min-h-[380px] p-4 font-mono text-[13px] leading-relaxed bg-white text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none resize-y"
                          />
                        </div>

                        {codeSplitPreview && (
                          <div className="bg-white flex flex-col min-h-[380px]">
                            <div className="px-3.5 py-2 bg-white border-b border-[#E2E8F0] text-[11px] font-medium text-[#64748B] flex items-center justify-between">
                              <span>Resultado en tiempo real</span>
                              <span className="font-mono text-[#0F172A] truncate max-w-[200px]">
                                {sampleUser?.fullName ?? 'Ejemplo'}
                              </span>
                            </div>
                            <iframe
                              title="Vista previa en vivo del código HTML"
                              sandbox=""
                              srcDoc={previewDoc}
                              className="w-full flex-1 min-h-[350px] border-0 bg-white"
                            />
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>

                {/* Slim Status Footer */}
                <div className="px-4 py-2 bg-white border-t border-[#CBD5E1] rounded-b-xl flex items-center justify-between text-[11px] text-[#64748B]">
                  <span>
                    {viewMode === 'editor'
                      ? 'Editor visual sincronizado con Código HTML'
                      : 'Código HTML sincronizado con el editor visual'}
                  </span>
                  <span className="font-mono tabular-nums text-[#475569]">
                    {viewMode === 'code'
                      ? `${codeLineCount} líneas · ${body.length} caracteres`
                      : `${body.length} caracteres`}
                  </span>
                </div>
              </div>
            ) : (
              /* MODE C: REALISTIC GMAIL INBOX PREVIEW */
              <div className="bg-white border border-[#CBD5E1] rounded-xl overflow-hidden flex flex-col">
                {/* Preview Simulation Controls Bar */}
                <div className="px-4 py-3 bg-white border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                    <span className="text-[12px] font-semibold text-[#0F172A] whitespace-nowrap">
                      Destinatario:
                    </span>
                    {users.length > 0 ? (
                      <select
                        aria-label="Seleccionar destinatario para vista previa"
                        value={previewUserId}
                        onChange={(e) => setPreviewUserId(e.target.value)}
                        className="h-8 max-w-[280px] px-2.5 text-[12px] bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] focus:outline-none focus:border-[#1D4ED8]"
                      >
                        {users.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.fullName || u.email} ({u.company || 'Sin empresa'})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-[12px] text-[#64748B]">
                        Destinatario de prueba (destinatario@ejemplo.com)
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="inline-flex items-center p-0.5 bg-[#F1F5F9] border border-[#CBD5E1] rounded-lg">
                      <button
                        type="button"
                        onClick={() => setPreviewViewport('desktop')}
                        className={`inline-flex items-center gap-1.5 h-7 px-2.5 text-[12px] font-medium rounded-md transition-colors ${
                          previewViewport === 'desktop'
                            ? 'bg-white text-[#0F172A] shadow-xs'
                            : 'text-[#475569] hover:text-[#0F172A]'
                        }`}
                      >
                        <Monitor className="h-3.5 w-3.5" />
                        <span>Escritorio</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewViewport('mobile')}
                        className={`inline-flex items-center gap-1.5 h-7 px-2.5 text-[12px] font-medium rounded-md transition-colors ${
                          previewViewport === 'mobile'
                            ? 'bg-white text-[#0F172A] shadow-xs'
                            : 'text-[#475569] hover:text-[#0F172A]'
                        }`}
                      >
                        <Smartphone className="h-3.5 w-3.5" />
                        <span>Móvil</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowGmailDetails((v) => !v)}
                      className={`inline-flex items-center gap-1 h-8 px-2.5 text-[12px] font-medium border rounded-lg transition-colors ${
                        showGmailDetails
                          ? 'bg-[#EFF6FF] border-[#93C5FD] text-[#1D4ED8]'
                          : 'bg-white border-[#CBD5E1] text-[#334155] hover:border-[#94A3B8]'
                      }`}
                    >
                      <span>{showGmailDetails ? 'Ocultar detalles' : 'Detalles'}</span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform ${
                          showGmailDetails ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Gmail Surface Stage */}
                <div
                  className={
                    previewViewport === 'mobile'
                      ? 'p-5 bg-[#F1F5F9] flex justify-center'
                      : 'bg-white'
                  }
                >
                  {previewViewport === 'desktop' ? (
                    /* GMAIL WEB DESKTOP VIEW */
                    <div className="w-full bg-white text-[#1F1F1F]">
                      {/* Gmail Top Chrome Bar */}
                      <div className="px-4 py-2.5 bg-[#F6F8FC] border-b border-[#E5E7EB] flex items-center justify-between gap-4">
                        <div className="flex items-center gap-2.5 shrink-0">
                          <svg
                            viewBox="0 0 24 24"
                            className="h-5 w-5 shrink-0"
                            aria-hidden="true"
                          >
                            <path
                              fill="#4285F4"
                              d="M3 7.5V18a2 2 0 0 0 2 2h2V10.7L3 7.5z"
                            />
                            <path
                              fill="#34A853"
                              d="M17 20h2a2 2 0 0 0 2-2V7.5l-4 3.2V20z"
                            />
                            <path
                              fill="#FBBC05"
                              d="M17 10.7V6.2l2.2-1.7A1.5 1.5 0 0 1 21 5.7v1.8l-4 3.2z"
                            />
                            <path
                              fill="#EA4335"
                              d="M7 10.7V6.2L12 10l5-3.8v4.5L12 14.5l-5-3.8z"
                            />
                            <path
                              fill="#C5221F"
                              d="M3 7.5V5.7a1.5 1.5 0 0 1 1.8-1.2L7 6.2v4.5L3 7.5z"
                            />
                          </svg>
                          <span className="text-[17px] font-medium tracking-tight text-[#444746]">
                            Gmail
                          </span>
                        </div>

                        <div className="hidden sm:flex items-center gap-2.5 flex-1 max-w-[460px] h-9 px-3.5 bg-[#EAF1FB] rounded-full text-[13px] text-[#5F6368]">
                          <Search className="h-4 w-4 text-[#444746] shrink-0" />
                          <span className="truncate">
                            Buscar en el correo electrónico
                          </span>
                        </div>

                        <div
                          className="h-8 w-8 rounded-full bg-[#1A73E8] text-white text-[12px] font-semibold flex items-center justify-center shrink-0"
                          title={`Bandeja de ${previewMeta.recipientName} <${previewMeta.recipientEmail}>`}
                        >
                          {previewMeta.recipientInitials}
                        </div>
                      </div>

                      {/* Gmail Message Action Toolbar */}
                      <div className="px-4 py-2 bg-white border-b border-[#ECEFF1] flex items-center justify-between gap-3">
                        <div className="flex items-center gap-1 text-[#444746]">
                          <button
                            type="button"
                            onClick={() => handleSwitchMode('editor')}
                            className="h-8 w-8 rounded-full hover:bg-[#F1F3F4] inline-flex items-center justify-center transition-colors"
                            title="Volver al editor"
                            aria-label="Volver al editor"
                          >
                            <ArrowLeft className="h-4 w-4" />
                          </button>

                          <div className="h-4 w-px bg-[#E0E0E0] mx-1.5" />

                          <span
                            className="h-8 w-8 rounded-full inline-flex items-center justify-center text-[#5F6368]"
                            aria-hidden="true"
                          >
                            <Archive className="h-4 w-4" />
                          </span>
                          <span
                            className="h-8 w-8 rounded-full inline-flex items-center justify-center text-[#5F6368]"
                            aria-hidden="true"
                          >
                            <AlertOctagon className="h-4 w-4" />
                          </span>
                          <span
                            className="h-8 w-8 rounded-full inline-flex items-center justify-center text-[#5F6368]"
                            aria-hidden="true"
                          >
                            <Trash2 className="h-4 w-4" />
                          </span>

                          <div className="h-4 w-px bg-[#E0E0E0] mx-1.5" />

                          <span
                            className="h-8 w-8 rounded-full inline-flex items-center justify-center text-[#5F6368]"
                            aria-hidden="true"
                          >
                            <Mail className="h-4 w-4" />
                          </span>
                          <span
                            className="h-8 w-8 rounded-full inline-flex items-center justify-center text-[#5F6368]"
                            aria-hidden="true"
                          >
                            <Clock className="h-4 w-4" />
                          </span>
                          <span
                            className="h-8 w-8 rounded-full inline-flex items-center justify-center text-[#5F6368]"
                            aria-hidden="true"
                          >
                            <FolderInput className="h-4 w-4" />
                          </span>
                        </div>

                        <div className="flex items-center gap-2 text-[12px] text-[#5F6368]">
                          <span className="tabular-nums">1 de 1</span>
                          <span className="inline-flex items-center gap-1 opacity-50">
                            <ChevronLeft className="h-4 w-4" />
                            <ChevronRight className="h-4 w-4" />
                          </span>
                        </div>
                      </div>

                      {/* Subject Row */}
                      <div className="pl-5 sm:pl-[72px] pr-5 pt-5 pb-3 flex items-start justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                          <h2 className="text-[21px] sm:text-[22px] leading-snug font-normal text-[#1F1F1F] break-words">
                            {previewMeta.resolvedSubject}
                          </h2>
                          <span className="inline-flex items-center px-1.5 py-0.5 text-[11px] font-medium bg-[#E8EAED] text-[#444746] rounded">
                            Recibidos
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="h-8 w-8 rounded-full hover:bg-[#F1F3F4] text-[#444746] inline-flex items-center justify-center shrink-0 transition-colors"
                          title="Imprimir vista previa"
                          aria-label="Imprimir vista previa"
                        >
                          <Printer className="h-4 w-4" />
                        </button>
                      </div>

                      {/* Sender Row */}
                      <div className="px-5 pt-1 pb-3 flex items-start gap-3">
                        {previewMeta.senderPhoto ? (
                          <img
                            src={previewMeta.senderPhoto}
                            alt={previewMeta.senderName}
                            referrerPolicy="no-referrer"
                            className="h-10 w-10 rounded-full object-cover shrink-0 border border-[#E2E8F0]"
                          />
                        ) : (
                          <div className="h-10 w-10 rounded-full bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] text-white text-[14px] font-semibold flex items-center justify-center shrink-0">
                            {previewMeta.senderInitials}
                          </div>
                        )}

                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <div className="flex flex-wrap items-baseline gap-1.5 min-w-0">
                              <span className="text-[14px] font-bold text-[#1F1F1F] truncate">
                                {previewMeta.senderName}
                              </span>
                              <span className="text-[12px] text-[#5E5E5E] truncate">
                                &lt;{previewMeta.senderEmail}&gt;
                              </span>
                            </div>

                            <div className="flex items-center gap-1 text-[12px] text-[#5E5E5E] shrink-0">
                              <span className="mr-1.5 tabular-nums">
                                {previewMeta.shortTime} (hace 0 min)
                              </span>
                              <button
                                type="button"
                                onClick={() => setPreviewStarred((v) => !v)}
                                className="h-8 w-8 rounded-full hover:bg-[#F1F3F4] inline-flex items-center justify-center transition-colors"
                                title={
                                  previewStarred
                                    ? 'Quitar destacado'
                                    : 'Destacar mensaje'
                                }
                                aria-label={
                                  previewStarred
                                    ? 'Quitar destacado'
                                    : 'Destacar mensaje'
                                }
                              >
                                <Star
                                  className={`h-4 w-4 ${
                                    previewStarred
                                      ? 'fill-[#F4B400] text-[#F4B400]'
                                      : 'text-[#5F6368]'
                                  }`}
                                />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewReplyMode((m) =>
                                    m === 'reply' ? null : 'reply',
                                  )
                                }
                                className="h-8 w-8 rounded-full hover:bg-[#F1F3F4] text-[#5F6368] inline-flex items-center justify-center transition-colors"
                                title="Responder"
                                aria-label="Responder"
                              >
                                <Reply className="h-4 w-4" />
                              </button>
                            </div>
                          </div>

                          <div className="relative mt-0.5 flex items-center gap-1 text-[12px] text-[#5E5E5E]">
                            <span>para mí</span>
                            <button
                              type="button"
                              onClick={() => setShowGmailDetails((v) => !v)}
                              className="h-5 w-5 rounded hover:bg-[#F1F3F4] inline-flex items-center justify-center text-[#5F6368] transition-colors"
                              title="Mostrar detalles del mensaje"
                              aria-label="Mostrar detalles del mensaje"
                            >
                              <ChevronDown
                                className={`h-3.5 w-3.5 transition-transform ${
                                  showGmailDetails ? 'rotate-180' : ''
                                }`}
                              />
                            </button>
                          </div>

                          {/* Expandable Authentic Gmail Header Details Card */}
                          {showGmailDetails && (
                            <div className="mt-2.5 max-w-[520px] p-3.5 bg-white border border-[#DADCE0] rounded-lg shadow-md text-[12px] leading-relaxed">
                              <dl className="grid grid-cols-[90px_1fr] gap-y-1.5 gap-x-2">
                                <dt className="text-right text-[#5F6368]">de:</dt>
                                <dd className="text-[#1F1F1F] break-all">
                                  <span className="font-semibold">
                                    {previewMeta.senderName}
                                  </span>{' '}
                                  &lt;{previewMeta.senderEmail}&gt;
                                </dd>

                                <dt className="text-right text-[#5F6368]">para:</dt>
                                <dd className="text-[#1F1F1F] break-all">
                                  {previewMeta.recipientName} &lt;
                                  {previewMeta.recipientEmail}&gt;
                                </dd>

                                <dt className="text-right text-[#5F6368]">fecha:</dt>
                                <dd className="text-[#1F1F1F]">
                                  {previewMeta.fullDate}
                                </dd>

                                <dt className="text-right text-[#5F6368]">asunto:</dt>
                                <dd className="text-[#1F1F1F]">
                                  {previewMeta.resolvedSubject}
                                </dd>

                                <dt className="text-right text-[#5F6368]">
                                  enviado por:
                                </dt>
                                <dd className="text-[#1F1F1F]">
                                  {previewMeta.senderDomain}
                                </dd>

                                <dt className="text-right text-[#5F6368]">
                                  seguridad:
                                </dt>
                                <dd className="text-[#1F1F1F] inline-flex items-center gap-1.5">
                                  <Lock className="h-3.5 w-3.5 text-[#188038]" />
                                  <span>Cifrado estándar (TLS)</span>
                                </dd>
                              </dl>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Seamless Gmail Email Body Canvas */}
                      <div className="pl-5 sm:pl-[72px] pr-5 sm:pr-8 pt-2 pb-6">
                        <iframe
                          title="Vista previa del correo electrónico"
                          sandbox=""
                          srcDoc={gmailPreviewDoc}
                          className="w-full min-h-[430px] border-0 bg-white block"
                        />
                      </div>

                      {/* Gmail Bottom Reply / Forward Actions */}
                      <div className="pl-5 sm:pl-[72px] pr-5 pb-6 flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewReplyMode((m) =>
                              m === 'reply' ? null : 'reply',
                            )
                          }
                          className={`inline-flex items-center gap-2 h-9 px-5 text-[13px] font-medium rounded-full border transition-colors ${
                            previewReplyMode === 'reply'
                              ? 'bg-[#E8F0FE] border-[#1A73E8] text-[#1A73E8]'
                              : 'bg-white border-[#747775] text-[#444746] hover:bg-[#F2F2F2]'
                          }`}
                        >
                          <Reply className="h-4 w-4" />
                          <span>Responder</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewReplyMode((m) =>
                              m === 'forward' ? null : 'forward',
                            )
                          }
                          className={`inline-flex items-center gap-2 h-9 px-5 text-[13px] font-medium rounded-full border transition-colors ${
                            previewReplyMode === 'forward'
                              ? 'bg-[#E8F0FE] border-[#1A73E8] text-[#1A73E8]'
                              : 'bg-white border-[#747775] text-[#444746] hover:bg-[#F2F2F2]'
                          }`}
                        >
                          <Forward className="h-4 w-4" />
                          <span>Reenviar</span>
                        </button>
                      </div>

                      {previewReplyMode && (
                        <div className="pl-5 sm:pl-[72px] pr-5 pb-6">
                          <div className="border border-[#DADCE0] rounded-xl p-4 bg-white shadow-xs space-y-3">
                            <div className="flex items-center justify-between gap-2 text-[12px] text-[#5F6368] pb-2 border-b border-[#ECEFF1]">
                              <div className="flex items-center gap-2 min-w-0">
                                {previewReplyMode === 'reply' ? (
                                  <Reply className="h-3.5 w-3.5 shrink-0" />
                                ) : (
                                  <Forward className="h-3.5 w-3.5 shrink-0" />
                                )}
                                <span className="truncate">
                                  {previewReplyMode === 'reply'
                                    ? `${previewMeta.senderName} <${previewMeta.senderEmail}>`
                                    : `Reenviar: ${previewMeta.resolvedSubject}`}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setPreviewReplyMode(null)}
                                className="text-[#5F6368] hover:text-[#1F1F1F] font-medium"
                              >
                                Cerrar
                              </button>
                            </div>
                            <p className="text-[13px] text-[#5F6368]">
                              Así verá el destinatario las respuestas a tu plantilla en su bandeja de Gmail.
                            </p>
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => handleSwitchMode('editor')}
                                className="h-8 px-4 rounded-full bg-[#0B57D0] hover:bg-[#0842A0] text-white text-[12px] font-medium transition-colors"
                              >
                                Editar plantilla
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    /* GMAIL MOBILE APP VIEW */
                    <div className="w-full max-w-[390px] bg-white rounded-[26px] border border-[#CBD5E1] shadow-lg overflow-hidden text-[#1F1F1F]">
                      {/* Mobile Status & Action Bar */}
                      <div className="px-5 pt-2.5 pb-1.5 flex items-center justify-between text-[11px] font-semibold text-[#1F1F1F]">
                        <span className="tabular-nums">{previewMeta.shortTime}</span>
                        <span className="text-[#5F6368] font-medium">5G · 100%</span>
                      </div>

                      <div className="px-3 py-2 border-b border-[#ECEFF1] flex items-center justify-between text-[#444746]">
                        <button
                          type="button"
                          onClick={() => handleSwitchMode('editor')}
                          className="h-8 w-8 rounded-full hover:bg-[#F1F3F4] inline-flex items-center justify-center"
                          title="Volver al editor"
                          aria-label="Volver al editor"
                        >
                          <ArrowLeft className="h-4 w-4" />
                        </button>
                        <div className="flex items-center gap-3 pr-1 text-[#5F6368]">
                          <Archive className="h-4 w-4" aria-hidden="true" />
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                          <Mail className="h-4 w-4" aria-hidden="true" />
                          <MoreVertical className="h-4 w-4" aria-hidden="true" />
                        </div>
                      </div>

                      {/* Mobile Subject Row */}
                      <div className="px-4 pt-4 pb-2 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h2 className="text-[19px] leading-snug font-normal text-[#1F1F1F] break-words">
                            {previewMeta.resolvedSubject}
                          </h2>
                          <span className="mt-1.5 inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium bg-[#E8EAED] text-[#444746] rounded">
                            Recibidos
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPreviewStarred((v) => !v)}
                          className="h-8 w-8 rounded-full hover:bg-[#F1F3F4] inline-flex items-center justify-center shrink-0"
                          aria-label="Destacar mensaje"
                        >
                          <Star
                            className={`h-4 w-4 ${
                              previewStarred
                                ? 'fill-[#F4B400] text-[#F4B400]'
                                : 'text-[#5F6368]'
                            }`}
                          />
                        </button>
                      </div>

                      {/* Mobile Sender Row */}
                      <div className="px-4 py-2.5 flex items-start gap-2.5">
                        {previewMeta.senderPhoto ? (
                          <img
                            src={previewMeta.senderPhoto}
                            alt={previewMeta.senderName}
                            referrerPolicy="no-referrer"
                            className="h-9 w-9 rounded-full object-cover shrink-0 border border-[#E2E8F0]"
                          />
                        ) : (
                          <div className="h-9 w-9 rounded-full bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] text-white text-[13px] font-semibold flex items-center justify-center shrink-0">
                            {previewMeta.senderInitials}
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-[14px] font-semibold text-[#1F1F1F] truncate">
                              {previewMeta.senderName}
                            </span>
                            <span className="text-[11px] text-[#5E5E5E] shrink-0 tabular-nums">
                              {previewMeta.shortTime}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowGmailDetails((v) => !v)}
                            className="inline-flex items-center gap-0.5 text-[12px] text-[#5E5E5E]"
                          >
                            <span>para mí</span>
                            <ChevronDown
                              className={`h-3.5 w-3.5 transition-transform ${
                                showGmailDetails ? 'rotate-180' : ''
                              }`}
                            />
                          </button>
                        </div>
                      </div>

                      {showGmailDetails && (
                        <div className="mx-4 mb-2 p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-[11px] space-y-1 text-[#334155]">
                          <div className="break-all">
                            <span className="text-[#64748B]">De: </span>
                            {previewMeta.senderEmail}
                          </div>
                          <div className="break-all">
                            <span className="text-[#64748B]">Para: </span>
                            {previewMeta.recipientEmail}
                          </div>
                          <div>
                            <span className="text-[#64748B]">Fecha: </span>
                            {previewMeta.fullDate}
                          </div>
                          <div className="inline-flex items-center gap-1 text-[#188038]">
                            <Lock className="h-3 w-3" />
                            <span>Cifrado estándar (TLS)</span>
                          </div>
                        </div>
                      )}

                      {/* Mobile Email Body */}
                      <div className="px-4 pt-1 pb-4">
                        <iframe
                          title="Vista previa móvil del correo electrónico"
                          sandbox=""
                          srcDoc={gmailPreviewDoc}
                          className="w-full min-h-[380px] border-0 bg-white block"
                        />
                      </div>

                      {/* Mobile Bottom Actions */}
                      <div className="px-4 py-3 border-t border-[#ECEFF1] grid grid-cols-2 gap-2.5 bg-white">
                        <button
                          type="button"
                          onClick={() => handleSwitchMode('editor')}
                          className="h-9 rounded-full border border-[#747775] text-[#444746] hover:bg-[#F2F2F2] text-[12px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Reply className="h-3.5 w-3.5" />
                          <span>Responder</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewViewport('desktop')}
                          className="h-9 rounded-full border border-[#747775] text-[#444746] hover:bg-[#F2F2F2] text-[12px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Forward className="h-3.5 w-3.5" />
                          <span>Reenviar</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
