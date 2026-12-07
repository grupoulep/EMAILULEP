import type { SVGProps } from 'react';

export type IconProps = SVGProps<SVGSVGElement> & {
  size?: number;
};

/**
 * Shared blue-spectrum linear gradients for Icons8 iOS / iPhone-style icons.
 * Mount once at the root of the app.
 */
export function GoogleIconGradientDefs() {
  return (
    <svg
      aria-hidden="true"
      width="0"
      height="0"
      className="absolute pointer-events-none"
    >
      <defs>
        <linearGradient id="g8-full" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1E3A8A" />
          <stop offset="50%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>

        <linearGradient id="g8-blue-green" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1D4ED8" />
          <stop offset="100%" stopColor="#0EA5E9" />
        </linearGradient>

        <linearGradient id="g8-yellow-red" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1E40AF" />
          <stop offset="100%" stopColor="#3B82F6" />
        </linearGradient>

        <linearGradient id="g8-blue-red" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#172554" />
          <stop offset="52%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#60A5FA" />
        </linearGradient>

        <linearGradient id="g8-green-yellow" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#0284C7" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>

        <linearGradient id="g8-blue-yellow" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1E3A8A" />
          <stop offset="100%" stopColor="#60A5FA" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function baseProps(props: IconProps) {
  const { size, className = 'h-4 w-4', ...rest } = props;
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    xmlns: 'http://www.w3.org/2000/svg',
    className,
    'aria-hidden': true as const,
    ...rest,
  };
}

// ============================================================================
// Icons8 iOS / iPhone Filled-Rounded Style with Google Multicolor Gradients
// ============================================================================

export function I8BrandMail(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS Squircle App Tile */}
      <rect x="1.5" y="1.5" width="21" height="21" rx="5.5" fill="url(#g8-full)" />
      {/* Crisp white iOS Mail Envelope inside */}
      <rect x="5" y="7" width="14" height="10" rx="2.2" fill="#FFFFFF" />
      <path d="M6.3 8.4L11.4 12.1C11.76 12.36 12.24 12.36 12.6 12.1L17.7 8.4" stroke="url(#g8-full)" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function I8UsersSheet(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS Filled Table Sheet with rounded corners */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M5.5 3C3.84 3 2.5 4.34 2.5 6V18C2.5 19.66 3.84 21 5.5 21H18.5C20.16 21 21.5 19.66 21.5 18V6C21.5 4.34 20.16 3 18.5 3H5.5ZM4.5 9.5H9.2V13.8H4.5V9.5ZM11 9.5H19.5V13.8H11V9.5ZM4.5 15.6H9.2V19H5.5C4.95 19 4.5 18.55 4.5 18V15.6ZM11 15.6H19.5V18C19.5 18.55 19.05 19 18.5 19H11V15.6Z"
        fill="url(#g8-full)"
      />
    </svg>
  );
}

export function I8FolderTree(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS Filled Files Folder */}
      <path
        d="M2.5 7.2C2.5 5.16 4.16 3.5 6.2 3.5H9.2C10.02 3.5 10.8 3.88 11.31 4.53L12.15 5.6C12.48 6.02 12.98 6.26 13.52 6.26H17.8C19.84 6.26 21.5 7.92 21.5 9.96V16.8C21.5 18.84 19.84 20.5 17.8 20.5H6.2C4.16 20.5 2.5 18.84 2.5 16.8V7.2Z"
        fill="url(#g8-blue-red)"
      />
      <rect x="6.5" y="11" width="11" height="1.8" rx="0.9" fill="#FFFFFF" />
      <rect x="6.5" y="14.5" width="7.2" height="1.8" rx="0.9" fill="#FFFFFF" />
    </svg>
  );
}

export function I8TemplateDoc(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS Filled Notes / Document */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M6.5 2.5C4.84 2.5 3.5 3.84 3.5 5.5V18.5C3.5 20.16 4.84 21.5 6.5 21.5H17.5C19.16 21.5 20.5 20.16 20.5 18.5V8.7C20.5 7.9 20.18 7.14 19.62 6.58L16.42 3.38C15.86 2.82 15.1 2.5 14.3 2.5H6.5ZM14.5 4.8L18.2 8.5H15.4C14.9 8.5 14.5 8.1 14.5 7.6V4.8ZM7.5 12C7.5 11.45 7.95 11 8.5 11H15.5C16.05 11 16.5 11.45 16.5 12C16.5 12.55 16.05 13 15.5 13H8.5C7.95 13 7.5 12.55 7.5 12ZM7.5 15.8C7.5 15.25 7.95 14.8 8.5 14.8H13.5C14.05 14.8 14.5 15.25 14.5 15.8C14.5 16.35 14.05 16.8 13.5 16.8H8.5C7.95 16.8 7.5 16.35 7.5 15.8Z"
        fill="url(#g8-full)"
      />
    </svg>
  );
}

export function I8SendPlane(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS Filled Paperplane (SF paperplane.fill) */}
      <path
        d="M20.88 3.12C20.43 2.68 19.76 2.54 19.17 2.78L3.45 9.18C2.73 9.47 2.41 10.31 2.74 11.01C2.96 11.47 3.39 11.79 3.89 11.88L9.75 12.95L10.82 18.81C10.94 19.47 11.47 19.98 12.14 20.07C12.23 20.08 12.31 20.09 12.4 20.09C12.99 20.09 13.53 19.74 13.77 19.18L21.22 4.83C21.46 4.24 21.32 3.57 20.88 3.12Z"
        fill="url(#g8-full)"
      />
    </svg>
  );
}

// --- Panel Controls & iOS Chevrons ---

export function I8Menu(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <rect x="3.5" y="5.5" width="17" height="2.4" rx="1.2" fill="url(#g8-blue-green)" />
      <rect x="3.5" y="10.8" width="17" height="2.4" rx="1.2" fill="url(#g8-green-yellow)" />
      <rect x="3.5" y="16.1" width="17" height="2.4" rx="1.2" fill="url(#g8-yellow-red)" />
    </svg>
  );
}

export function I8PanelClose(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS sidebar.left filled */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M5.5 3.5C3.84 3.5 2.5 4.84 2.5 6.5V17.5C2.5 19.16 3.84 20.5 5.5 20.5H18.5C20.16 20.5 21.5 19.16 21.5 17.5V6.5C21.5 4.84 20.16 3.5 18.5 3.5H5.5ZM10.2 5.5H18.5C19.05 5.5 19.5 5.95 19.5 6.5V17.5C19.5 18.05 19.05 18.5 18.5 18.5H10.2V5.5ZM5.2 7.5C5.2 7.06 5.56 6.7 6 6.7H7.6C8.04 6.7 8.4 7.06 8.4 7.5C8.4 7.94 8.04 8.3 7.6 8.3H6C5.56 8.3 5.2 7.94 5.2 7.5ZM5.2 10.6C5.2 10.16 5.56 9.8 6 9.8H7.6C8.04 9.8 8.4 10.16 8.4 10.6C8.4 11.04 8.04 11.4 7.6 11.4H6C5.56 11.4 5.2 11.04 5.2 10.6Z"
        fill="url(#g8-full)"
      />
      <path d="M16 9.5L13.5 12L16 14.5" stroke="url(#g8-yellow-red)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function I8PanelOpen(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M5.5 3.5C3.84 3.5 2.5 4.84 2.5 6.5V17.5C2.5 19.16 3.84 20.5 5.5 20.5H18.5C20.16 20.5 21.5 19.16 21.5 17.5V6.5C21.5 4.84 20.16 3.5 18.5 3.5H5.5ZM10.2 5.5H18.5C19.05 5.5 19.5 5.95 19.5 6.5V17.5C19.5 18.05 19.05 18.5 18.5 18.5H10.2V5.5Z"
        fill="url(#g8-full)"
      />
      <path d="M13.5 9.5L16 12L13.5 14.5" stroke="url(#g8-blue-green)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function I8ChevronDown(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M6 9.2L12 15.2L18 9.2" stroke="url(#g8-full)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function I8ChevronRight(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M9.2 6L15.2 12L9.2 18" stroke="url(#g8-full)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function I8Close(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS xmark.circle.fill */}
      <circle cx="12" cy="12" r="9.5" fill="url(#g8-yellow-red)" />
      <path d="M8.8 8.8L15.2 15.2M15.2 8.8L8.8 15.2" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function I8More(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS ellipsis.circle.fill */}
      <circle cx="12" cy="12" r="9.5" fill="url(#g8-full)" />
      <circle cx="8" cy="12" r="1.4" fill="#FFFFFF" />
      <circle cx="12" cy="12" r="1.4" fill="#FFFFFF" />
      <circle cx="16" cy="12" r="1.4" fill="#FFFFFF" />
    </svg>
  );
}

// --- Excel, Search & CRUD (iOS Filled Style) ---

export function I8Excel(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="url(#g8-blue-green)" />
      <path d="M8.2 8.2L15.8 15.8M15.8 8.2L8.2 15.8" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function I8Upload(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS square.and.arrow.up.fill */}
      <path d="M12 3.2L7.8 7.4C7.4 7.8 7.4 8.4 7.8 8.8C8.2 9.2 8.8 9.2 9.2 8.8L11 7V15.5C11 16.05 11.45 16.5 12 16.5C12.55 16.5 13 16.05 13 15.5V7L14.8 8.8C15.2 9.2 15.8 9.2 16.2 8.8C16.6 8.4 16.6 7.8 16.2 7.4L12 3.2Z" fill="url(#g8-blue-green)" />
      <path d="M6.5 10.5H5.5C4.12 10.5 3 11.62 3 13V18.5C3 19.88 4.12 21 5.5 21H18.5C19.88 21 21 19.88 21 18.5V13C21 11.62 19.88 10.5 18.5 10.5H17.5" stroke="url(#g8-full)" strokeWidth="2.1" strokeLinecap="round" />
    </svg>
  );
}

export function I8Download(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS arrow.down.circle.fill */}
      <circle cx="12" cy="12" r="9.5" fill="url(#g8-blue-green)" />
      <path d="M12 7.5V15.5M8.5 12.2L12 15.8L15.5 12.2" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function I8Plus(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS plus.circle.fill */}
      <circle cx="12" cy="12" r="9.5" fill="url(#g8-full)" />
      <path d="M12 7.8V16.2M7.8 12H16.2" stroke="#FFFFFF" strokeWidth="2.3" strokeLinecap="round" />
    </svg>
  );
}

export function I8Check(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <circle cx="12" cy="12" r="9.5" fill="url(#g8-blue-green)" />
      <path d="M8.2 12.2L10.8 14.8L16 9.5" stroke="#FFFFFF" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function I8Search(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <circle cx="10.5" cy="10.5" r="6.8" fill="url(#g8-blue-green)" fillOpacity="0.22" stroke="url(#g8-full)" strokeWidth="2.3" />
      <path d="M15.8 15.8L20.5 20.5" stroke="url(#g8-yellow-red)" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

export function I8Trash(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS trash.fill */}
      <path d="M9.5 3.5C9.5 2.95 9.95 2.5 10.5 2.5H13.5C14.05 2.5 14.5 2.95 14.5 3.5V4.8H19C19.55 4.8 20 5.25 20 5.8C20 6.35 19.55 6.8 19 6.8H5C4.45 6.8 4 6.35 4 5.8C4 5.25 4.45 4.8 5 4.8H9.5V3.5Z" fill="url(#g8-yellow-red)" />
      <path d="M6.2 8.2H17.8L16.9 19.2C16.78 20.5 15.7 21.5 14.4 21.5H9.6C8.3 21.5 7.22 20.5 7.1 19.2L6.2 8.2Z" fill="url(#g8-yellow-red)" />
      <path d="M10.2 11.2V18M13.8 11.2V18" stroke="#FFFFFF" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function I8Edit(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS pencil.circle.fill */}
      <circle cx="12" cy="12" r="9.5" fill="url(#g8-blue-yellow)" />
      <path d="M14.7 7.6L16.4 9.3L10.3 15.4L7.8 16.2L8.6 13.7L14.7 7.6Z" fill="#FFFFFF" />
    </svg>
  );
}

export function I8Copy(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS doc.on.doc.fill */}
      <rect x="8" y="7" width="12.5" height="14.5" rx="3" fill="url(#g8-full)" />
      <path d="M6.5 17H5.5C4.12 17 3 15.88 3 14.5V5.5C3 4.12 4.12 3 5.5 3H13.5C14.88 3 16 4.12 16 5.5V6" stroke="url(#g8-blue-green)" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function I8Save(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS square.and.arrow.down.fill / filled disk */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M5.5 3C3.84 3 2.5 4.34 2.5 6V18C2.5 19.66 3.84 21 5.5 21H18.5C20.16 21 21.5 19.66 21.5 18V8.4C21.5 7.6 21.18 6.84 20.62 6.28L18.22 3.88C17.66 3.32 16.9 3 16.1 3H5.5ZM7.5 5H14.5V9H7.5V5ZM7 13.5C7 12.67 7.67 12 8.5 12H15.5C16.33 12 17 12.67 17 13.5V19H7V13.5Z"
        fill="url(#g8-full)"
      />
    </svg>
  );
}

// --- Folders & Users (iOS Filled Style) ---

export function I8Folder(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS folder.fill */}
      <path
        d="M2.5 7.2C2.5 5.16 4.16 3.5 6.2 3.5H9.2C10.02 3.5 10.8 3.88 11.31 4.53L12.15 5.6C12.48 6.02 12.98 6.26 13.52 6.26H17.8C19.84 6.26 21.5 7.92 21.5 9.96V16.8C21.5 18.84 19.84 20.5 17.8 20.5H6.2C4.16 20.5 2.5 18.84 2.5 16.8V7.2Z"
        fill="url(#g8-full)"
      />
    </svg>
  );
}

export function I8FolderOpen(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M2.5 7.2C2.5 5.43 3.93 4 5.7 4H9.3L11.2 6.3H17.8C19.29 6.3 20.5 7.51 20.5 9V10H4.8L2.5 17.5V7.2Z" fill="url(#g8-blue-green)" />
      <path d="M4.8 10.8H21.2L19.1 18.5C18.82 19.56 17.86 20.3 16.76 20.3H4.6C3.52 20.3 2.75 19.26 3.06 18.22L4.8 10.8Z" fill="url(#g8-yellow-red)" />
    </svg>
  );
}

export function I8FolderAdd(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS folder.fill.badge.plus */}
      <path d="M2.5 7.2C2.5 5.16 4.16 3.5 6.2 3.5H9.2L11.7 6.3H17.8C19.84 6.3 21.5 7.96 21.5 10V16.8C21.5 18.84 19.84 20.5 17.8 20.5H6.2C4.16 20.5 2.5 18.84 2.5 16.8V7.2Z" fill="url(#g8-full)" />
      <path d="M12 10.2V16.6M8.8 13.4H15.2" stroke="#FFFFFF" strokeWidth="2.3" strokeLinecap="round" />
    </svg>
  );
}

export function I8FolderInput(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M2.5 7.2C2.5 5.16 4.16 3.5 6.2 3.5H9.2L11.7 6.3H17.8C19.84 6.3 21.5 7.96 21.5 10V16.8C21.5 18.84 19.84 20.5 17.8 20.5H6.2C4.16 20.5 2.5 18.84 2.5 16.8V7.2Z" fill="url(#g8-blue-green)" />
      <path d="M8.5 13.5H15.5M12.6 10.6L15.5 13.5L12.6 16.4" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function I8Users(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS person.2.fill */}
      <circle cx="9.2" cy="7.8" r="3.6" fill="url(#g8-blue-green)" />
      <path d="M2.5 19.2C2.5 15.7 5.4 13.4 9.2 13.4C13 13.4 15.9 15.7 15.9 19.2C15.9 19.9 15.3 20.5 14.6 20.5H3.8C3.1 20.5 2.5 19.9 2.5 19.2Z" fill="url(#g8-full)" />
      <circle cx="16.8" cy="9" r="2.7" fill="url(#g8-yellow-red)" />
      <path d="M16.5 13.6C19.4 13.8 21.5 15.8 21.5 18.7C21.5 19.5 20.9 20 20.1 20H17.2" fill="url(#g8-yellow-red)" />
    </svg>
  );
}

export function I8UserCheck(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <circle cx="9.5" cy="7.8" r="3.6" fill="url(#g8-blue-green)" />
      <path d="M2.8 19.2C2.8 15.8 5.7 13.6 9.5 13.6C11.4 13.6 13.1 14.2 14.3 15.2L12.6 17C12 17.6 12 18.6 12.6 19.2L13.8 20.4H4.1C3.4 20.4 2.8 19.9 2.8 19.2Z" fill="url(#g8-blue-green)" />
      <path d="M14.2 17.2L16.5 19.5L21 14.8" stroke="url(#g8-green-yellow)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// --- Templates & Rich Editor (iOS Filled Style) ---

export function I8Code(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS chevron.left.forwardslash.chevron.right inside filled rounded badge */}
      <rect x="2.5" y="3.5" width="19" height="17" rx="4.5" fill="url(#g8-full)" />
      <path d="M9 9.2L6.2 12L9 14.8M15 9.2L17.8 12L15 14.8M13.1 8.2L10.9 15.8" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function I8Eye(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS eye.fill */}
      <path d="M12 5.2C6.8 5.2 3 9.2 1.8 12C3 14.8 6.8 18.8 12 18.8C17.2 18.8 21 14.8 22.2 12C21 9.2 17.2 5.2 12 5.2Z" fill="url(#g8-full)" />
      <circle cx="12" cy="12" r="3.4" fill="#FFFFFF" />
      <circle cx="12" cy="12" r="1.5" fill="url(#g8-blue-green)" />
    </svg>
  );
}

export function I8Columns(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <rect x="2.5" y="4" width="8.5" height="16" rx="2.5" fill="url(#g8-blue-green)" />
      <rect x="13" y="4" width="8.5" height="16" rx="2.5" fill="url(#g8-yellow-red)" />
    </svg>
  );
}

export function I8Type(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS textformat.size */}
      <rect x="2.5" y="3" width="19" height="18" rx="4.5" fill="url(#g8-full)" />
      <path d="M7.2 8.2H16.8M12 8.2V16.8" stroke="#FFFFFF" strokeWidth="2.3" strokeLinecap="round" />
    </svg>
  );
}

export function I8Palette(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS paintpalette.fill */}
      <path d="M12 2.5C6.75 2.5 2.5 6.75 2.5 12C2.5 17.25 6.75 21.5 12 21.5C13.6 21.5 14.8 20.3 14.8 18.8C14.8 18.1 14.5 17.4 14.1 16.9C13.7 16.4 14 15.6 14.7 15.6H16.8C19.4 15.6 21.5 13.5 21.5 10.9C21.5 6.2 17.2 2.5 12 2.5Z" fill="url(#g8-full)" />
      <circle cx="7.6" cy="11.2" r="1.5" fill="#FFFFFF" />
      <circle cx="10.5" cy="7.5" r="1.5" fill="#FFFFFF" />
      <circle cx="15" cy="7.8" r="1.5" fill="#FFFFFF" />
      <circle cx="17.2" cy="11.5" r="1.5" fill="#FFFFFF" />
    </svg>
  );
}

export function I8Highlighter(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M15.2 3.2L20.8 8.8L11.2 18.4L5.6 12.8L15.2 3.2Z" fill="url(#g8-green-yellow)" />
      <rect x="3.5" y="19" width="14" height="2.4" rx="1.2" fill="url(#g8-yellow-red)" />
    </svg>
  );
}

export function I8Link(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M10 14L14 10" stroke="url(#g8-full)" strokeWidth="2.3" strokeLinecap="round" />
      <path d="M11 15.5L9.5 17C8.1 18.4 5.9 18.4 4.5 17C3.1 15.6 3.1 13.4 4.5 12L7 9.5C8.4 8.1 10.6 8.1 12 9.5" stroke="url(#g8-blue-green)" strokeWidth="2.3" strokeLinecap="round" />
      <path d="M12 14.5C13.4 15.9 15.6 15.9 17 14.5L19.5 12C20.9 10.6 20.9 8.4 19.5 7C18.1 5.6 15.9 5.6 14.5 7L13 8.5" stroke="url(#g8-yellow-red)" strokeWidth="2.3" strokeLinecap="round" />
    </svg>
  );
}

export function I8CtaButton(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <rect x="2.5" y="5.5" width="19" height="13" rx="4.5" fill="url(#g8-full)" />
      <rect x="7.5" y="10.8" width="9" height="2.4" rx="1.2" fill="#FFFFFF" />
    </svg>
  );
}

export function I8Braces(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M9 4.5C7 4.5 6.2 5.6 6.2 7.3V9.4C6.2 10.7 5.5 11.6 4 12C5.5 12.4 6.2 13.3 6.2 14.6V16.7C6.2 18.4 7 19.5 9 19.5" stroke="url(#g8-blue-green)" strokeWidth="2.3" strokeLinecap="round" />
      <path d="M15 4.5C17 4.5 17.8 5.6 17.8 7.3V9.4C17.8 10.7 18.5 11.6 20 12C18.5 12.4 17.8 13.3 17.8 14.6V16.7C17.8 18.4 17 19.5 15 19.5" stroke="url(#g8-yellow-red)" strokeWidth="2.3" strokeLinecap="round" />
    </svg>
  );
}

export function I8Bold(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M7 4.8H13.2C15.4 4.8 17 6.2 17 8.2C17 9.9 15.8 11.1 14.2 11.5C16.2 12 17.6 13.4 17.6 15.4C17.6 17.7 15.8 19.2 13.3 19.2H7V4.8Z" stroke="url(#g8-full)" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M7 11.7H13.6" stroke="url(#g8-blue-green)" strokeWidth="2.3" />
    </svg>
  );
}

export function I8Italic(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M10.5 5H17.5M6.5 19H13.5M14 5L10 19" stroke="url(#g8-full)" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function I8Underline(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M7 4.8V11C7 13.9 9.2 16 12 16C14.8 16 17 13.9 17 11V4.8" stroke="url(#g8-blue-green)" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="5" y="18.4" width="14" height="2.4" rx="1.2" fill="url(#g8-yellow-red)" />
    </svg>
  );
}

export function I8Strike(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <rect x="4" y="10.9" width="16" height="2.2" rx="1.1" fill="url(#g8-yellow-red)" />
      <path d="M16 7.8C15.5 6.2 14 5.2 12 5.2C9.6 5.2 8 6.4 8 8.2C8 9.2 8.5 10 9.6 10.6" stroke="url(#g8-blue-green)" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M8.2 16C8.8 17.7 10.3 18.8 12.4 18.8C14.8 18.8 16.5 17.4 16.5 15.5" stroke="url(#g8-blue-green)" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function I8AlignLeft(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <rect x="3.5" y="5" width="17" height="2.2" rx="1.1" fill="url(#g8-blue-green)" />
      <rect x="3.5" y="9.8" width="12" height="2.2" rx="1.1" fill="url(#g8-green-yellow)" />
      <rect x="3.5" y="14.6" width="15.5" height="2.2" rx="1.1" fill="url(#g8-yellow-red)" />
      <rect x="3.5" y="19.2" width="10" height="2.2" rx="1.1" fill="url(#g8-blue-red)" />
    </svg>
  );
}

export function I8AlignCenter(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <rect x="3.5" y="5" width="17" height="2.2" rx="1.1" fill="url(#g8-blue-green)" />
      <rect x="6" y="9.8" width="12" height="2.2" rx="1.1" fill="url(#g8-green-yellow)" />
      <rect x="4.2" y="14.6" width="15.6" height="2.2" rx="1.1" fill="url(#g8-yellow-red)" />
      <rect x="7" y="19.2" width="10" height="2.2" rx="1.1" fill="url(#g8-blue-red)" />
    </svg>
  );
}

export function I8AlignRight(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <rect x="3.5" y="5" width="17" height="2.2" rx="1.1" fill="url(#g8-blue-green)" />
      <rect x="8.5" y="9.8" width="12" height="2.2" rx="1.1" fill="url(#g8-green-yellow)" />
      <rect x="5" y="14.6" width="15.5" height="2.2" rx="1.1" fill="url(#g8-yellow-red)" />
      <rect x="10.5" y="19.2" width="10" height="2.2" rx="1.1" fill="url(#g8-blue-red)" />
    </svg>
  );
}

export function I8AlignJustify(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <rect x="3.5" y="5" width="17" height="2.2" rx="1.1" fill="url(#g8-blue-green)" />
      <rect x="3.5" y="9.8" width="17" height="2.2" rx="1.1" fill="url(#g8-green-yellow)" />
      <rect x="3.5" y="14.6" width="17" height="2.2" rx="1.1" fill="url(#g8-yellow-red)" />
      <rect x="3.5" y="19.2" width="17" height="2.2" rx="1.1" fill="url(#g8-blue-red)" />
    </svg>
  );
}

export function I8List(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <circle cx="5" cy="7" r="1.8" fill="#1D4ED8" />
      <circle cx="5" cy="12" r="1.8" fill="#2563EB" />
      <circle cx="5" cy="17" r="1.8" fill="#38BDF8" />
      <rect x="9" y="5.9" width="11.5" height="2.2" rx="1.1" fill="url(#g8-blue-green)" />
      <rect x="9" y="10.9" width="11.5" height="2.2" rx="1.1" fill="url(#g8-green-yellow)" />
      <rect x="9" y="15.9" width="11.5" height="2.2" rx="1.1" fill="url(#g8-yellow-red)" />
    </svg>
  );
}

export function I8ListOrdered(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M4.5 6.3H6.1V9.5M4.5 12.6C4.5 11.7 6.5 11.7 6.5 12.8C6.5 13.7 4.5 14.3 4.5 15.1H6.7M4.5 18.2H6.5" stroke="url(#g8-blue-red)" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="9.5" y="5.9" width="11" height="2.2" rx="1.1" fill="url(#g8-blue-green)" />
      <rect x="9.5" y="11.4" width="11" height="2.2" rx="1.1" fill="url(#g8-green-yellow)" />
      <rect x="9.5" y="16.9" width="11" height="2.2" rx="1.1" fill="url(#g8-yellow-red)" />
    </svg>
  );
}

export function I8Minus(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <rect x="4" y="10.8" width="16" height="2.4" rx="1.2" fill="url(#g8-full)" />
    </svg>
  );
}

export function I8Undo(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M8.5 7L4 11.5L8.5 16" stroke="url(#g8-blue-green)" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4.8 11.5H14.5C17.4 11.5 19.6 13.7 19.6 16.5C19.6 17.5 19.3 18.3 18.8 19" stroke="url(#g8-full)" strokeWidth="2.3" strokeLinecap="round" />
    </svg>
  );
}

export function I8Redo(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M15.5 7L20 11.5L15.5 16" stroke="url(#g8-yellow-red)" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M19.2 11.5H9.5C6.6 11.5 4.4 13.7 4.4 16.5C4.4 17.5 4.7 18.3 5.2 19" stroke="url(#g8-full)" strokeWidth="2.3" strokeLinecap="round" />
    </svg>
  );
}

export function I8ClearFormat(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M5 6H19M13 6L9.5 18.5" stroke="url(#g8-blue-green)" strokeWidth="2.3" strokeLinecap="round" />
      <path d="M14.5 14.5L19.5 19.5M19.5 14.5L14.5 19.5" stroke="url(#g8-yellow-red)" strokeWidth="2.3" strokeLinecap="round" />
    </svg>
  );
}

// --- Dispatch Engine, Timeline & Audit (iOS Filled Style) ---

export function I8Clock(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS clock.fill */}
      <circle cx="12" cy="12" r="9.5" fill="url(#g8-full)" />
      <path d="M12 7.2V12.2L15.6 14.4" stroke="#FFFFFF" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function I8Pause(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS pause.circle.fill */}
      <circle cx="12" cy="12" r="9.5" fill="url(#g8-blue-yellow)" />
      <rect x="8.3" y="8" width="2.6" height="8" rx="1.2" fill="#FFFFFF" />
      <rect x="13.1" y="8" width="2.6" height="8" rx="1.2" fill="#FFFFFF" />
    </svg>
  );
}

export function I8Play(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS play.circle.fill */}
      <circle cx="12" cy="12" r="9.5" fill="url(#g8-blue-green)" />
      <path d="M10 8.4L16.2 12L10 15.6V8.4Z" fill="#FFFFFF" />
    </svg>
  );
}

export function I8Stop(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS stop.circle.fill */}
      <circle cx="12" cy="12" r="9.5" fill="url(#g8-yellow-red)" />
      <rect x="8.5" y="8.5" width="7" height="7" rx="1.6" fill="#FFFFFF" />
    </svg>
  );
}

export function I8Refresh(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS arrow.clockwise.circle.fill */}
      <circle cx="12" cy="12" r="9.5" fill="url(#g8-full)" />
      <path d="M15.8 11.5A4.2 4.2 0 1 0 14.8 14.5" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
      <path d="M16 8.4V11.6H12.8" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function I8SuccessCircle(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS checkmark.circle.fill */}
      <circle cx="12" cy="12" r="9.5" fill="url(#g8-blue-green)" />
      <path d="M8.2 12.2L10.8 14.8L16.2 9.4" stroke="#FFFFFF" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function I8ErrorCircle(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS xmark.circle.fill */}
      <circle cx="12" cy="12" r="9.5" fill="url(#g8-yellow-red)" />
      <path d="M8.8 8.8L15.2 15.2M15.2 8.8L8.8 15.2" stroke="#FFFFFF" strokeWidth="2.3" strokeLinecap="round" />
    </svg>
  );
}

export function I8WarningTriangle(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS exclamationmark.triangle.fill */}
      <path d="M10.45 4.1C11.14 2.9 12.86 2.9 13.55 4.1L20.85 16.9C21.54 18.1 20.68 19.6 19.3 19.6H4.7C3.32 19.6 2.46 18.1 3.15 16.9L10.45 4.1Z" fill="url(#g8-yellow-red)" />
      <path d="M12 9.2V13.4" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="12" cy="16.5" r="1.2" fill="#FFFFFF" />
    </svg>
  );
}

export function I8AlertCircle(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS exclamationmark.circle.fill */}
      <circle cx="12" cy="12" r="9.5" fill="url(#g8-yellow-red)" />
      <path d="M12 7.5V12.6" stroke="#FFFFFF" strokeWidth="2.3" strokeLinecap="round" />
      <circle cx="12" cy="16.1" r="1.25" fill="#FFFFFF" />
    </svg>
  );
}

export function I8AuditShield(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS checkmark.shield.fill */}
      <path d="M12 2.8L19.5 5.8V11.6C19.5 16.5 16.2 20 12 21.4C7.8 20 4.5 16.5 4.5 11.6V5.8L12 2.8Z" fill="url(#g8-full)" />
      <path d="M8.6 12.2L11 14.6L15.8 9.6" stroke="#FFFFFF" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function I8FileCheck(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      <path d="M6.5 2.8C4.84 2.8 3.5 4.14 3.5 5.8V18.2C3.5 19.86 4.84 21.2 6.5 21.2H17.5C19.16 21.2 20.5 19.86 20.5 18.2V8.8L14.5 2.8H6.5Z" fill="url(#g8-full)" />
      <path d="M8.5 13.8L11 16.3L16 11.2" stroke="#FFFFFF" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function I8InfoCircle(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS info.circle.fill */}
      <circle cx="12" cy="12" r="9.5" fill="url(#g8-blue-green)" />
      <path d="M12 11.2V16.4" stroke="#FFFFFF" strokeWidth="2.3" strokeLinecap="round" />
      <circle cx="12" cy="8" r="1.25" fill="#FFFFFF" />
    </svg>
  );
}

export function I8GmailConnect(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS rounded tile with connected envelope / link mark */}
      <rect x="2" y="2" width="20" height="20" rx="5.5" fill="url(#g8-full)" />
      <path
        d="M6.4 8.3C6.4 7.58 6.98 7 7.7 7H16.3C17.02 7 17.6 7.58 17.6 8.3V15.7C17.6 16.42 17.02 17 16.3 17H7.7C6.98 17 6.4 16.42 6.4 15.7V8.3Z"
        fill="#FFFFFF"
      />
      <path
        d="M7.4 8.5L12 12.1L16.6 8.5"
        stroke="url(#g8-yellow-red)"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function I8Disconnect(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS power / sign-out filled badge */}
      <circle cx="12" cy="12" r="9.5" fill="url(#g8-yellow-red)" />
      <path d="M12 7.2V11.8" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
      <path
        d="M8.8 9.2A4.5 4.5 0 1 0 15.2 9.2"
        stroke="#FFFFFF"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function I8SurveyLink(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS clipboard/form tile with checklist & link accent */}
      <rect x="3.5" y="3" width="17" height="18.5" rx="4.2" fill="url(#g8-full)" />
      <rect x="8.2" y="1.8" width="7.6" height="3.2" rx="1.6" fill="url(#g8-blue-green)" />
      <path
        d="M7.4 10.1L8.9 11.6L11.5 8.8"
        stroke="#FFFFFF"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="13.2" y="9.4" width="4.4" height="1.8" rx="0.9" fill="#FFFFFF" />
      <path
        d="M7.4 15.2L8.9 16.7L11.5 13.9"
        stroke="#FFFFFF"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="13.2" y="14.5" width="4.4" height="1.8" rx="0.9" fill="#FFFFFF" />
    </svg>
  );
}

export function I8Signature(props: IconProps) {
  return (
    <svg {...baseProps(props)}>
      {/* iOS rounded signature badge with calligraphic stroke & nib */}
      <rect x="2.5" y="3.5" width="19" height="17" rx="4.5" fill="url(#g8-full)" />
      <path
        d="M6.2 15.6C7.6 12.2 9.1 10.6 10.1 11.4C10.9 12.1 9.6 15.4 11.2 15.4C12.3 15.4 13.4 13.4 14.5 13.8C15.4 14.1 15.8 15.2 17.8 15.2"
        stroke="#FFFFFF"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M14.3 6.8L17.2 9.7L12.1 14.8L9.6 15.4L10.2 12.9L14.3 6.8Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}


