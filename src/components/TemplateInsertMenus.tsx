import { useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  CheckSquare,
  Columns2,
  Columns3,
  FileSignature,
  ImagePlus,
  LayoutPanelTop,
  Link2,
  MessageSquareQuote,
  Minus,
  MousePointerClick,
  PlaySquare,
  Share2,
  Sparkles,
  Square,
  Table2,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import {
  buildBadgeObjectHtml,
  buildBannerObjectHtml,
  buildCalloutObjectHtml,
  buildChecklistObjectHtml,
  buildDividerObjectHtml,
  buildImageHtml,
  buildImageTextCardHtml,
  buildQuoteObjectHtml,
  buildSignatureObjectHtml,
  buildSocialLinksHtml,
  buildSpacerObjectHtml,
  buildTableObjectHtml,
  buildTwoColCardsHtml,
  buildVideoCardHtml,
  compressImageFileToDataUrl,
  isSafeImageSrc,
  isSafeWebLink,
  QUICK_EMAIL_SYMBOLS,
  type BannerStyle,
  type CalloutTone,
  type ImageAlignment,
  type ImageRadius,
} from '../utils/emailObjects';

interface ImageInsertPopoverProps {
  onInsertHtml: (html: string) => void;
  onClose: () => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export function ImageInsertPopover({
  onInsertHtml,
  onClose,
  onNotify,
}: ImageInsertPopoverProps) {
  const [sourceTab, setSourceTab] = useState<'upload' | 'url'>('upload');
  const [imageSrc, setImageSrc] = useState('');
  const [imageMeta, setImageMeta] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [altText, setAltText] = useState('');
  const [caption, setCaption] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [width, setWidth] = useState<'25%' | '50%' | '75%' | '100%'>('100%');
  const [align, setAlign] = useState<ImageAlignment>('center');
  const [radius, setRadius] = useState<ImageRadius>('8px');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFilePicked = async (file: File | null | undefined) => {
    if (!file) return;
    setIsProcessing(true);
    try {
      const result = await compressImageFileToDataUrl(file);
      setImageSrc(result.dataUrl);
      setImageMeta(`${result.width}×${result.height} px · ~${result.approxKb} KB`);
      if (!altText.trim()) {
        setAltText(file.name.replace(/\.[^.]+$/, ''));
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudo cargar la imagen.',
        'error',
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleConfirm = () => {
    const trimmed = imageSrc.trim();
    if (!trimmed) {
      onNotify(
        sourceTab === 'upload'
          ? 'Selecciona o arrastra una imagen primero.'
          : 'Ingresa el enlace URL de la imagen.',
        'error',
      );
      return;
    }
    if (!isSafeImageSrc(trimmed)) {
      onNotify(
        'Usa una imagen válida (archivo PNG/JPG/WebP/GIF o enlace https://).',
        'error',
      );
      return;
    }
    if (linkUrl.trim() && !isSafeWebLink(linkUrl)) {
      onNotify('El enlace al hacer clic debe empezar con https:// o mailto:.', 'error');
      return;
    }

    const html = buildImageHtml({
      src: trimmed,
      alt: altText,
      width,
      align,
      borderRadius: radius,
      linkUrl: linkUrl.trim() || undefined,
      caption: caption.trim() || undefined,
    });
    onInsertHtml(html);
    onClose();
  };

  return (
    <div className="absolute left-0 top-full mt-1.5 z-40 w-[340px] max-w-[92vw] bg-white border border-[#94A3B8] rounded-xl shadow-xl p-3.5 space-y-3">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#0F172A]">
          <ImagePlus className="h-4 w-4 text-[#2563EB]" />
          Insertar imagen
        </span>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded hover:bg-[#F1F5F9] text-[#64748B]"
          aria-label="Cerrar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Tabs: Upload vs URL */}
      <div className="grid grid-cols-2 gap-1 p-0.5 bg-[#F1F5F9] rounded-lg border border-[#E2E8F0]">
        <button
          type="button"
          onClick={() => setSourceTab('upload')}
          className={`h-7 text-[11px] font-semibold rounded-md transition-colors ${
            sourceTab === 'upload'
              ? 'bg-white text-[#0F172A] shadow-xs'
              : 'text-[#64748B] hover:text-[#0F172A]'
          }`}
        >
          Subir archivo
        </button>
        <button
          type="button"
          onClick={() => setSourceTab('url')}
          className={`h-7 text-[11px] font-semibold rounded-md transition-colors ${
            sourceTab === 'url'
              ? 'bg-white text-[#0F172A] shadow-xs'
              : 'text-[#64748B] hover:text-[#0F172A]'
          }`}
        >
          Desde enlace URL
        </button>
      </div>

      {sourceTab === 'upload' ? (
        <div key="image-upload-tab">
          <input
            key="image-file-input"
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            onChange={(e) => {
              void handleFilePicked(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void handleFilePicked(e.dataTransfer.files?.[0]);
            }}
            disabled={isProcessing}
            className="w-full py-4 px-3 border-2 border-dashed border-[#CBD5E1] hover:border-[#2563EB] rounded-lg bg-[#F8FAFC] hover:bg-[#EFF6FF] transition-colors text-center flex flex-col items-center gap-1.5"
          >
            <Upload className="h-5 w-5 text-[#2563EB]" />
            <span className="text-[12px] font-semibold text-[#0F172A]">
              {isProcessing
                ? 'Optimizando imagen...'
                : 'Haz clic o arrastra una imagen aquí'}
            </span>
            <span className="text-[11px] text-[#64748B]">
              PNG, JPG, WebP o GIF · optimizada para Gmail
            </span>
          </button>
        </div>
      ) : (
        <div key="image-url-tab" className="space-y-1.5">
          <input
            key="image-url-input"
            type="url"
            value={imageSrc.startsWith('data:') ? '' : imageSrc}
            onChange={(e) => {
              setImageSrc(e.target.value);
              setImageMeta(null);
            }}
            placeholder="https://sitio.com/imagen.jpg"
            className="w-full h-8.5 px-2.5 text-[12px] font-mono bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB]"
          />
        </div>
      )}

      {/* Live Preview Thumbnail */}
      {imageSrc && isSafeImageSrc(imageSrc) && (
        <div className="p-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex items-center gap-2.5">
          <img
            src={imageSrc}
            alt="Vista previa"
            className="h-12 w-12 object-cover rounded border border-[#CBD5E1] bg-white shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold text-[#0F172A] truncate">
              Imagen lista para insertar
            </div>
            <div className="text-[10px] text-[#64748B] truncate">
              {imageMeta ?? 'Imagen externa (URL)'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setImageSrc('');
              setImageMeta(null);
            }}
            className="text-[11px] text-[#DC2626] hover:underline shrink-0"
          >
            Quitar
          </button>
        </div>
      )}

      {/* Size & Alignment Controls */}
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <span className="block text-[11px] font-semibold text-[#475569] mb-1">
            Ancho
          </span>
          <div className="grid grid-cols-4 gap-1">
            {(['25%', '50%', '75%', '100%'] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setWidth(w)}
                className={`h-7 text-[11px] font-medium rounded border transition-colors ${
                  width === w
                    ? 'bg-[#2563EB] text-white border-[#1D4ED8]'
                    : 'bg-white text-[#334155] border-[#CBD5E1] hover:border-[#2563EB]'
                }`}
              >
                {w}
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="block text-[11px] font-semibold text-[#475569] mb-1">
            Alineación
          </span>
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                { value: 'left', Icon: AlignLeft, label: 'Izquierda' },
                { value: 'center', Icon: AlignCenter, label: 'Centro' },
                { value: 'right', Icon: AlignRight, label: 'Derecha' },
              ] as const
            ).map(({ value, Icon, label }) => (
              <button
                key={value}
                type="button"
                title={label}
                onClick={() => setAlign(value)}
                className={`h-7 inline-flex items-center justify-center rounded border transition-colors ${
                  align === value
                    ? 'bg-[#2563EB] text-white border-[#1D4ED8]'
                    : 'bg-white text-[#334155] border-[#CBD5E1] hover:border-[#2563EB]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Border Radius */}
      <div>
        <span className="block text-[11px] font-semibold text-[#475569] mb-1">
          Esquinas
        </span>
        <div className="grid grid-cols-4 gap-1">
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
              onClick={() => setRadius(r.value)}
              className={`h-7 text-[11px] font-medium rounded border transition-colors ${
                radius === r.value
                  ? 'bg-[#2563EB] text-white border-[#1D4ED8]'
                  : 'bg-white text-[#334155] border-[#CBD5E1] hover:border-[#2563EB]'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* Optional Alt, Caption & Link */}
      <div className="space-y-1.5">
        <input
          type="text"
          value={altText}
          onChange={(e) => setAltText(e.target.value)}
          placeholder="Texto alternativo (opcional)"
          className="w-full h-8 px-2.5 text-[12px] bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB]"
        />
        <input
          type="text"
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Pie de foto debajo de la imagen (opcional)"
          className="w-full h-8 px-2.5 text-[12px] bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB]"
        />
        <input
          type="url"
          value={linkUrl}
          onChange={(e) => setLinkUrl(e.target.value)}
          placeholder="Enlace al hacer clic: https://... (opcional)"
          className="w-full h-8 px-2.5 text-[12px] font-mono bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB]"
        />
      </div>

      <button
        type="button"
        disabled={isProcessing}
        onClick={handleConfirm}
        className="w-full h-9 text-[12px] font-semibold text-white bg-gradient-to-r from-[#1E3A8A] via-[#2563EB] to-[#0284C7] hover:brightness-105 rounded-lg transition-all disabled:opacity-50"
      >
        Insertar imagen en el correo
      </button>
    </div>
  );
}

interface ObjectsInsertPopoverProps {
  senderName?: string;
  senderEmail?: string;
  onInsertHtml: (html: string) => void;
  onOpenLinkForm: () => void;
  onOpenCtaForm: () => void;
  onClose: () => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

type ObjectsTab = 'blocks' | 'media' | 'extras';
type ObjectSubForm =
  | null
  | 'table'
  | 'callout'
  | 'banner'
  | 'video'
  | 'social'
  | 'badge';

export function ObjectsInsertPopover({
  senderName,
  senderEmail,
  onInsertHtml,
  onOpenLinkForm,
  onOpenCtaForm,
  onClose,
  onNotify,
}: ObjectsInsertPopoverProps) {
  const [tab, setTab] = useState<ObjectsTab>('blocks');
  const [subForm, setSubForm] = useState<ObjectSubForm>(null);

  // Table state
  const [tableRows, setTableRows] = useState(3);
  const [tableCols, setTableCols] = useState(2);
  const [tableColor, setTableColor] = useState('#1E3A8A');
  const [tableStriped, setTableStriped] = useState(true);

  // Callout state
  const [calloutTone, setCalloutTone] = useState<CalloutTone>('info');
  const [calloutTitle, setCalloutTitle] = useState('Aviso importante');
  const [calloutBody, setCalloutBody] = useState(
    'Recuerda confirmar tu información antes de la fecha límite.',
  );

  // Banner state
  const [bannerStyle, setBannerStyle] = useState<BannerStyle>('blue-gradient');
  const [bannerTitle, setBannerTitle] = useState('Comunicado oficial — EMAIL ULEP');
  const [bannerSub, setBannerSub] = useState('Información importante para {{nombre}}');

  // Video card state
  const [videoUrl, setVideoUrl] = useState('https://www.youtube.com/watch?v=');
  const [videoTitle, setVideoTitle] = useState('Mira el video informativo');
  const [videoThumb, setVideoThumb] = useState('');

  // Social links state
  const [socialWeb, setSocialWeb] = useState('https://correosmasivos.fundacionulep.fun');
  const [socialWa, setSocialWa] = useState('');
  const [socialIg, setSocialIg] = useState('');
  const [socialFb, setSocialFb] = useState('');
  const [socialLi, setSocialLi] = useState('');

  // Badge state
  const [badgeLabel, setBadgeLabel] = useState('NUEVO');
  const [badgePreset, setBadgePreset] = useState<'blue' | 'green' | 'amber' | 'red' | 'dark'>('blue');

  const insertAndClose = (html: string) => {
    onInsertHtml(html);
    onClose();
  };

  return (
    <div className="absolute left-0 top-full mt-1.5 z-40 w-[350px] max-w-[92vw] bg-white border border-[#94A3B8] rounded-xl shadow-xl p-3.5 space-y-3">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#0F172A]">
          <Sparkles className="h-4 w-4 text-[#2563EB]" />
          Insertar objetos y bloques
        </span>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded hover:bg-[#F1F5F9] text-[#64748B]"
          aria-label="Cerrar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {subForm === null ? (
        <>
          <div className="grid grid-cols-3 gap-1 p-0.5 bg-[#F1F5F9] rounded-lg border border-[#E2E8F0]">
            {(
              [
                { id: 'blocks', label: 'Bloques' },
                { id: 'media', label: 'Interactivos' },
                { id: 'extras', label: 'Íconos y más' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`h-7 text-[11px] font-semibold rounded-md transition-colors ${
                  tab === item.id
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {tab === 'blocks' && (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setSubForm('banner')}
                className="flex items-center gap-2 p-2.5 text-left rounded-lg border border-[#E2E8F0] hover:border-[#2563EB] hover:bg-[#EFF6FF] transition-colors"
              >
                <LayoutPanelTop className="h-4 w-4 text-[#2563EB] shrink-0" />
                <div>
                  <div className="text-[12px] font-semibold text-[#0F172A]">Banner</div>
                  <div className="text-[10px] text-[#64748B]">Encabezado visual</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSubForm('table')}
                className="flex items-center gap-2 p-2.5 text-left rounded-lg border border-[#E2E8F0] hover:border-[#2563EB] hover:bg-[#EFF6FF] transition-colors"
              >
                <Table2 className="h-4 w-4 text-[#2563EB] shrink-0" />
                <div>
                  <div className="text-[12px] font-semibold text-[#0F172A]">Tabla</div>
                  <div className="text-[10px] text-[#64748B]">Filas y columnas</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSubForm('callout')}
                className="flex items-center gap-2 p-2.5 text-left rounded-lg border border-[#E2E8F0] hover:border-[#2563EB] hover:bg-[#EFF6FF] transition-colors"
              >
                <Square className="h-4 w-4 text-[#2563EB] shrink-0" />
                <div>
                  <div className="text-[12px] font-semibold text-[#0F172A]">Caja aviso</div>
                  <div className="text-[10px] text-[#64748B]">Tarjeta destacada</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => insertAndClose(buildImageTextCardHtml())}
                className="flex items-center gap-2 p-2.5 text-left rounded-lg border border-[#E2E8F0] hover:border-[#2563EB] hover:bg-[#EFF6FF] transition-colors"
              >
                <ImagePlus className="h-4 w-4 text-[#2563EB] shrink-0" />
                <div>
                  <div className="text-[12px] font-semibold text-[#0F172A]">Imagen + Texto</div>
                  <div className="text-[10px] text-[#64748B]">Tarjeta 2 lados</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => insertAndClose(buildTwoColCardsHtml(2))}
                className="flex items-center gap-2 p-2.5 text-left rounded-lg border border-[#E2E8F0] hover:border-[#2563EB] hover:bg-[#EFF6FF] transition-colors"
              >
                <Columns2 className="h-4 w-4 text-[#2563EB] shrink-0" />
                <div>
                  <div className="text-[12px] font-semibold text-[#0F172A]">2 Columnas</div>
                  <div className="text-[10px] text-[#64748B]">Tarjetas dobles</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => insertAndClose(buildTwoColCardsHtml(3))}
                className="flex items-center gap-2 p-2.5 text-left rounded-lg border border-[#E2E8F0] hover:border-[#2563EB] hover:bg-[#EFF6FF] transition-colors"
              >
                <Columns3 className="h-4 w-4 text-[#2563EB] shrink-0" />
                <div>
                  <div className="text-[12px] font-semibold text-[#0F172A]">3 Columnas</div>
                  <div className="text-[10px] text-[#64748B]">Pasos o datos</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => insertAndClose(buildChecklistObjectHtml())}
                className="flex items-center gap-2 p-2.5 text-left rounded-lg border border-[#E2E8F0] hover:border-[#2563EB] hover:bg-[#EFF6FF] transition-colors"
              >
                <CheckSquare className="h-4 w-4 text-[#2563EB] shrink-0" />
                <div>
                  <div className="text-[12px] font-semibold text-[#0F172A]">Checklist</div>
                  <div className="text-[10px] text-[#64748B]">Lista con palomitas</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => insertAndClose(buildQuoteObjectHtml())}
                className="flex items-center gap-2 p-2.5 text-left rounded-lg border border-[#E2E8F0] hover:border-[#2563EB] hover:bg-[#EFF6FF] transition-colors"
              >
                <MessageSquareQuote className="h-4 w-4 text-[#2563EB] shrink-0" />
                <div>
                  <div className="text-[12px] font-semibold text-[#0F172A]">Cita</div>
                  <div className="text-[10px] text-[#64748B]">Frase resaltada</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() =>
                  insertAndClose(
                    buildSignatureObjectHtml({ senderName, senderEmail }),
                  )
                }
                className="col-span-2 flex items-center gap-2 p-2.5 text-left rounded-lg border border-[#E2E8F0] hover:border-[#2563EB] hover:bg-[#EFF6FF] transition-colors"
              >
                <FileSignature className="h-4 w-4 text-[#2563EB] shrink-0" />
                <div>
                  <div className="text-[12px] font-semibold text-[#0F172A]">
                    Firma profesional de correo
                  </div>
                  <div className="text-[10px] text-[#64748B]">
                    Bloque de cierre con nombre, cargo y datos de contacto
                  </div>
                </div>
              </button>
            </div>
          )}

          {tab === 'media' && (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => setSubForm('video')}
                className="w-full flex items-center gap-2.5 p-2.5 text-left rounded-lg border border-[#E2E8F0] hover:border-[#2563EB] hover:bg-[#EFF6FF] transition-colors"
              >
                <PlaySquare className="h-4 w-4 text-[#2563EB] shrink-0" />
                <div>
                  <div className="text-[12px] font-semibold text-[#0F172A]">
                    Tarjeta de video (YouTube / Vimeo / enlace)
                  </div>
                  <div className="text-[10px] text-[#64748B]">
                    Miniatura automática con botón de reproducir compatible con Gmail
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSubForm('social')}
                className="w-full flex items-center gap-2.5 p-2.5 text-left rounded-lg border border-[#E2E8F0] hover:border-[#2563EB] hover:bg-[#EFF6FF] transition-colors"
              >
                <Share2 className="h-4 w-4 text-[#2563EB] shrink-0" />
                <div>
                  <div className="text-[12px] font-semibold text-[#0F172A]">
                    Botones de redes sociales
                  </div>
                  <div className="text-[10px] text-[#64748B]">
                    WhatsApp, Sitio Web, Instagram, Facebook y LinkedIn
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={onOpenCtaForm}
                className="w-full flex items-center gap-2.5 p-2.5 text-left rounded-lg border border-[#E2E8F0] hover:border-[#2563EB] hover:bg-[#EFF6FF] transition-colors"
              >
                <MousePointerClick className="h-4 w-4 text-[#2563EB] shrink-0" />
                <div>
                  <div className="text-[12px] font-semibold text-[#0F172A]">
                    Botón de acción (CTA)
                  </div>
                  <div className="text-[10px] text-[#64748B]">
                    Botón con color y enlace personalizado
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={onOpenLinkForm}
                className="w-full flex items-center gap-2.5 p-2.5 text-left rounded-lg border border-[#E2E8F0] hover:border-[#2563EB] hover:bg-[#EFF6FF] transition-colors"
              >
                <Link2 className="h-4 w-4 text-[#2563EB] shrink-0" />
                <div>
                  <div className="text-[12px] font-semibold text-[#0F172A]">
                    Enlace web en texto
                  </div>
                  <div className="text-[10px] text-[#64748B]">
                    Hipervínculo limpio dentro del párrafo
                  </div>
                </div>
              </button>
            </div>
          )}

          {tab === 'extras' && (
            <div className="space-y-3">
              {/* Badges & Dividers */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setSubForm('badge')}
                  className="flex items-center gap-2 px-2.5 py-2 text-left rounded-lg border border-[#E2E8F0] hover:border-[#2563EB] hover:bg-[#EFF6FF] text-[12px] font-medium text-[#0F172A]"
                >
                  <Tag className="h-3.5 w-3.5 text-[#2563EB] shrink-0" />
                  Etiqueta / Insignia
                </button>
                <button
                  type="button"
                  onClick={() => insertAndClose(buildSpacerObjectHtml(24))}
                  className="flex items-center gap-2 px-2.5 py-2 text-left rounded-lg border border-[#E2E8F0] hover:border-[#2563EB] hover:bg-[#EFF6FF] text-[12px] font-medium text-[#0F172A]"
                >
                  <Minus className="h-3.5 w-3.5 text-[#2563EB] shrink-0" />
                  Espaciador (24px)
                </button>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-[#64748B] mb-1.5">
                  Líneas divisoras
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => insertAndClose(buildDividerObjectHtml('solid'))}
                    className="h-8 text-[11px] font-medium rounded-md border border-[#CBD5E1] hover:border-[#2563EB] bg-white text-[#334155]"
                  >
                    Sólida
                  </button>
                  <button
                    type="button"
                    onClick={() => insertAndClose(buildDividerObjectHtml('dashed'))}
                    className="h-8 text-[11px] font-medium rounded-md border border-[#CBD5E1] hover:border-[#2563EB] bg-white text-[#334155]"
                  >
                    Punteada
                  </button>
                  <button
                    type="button"
                    onClick={() => insertAndClose(buildDividerObjectHtml('gradient'))}
                    className="h-8 text-[11px] font-medium rounded-md border border-[#BFDBFE] hover:border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]"
                  >
                    Azul ULEP
                  </button>
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-[#64748B] mb-1.5">
                  Íconos y símbolos rápidos
                </div>
                <div className="grid grid-cols-8 gap-1">
                  {QUICK_EMAIL_SYMBOLS.map((item) => (
                    <button
                      key={item.symbol}
                      type="button"
                      title={item.label}
                      onClick={() => insertAndClose(`${item.symbol} `)}
                      className="h-8 rounded-md border border-[#E2E8F0] hover:border-[#2563EB] hover:bg-[#EFF6FF] flex items-center justify-center text-[15px]"
                    >
                      {item.symbol}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </>
      ) : (
        /* SUB-FORMS FOR CONFIGURABLE OBJECTS */
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => setSubForm(null)}
            className="text-[11px] font-semibold text-[#2563EB] hover:underline"
          >
            ← Volver a objetos
          </button>

          {subForm === 'table' && (
            <div className="space-y-2.5">
              <div className="text-[12px] font-semibold text-[#0F172A]">
                Configurar tabla
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-[#475569] mb-1">
                    Filas ({tableRows})
                  </label>
                  <input
                    type="range"
                    min={2}
                    max={8}
                    value={tableRows}
                    onChange={(e) => setTableRows(Number(e.target.value))}
                    className="w-full accent-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#475569] mb-1">
                    Columnas ({tableCols})
                  </label>
                  <input
                    type="range"
                    min={2}
                    max={5}
                    value={tableCols}
                    onChange={(e) => setTableCols(Number(e.target.value))}
                    className="w-full accent-[#2563EB]"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between text-[12px] text-[#334155]">
                <span>Color de encabezado</span>
                <input
                  type="color"
                  value={tableColor}
                  onChange={(e) => setTableColor(e.target.value)}
                  className="h-6 w-9 border border-[#CBD5E1] rounded cursor-pointer"
                />
              </div>
              <label className="flex items-center gap-2 text-[12px] text-[#334155] cursor-pointer">
                <input
                  type="checkbox"
                  checked={tableStriped}
                  onChange={(e) => setTableStriped(e.target.checked)}
                  className="accent-[#2563EB]"
                />
                Filas alternadas (efecto cebra)
              </label>
              <button
                type="button"
                onClick={() =>
                  insertAndClose(
                    buildTableObjectHtml({
                      rows: tableRows,
                      cols: tableCols,
                      headerBg: tableColor,
                      striped: tableStriped,
                    }),
                  )
                }
                className="w-full h-8.5 text-[12px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
              >
                Insertar tabla ({tableRows}×{tableCols})
              </button>
            </div>
          )}

          {subForm === 'callout' && (
            <div className="space-y-2.5">
              <div className="text-[12px] font-semibold text-[#0F172A]">
                Configurar caja destacada
              </div>
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    { id: 'info', label: 'Azul' },
                    { id: 'success', label: 'Verde' },
                    { id: 'warning', label: 'Ámbar' },
                    { id: 'dark', label: 'Oscura' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setCalloutTone(t.id)}
                    className={`h-7 text-[11px] font-medium rounded border ${
                      calloutTone === t.id
                        ? 'bg-[#2563EB] text-white border-[#1D4ED8]'
                        : 'bg-white text-[#334155] border-[#CBD5E1]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={calloutTitle}
                onChange={(e) => setCalloutTitle(e.target.value)}
                placeholder="Título de la caja"
                className="w-full h-8 px-2.5 text-[12px] border border-[#CBD5E1] rounded-md"
              />
              <textarea
                rows={3}
                value={calloutBody}
                onChange={(e) => setCalloutBody(e.target.value)}
                placeholder="Texto del aviso..."
                className="w-full p-2 text-[12px] border border-[#CBD5E1] rounded-md resize-none"
              />
              <button
                type="button"
                onClick={() =>
                  insertAndClose(
                    buildCalloutObjectHtml({
                      tone: calloutTone,
                      title: calloutTitle,
                      body: calloutBody,
                    }),
                  )
                }
                className="w-full h-8.5 text-[12px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
              >
                Insertar caja destacada
              </button>
            </div>
          )}

          {subForm === 'banner' && (
            <div className="space-y-2.5">
              <div className="text-[12px] font-semibold text-[#0F172A]">
                Configurar banner de encabezado
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'blue-gradient', label: 'Azul ULEP' },
                    { id: 'navy', label: 'Corporativo oscuro' },
                    { id: 'emerald', label: 'Verde esmeralda' },
                    { id: 'slate', label: 'Claro minimalista' },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setBannerStyle(st.id)}
                    className={`h-7 text-[11px] font-medium rounded border ${
                      bannerStyle === st.id
                        ? 'bg-[#2563EB] text-white border-[#1D4ED8]'
                        : 'bg-white text-[#334155] border-[#CBD5E1]'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={bannerTitle}
                onChange={(e) => setBannerTitle(e.target.value)}
                placeholder="Título del banner"
                className="w-full h-8 px-2.5 text-[12px] border border-[#CBD5E1] rounded-md"
              />
              <input
                type="text"
                value={bannerSub}
                onChange={(e) => setBannerSub(e.target.value)}
                placeholder="Subtítulo (admite {{nombre}}, {{empresa}})"
                className="w-full h-8 px-2.5 text-[12px] border border-[#CBD5E1] rounded-md"
              />
              <button
                type="button"
                onClick={() =>
                  insertAndClose(
                    buildBannerObjectHtml({
                      style: bannerStyle,
                      title: bannerTitle,
                      subtitle: bannerSub,
                    }),
                  )
                }
                className="w-full h-8.5 text-[12px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
              >
                Insertar banner
              </button>
            </div>
          )}

          {subForm === 'video' && (
            <div className="space-y-2.5">
              <div className="text-[12px] font-semibold text-[#0F172A]">
                Insertar bloque de video
              </div>
              <input
                type="url"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full h-8 px-2.5 text-[12px] font-mono border border-[#CBD5E1] rounded-md"
              />
              <input
                type="text"
                value={videoTitle}
                onChange={(e) => setVideoTitle(e.target.value)}
                placeholder="Título del video"
                className="w-full h-8 px-2.5 text-[12px] border border-[#CBD5E1] rounded-md"
              />
              <input
                type="url"
                value={videoThumb}
                onChange={(e) => setVideoThumb(e.target.value)}
                placeholder="URL de miniatura personalizada (opcional en YouTube)"
                className="w-full h-8 px-2.5 text-[12px] font-mono border border-[#CBD5E1] rounded-md"
              />
              <button
                type="button"
                onClick={() => {
                  if (!isSafeWebLink(videoUrl)) {
                    onNotify('Ingresa un enlace válido de video (https://...).', 'error');
                    return;
                  }
                  insertAndClose(
                    buildVideoCardHtml({
                      videoUrl,
                      title: videoTitle,
                      thumbnailUrl: videoThumb || undefined,
                    }),
                  );
                }}
                className="w-full h-8.5 text-[12px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
              >
                Insertar tarjeta de video
              </button>
            </div>
          )}

          {subForm === 'social' && (
            <div className="space-y-2">
              <div className="text-[12px] font-semibold text-[#0F172A]">
                Botones de redes sociales (deja vacío los que no uses)
              </div>
              <input
                type="url"
                value={socialWeb}
                onChange={(e) => setSocialWeb(e.target.value)}
                placeholder="Sitio web: https://..."
                className="w-full h-8 px-2.5 text-[12px] font-mono border border-[#CBD5E1] rounded-md"
              />
              <input
                type="url"
                value={socialWa}
                onChange={(e) => setSocialWa(e.target.value)}
                placeholder="WhatsApp: https://wa.me/52..."
                className="w-full h-8 px-2.5 text-[12px] font-mono border border-[#CBD5E1] rounded-md"
              />
              <input
                type="url"
                value={socialIg}
                onChange={(e) => setSocialIg(e.target.value)}
                placeholder="Instagram: https://instagram.com/..."
                className="w-full h-8 px-2.5 text-[12px] font-mono border border-[#CBD5E1] rounded-md"
              />
              <input
                type="url"
                value={socialFb}
                onChange={(e) => setSocialFb(e.target.value)}
                placeholder="Facebook: https://facebook.com/..."
                className="w-full h-8 px-2.5 text-[12px] font-mono border border-[#CBD5E1] rounded-md"
              />
              <input
                type="url"
                value={socialLi}
                onChange={(e) => setSocialLi(e.target.value)}
                placeholder="LinkedIn: https://linkedin.com/..."
                className="w-full h-8 px-2.5 text-[12px] font-mono border border-[#CBD5E1] rounded-md"
              />
              <button
                type="button"
                onClick={() =>
                  insertAndClose(
                    buildSocialLinksHtml({
                      website: socialWeb,
                      whatsapp: socialWa,
                      instagram: socialIg,
                      facebook: socialFb,
                      linkedin: socialLi,
                    }),
                  )
                }
                className="w-full h-8.5 text-[12px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
              >
                Insertar botones sociales
              </button>
            </div>
          )}

          {subForm === 'badge' && (
            <div className="space-y-2.5">
              <div className="text-[12px] font-semibold text-[#0F172A]">
                Insertar etiqueta / insignia
              </div>
              <input
                type="text"
                value={badgeLabel}
                onChange={(e) => setBadgeLabel(e.target.value)}
                placeholder="Ej. IMPORTANTE, NUEVO, CONFIRMADO"
                className="w-full h-8 px-2.5 text-[12px] border border-[#CBD5E1] rounded-md"
              />
              <div className="grid grid-cols-5 gap-1">
                {(
                  [
                    { id: 'blue', label: 'Azul', bg: '#EFF6FF', color: '#1D4ED8' },
                    { id: 'green', label: 'Verde', bg: '#DCFCE7', color: '#15803D' },
                    { id: 'amber', label: 'Ámbar', bg: '#FEF3C7', color: '#B45309' },
                    { id: 'red', label: 'Rojo', bg: '#FEE2E2', color: '#B91C1C' },
                    { id: 'dark', label: 'Oscuro', bg: '#0F172A', color: '#FFFFFF' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setBadgePreset(p.id)}
                    className={`h-7 text-[11px] font-medium rounded border ${
                      badgePreset === p.id
                        ? 'ring-2 ring-[#2563EB] border-transparent'
                        : 'border-[#CBD5E1]'
                    }`}
                    style={{ backgroundColor: p.bg, color: p.color }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  const map = {
                    blue: ['#EFF6FF', '#1D4ED8'],
                    green: ['#DCFCE7', '#15803D'],
                    amber: ['#FEF3C7', '#B45309'],
                    red: ['#FEE2E2', '#B91C1C'],
                    dark: ['#0F172A', '#FFFFFF'],
                  }[badgePreset];
                  insertAndClose(buildBadgeObjectHtml(badgeLabel, map[0], map[1]));
                }}
                className="w-full h-8.5 text-[12px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg"
              >
                Insertar etiqueta
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
