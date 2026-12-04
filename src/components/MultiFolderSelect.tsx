import { useEffect, useRef, useState } from 'react';
import type { Folder } from '../types';
import { I8ChevronDown, I8Folder } from './Icons8';

interface MultiFolderSelectProps {
  folders: Folder[];
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  placeholder?: string;
  compact?: boolean;
  align?: 'left' | 'right';
  ariaLabel?: string;
}

export function MultiFolderSelect({
  folders,
  selectedIds,
  onChange,
  placeholder = 'Sin carpeta',
  compact = false,
  align = 'left',
  ariaLabel = 'Seleccionar carpetas',
}: MultiFolderSelectProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(
    null,
  );
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const selectedSet = new Set(selectedIds);
  const selectedFolders = folders.filter((f) => selectedSet.has(f.id));

  const labelText =
    selectedFolders.length === 0
      ? placeholder
      : selectedFolders.length === 1
        ? selectedFolders[0].name
        : `${selectedFolders[0].name} (+${selectedFolders.length - 1})`;

  const openMenu = () => {
    if (open) {
      setOpen(false);
      return;
    }
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const menuWidth = 244;
    const estimatedHeight = Math.min(280, folders.length * 36 + 76);
    const fitsBelow = window.innerHeight - rect.bottom >= estimatedHeight;
    const top = fitsBelow
      ? rect.bottom + 4
      : Math.max(8, rect.top - estimatedHeight - 4);
    const rawLeft = align === 'right' ? rect.right - menuWidth : rect.left;
    const left = Math.max(
      8,
      Math.min(rawLeft, window.innerWidth - menuWidth - 8),
    );
    setCoords({ top, left });
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleScrollOrResize = () => setOpen(false);
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [open]);

  const toggleId = (id: string) => {
    if (selectedSet.has(id)) {
      onChange(selectedIds.filter((item) => item !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={openMenu}
        title={
          selectedFolders.length > 0
            ? selectedFolders.map((f) => f.name).join(', ')
            : placeholder
        }
        className={
          compact
            ? 'w-full min-h-[38px] px-2.5 py-1.5 flex items-center justify-between gap-1.5 text-left text-[12px] bg-white focus:outline-2 focus:-outline-offset-2 focus:outline-[#0F172A] cursor-pointer'
            : 'h-9 px-3 inline-flex items-center justify-between gap-2 text-[13px] bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] hover:border-[#0F172A] focus:outline-none focus:border-[#0F172A] whitespace-nowrap'
        }
      >
        <span
          className={`truncate ${
            selectedFolders.length === 0
              ? 'text-[#64748B]'
              : 'text-[#0F172A] font-medium'
          }`}
        >
          {labelText}
        </span>
        <I8ChevronDown className="h-3.5 w-3.5 shrink-0" />
      </button>

      {open && coords && (
        <div
          ref={menuRef}
          style={{ top: coords.top, left: coords.left }}
          className="fixed z-50 w-[244px] bg-white border border-[#94A3B8] rounded-lg shadow-xl overflow-hidden"
        >
          <div className="px-3 py-2 bg-white border-b border-[#CBD5E1] flex items-center justify-between text-[11px]">
            <span className="font-semibold text-[#475569]">
              Carpetas ({selectedFolders.length})
            </span>
            {selectedFolders.length > 0 && (
              <button
                type="button"
                onClick={() => onChange([])}
                className="text-[#0F172A] hover:underline font-medium"
              >
                Limpiar
              </button>
            )}
          </div>

          <div className="max-h-52 overflow-y-auto p-1.5 space-y-0.5 bg-white">
            {folders.length === 0 ? (
              <div className="px-2.5 py-3 text-[12px] text-[#64748B] text-center">
                No hay carpetas creadas.
              </div>
            ) : (
              folders.map((folder) => {
                const checked = selectedSet.has(folder.id);
                return (
                  <label
                    key={folder.id}
                    className={`flex items-center gap-2 px-2 py-1.5 rounded-md border cursor-pointer text-[12px] transition-colors bg-white ${
                      checked
                        ? 'border-[#0F172A] text-[#0F172A] font-medium'
                        : 'border-transparent text-[#334155] hover:border-[#CBD5E1]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleId(folder.id)}
                      className="h-3.5 w-3.5 accent-[#0F172A] shrink-0"
                    />
                    <I8Folder className="h-4 w-4 shrink-0" />
                    <span className="truncate">{folder.name}</span>
                  </label>
                );
              })
            )}
          </div>
        </div>
      )}
    </>
  );
}
