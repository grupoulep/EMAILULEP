import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  I8AlignCenter,
  I8AlignJustify,
  I8AlignLeft,
  I8AlignRight,
  I8Bold,
  I8Braces,
  I8Check,
  I8ChevronDown,
  I8ClearFormat,
  I8Close,
  I8Code,
  I8Columns,
  I8Copy,
  I8Edit,
  I8Eye,
  I8Highlighter,
  I8Italic,
  I8List,
  I8ListOrdered,
  I8Palette,
  I8PanelClose,
  I8PanelOpen,
  I8Plus,
  I8Redo,
  I8Save,
  I8Signature,
  I8Strike,
  I8Trash,
  I8Type,
  I8Underline,
  I8Undo,
} from './Icons8';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  CopyPlus,
  CornerDownLeft,
  ImagePlus,
  Monitor,
  Send,
  Shapes,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ClientUser, EmailSignature, GmailAccountInfo } from '../types';
import { api } from '../utils/api';
import { formatUserFriendlyFirestoreError } from '../utils/firebase';
import {
  buildImageHtml,
  compressImageFileToDataUrl,
  TEMPLATE_BODY_MAX_CHARS,
  type ImageAlignment,
  type ImageRadius,
} from '../utils/emailObjects';
import {
  appendSignatureToEmailBody,
  getActiveSignature,
  SIGNATURE_STARTER_PRESETS,
} from '../utils/signatureHtml';
import {
  resolveTemplateText,
  TEMPLATE_VARIABLES,
} from '../utils/templateVariables';
import {
  ImageInsertPopover,
  ObjectsInsertPopover,
} from './TemplateInsertMenus';

type SignatureViewMode = 'editor' | 'code' | 'preview';
type OpenDropdown =
  | 'typography'
  | 'colors'
  | 'alignment'
  | 'image'
  | 'objects'
  | 'presets'
  | 'variables'
  | 'link'
  | 'cta'
  | null;

const OBJECT_TYPE_LABELS: Record<string, string> = {
  image: 'Imagen',
  table: 'Tabla',
  callout: 'Caja destacada',
  banner: 'Banner',
  columns: 'Columnas',
  'media-card': 'Imagen + Texto',
  video: 'Tarjeta de video',
  checklist: 'Checklist',
  quote: 'Cita',
  signature: 'Bloque de firma',
  social: 'Redes sociales',
  divider: 'Línea divisora',
  spacer: 'Espaciador',
};

const FONT_FAMILIES = [
  { label: 'Sans (Arial)', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Moderna (Jakarta)', value: "'Plus Jakarta Sans', Arial, sans-serif" },
  { label: 'Verdana', value: 'Verdana, Geneva, sans-serif' },
  { label: 'Serif (Georgia)', value: 'Georgia, Times New Roman, serif' },
  { label: 'Monospace', value: "'Courier New', Courier, monospace" },
];

const FONT_SIZES = [
  { label: '11 px · Compacta', value: '11px' },
  { label: '12 px · Pequeña', value: '12px' },
  { label: '14 px · Normal', value: '14px' },
  { label: '16 px · Destacada', value: '16px' },
  { label: '18 px · Nombre', value: '18px' },
  { label: '22 px · Grande', value: '22px' },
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
        `<p style="margin:0 0 10px;">${escapeHtmlText(block).replace(/\n/g, '<br/>')}</p>`,
    )
    .join('\n');
}

function sanitizeSignatureHtml(html: string): string {
  return html
    .replace(
      /<(script|iframe|object|embed|form|meta|link|base)[^>]*>[\s\S]*?<\/\1>/gi,
      '',
    )
    .replace(/<(script|iframe|object|embed|form|meta|link|base)[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"')
    .replace(
      /src\s*=\s*(["'])\s*data:(?!image\/(?:png|jpeg|jpg|gif|webp);base64,)[^"']*\1/gi,
      'src=""',
    );
}

function isSafeUrl(url: string): boolean {
  const trimmed = url.trim();
  return /^(https?:\/\/|mailto:|tel:|#)/i.test(trimmed);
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

function buildSignatureOnlyPreviewDoc(
  rawBody: string,
  sample?: ClientUser,
): string {
  const resolved = resolveTemplateText(rawBody, sample ?? {}, true);
  const contentHtml = resolved.trim()
    ? isHtmlMarkup(resolved)
      ? sanitizeSignatureHtml(resolved)
      : `<div style="white-space:pre-wrap;">${escapeHtmlText(resolved)}</div>`
    : `<p style="color:#64748B;font-style:italic;">Diseña tu firma en el editor visual o código HTML para verla aquí.</p>`;

  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <style>
      body {
        margin: 0;
        padding: 18px;
        font-family: Arial, Helvetica, sans-serif;
        font-size: 14px;
        line-height: 1.55;
        color: #1E293B;
        background: #FFFFFF;
        word-break: break-word;
      }
      img { max-width: 100%; height: auto; }
      a { color: #1155CC; }
    </style>
  </head>
  <body>${contentHtml}</body>
</html>`;
}

function buildGmailWithSignaturePreviewDoc(
  rawSignatureBody: string,
  sample?: ClientUser,
): string {
  const sampleEmail = `<p style="margin:0 0 12px;">Hola <strong>{{nombre}}</strong>,</p>
<p style="margin:0 0 12px;">Este es un correo de muestra para visualizar exactamente cómo aparecerá tu firma al final de cada mensaje enviado a tus destinatarios.</p>
<p style="margin:0;">Saludos cordiales,</p>`;

  const combined = appendSignatureToEmailBody(
    sampleEmail,
    rawSignatureBody.trim()
      ? rawSignatureBody
      : `<p style="color:#64748B;font-style:italic;">(Aún no has escrito contenido en esta firma)</p>`,
  );
  const resolved = resolveTemplateText(combined, sample ?? {}, true);

  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <style>
      body {
        margin: 0;
        padding: 6px 0 18px 0;
        font-family: Arial, Helvetica, sans-serif;
        font-size: 14px;
        line-height: 1.55;
        color: #222222;
        background: #FFFFFF;
        word-break: break-word;
      }
      img { max-width: 100%; height: auto; }
      a { color: #1155CC; }
      ul, ol { padding-left: 22px; margin: 8px 0; }
      h1, h2, h3, p { margin-top: 0; }
    </style>
  </head>
  <body>${sanitizeSignatureHtml(resolved)}</body>
</html>`;
}

interface SignaturesPanelProps {
  signatures: EmailSignature[];
  users: ClientUser[];
  senderAccount?: GmailAccountInfo | null;
  onGoToSend?: () => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export function SignaturesPanel({
  signatures,
  users,
  senderAccount = null,
  onGoToSend,
  onNotify,
}: SignaturesPanelProps) {
  const activeEmailSignature = useMemo(
    () => getActiveSignature(signatures),
    [signatures],
  );

  const [selectedId, setSelectedId] = useState<string | '__new__'>(
    () => activeEmailSignature?.id ?? signatures[0]?.id ?? '__new__',
  );
  const [name, setName] = useState('');
  const [body, setBody] = useState('');
  const [viewMode, setViewMode] = useState<SignatureViewMode>('editor');
  const [codeSplitPreview, setCodeSplitPreview] = useState(true);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>(
    'desktop',
  );
  const [isSaving, setIsSaving] = useState(false);
  const [isUpdatingDefault, setIsUpdatingDefault] = useState(false);

  const [repoOpen, setRepoOpen] = useState(true);
  const [openDropdown, setOpenDropdown] = useState<OpenDropdown>(null);

  // Formatting state
  const [selectedFontFamily, setSelectedFontFamily] = useState(
    FONT_FAMILIES[0].value,
  );
  const [selectedFontSize, setSelectedFontSize] = useState('14px');
  const [textColor, setTextColor] = useState('#0F172A');
  const [highlightColor, setHighlightColor] = useState('#FEF08A');

  // Inline link & CTA forms
  const [linkText, setLinkText] = useState('');
  const [linkUrl, setLinkUrl] = useState('https://');
  const [ctaText, setCtaText] = useState('Contactar');
  const [ctaUrl, setCtaUrl] = useState('https://');
  const [ctaBg, setCtaBg] = useState('#1D4ED8');

  // Visual media & object selection states
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const [selectedImgEl, setSelectedImgEl] = useState<HTMLImageElement | null>(
    null,
  );
  const [selectedObjEl, setSelectedObjEl] = useState<HTMLElement | null>(null);
  const [selectedImgWidth, setSelectedImgWidth] = useState<string>('100%');
  const [selectedImgRadius, setSelectedImgRadius] = useState<string>('8px');

  const codeTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const visualEditorRef = useRef<HTMLDivElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const replaceImgInputRef = useRef<HTMLInputElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const toolbarWrapRef = useRef<HTMLDivElement | null>(null);
  const lastSyncedSignatureIdRef = useRef<string | null>(null);
  const justCreatedIdRef = useRef<string | null>(null);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isAutoSavingRef = useRef(false);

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

  const currentSignature = useMemo(
    () =>
      selectedId === '__new__'
        ? null
        : signatures.find((s) => s.id === selectedId) ?? null,
    [signatures, selectedId],
  );

  // Sync fields ONLY when switching to a different signature, protecting newly created IDs from race resets
  useEffect(() => {
    if (selectedId === '__new__') {
      if (lastSyncedSignatureIdRef.current !== '__new__') {
        lastSyncedSignatureIdRef.current = '__new__';
        setOpenDropdown(null);
        setName('');
        setBody('');
        if (visualEditorRef.current) {
          visualEditorRef.current.innerHTML = '';
        }
      }
      return;
    }

    const found = signatures.find((s) => s.id === selectedId);
    if (found) {
      if (justCreatedIdRef.current === found.id) {
        justCreatedIdRef.current = null;
      }
      if (lastSyncedSignatureIdRef.current !== found.id) {
        lastSyncedSignatureIdRef.current = found.id;
        setOpenDropdown(null);
        setName(found.name ?? '');
        setBody(found.body ?? '');
        if (visualEditorRef.current) {
          visualEditorRef.current.innerHTML = sanitizeSignatureHtml(
            plainTextToHtml(found.body ?? ''),
          );
        }
      }
    } else if (justCreatedIdRef.current === selectedId) {
      // Newly saved signature is waiting for parent state prop to reflect it — never reset or wipe editor
      return;
    } else if (signatures.length > 0) {
      setSelectedId(signatures[0].id);
    } else {
      setSelectedId('__new__');
    }
  }, [selectedId, signatures]);

  useEffect(() => {
    if (viewMode === 'editor' && visualEditorRef.current) {
      visualEditorRef.current.innerHTML = sanitizeSignatureHtml(
        plainTextToHtml(body),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode]);

  const sampleUser = users[0];

  const splitPreviewDoc = useMemo(
    () => buildSignatureOnlyPreviewDoc(body, sampleUser),
    [body, sampleUser],
  );

  const gmailPreviewDoc = useMemo(
    () => buildGmailWithSignaturePreviewDoc(body, sampleUser),
    [body, sampleUser],
  );

  const senderMeta = useMemo(() => {
    const senderEmail = senderAccount?.email?.trim() || 'grupoulep@gmail.com';
    const senderName = senderAccount?.displayName?.trim() || 'EMAIL ULEP';
    return {
      senderEmail,
      senderName,
      senderPhoto: senderAccount?.photoURL ?? null,
      senderInitials: getInitials(senderName),
      shortTime: new Date().toLocaleTimeString('es-ES', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };
  }, [senderAccount]);

  const isDirty = useMemo(() => {
    if (selectedId === '__new__') {
      return Boolean(name.trim() || body.trim());
    }
    if (!currentSignature) return false;
    return name !== currentSignature.name || body !== currentSignature.body;
  }, [selectedId, currentSignature, name, body]);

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

  const insertHtmlAtVisualCaret = (htmlFragment: string) => {
    const currentLen = visualEditorRef.current?.innerHTML.length ?? body.length;
    if (currentLen + htmlFragment.length > TEMPLATE_BODY_MAX_CHARS) {
      onNotify(
        'La firma alcanzó el tamaño máximo permitido (750 KB). Usa enlaces URL para imágenes muy grandes.',
        'error',
      );
      return;
    }
    restoreSelection();
    document.execCommand('insertHTML', false, htmlFragment);
    syncVisualToState();
    saveSelection();
  };

  const insertRichHtml = (htmlFragment: string) => {
    if (viewMode === 'code') {
      if (body.length + htmlFragment.length > TEMPLATE_BODY_MAX_CHARS) {
        onNotify('La firma alcanzó el tamaño máximo permitido (750 KB).', 'error');
        return;
      }
      insertIntoCodeTextarea(htmlFragment);
      return;
    }
    insertHtmlAtVisualCaret(htmlFragment);
  };

  const applyStarterPreset = (presetHtml: string) => {
    if (viewMode === 'editor' && visualEditorRef.current) {
      visualEditorRef.current.innerHTML = sanitizeSignatureHtml(presetHtml);
      syncVisualToState();
    } else {
      setBody(presetHtml);
    }
    setOpenDropdown(null);
  };

  const insertImageFilesIntoEditor = async (files: File[]) => {
    const imageFiles = files.filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) return;

    let insertedCount = 0;
    for (const file of imageFiles) {
      try {
        const result = await compressImageFileToDataUrl(file, {
          maxWidth: 520,
          quality: 0.84,
        });
        const currentLen =
          visualEditorRef.current?.innerHTML.length ?? body.length;
        if (currentLen + result.dataUrl.length + 300 > TEMPLATE_BODY_MAX_CHARS) {
          onNotify(
            'Límite de tamaño alcanzado (750 KB). Reduce o usa enlaces URL para agregar más imágenes.',
            'error',
          );
          break;
        }
        const imgHtml = buildImageHtml({
          src: result.dataUrl,
          alt: file.name.replace(/\.[^.]+$/, ''),
          width: '200px',
          align: 'left',
          borderRadius: '8px',
        });
        insertHtmlAtVisualCaret(imgHtml);
        insertedCount += 1;
      } catch (err) {
        onNotify(
          err instanceof Error ? err.message : 'No se pudo insertar la imagen.',
          'error',
        );
      }
    }

    if (insertedCount > 0) {
      onNotify(
        insertedCount === 1
          ? 'Imagen insertada en tu firma.'
          : `${insertedCount} imágenes insertadas en tu firma.`,
        'success',
      );
    }
  };

  const handleVisualEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    const editorEl = visualEditorRef.current;
    if (!target || !editorEl) return;

    const clickedImg = target.closest('img');
    const clickedObj = target.closest(
      '[data-email-object]',
    ) as HTMLElement | null;

    if (clickedImg && editorEl.contains(clickedImg)) {
      setSelectedImgEl(clickedImg);
      setSelectedImgWidth(clickedImg.style.width || '100%');
      setSelectedImgRadius(clickedImg.style.borderRadius || '8px');
      setSelectedObjEl(
        clickedObj && editorEl.contains(clickedObj) ? clickedObj : null,
      );
      return;
    }

    setSelectedImgEl(null);
    if (clickedObj && editorEl.contains(clickedObj)) {
      setSelectedObjEl(clickedObj);
    } else {
      setSelectedObjEl(null);
    }
  };

  const handleVisualEditorPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const imageFiles: File[] = [];
    for (const item of items) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) imageFiles.push(file);
      }
    }
    if (imageFiles.length > 0) {
      e.preventDefault();
      saveSelection();
      void insertImageFilesIntoEditor(imageFiles);
    }
  };

  const handleVisualEditorDrop = (e: React.DragEvent<HTMLDivElement>) => {
    setIsDraggingImage(false);
    const files = Array.from(e.dataTransfer?.files ?? []).filter((f) =>
      f.type.startsWith('image/'),
    );
    if (files.length === 0) return;
    e.preventDefault();
    void insertImageFilesIntoEditor(files);
  };

  const updateSelectedImageWidth = (width: string) => {
    if (!selectedImgEl || !visualEditorRef.current?.contains(selectedImgEl)) {
      setSelectedImgEl(null);
      return;
    }
    selectedImgEl.style.width = width;
    selectedImgEl.style.maxWidth = '100%';
    selectedImgEl.style.height = 'auto';
    setSelectedImgWidth(width);
    syncVisualToState();
  };

  const updateSelectedImageAlign = (align: ImageAlignment) => {
    if (!selectedImgEl || !visualEditorRef.current?.contains(selectedImgEl)) {
      setSelectedImgEl(null);
      return;
    }
    selectedImgEl.style.display = 'block';
    selectedImgEl.style.margin =
      align === 'center'
        ? '0 auto'
        : align === 'right'
          ? '0 0 0 auto'
          : '0 auto 0 0';
    if (selectedObjEl && selectedObjEl.dataset.emailObject === 'image') {
      selectedObjEl.style.textAlign = align;
    }
    syncVisualToState();
  };

  const updateSelectedImageRadius = (radius: ImageRadius) => {
    if (!selectedImgEl || !visualEditorRef.current?.contains(selectedImgEl)) {
      setSelectedImgEl(null);
      return;
    }
    selectedImgEl.style.borderRadius = radius;
    setSelectedImgRadius(radius);
    syncVisualToState();
  };

  const handleReplaceSelectedImageFile = async (
    file: File | null | undefined,
  ) => {
    if (
      !file ||
      !selectedImgEl ||
      !visualEditorRef.current?.contains(selectedImgEl)
    ) {
      return;
    }
    try {
      const result = await compressImageFileToDataUrl(file, {
        maxWidth: 520,
        quality: 0.84,
      });
      selectedImgEl.src = result.dataUrl;
      syncVisualToState();
      onNotify('Imagen reemplazada correctamente.', 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudo reemplazar la imagen.',
        'error',
      );
    }
  };

  const getActiveBlockNode = (): HTMLElement | null => {
    const editorEl = visualEditorRef.current;
    if (!editorEl) return null;
    if (selectedObjEl && editorEl.contains(selectedObjEl)) return selectedObjEl;
    if (selectedImgEl && editorEl.contains(selectedImgEl)) return selectedImgEl;
    return null;
  };

  const handleMoveSelectedObject = (direction: 'up' | 'down') => {
    const node = getActiveBlockNode();
    if (!node || !node.parentNode) return;
    if (direction === 'up') {
      const prev = node.previousElementSibling;
      if (prev) {
        node.parentNode.insertBefore(node, prev);
        syncVisualToState();
      }
    } else {
      const next = node.nextElementSibling;
      if (next) {
        node.parentNode.insertBefore(next, node);
        syncVisualToState();
      }
    }
  };

  const handleDuplicateSelectedObject = () => {
    const node = getActiveBlockNode();
    if (!node || !node.parentNode) return;
    const clone = node.cloneNode(true) as HTMLElement;
    node.parentNode.insertBefore(clone, node.nextSibling);
    syncVisualToState();
  };

  const handleInsertParagraphAfterObject = () => {
    const node = getActiveBlockNode();
    if (!node || !node.parentNode) return;
    const p = document.createElement('p');
    p.style.margin = '0 0 10px';
    p.innerHTML = '<br/>';
    node.parentNode.insertBefore(p, node.nextSibling);
    const sel = window.getSelection();
    if (sel) {
      const range = document.createRange();
      range.setStart(p, 0);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    setSelectedImgEl(null);
    setSelectedObjEl(null);
    syncVisualToState();
  };

  const handleDeleteSelectedObject = () => {
    const node = getActiveBlockNode();
    if (!node) return;
    node.remove();
    setSelectedImgEl(null);
    setSelectedObjEl(null);
    syncVisualToState();
  };

  const handleInsertLink = () => {
    const url = linkUrl.trim();
    if (!isSafeUrl(url)) {
      onNotify('Usa una URL válida (https://, http:// o mailto:).', 'error');
      return;
    }
    const label = escapeHtmlText(linkText.trim() || url);
    insertRichHtml(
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
    insertRichHtml(
      `<div data-email-object="cta" style="margin:12px 0;"><a href="${escapeHtmlText(url)}" style="display:inline-block;padding:8px 16px;background:${ctaBg};color:#FFFFFF;text-decoration:none;font-weight:600;border-radius:6px;font-size:12px;">${label}</a></div><p style="margin:0 0 10px;"><br/></p>`,
    );
    setOpenDropdown(null);
  };

  const insertVariable = (token: string) => {
    if (viewMode === 'code') {
      insertIntoCodeTextarea(token);
    } else if (viewMode === 'editor') {
      insertHtmlAtVisualCaret(token);
    }
    setOpenDropdown(null);
  };

  const handleSwitchMode = (nextMode: SignatureViewMode) => {
    if (viewMode === 'editor' && visualEditorRef.current) {
      setBody(visualEditorRef.current.innerHTML);
    }
    setSelectedImgEl(null);
    setSelectedObjEl(null);
    setOpenDropdown(null);
    setViewMode(nextMode);
  };

  const latestStateRef = useRef({
    selectedId,
    name,
    body,
    viewMode,
    isDirty,
    signaturesLength: signatures.length,
  });
  latestStateRef.current = {
    selectedId,
    name,
    body,
    viewMode,
    isDirty,
    signaturesLength: signatures.length,
  };

  const performSave = useCallback(
    async (silent = false) => {
      const trimmedName = name.trim();
      if (!trimmedName) return;
      if (isAutoSavingRef.current) return;

      const latestBody =
        viewMode === 'editor' && visualEditorRef.current
          ? visualEditorRef.current.innerHTML
          : body;

      isAutoSavingRef.current = true;
      setIsSaving(true);
      try {
        if (selectedId === '__new__') {
          const created = await api.createSignature({
            name: trimmedName,
            body: latestBody,
            isDefault: signatures.length === 0,
          });
          justCreatedIdRef.current = created.id;
          lastSyncedSignatureIdRef.current = created.id;
          setSelectedId(created.id);
          if (!silent) {
            onNotify(
              created.isDefault
                ? `Firma "${created.name}" guardada en la nube y activada para tus correos.`
                : `Firma "${created.name}" guardada en la nube.`,
              'success',
            );
          }
        } else {
          const updated = await api.updateSignature(selectedId, {
            name: trimmedName,
            body: latestBody,
          });
          if (!silent) {
            onNotify(`Firma "${updated.name}" actualizada en la nube.`, 'success');
          }
        }
      } catch (err) {
        onNotify(
          formatUserFriendlyFirestoreError(
            err,
            'No se pudo guardar la firma en la nube.',
          ),
          'error',
        );
      } finally {
        isAutoSavingRef.current = false;
        setIsSaving(false);
      }
    },
    [name, body, viewMode, selectedId, signatures.length, onNotify],
  );

  // Flush any pending unsaved changes immediately (used on unmount and before switching signatures)
  const flushPendingSave = useCallback(() => {
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    const snap = latestStateRef.current;
    const trimmedName = snap.name.trim();
    if (!snap.isDirty || !trimmedName || isAutoSavingRef.current) return;

    const latestBody =
      snap.viewMode === 'editor' && visualEditorRef.current
        ? visualEditorRef.current.innerHTML
        : snap.body;

    isAutoSavingRef.current = true;
    const op =
      snap.selectedId === '__new__'
        ? api.createSignature({
            name: trimmedName,
            body: latestBody,
            isDefault: snap.signaturesLength === 0,
          })
        : api.updateSignature(snap.selectedId, {
            name: trimmedName,
            body: latestBody,
          });

    void op
      .catch((err) => {
        onNotify(
          formatUserFriendlyFirestoreError(
            err,
            'No se pudo guardar la firma en la nube.',
          ),
          'error',
        );
      })
      .finally(() => {
        isAutoSavingRef.current = false;
      });
  }, [onNotify]);

  // Automatic debounced save whenever name or body changes
  useEffect(() => {
    if (!isDirty) return;
    if (!name.trim()) return;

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
  }, [isDirty, name, body, performSave]);

  // Ensure leaving the Signatures section never drops pending edits
  useEffect(() => {
    return () => {
      flushPendingSave();
    };
  }, [flushPendingSave]);

  const handleSelectSignature = (nextId: string | '__new__') => {
    if (nextId === selectedId) return;
    flushPendingSave();
    setSelectedId(nextId);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    if (!name.trim()) {
      nameInputRef.current?.focus();
      onNotify('Asigna un nombre a la firma antes de guardarla.', 'error');
      return;
    }
    await performSave(false);
  };

  const handleSelectActiveEmailSignature = async (value: string) => {
    setIsUpdatingDefault(true);
    try {
      const targetId = value === '__none__' ? null : value;
      await api.setActiveSignature(targetId);
      if (targetId) {
        const chosen = signatures.find((s) => s.id === targetId);
        onNotify(
          `Firma "${chosen?.name ?? targetId}" seleccionada para mostrarse en los correos.`,
          'success',
        );
      } else {
        onNotify('Los correos se enviarán sin firma.', 'info');
      }
    } catch (err) {
      onNotify(
        formatUserFriendlyFirestoreError(
          err,
          'No se pudo cambiar la firma activa.',
        ),
        'error',
      );
    } finally {
      setIsUpdatingDefault(false);
    }
  };

  const handleDuplicate = async () => {
    if (!currentSignature) return;
    try {
      const copy = await api.createSignature({
        name: `${currentSignature.name} (Copia)`,
        body: currentSignature.body,
        isDefault: false,
      });
      justCreatedIdRef.current = copy.id;
      setSelectedId(copy.id);
      onNotify(`Firma duplicada como "${copy.name}".`, 'success');
    } catch (err) {
      onNotify(
        formatUserFriendlyFirestoreError(err, 'Error al duplicar la firma.'),
        'error',
      );
    }
  };

  const handleDelete = async () => {
    if (!currentSignature) return;
    try {
      await api.deleteSignature(currentSignature.id);
      const remaining = signatures.filter((s) => s.id !== currentSignature.id);
      setSelectedId(remaining[0]?.id ?? '__new__');
      onNotify(`Firma "${currentSignature.name}" eliminada.`, 'info');
    } catch (err) {
      onNotify(
        formatUserFriendlyFirestoreError(err, 'Error al eliminar la firma.'),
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
      {/* Compact Header with Repository Toggle, Active Email Signature Selector & New Button */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-white border-b border-[#CBD5E1] shrink-0">
        <div className="flex flex-wrap items-center gap-3 min-w-0 pl-10 lg:pl-0">
          <button
            type="button"
            onClick={() => setRepoOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-[13px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] hover:border-[#0F172A] rounded-lg transition-colors whitespace-nowrap shrink-0"
            title={
              repoOpen
                ? 'Ocultar lista de firmas'
                : 'Desplegar lista de firmas'
            }
          >
            {repoOpen ? (
              <I8PanelClose className="h-4 w-4" />
            ) : (
              <I8PanelOpen className="h-4 w-4" />
            )}
            <span>Firmas ({signatures.length})</span>
          </button>

          {!repoOpen && (
            <select
              aria-label="Seleccionar firma guardada para editar"
              value={selectedId}
              onChange={(e) => handleSelectSignature(e.target.value)}
              className="h-9 max-w-[230px] px-2.5 text-[13px] font-medium bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
            >
              {selectedId === '__new__' && (
                <option value="__new__">Nueva firma sin guardar</option>
              )}
              {signatures.map((sig) => (
                <option key={sig.id} value={sig.id}>
                  {sig.isDefault ? '★ ' : ''}
                  {sig.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Global Active Email Signature Selector (or "Sin firma") */}
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC]">
            <label
              htmlFor="active-email-signature-select"
              className="text-[12px] font-semibold text-[#334155] whitespace-nowrap"
            >
              Firma en correos:
            </label>
            <select
              id="active-email-signature-select"
              value={activeEmailSignature?.id ?? '__none__'}
              disabled={isUpdatingDefault}
              onChange={(e) =>
                void handleSelectActiveEmailSignature(e.target.value)
              }
              className="h-7 max-w-[230px] px-2 text-[12px] font-semibold bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] focus:outline-none focus:border-[#1D4ED8] disabled:opacity-60"
            >
              <option value="__none__">Sin firma (no poner firma)</option>
              {signatures.map((sig) => (
                <option key={sig.id} value={sig.id}>
                  {sig.name}
                </option>
              ))}
            </select>
            {activeEmailSignature ? (
              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-[#16A34A] whitespace-nowrap">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Activa
              </span>
            ) : (
              <span className="hidden sm:inline text-[11px] font-medium text-[#64748B] whitespace-nowrap">
                Desactivada
              </span>
            )}
          </div>

          {onGoToSend && (
            <button
              type="button"
              onClick={onGoToSend}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-[12px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#0F172A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              Ir a Enviar
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              handleSelectSignature('__new__');
              setViewMode('editor');
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-[13px] font-medium text-white bg-[#0F172A] border border-[#0F172A] rounded-lg hover:bg-[#1E293B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <I8Plus className="h-4 w-4" />
            Nueva firma
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden bg-white">
        {repoOpen && (
          <aside className="w-[270px] shrink-0 border-r border-[#CBD5E1] bg-white overflow-y-auto p-3.5">
            <div className="flex items-center justify-between px-2 mb-2">
              <span className="text-[12px] font-semibold text-[#64748B]">
                Firmas guardadas
              </span>
              <button
                type="button"
                onClick={() => setRepoOpen(false)}
                className="p-1 rounded bg-white border border-transparent hover:border-[#CBD5E1]"
                aria-label="Ocultar lista de firmas"
              >
                <I8Close className="h-4 w-4" />
              </button>
            </div>

            {selectedId === '__new__' && (
              <div className="mb-2 px-3 py-2 rounded-lg bg-white border border-[#0F172A] text-[12px] font-semibold text-[#0F172A]">
                Nueva firma sin guardar
              </div>
            )}

            {signatures.length === 0 ? (
              <div className="px-3 py-8 text-center space-y-2">
                <I8Signature className="h-8 w-8 mx-auto opacity-80" />
                <p className="text-[12px] text-[#64748B] leading-relaxed">
                  Aún no tienes firmas guardadas. Crea una con nombre y elige si
                  se mostrará al final de tus correos.
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                {signatures.map((sig) => {
                  const isEditing = selectedId === sig.id;
                  return (
                    <button
                      key={sig.id}
                      type="button"
                      onClick={() => handleSelectSignature(sig.id)}
                      className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors border bg-white ${
                        isEditing
                          ? 'border-[#0F172A]'
                          : 'border-[#E2E8F0] hover:border-[#94A3B8]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-medium text-[#64748B]">
                          {sig.id}
                        </span>
                        {sig.isDefault ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#F0FDF4] text-[#16A34A] border border-[#BBF7D0]">
                            Activa
                          </span>
                        ) : (
                          <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                            {new Date(sig.updatedAt).toLocaleDateString('es-ES')}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-[13px] font-semibold text-[#0F172A] truncate">
                        {sig.name}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#64748B] truncate">
                        {sig.body
                          .replace(/<[^>]+>/g, ' ')
                          .replace(/\s+/g, ' ')
                          .trim() || 'Firma vacía'}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </aside>
        )}

        {/* Right Rich Editor, HTML Code & Gmail Live Preview */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-white overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="w-full max-w-6xl mx-auto p-5 space-y-4 bg-white"
          >
            {/* Mode Switcher & Save/Active Actions */}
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
                    Vista en correo
                  </button>
                </div>

                {currentSignature && (
                  <span className="font-mono text-[12px] text-[#64748B]">
                    {currentSignature.id}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {currentSignature && (
                  <>
                    <button
                      type="button"
                      disabled={isUpdatingDefault}
                      onClick={() =>
                        void handleSelectActiveEmailSignature(
                          currentSignature.isDefault
                            ? '__none__'
                            : currentSignature.id,
                        )
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-2 text-[12px] font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                        currentSignature.isDefault
                          ? 'bg-[#F0FDF4] text-[#15803D] border-[#86EFAC] hover:border-[#16A34A]'
                          : 'bg-white text-[#1D4ED8] border-[#BFDBFE] hover:border-[#1D4ED8]'
                      }`}
                    >
                      <I8Check className="h-4 w-4" />
                      {currentSignature.isDefault
                        ? 'Activa en correos (quitar)'
                        : 'Usar en correos'}
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleDuplicate()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-[12px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#0F172A] whitespace-nowrap shrink-0"
                    >
                      <I8Copy className="h-4 w-4" />
                      Duplicar
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleDelete()}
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
                      ? 'Guardar firma'
                      : 'Guardar cambios'}
                </button>
              </div>
            </div>

            {viewMode !== 'preview' ? (
              <div className="bg-white border border-[#CBD5E1] rounded-xl overflow-visible">
                {/* Signature Name Header Bar */}
                <div className="px-5 py-3.5 border-b border-[#CBD5E1] bg-white rounded-t-xl flex flex-wrap items-end justify-between gap-3">
                  <div className="flex-1 min-w-[240px]">
                    <label
                      htmlFor="signature-name-input"
                      className="block text-[12px] font-semibold text-[#475569] mb-1"
                    >
                      Nombre de la firma
                    </label>
                    <input
                      ref={nameInputRef}
                      id="signature-name-input"
                      type="text"
                      required
                      value={name ?? ''}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ej. Firma Institucional ULEP, Firma Dirección, Firma Soporte..."
                      className="w-full h-9 px-3 text-[13px] bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F172A]"
                    />
                    {selectedId === '__new__' &&
                      !name.trim() &&
                      Boolean(body.trim()) && (
                        <p className="mt-1 text-[11px] font-medium text-[#B45309]">
                          Escribe un nombre arriba para guardar esta firma automáticamente en la nube.
                        </p>
                      )}
                  </div>

                  {/* Quick Starter Designs Dropdown */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => toggleDropdown('presets')}
                      className={`h-9 px-3 inline-flex items-center gap-1.5 text-[12px] font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        openDropdown === 'presets'
                          ? 'bg-[#EFF6FF] border-[#2563EB] text-[#1D4ED8]'
                          : 'bg-white border-[#CBD5E1] text-[#0F172A] hover:border-[#2563EB]'
                      }`}
                    >
                      <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" />
                      <span>Diseños base</span>
                      <I8ChevronDown className="h-3 w-3" />
                    </button>

                    {openDropdown === 'presets' && (
                      <div className="absolute right-0 top-full mt-1.5 z-40 w-72 bg-white border border-[#94A3B8] rounded-lg shadow-xl p-1.5 space-y-1">
                        <div className="px-2.5 py-1 text-[11px] font-semibold text-[#64748B]">
                          Cargar diseño editable
                        </div>
                        {SIGNATURE_STARTER_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() =>
                              applyStarterPreset(
                                preset.buildHtml(
                                  senderMeta.senderName,
                                  senderMeta.senderEmail,
                                ),
                              )
                            }
                            className="w-full text-left px-2.5 py-2 rounded-md bg-white border border-transparent hover:border-[#CBD5E1] hover:bg-[#F8FAFC]"
                          >
                            <div className="text-[12px] font-semibold text-[#0F172A]">
                              {preset.label}
                            </div>
                            <div className="text-[11px] text-[#64748B]">
                              {preset.description}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Rich Editor & Code Toolbar */}
                <div ref={toolbarWrapRef} className="bg-white">
                  {viewMode === 'editor' && (
                    <>
                      <div className="bg-white border-b border-[#CBD5E1] px-3 py-2 flex flex-wrap items-center gap-1.5 relative">
                        {/* Typography */}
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
                            <span className="tabular-nums">
                              {selectedFontSize}
                            </span>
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

                        {/* B I U S */}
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

                        {/* Colors */}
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
                                    onChange={(e) =>
                                      applyTextColor(e.target.value)
                                    }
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

                        {/* Alignment & Lists */}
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

                        {/* Image Insertion (Logo, Foto, Banner) */}
                        <div className="relative">
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => toggleDropdown('image')}
                            className={`h-8 px-2.5 inline-flex items-center gap-1.5 text-[12px] font-medium rounded-md border transition-colors whitespace-nowrap ${
                              openDropdown === 'image'
                                ? 'bg-[#EFF6FF] border-[#2563EB] text-[#1D4ED8]'
                                : 'bg-white border-[#CBD5E1] text-[#0F172A] hover:border-[#2563EB]'
                            }`}
                          >
                            <ImagePlus className="h-4 w-4 text-[#2563EB]" />
                            <span>Imagen</span>
                            <I8ChevronDown className="h-3 w-3" />
                          </button>

                          {openDropdown === 'image' && (
                            <ImageInsertPopover
                              onInsertHtml={(html) => insertRichHtml(html)}
                              onClose={() => setOpenDropdown(null)}
                              onNotify={onNotify}
                            />
                          )}
                        </div>

                        {/* Objects & Blocks */}
                        <div className="relative">
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => toggleDropdown('objects')}
                            className={`h-8 px-2.5 inline-flex items-center gap-1.5 text-[12px] font-medium rounded-md border transition-colors whitespace-nowrap ${
                              openDropdown === 'objects' ||
                              openDropdown === 'link' ||
                              openDropdown === 'cta'
                                ? 'bg-[#EFF6FF] border-[#2563EB] text-[#1D4ED8]'
                                : 'bg-white border-[#CBD5E1] text-[#0F172A] hover:border-[#2563EB]'
                            }`}
                          >
                            <Shapes className="h-4 w-4 text-[#2563EB]" />
                            <span>Objetos</span>
                            <I8ChevronDown className="h-3 w-3" />
                          </button>

                          {openDropdown === 'objects' && (
                            <ObjectsInsertPopover
                              senderName={senderMeta.senderName}
                              senderEmail={senderMeta.senderEmail}
                              onInsertHtml={(html) => insertRichHtml(html)}
                              onOpenLinkForm={() => setOpenDropdown('link')}
                              onOpenCtaForm={() => setOpenDropdown('cta')}
                              onClose={() => setOpenDropdown(null)}
                              onNotify={onNotify}
                            />
                          )}

                          {openDropdown === 'link' && (
                            <div className="absolute left-0 top-full mt-1.5 z-40 w-72 bg-white border border-[#94A3B8] rounded-lg shadow-xl p-3 space-y-2.5">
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
                            <div className="absolute left-0 top-full mt-1.5 z-40 w-72 bg-white border border-[#94A3B8] rounded-lg shadow-xl p-3 space-y-2.5">
                              <div className="flex items-center justify-between text-[12px] font-semibold text-[#0F172A]">
                                <span>Insertar botón</span>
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

                        {/* Dynamic Variables */}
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

                        {/* Undo / Redo / Clear */}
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

                      {/* Contextual Inspector Bar for Selected Images / Objects */}
                      {(selectedImgEl || selectedObjEl) && (
                        <div className="px-4 py-2 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-[#1D4ED8] bg-[#EFF6FF] border border-[#BFDBFE] px-2 py-0.5 rounded">
                              {selectedImgEl
                                ? 'Imagen seleccionada'
                                : OBJECT_TYPE_LABELS[
                                    selectedObjEl?.dataset.emailObject ?? ''
                                  ] ?? 'Objeto seleccionado'}
                            </span>

                            {selectedImgEl && (
                              <>
                                <input
                                  ref={replaceImgInputRef}
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp,image/gif"
                                  className="hidden"
                                  onChange={(e) => {
                                    void handleReplaceSelectedImageFile(
                                      e.target.files?.[0],
                                    );
                                    e.target.value = '';
                                  }}
                                />

                                <div className="inline-flex items-center rounded border border-[#CBD5E1] bg-white overflow-hidden">
                                  {(
                                    ['80px', '140px', '220px', '50%', '100%'] as const
                                  ).map((w) => (
                                    <button
                                      key={w}
                                      type="button"
                                      onClick={() => updateSelectedImageWidth(w)}
                                      className={`h-6.5 px-2 font-medium border-r last:border-r-0 border-[#E2E8F0] transition-colors ${
                                        selectedImgWidth === w
                                          ? 'bg-[#2563EB] text-white'
                                          : 'text-[#334155] hover:bg-[#F1F5F9]'
                                      }`}
                                    >
                                      {w}
                                    </button>
                                  ))}
                                </div>

                                <div className="inline-flex items-center rounded border border-[#CBD5E1] bg-white overflow-hidden">
                                  <button
                                    type="button"
                                    title="Alinear izquierda"
                                    onClick={() =>
                                      updateSelectedImageAlign('left')
                                    }
                                    className="h-6.5 w-6.5 inline-flex items-center justify-center border-r border-[#E2E8F0] text-[#334155] hover:bg-[#F1F5F9]"
                                  >
                                    <AlignLeft className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    title="Centrar imagen"
                                    onClick={() =>
                                      updateSelectedImageAlign('center')
                                    }
                                    className="h-6.5 w-6.5 inline-flex items-center justify-center border-r border-[#E2E8F0] text-[#334155] hover:bg-[#F1F5F9]"
                                  >
                                    <AlignCenter className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    title="Alinear derecha"
                                    onClick={() =>
                                      updateSelectedImageAlign('right')
                                    }
                                    className="h-6.5 w-6.5 inline-flex items-center justify-center text-[#334155] hover:bg-[#F1F5F9]"
                                  >
                                    <AlignRight className="h-3.5 w-3.5" />
                                  </button>
                                </div>

                                <div className="inline-flex items-center rounded border border-[#CBD5E1] bg-white overflow-hidden">
                                  {(
                                    [
                                      { label: 'Recta', value: '0px' },
                                      { label: 'Suave', value: '8px' },
                                      { label: 'Redonda', value: '16px' },
                                      { label: 'Circular', value: '9999px' },
                                    ] as const
                                  ).map((r) => (
                                    <button
                                      key={r.value}
                                      type="button"
                                      onClick={() =>
                                        updateSelectedImageRadius(r.value)
                                      }
                                      className={`h-6.5 px-2 font-medium border-r last:border-r-0 border-[#E2E8F0] transition-colors ${
                                        selectedImgRadius === r.value
                                          ? 'bg-[#2563EB] text-white'
                                          : 'text-[#334155] hover:bg-[#F1F5F9]'
                                      }`}
                                    >
                                      {r.label}
                                    </button>
                                  ))}
                                </div>

                                <button
                                  type="button"
                                  onClick={() =>
                                    replaceImgInputRef.current?.click()
                                  }
                                  className="inline-flex items-center gap-1 h-6.5 px-2 rounded border border-[#CBD5E1] bg-white hover:border-[#2563EB] text-[#0F172A] font-medium"
                                >
                                  <Upload className="h-3 w-3 text-[#2563EB]" />
                                  Cambiar
                                </button>
                              </>
                            )}
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              title="Mover arriba"
                              onClick={() => handleMoveSelectedObject('up')}
                              className="h-6.5 px-2 inline-flex items-center rounded border border-[#CBD5E1] bg-white hover:border-[#0F172A] text-[#334155]"
                            >
                              <ArrowUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              title="Mover abajo"
                              onClick={() => handleMoveSelectedObject('down')}
                              className="h-6.5 px-2 inline-flex items-center rounded border border-[#CBD5E1] bg-white hover:border-[#0F172A] text-[#334155]"
                            >
                              <ArrowDown className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              title="Agregar línea debajo"
                              onClick={handleInsertParagraphAfterObject}
                              className="h-6.5 px-2 inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white hover:border-[#0F172A] text-[#334155] font-medium"
                            >
                              <CornerDownLeft className="h-3 w-3" />
                              Párrafo
                            </button>
                            <button
                              type="button"
                              title="Duplicar elemento"
                              onClick={handleDuplicateSelectedObject}
                              className="h-6.5 px-2 inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white hover:border-[#0F172A] text-[#334155] font-medium"
                            >
                              <CopyPlus className="h-3 w-3" />
                              Duplicar
                            </button>
                            <button
                              type="button"
                              title="Eliminar elemento"
                              onClick={handleDeleteSelectedObject}
                              className="h-6.5 px-2 inline-flex items-center gap-1 rounded border border-[#FECACA] bg-white hover:bg-[#FEF2F2] text-[#DC2626] font-medium"
                            >
                              <Trash2 className="h-3 w-3" />
                              Eliminar
                            </button>
                          </div>
                        </div>
                      )}

                      {/* ContentEditable Visual Canvas */}
                      <div
                        className="p-4 bg-white relative"
                        onDragOver={(e) => {
                          if (
                            Array.from(e.dataTransfer?.types ?? []).includes(
                              'Files',
                            )
                          ) {
                            e.preventDefault();
                            if (!isDraggingImage) setIsDraggingImage(true);
                          }
                        }}
                        onDragLeave={(e) => {
                          if (
                            !e.currentTarget.contains(e.relatedTarget as Node)
                          ) {
                            setIsDraggingImage(false);
                          }
                        }}
                        onDrop={handleVisualEditorDrop}
                      >
                        {isDraggingImage && (
                          <div className="pointer-events-none absolute inset-4 z-20 rounded-lg border-2 border-dashed border-[#2563EB] bg-[#EFF6FF]/90 flex flex-col items-center justify-center gap-2 text-[#1D4ED8]">
                            <ImagePlus className="h-8 w-8" />
                            <span className="text-[14px] font-semibold">
                              Suelta tu logo o imagen aquí para insertarlo en la
                              firma
                            </span>
                          </div>
                        )}

                        <div
                          ref={visualEditorRef}
                          contentEditable
                          suppressContentEditableWarning
                          onClick={handleVisualEditorClick}
                          onPaste={handleVisualEditorPaste}
                          onInput={() => {
                            syncVisualToState();
                            saveSelection();
                          }}
                          onKeyUp={saveSelection}
                          onMouseUp={saveSelection}
                          onBlur={saveSelection}
                          role="textbox"
                          aria-multiline="true"
                          aria-label="Contenido visual de la firma"
                          className="min-h-[300px] max-h-[56vh] overflow-y-auto p-6 text-[14px] leading-relaxed text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0F172A] [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_a]:text-[#1D4ED8] [&_a]:underline [&_img]:max-w-full [&_img]:cursor-pointer [&_img:hover]:outline [&_img:hover]:outline-2 [&_img:hover]:outline-[#3B82F6] [&_[data-email-object]]:transition-shadow [&_[data-email-object]:hover]:outline [&_[data-email-object]:hover]:outline-1 [&_[data-email-object]:hover]:outline-dashed [&_[data-email-object]:hover]:outline-[#93C5FD] [&_[data-email-object]]:rounded-md"
                        />
                      </div>
                    </>
                  )}

                  {/* CODE MODE */}
                  {viewMode === 'code' && (
                    <>
                      <div className="bg-white border-b border-[#CBD5E1] px-3 py-2 flex flex-wrap items-center justify-between gap-2 relative">
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => toggleDropdown('image')}
                              className={`h-8 px-2.5 inline-flex items-center gap-1.5 text-[12px] font-medium rounded-md border transition-colors whitespace-nowrap ${
                                openDropdown === 'image'
                                  ? 'bg-[#EFF6FF] border-[#2563EB] text-[#1D4ED8]'
                                  : 'bg-white border-[#CBD5E1] text-[#0F172A] hover:border-[#2563EB]'
                              }`}
                            >
                              <ImagePlus className="h-4 w-4 text-[#2563EB]" />
                              <span>Imagen</span>
                              <I8ChevronDown className="h-3 w-3" />
                            </button>

                            {openDropdown === 'image' && (
                              <ImageInsertPopover
                                onInsertHtml={(html) => insertRichHtml(html)}
                                onClose={() => setOpenDropdown(null)}
                                onNotify={onNotify}
                              />
                            )}
                          </div>

                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => toggleDropdown('objects')}
                              className={`h-8 px-2.5 inline-flex items-center gap-1.5 text-[12px] font-medium rounded-md border transition-colors whitespace-nowrap ${
                                openDropdown === 'objects'
                                  ? 'bg-[#EFF6FF] border-[#2563EB] text-[#1D4ED8]'
                                  : 'bg-white border-[#CBD5E1] text-[#0F172A] hover:border-[#2563EB]'
                              }`}
                            >
                              <Shapes className="h-4 w-4 text-[#2563EB]" />
                              <span>Objetos</span>
                              <I8ChevronDown className="h-3 w-3" />
                            </button>

                            {openDropdown === 'objects' && (
                              <ObjectsInsertPopover
                                senderName={senderMeta.senderName}
                                senderEmail={senderMeta.senderEmail}
                                onInsertHtml={(html) => insertRichHtml(html)}
                                onOpenLinkForm={() => setOpenDropdown('link')}
                                onOpenCtaForm={() => setOpenDropdown('cta')}
                                onClose={() => setOpenDropdown(null)}
                                onNotify={onNotify}
                              />
                            )}
                          </div>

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
                            id="signature-code-body"
                            ref={codeTextareaRef}
                            rows={16}
                            spellCheck={false}
                            value={body ?? ''}
                            onChange={(e) => setBody(e.target.value)}
                            placeholder={
                              '<div style="font-family:Arial,sans-serif;border-left:3px solid #1D4ED8;padding-left:12px;">\n  <strong>Tu Nombre</strong><br/>\n  <span>Cargo · Fundación ULEP</span>\n</div>'
                            }
                            className="w-full flex-1 min-h-[320px] p-4 font-mono text-[13px] leading-relaxed bg-white text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none resize-y"
                          />
                        </div>

                        {codeSplitPreview && (
                          <div className="bg-white flex flex-col min-h-[320px]">
                            <div className="px-3.5 py-2 bg-white border-b border-[#E2E8F0] text-[11px] font-medium text-[#64748B] flex items-center justify-between">
                              <span>Vista en tiempo real de la firma</span>
                              <span className="font-mono text-[#0F172A] truncate max-w-[180px]">
                                {name || 'Sin nombre'}
                              </span>
                            </div>
                            <iframe
                              title="Vista previa en vivo de la firma HTML"
                              sandbox=""
                              srcDoc={splitPreviewDoc}
                              className="w-full flex-1 min-h-[290px] border-0 bg-white"
                            />
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>

                {/* Footer Status Bar */}
                <div className="px-4 py-2 bg-white border-t border-[#CBD5E1] rounded-b-xl flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
                  <span>
                    {viewMode === 'editor'
                      ? 'Arrastra o pega logos e imágenes aquí · haz clic sobre cualquier imagen u objeto para ajustarlo'
                      : 'Código HTML sincronizado con el editor visual de firmas'}
                  </span>
                  <span className="font-mono tabular-nums text-[#475569]">
                    {viewMode === 'code'
                      ? `${codeLineCount} líneas · ${Math.max(1, Math.round(body.length / 1024))} KB`
                      : body.length > 4096
                        ? `${Math.round(body.length / 1024)} KB / ${Math.round(TEMPLATE_BODY_MAX_CHARS / 1024)} KB`
                        : `${body.length} caracteres`}
                  </span>
                </div>
              </div>
            ) : (
              /* MODE C: GMAIL PREVIEW SHOWING HOW THIS SIGNATURE LOOKS AT THE END OF AN EMAIL */
              <div className="bg-white border border-[#CBD5E1] rounded-xl overflow-hidden flex flex-col">
                <div className="px-4 py-3 bg-white border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-[12px] text-[#334155]">
                    <span className="font-semibold text-[#0F172A]">
                      Vista realista en Gmail:
                    </span>
                    <span>
                      {name.trim() || 'Firma en edición'} al pie de un correo
                    </span>
                  </div>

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
                </div>

                <div
                  className={
                    previewViewport === 'mobile'
                      ? 'p-5 bg-[#F1F5F9] flex justify-center'
                      : 'bg-white'
                  }
                >
                  <div
                    className={
                      previewViewport === 'mobile'
                        ? 'w-full max-w-[390px] bg-white rounded-[24px] border border-[#CBD5E1] shadow-lg overflow-hidden text-[#1F1F1F]'
                        : 'w-full bg-white text-[#1F1F1F]'
                    }
                  >
                    <div className="px-4 py-2.5 bg-[#F6F8FC] border-b border-[#E5E7EB] flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => handleSwitchMode('editor')}
                        className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#444746] hover:text-[#0F172A]"
                      >
                        <ArrowLeft className="h-4 w-4" />
                        <span>Volver al editor</span>
                      </button>
                      <span className="text-[12px] text-[#5F6368] tabular-nums">
                        {senderMeta.shortTime}
                      </span>
                    </div>

                    <div className="px-5 pt-4 pb-2 flex items-start gap-3">
                      {senderMeta.senderPhoto ? (
                        <img
                          src={senderMeta.senderPhoto}
                          alt={senderMeta.senderName}
                          referrerPolicy="no-referrer"
                          className="h-9 w-9 rounded-full object-cover shrink-0 border border-[#E2E8F0]"
                        />
                      ) : (
                        <div className="h-9 w-9 rounded-full bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] text-white text-[13px] font-semibold flex items-center justify-center shrink-0">
                          {senderMeta.senderInitials}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-[14px] font-bold text-[#1F1F1F] truncate">
                          {senderMeta.senderName}
                        </div>
                        <div className="text-[12px] text-[#5E5E5E] truncate">
                          &lt;{senderMeta.senderEmail}&gt; · para mí
                        </div>
                      </div>
                    </div>

                    <div className="px-5 sm:pl-[68px] pb-6">
                      <iframe
                        title="Vista previa de correo con firma"
                        sandbox=""
                        srcDoc={gmailPreviewDoc}
                        className="w-full min-h-[380px] border-0 bg-white block"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
