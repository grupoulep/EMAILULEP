export type ImageAlignment = 'left' | 'center' | 'right';
export type ImageRadius = '0px' | '8px' | '16px' | '9999px';
export type CalloutTone = 'info' | 'success' | 'warning' | 'dark';
export type BannerStyle = 'blue-gradient' | 'navy' | 'emerald' | 'slate';
export type DividerVariant = 'solid' | 'dashed' | 'gradient';

export const TEMPLATE_BODY_MAX_CHARS = 750000;

export function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function escapeHtmlContent(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function isSafeImageSrc(src: string): boolean {
  const trimmed = src.trim();
  if (/^https?:\/\/.+/i.test(trimmed)) return true;
  if (/^data:image\/(png|jpeg|jpg|gif|webp);base64,[a-zA-Z0-9+/=\s]+$/i.test(trimmed)) {
    return true;
  }
  return false;
}

export function isSafeWebLink(url: string): boolean {
  const trimmed = url.trim();
  return /^(https?:\/\/|mailto:|tel:|#)/i.test(trimmed);
}

/**
 * Extracts YouTube video ID from common youtube.com / youtu.be URLs to auto-load its thumbnail.
 */
export function extractYouTubeVideoId(url: string): string | null {
  const trimmed = url.trim();
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
  ];
  for (const regex of patterns) {
    const match = trimmed.match(regex);
    if (match?.[1]) return match[1];
  }
  return null;
}

/**
 * Compresses and resizes a local image File into an email-friendly base64 data URL.
 * Preserves small animated GIFs (<180KB) and PNG transparency when appropriate.
 */
export async function compressImageFileToDataUrl(
  file: File,
  options?: { maxWidth?: number; quality?: number },
): Promise<{ dataUrl: string; width: number; height: number; approxKb: number }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selecciona un archivo de imagen válido (PNG, JPG, WebP o GIF).');
  }
  if (file.type === 'image/svg+xml') {
    throw new Error('Los archivos SVG no son compatibles con Gmail. Usa PNG, JPG, WebP o GIF.');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('La imagen supera los 12 MB. Elige un archivo más liviano.');
  }

  const readAsDataUrl = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
      reader.readAsDataURL(blob);
    });

  const rawDataUrl = await readAsDataUrl(file);

  // Keep small GIFs intact so animations are preserved
  if (file.type === 'image/gif' && rawDataUrl.length <= 240000) {
    const dims = await loadImageDimensions(rawDataUrl);
    return {
      dataUrl: rawDataUrl,
      width: dims.width,
      height: dims.height,
      approxKb: Math.max(1, Math.round(rawDataUrl.length / 1024)),
    };
  }

  const img = await loadHtmlImage(rawDataUrl);
  const maxWidth = options?.maxWidth ?? 760;
  const quality = options?.quality ?? 0.82;

  let targetW = img.naturalWidth || img.width || 600;
  let targetH = img.naturalHeight || img.height || 400;
  if (targetW > maxWidth) {
    const ratio = maxWidth / targetW;
    targetW = Math.round(targetW * ratio);
    targetH = Math.round(targetH * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, targetW);
  canvas.height = Math.max(1, targetH);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      dataUrl: rawDataUrl,
      width: targetW,
      height: targetH,
      approxKb: Math.max(1, Math.round(rawDataUrl.length / 1024)),
    };
  }

  // Keep PNG if original is PNG and stays compact (preserves transparent logos)
  const isPng = file.type === 'image/png';
  let outputUrl: string;

  if (isPng) {
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);
    const pngCandidate = canvas.toDataURL('image/png');
    if (pngCandidate.length <= 220000) {
      outputUrl = pngCandidate;
    } else {
      // Fallback to JPEG with white background to keep email lightweight
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);
      outputUrl = canvas.toDataURL('image/jpeg', quality);
    }
  } else {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);
    outputUrl = canvas.toDataURL('image/jpeg', quality);
  }

  // Extra compression pass if still heavy for email
  if (outputUrl.length > 260000) {
    const smallerW = Math.min(targetW, 560);
    const smallerH = Math.round((targetH * smallerW) / targetW);
    canvas.width = Math.max(1, smallerW);
    canvas.height = Math.max(1, smallerH);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, smallerW, smallerH);
    ctx.drawImage(img, 0, 0, smallerW, smallerH);
    outputUrl = canvas.toDataURL('image/jpeg', 0.72);
    targetW = smallerW;
    targetH = smallerH;
  }

  return {
    dataUrl: outputUrl,
    width: targetW,
    height: targetH,
    approxKb: Math.max(1, Math.round(outputUrl.length / 1024)),
  };
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo procesar la imagen seleccionada.'));
    img.src = src;
  });
}

async function loadImageDimensions(
  src: string,
): Promise<{ width: number; height: number }> {
  try {
    const img = await loadHtmlImage(src);
    return {
      width: img.naturalWidth || 600,
      height: img.naturalHeight || 400,
    };
  } catch {
    return { width: 600, height: 400 };
  }
}

export function buildImageHtml(params: {
  src: string;
  alt?: string;
  width?: string;
  align?: ImageAlignment;
  borderRadius?: ImageRadius;
  linkUrl?: string;
  caption?: string;
}): string {
  const safeSrc = escapeHtmlAttr(params.src.trim());
  const safeAlt = escapeHtmlAttr((params.alt ?? '').trim() || 'Imagen del correo');
  const width = params.width || '100%';
  const align = params.align || 'center';
  const radius = params.borderRadius || '8px';

  const marginStyle =
    align === 'center'
      ? '0 auto'
      : align === 'right'
        ? '0 0 0 auto'
        : '0 auto 0 0';

  const imgTag = `<img src="${safeSrc}" alt="${safeAlt}" style="display:block;width:${escapeHtmlAttr(width)};max-width:100%;height:auto;border:0;border-radius:${escapeHtmlAttr(radius)};margin:${marginStyle};" />`;

  const linkedContent =
    params.linkUrl && isSafeWebLink(params.linkUrl)
      ? `<a href="${escapeHtmlAttr(params.linkUrl.trim())}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;border:0;display:block;">${imgTag}</a>`
      : imgTag;

  const captionHtml = params.caption?.trim()
    ? `<div style="margin-top:6px;font-size:12px;color:#64748B;text-align:${align};">${escapeHtmlContent(params.caption.trim())}</div>`
    : '';

  return `<div data-email-object="image" style="margin:14px 0;text-align:${align};">${linkedContent}${captionHtml}</div><p style="margin:0 0 12px;"><br/></p>`;
}

export function buildTableObjectHtml(params: {
  rows: number;
  cols: number;
  headerBg: string;
  striped: boolean;
}): string {
  const safeRows = Math.max(2, Math.min(8, Math.trunc(params.rows)));
  const safeCols = Math.max(2, Math.min(5, Math.trunc(params.cols)));
  const bg = /^#[0-9a-fA-F]{6}$/.test(params.headerBg)
    ? params.headerBg
    : '#1E3A8A';

  const headers = Array.from({ length: safeCols }, (_, idx) => {
    const label = idx === 0 ? 'Concepto' : idx === 1 ? 'Detalle' : `Columna ${idx + 1}`;
    return `<th align="left" style="padding:10px 12px;background:${bg};color:#FFFFFF;font-weight:600;font-size:13px;border:1px solid ${bg};">${label}</th>`;
  }).join('');

  const bodyRows = Array.from({ length: safeRows - 1 }, (_, rIdx) => {
    const rowBg = params.striped && rIdx % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
    const cells = Array.from({ length: safeCols }, (_, cIdx) => {
      const sampleText =
        cIdx === 0
          ? `Elemento ${rIdx + 1}`
          : cIdx === 1
            ? 'Descripción aquí'
            : 'Dato';
      return `<td style="padding:9px 12px;border:1px solid #E2E8F0;color:#334155;font-size:13px;">${sampleText}</td>`;
    }).join('');
    return `<tr style="background:${rowBg};">${cells}</tr>`;
  }).join('');

  return `<div data-email-object="table" style="margin:16px 0;"><table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;font-family:Arial,Helvetica,sans-serif;border:1px solid #E2E8F0;"><thead><tr>${headers}</tr></thead><tbody>${bodyRows}</tbody></table></div><p style="margin:0 0 12px;"><br/></p>`;
}

export function buildCalloutObjectHtml(params: {
  tone: CalloutTone;
  title: string;
  body: string;
}): string {
  const palette: Record<
    CalloutTone,
    { bg: string; border: string; accent: string; titleColor: string; textColor: string }
  > = {
    info: {
      bg: '#EFF6FF',
      border: '#BFDBFE',
      accent: '#2563EB',
      titleColor: '#1E3A8A',
      textColor: '#1E40AF',
    },
    success: {
      bg: '#F0FDF4',
      border: '#BBF7D0',
      accent: '#16A34A',
      titleColor: '#14532D',
      textColor: '#166534',
    },
    warning: {
      bg: '#FFFBEB',
      border: '#FDE68A',
      accent: '#D97706',
      titleColor: '#78350F',
      textColor: '#92400E',
    },
    dark: {
      bg: '#0F172A',
      border: '#1E293B',
      accent: '#38BDF8',
      titleColor: '#FFFFFF',
      textColor: '#CBD5E1',
    },
  };
  const c = palette[params.tone];
  const title = escapeHtmlContent(params.title.trim() || 'Aviso importante');
  const text = escapeHtmlContent(
    params.body.trim() ||
      'Escribe aquí la información destacada para tus destinatarios.',
  );

  return `<div data-email-object="callout" style="margin:16px 0;background:${c.bg};border:1px solid ${c.border};border-left:4px solid ${c.accent};border-radius:8px;padding:14px 18px;font-family:Arial,Helvetica,sans-serif;"><div style="font-size:14px;font-weight:700;color:${c.titleColor};margin-bottom:4px;">${title}</div><div style="font-size:13px;line-height:1.55;color:${c.textColor};">${text}</div></div><p style="margin:0 0 12px;"><br/></p>`;
}

export function buildBannerObjectHtml(params: {
  style: BannerStyle;
  title: string;
  subtitle: string;
}): string {
  const styles: Record<BannerStyle, { bg: string; title: string; sub: string }> = {
    'blue-gradient': {
      bg: 'linear-gradient(135deg,#1E3A8A 0%,#2563EB 55%,#0284C7 100%)',
      title: '#FFFFFF',
      sub: '#DBEAFE',
    },
    navy: {
      bg: '#0F172A',
      title: '#FFFFFF',
      sub: '#CBD5E1',
    },
    emerald: {
      bg: 'linear-gradient(135deg,#065F46 0%,#059669 100%)',
      title: '#FFFFFF',
      sub: '#D1FAE5',
    },
    slate: {
      bg: '#F1F5F9',
      title: '#0F172A',
      sub: '#475569',
    },
  };
  const s = styles[params.style];
  const title = escapeHtmlContent(params.title.trim() || 'Comunicado oficial');
  const subtitle = escapeHtmlContent(
    params.subtitle.trim() || 'Información importante para {{nombre}}',
  );

  return `<div data-email-object="banner" style="margin:16px 0;background:${s.bg};border-radius:10px;padding:24px 26px;font-family:Arial,Helvetica,sans-serif;"><div style="font-size:21px;font-weight:700;line-height:1.25;color:${s.title};margin:0 0 6px;">${title}</div><div style="font-size:13px;line-height:1.5;color:${s.sub};margin:0;">${subtitle}</div></div><p style="margin:0 0 12px;"><br/></p>`;
}

export function buildTwoColCardsHtml(columns: 2 | 3): string {
  const widthPct = columns === 2 ? '50%' : '33.33%';
  const titles =
    columns === 2
      ? ['Característica 1', 'Característica 2']
      : ['Paso 1', 'Paso 2', 'Paso 3'];
  const descs =
    columns === 2
      ? [
          'Agrega aquí una breve descripción o dato relevante.',
          'Personaliza el texto, colores o enlaces según necesites.',
        ]
      : [
          'Revisa los detalles principales del aviso.',
          'Confirma tu información de contacto.',
          'Responde o accede al enlace indicado.',
        ];

  const cells = titles
    .map(
      (t, i) =>
        `<td width="${widthPct}" valign="top" style="padding:6px;"><div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:14px;font-family:Arial,Helvetica,sans-serif;"><div style="font-size:14px;font-weight:700;color:#0F172A;margin-bottom:6px;">${t}</div><div style="font-size:13px;line-height:1.5;color:#475569;">${descs[i]}</div></div></td>`,
    )
    .join('');

  return `<div data-email-object="columns" style="margin:16px -6px;"><table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;"><tr>${cells}</tr></table></div><p style="margin:0 0 12px;"><br/></p>`;
}

export function buildImageTextCardHtml(imageSrc?: string): string {
  const visualCell =
    imageSrc && isSafeImageSrc(imageSrc)
      ? `<img src="${escapeHtmlAttr(imageSrc)}" alt="Imagen destacada" style="display:block;width:100%;max-width:210px;height:auto;border-radius:8px;border:0;" />`
      : `<div style="background:linear-gradient(135deg,#1D4ED8,#38BDF8);color:#FFFFFF;border-radius:8px;padding:34px 16px;text-align:center;font-weight:700;font-size:13px;font-family:Arial,Helvetica,sans-serif;">IMAGEN / LOGO<br/><span style="font-weight:400;font-size:11px;opacity:0.9;">Haz clic para reemplazar</span></div>`;

  return `<div data-email-object="media-card" style="margin:16px 0;border:1px solid #E2E8F0;border-radius:10px;padding:16px;background:#FFFFFF;font-family:Arial,Helvetica,sans-serif;"><table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr><td width="38%" valign="top" style="padding-right:16px;">${visualCell}</td><td width="62%" valign="top"><div style="font-size:16px;font-weight:700;color:#0F172A;margin-bottom:6px;">Título del bloque destacado</div><div style="font-size:13px;line-height:1.55;color:#475569;margin-bottom:12px;">Describe aquí tu producto, evento o comunicado. Puedes editar este texto directamente o reemplazar la imagen.</div><a href="https://correosmasivos.fundacionulep.fun" style="display:inline-block;padding:8px 16px;background:#1D4ED8;color:#FFFFFF;text-decoration:none;border-radius:6px;font-size:13px;font-weight:600;">Ver más</a></td></tr></table></div><p style="margin:0 0 12px;"><br/></p>`;
}

export function buildVideoCardHtml(params: {
  videoUrl: string;
  title: string;
  thumbnailUrl?: string;
}): string {
  const safeUrl = isSafeWebLink(params.videoUrl)
    ? escapeHtmlAttr(params.videoUrl.trim())
    : 'https://www.youtube.com';
  const safeTitle = escapeHtmlContent(params.title.trim() || 'Ver video completo');
  const ytId = extractYouTubeVideoId(params.videoUrl);
  const resolvedThumb =
    params.thumbnailUrl && isSafeImageSrc(params.thumbnailUrl)
      ? params.thumbnailUrl.trim()
      : ytId
        ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`
        : '';

  const previewArea = resolvedThumb
    ? `<div style="position:relative;background:#0F172A;text-align:center;"><img src="${escapeHtmlAttr(resolvedThumb)}" alt="${safeTitle}" style="display:block;width:100%;max-height:300px;object-fit:cover;border:0;" /></div>`
    : `<div style="background:linear-gradient(135deg,#0F172A 0%,#1E3A8A 100%);padding:44px 20px;text-align:center;"><div style="display:inline-block;width:54px;height:54px;line-height:54px;border-radius:9999px;background:#2563EB;color:#FFFFFF;font-size:22px;font-weight:700;">▶</div></div>`;

  return `<div data-email-object="video" style="margin:16px 0;border:1px solid #CBD5E1;border-radius:10px;overflow:hidden;background:#FFFFFF;font-family:Arial,Helvetica,sans-serif;"><a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;color:inherit;display:block;">${previewArea}<div style="padding:12px 16px;background:#F8FAFC;border-top:1px solid #E2E8F0;"><div style="font-size:14px;font-weight:700;color:#0F172A;">▶ ${safeTitle}</div><div style="font-size:12px;color:#2563EB;margin-top:2px;">Haz clic para reproducir el video</div></div></a></div><p style="margin:0 0 12px;"><br/></p>`;
}

export function buildChecklistObjectHtml(): string {
  return `<div data-email-object="checklist" style="margin:16px 0;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:14px 18px;font-family:Arial,Helvetica,sans-serif;"><div style="font-size:14px;font-weight:700;color:#0F172A;margin-bottom:8px;">Puntos clave</div><div style="font-size:13px;line-height:1.8;color:#334155;">✅ Primer punto o requisito confirmado<br/>✅ Segundo punto con fecha o beneficio<br/>✅ Tercer punto de seguimiento</div></div><p style="margin:0 0 12px;"><br/></p>`;
}

export function buildQuoteObjectHtml(): string {
  return `<div data-email-object="quote" style="margin:16px 0;padding:12px 18px;border-left:4px solid #2563EB;background:#F8FAFC;border-radius:0 8px 8px 0;font-family:Georgia,Times New Roman,serif;"><div style="font-size:15px;font-style:italic;line-height:1.6;color:#1E293B;">“Escribe aquí una cita, testimonio o mensaje importante que desees resaltar dentro de tu correo.”</div><div style="margin-top:6px;font-family:Arial,Helvetica,sans-serif;font-size:12px;font-weight:600;color:#64748B;">— Nombre del autor · Cargo</div></div><p style="margin:0 0 12px;"><br/></p>`;
}

export function buildSignatureObjectHtml(params?: {
  senderName?: string;
  senderEmail?: string;
}): string {
  const name = escapeHtmlContent(params?.senderName?.trim() || 'Equipo EMAIL ULEP');
  const email = escapeHtmlContent(params?.senderEmail?.trim() || 'contacto@fundacionulep.fun');

  return `<div data-email-object="signature" style="margin:20px 0 8px;padding-top:14px;border-top:2px solid #2563EB;font-family:Arial,Helvetica,sans-serif;"><div style="font-size:15px;font-weight:700;color:#0F172A;">${name}</div><div style="font-size:12px;color:#2563EB;font-weight:600;margin-top:2px;">Coordinación General · Fundación ULEP</div><div style="font-size:12px;color:#475569;margin-top:6px;line-height:1.6;">✉️ ${email} &nbsp;·&nbsp; 📞 +52 55 0000 0000<br/>🌐 correosmasivos.fundacionulep.fun</div></div><p style="margin:0 0 12px;"><br/></p>`;
}

export function buildSocialLinksHtml(params: {
  website?: string;
  whatsapp?: string;
  instagram?: string;
  facebook?: string;
  linkedin?: string;
}): string {
  const links: Array<{ label: string; url: string; bg: string }> = [];
  if (params.website?.trim() && isSafeWebLink(params.website)) {
    links.push({ label: 'Sitio Web', url: params.website.trim(), bg: '#0F172A' });
  }
  if (params.whatsapp?.trim() && isSafeWebLink(params.whatsapp)) {
    links.push({ label: 'WhatsApp', url: params.whatsapp.trim(), bg: '#16A34A' });
  }
  if (params.instagram?.trim() && isSafeWebLink(params.instagram)) {
    links.push({ label: 'Instagram', url: params.instagram.trim(), bg: '#DB2777' });
  }
  if (params.facebook?.trim() && isSafeWebLink(params.facebook)) {
    links.push({ label: 'Facebook', url: params.facebook.trim(), bg: '#1D4ED8' });
  }
  if (params.linkedin?.trim() && isSafeWebLink(params.linkedin)) {
    links.push({ label: 'LinkedIn', url: params.linkedin.trim(), bg: '#0284C7' });
  }
  if (links.length === 0) {
    links.push(
      { label: 'Sitio Web', url: 'https://correosmasivos.fundacionulep.fun', bg: '#0F172A' },
      { label: 'WhatsApp', url: 'https://wa.me/', bg: '#16A34A' },
      { label: 'Facebook', url: 'https://facebook.com', bg: '#1D4ED8' },
    );
  }

  const buttons = links
    .map(
      (item) =>
        `<a href="${escapeHtmlAttr(item.url)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin:4px;padding:7px 14px;background:${item.bg};color:#FFFFFF;text-decoration:none;border-radius:6px;font-size:12px;font-weight:600;font-family:Arial,Helvetica,sans-serif;">${escapeHtmlContent(item.label)}</a>`,
    )
    .join('');

  return `<div data-email-object="social" style="margin:16px 0;text-align:center;">${buttons}</div><p style="margin:0 0 12px;"><br/></p>`;
}

export function buildBadgeObjectHtml(label: string, bg = '#EFF6FF', color = '#1D4ED8'): string {
  const safeLabel = escapeHtmlContent(label.trim() || 'NUEVO');
  return `<span style="display:inline-block;padding:3px 10px;background:${escapeHtmlAttr(bg)};color:${escapeHtmlAttr(color)};border-radius:9999px;font-size:11px;font-weight:700;letter-spacing:0.03em;font-family:Arial,Helvetica,sans-serif;">${safeLabel}</span>&nbsp;`;
}

export function buildDividerObjectHtml(variant: DividerVariant): string {
  if (variant === 'dashed') {
    return `<div data-email-object="divider" style="margin:18px 0;"><hr style="border:none;border-top:2px dashed #CBD5E1;margin:0;" /></div><p style="margin:0 0 12px;"><br/></p>`;
  }
  if (variant === 'gradient') {
    return `<div data-email-object="divider" style="margin:18px 0;height:3px;border-radius:9999px;background:linear-gradient(90deg,#1E3A8A,#2563EB,#38BDF8);"></div><p style="margin:0 0 12px;"><br/></p>`;
  }
  return `<div data-email-object="divider" style="margin:18px 0;"><hr style="border:none;border-top:1px solid #CBD5E1;margin:0;" /></div><p style="margin:0 0 12px;"><br/></p>`;
}

export function buildSpacerObjectHtml(heightPx = 24): string {
  const safeH = Math.max(8, Math.min(96, Math.trunc(heightPx)));
  return `<div data-email-object="spacer" style="height:${safeH}px;line-height:${safeH}px;font-size:1px;">&nbsp;</div><p style="margin:0 0 12px;"><br/></p>`;
}

export const QUICK_EMAIL_SYMBOLS: Array<{ symbol: string; label: string }> = [
  { symbol: '✅', label: 'Confirmado' },
  { symbol: '📅', label: 'Fecha' },
  { symbol: '🕒', label: 'Horario' },
  { symbol: '📍', label: 'Ubicación' },
  { symbol: '📞', label: 'Teléfono' },
  { symbol: '✉️', label: 'Correo' },
  { symbol: '🌐', label: 'Sitio web' },
  { symbol: '📎', label: 'Adjunto' },
  { symbol: '⭐', label: 'Destacado' },
  { symbol: '🔔', label: 'Aviso' },
  { symbol: '📌', label: 'Importante' },
  { symbol: '💡', label: 'Idea' },
  { symbol: '🎉', label: 'Celebración' },
  { symbol: '🚀', label: 'Lanzamiento' },
  { symbol: '🏆', label: 'Logro' },
  { symbol: '👉', label: 'Señalar' },
];
