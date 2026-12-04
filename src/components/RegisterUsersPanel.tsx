import { useEffect, useMemo, useRef, useState } from 'react';
import {
  I8AlertCircle,
  I8Check,
  I8ChevronDown,
  I8Close,
  I8Download,
  I8Excel,
  I8FolderAdd,
  I8FolderInput,
  I8Plus,
  I8Search,
  I8Trash,
  I8Upload,
} from './Icons8';
import type { ClientStatus, ClientUser, Folder } from '../types';
import { api } from '../utils/api';
import {
  downloadExcelTemplate,
  exportUsersToExcel,
  parseUsersFromExcel,
} from '../utils/excel';
import { MultiFolderSelect } from './MultiFolderSelect';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

interface RegisterUsersPanelProps {
  users: ClientUser[];
  folders: Folder[];
  initialFolderFilter?: string | null;
  highlightMissingCells?: Record<string, string[]> | null;
  onClearMissingHighlight?: () => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

type TextEditableField =
  | 'fullName'
  | 'email'
  | 'company'
  | 'phone'
  | 'role'
  | 'department'
  | 'city'
  | 'country'
  | 'address'
  | 'documentId'
  | 'customField1'
  | 'customField2'
  | 'customField3'
  | 'notes';

type EditableField = TextEditableField | 'status';

interface PendingImport {
  fileName: string;
  rows: Array<Partial<ClientUser>>;
}

interface TextColumnConfig {
  letter: string;
  field: TextEditableField;
  label: string;
  token: string;
  widthClass: string;
  placeholder: string;
  draftPlaceholder: string;
  isEmail?: boolean;
  isMono?: boolean;
}

const LEAD_COLUMNS: TextColumnConfig[] = [
  {
    letter: 'A',
    field: 'fullName',
    label: 'Nombre',
    token: '{{nombre}}',
    widthClass: 'w-[175px]',
    placeholder: 'Sin nombre',
    draftPlaceholder: 'Nuevo personal...',
  },
  {
    letter: 'B',
    field: 'email',
    label: 'Correo electrónico',
    token: '{{correo}}',
    widthClass: 'w-[215px]',
    placeholder: 'correo@dominio.com',
    draftPlaceholder: 'correo@empresa.com',
    isEmail: true,
    isMono: true,
  },
  {
    letter: 'C',
    field: 'company',
    label: 'Empresa',
    token: '{{empresa}}',
    widthClass: 'w-[155px]',
    placeholder: '—',
    draftPlaceholder: 'Empresa',
  },
  {
    letter: 'D',
    field: 'phone',
    label: 'Teléfono',
    token: '{{telefono}}',
    widthClass: 'w-[135px]',
    placeholder: '—',
    draftPlaceholder: '+52 ...',
    isMono: true,
  },
  {
    letter: 'E',
    field: 'role',
    label: 'Cargo',
    token: '{{cargo}}',
    widthClass: 'w-[140px]',
    placeholder: '—',
    draftPlaceholder: 'Cargo',
  },
  {
    letter: 'F',
    field: 'department',
    label: 'Departamento',
    token: '{{departamento}}',
    widthClass: 'w-[145px]',
    placeholder: '—',
    draftPlaceholder: 'Departamento',
  },
  {
    letter: 'G',
    field: 'city',
    label: 'Ciudad',
    token: '{{ciudad}}',
    widthClass: 'w-[135px]',
    placeholder: '—',
    draftPlaceholder: 'Ciudad',
  },
  {
    letter: 'H',
    field: 'country',
    label: 'País',
    token: '{{pais}}',
    widthClass: 'w-[120px]',
    placeholder: '—',
    draftPlaceholder: 'País',
  },
  {
    letter: 'I',
    field: 'address',
    label: 'Dirección',
    token: '{{direccion}}',
    widthClass: 'w-[180px]',
    placeholder: '—',
    draftPlaceholder: 'Dirección',
  },
  {
    letter: 'J',
    field: 'documentId',
    label: 'Documento / ID',
    token: '{{documento}}',
    widthClass: 'w-[140px]',
    placeholder: '—',
    draftPlaceholder: 'RFC / DNI / Folio',
    isMono: true,
  },
  {
    letter: 'K',
    field: 'customField1',
    label: 'Dato extra 1',
    token: '{{extra1}}',
    widthClass: 'w-[150px]',
    placeholder: '—',
    draftPlaceholder: 'Dato extra 1',
  },
  {
    letter: 'L',
    field: 'customField2',
    label: 'Dato extra 2',
    token: '{{extra2}}',
    widthClass: 'w-[150px]',
    placeholder: '—',
    draftPlaceholder: 'Dato extra 2',
  },
  {
    letter: 'M',
    field: 'customField3',
    label: 'Dato extra 3',
    token: '{{extra3}}',
    widthClass: 'w-[150px]',
    placeholder: '—',
    draftPlaceholder: 'Dato extra 3',
  },
];

function createEmptyDraft(defaultFolders: string[]) {
  return {
    fullName: '',
    email: '',
    company: '',
    phone: '',
    role: '',
    department: '',
    city: '',
    country: '',
    address: '',
    documentId: '',
    customField1: '',
    customField2: '',
    customField3: '',
    folderIds: defaultFolders,
    status: 'activo' as ClientStatus,
    notes: '',
  };
}

export function RegisterUsersPanel({
  users,
  folders,
  initialFolderFilter = 'all',
  highlightMissingCells = null,
  onClearMissingHighlight,
  onNotify,
}: RegisterUsersPanelProps) {
  const [search, setSearch] = useState('');
  const [folderFilter, setFolderFilter] = useState<string>(
    initialFolderFilter ?? 'all',
  );
  const [onlyMissingFilter, setOnlyMissingFilter] = useState<boolean>(
    Boolean(highlightMissingCells && Object.keys(highlightMissingCells).length > 0),
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editingCell, setEditingCell] = useState<{
    userId: string;
    field: EditableField;
  } | null>(null);
  const [editValue, setEditValue] = useState<string>('');

  const [excelMenuOpen, setExcelMenuOpen] = useState(false);
  const excelMenuRef = useRef<HTMLDivElement | null>(null);

  const [batchFolderIds, setBatchFolderIds] = useState<string[]>([]);
  const [batchMode, setBatchMode] = useState<'add' | 'replace'>('add');
  const [quickFolderName, setQuickFolderName] = useState('');
  const [showQuickFolderInput, setShowQuickFolderInput] = useState(false);

  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [importUseExcelColumn, setImportUseExcelColumn] = useState(true);
  const [importTargetFolderIds, setImportTargetFolderIds] = useState<string[]>(
    [],
  );
  const [importNewFolderName, setImportNewFolderName] = useState('');
  const [isImporting, setIsImporting] = useState(false);

  const defaultInitialFolders =
    initialFolderFilter &&
    initialFolderFilter !== 'all' &&
    initialFolderFilter !== 'unassigned'
      ? [initialFolderFilter]
      : [];

  const [draftRow, setDraftRow] = useState(() =>
    createEmptyDraft(defaultInitialFolders),
  );
  const [isSavingDraft, setIsSavingDraft] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (highlightMissingCells && Object.keys(highlightMissingCells).length > 0) {
      setOnlyMissingFilter(true);
    } else {
      setOnlyMissingFilter(false);
    }
  }, [highlightMissingCells]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        excelMenuRef.current &&
        !excelMenuRef.current.contains(e.target as Node)
      ) {
        setExcelMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const folderMap = useMemo(
    () => new Map(folders.map((f) => [f.id, f])),
    [folders],
  );

  // Compute remaining still-empty highlighted cells dynamically as user fills them
  const activeMissingMap = useMemo(() => {
    if (!highlightMissingCells) return null;
    const next: Record<string, Set<string>> = {};
    for (const user of users) {
      const flagged = highlightMissingCells[user.id];
      if (!flagged || flagged.length === 0) continue;
      const stillEmpty = flagged.filter(
        (key) => !String((user as unknown as Record<string, unknown>)[key] ?? '').trim(),
      );
      if (stillEmpty.length > 0) {
        next[user.id] = new Set(stillEmpty);
      }
    }
    return Object.keys(next).length > 0 ? next : null;
  }, [highlightMissingCells, users]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (onlyMissingFilter && activeMissingMap && !activeMissingMap[u.id]) {
        return false;
      }
      if (folderFilter === 'unassigned' && u.folderIds.length > 0) return false;
      if (
        folderFilter !== 'all' &&
        folderFilter !== 'unassigned' &&
        !u.folderIds.includes(folderFilter)
      ) {
        return false;
      }
      if (!q) return true;
      const folderNames = u.folderIds
        .map((id) => folderMap.get(id)?.name.toLowerCase() ?? '')
        .join(' ');
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.company.toLowerCase().includes(q) ||
        u.phone.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q) ||
        u.department.toLowerCase().includes(q) ||
        u.city.toLowerCase().includes(q) ||
        u.country.toLowerCase().includes(q) ||
        u.address.toLowerCase().includes(q) ||
        u.documentId.toLowerCase().includes(q) ||
        u.customField1.toLowerCase().includes(q) ||
        u.customField2.toLowerCase().includes(q) ||
        u.customField3.toLowerCase().includes(q) ||
        u.notes.toLowerCase().includes(q) ||
        folderNames.includes(q)
      );
    });
  }, [users, search, folderFilter, folderMap, onlyMissingFilter, activeMissingMap]);

  const validEmailCount = useMemo(
    () => filteredUsers.filter((u) => EMAIL_REGEX.test(u.email.trim())).length,
    [filteredUsers],
  );
  const invalidEmailCount = filteredUsers.length - validEmailCount;

  const allVisibleSelected =
    filteredUsers.length > 0 &&
    filteredUsers.every((u) => selectedIds.has(u.id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredUsers.map((u) => u.id)));
    }
  };

  const toggleRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const startEditing = (user: ClientUser, field: EditableField) => {
    setEditingCell({ userId: user.id, field });
    setEditValue(String(user[field] ?? ''));
  };

  const commitEdit = async (
    user: ClientUser,
    field: EditableField,
    nextVal: string,
  ) => {
    setEditingCell(null);
    if (nextVal === user[field]) return;

    try {
      await api.updateUser(user.id, {
        [field]: nextVal,
      } as Partial<ClientUser>);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudo actualizar la celda.',
        'error',
      );
    }
  };

  const commitUserFolders = async (user: ClientUser, nextFolderIds: string[]) => {
    try {
      await api.updateUser(user.id, { folderIds: nextFolderIds });
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'No se pudieron actualizar las carpetas.',
        'error',
      );
    }
  };

  const handleAddBlankRow = async () => {
    try {
      const defaultFolders =
        folderFilter !== 'all' && folderFilter !== 'unassigned'
          ? [folderFilter]
          : [];
      const created = await api.createUser(createEmptyDraft(defaultFolders));
      setEditingCell({ userId: created.id, field: 'fullName' });
      setEditValue('');
      onNotify('Nueva fila creada. Edita las celdas directamente.', 'info');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Error al crear fila.',
        'error',
      );
    }
  };

  const handleSaveDraftRow = async () => {
    if (!draftRow.fullName.trim() && !draftRow.email.trim()) return;
    setIsSavingDraft(true);
    try {
      const resolvedFolders =
        draftRow.folderIds.length > 0
          ? draftRow.folderIds
          : folderFilter !== 'all' && folderFilter !== 'unassigned'
            ? [folderFilter]
            : [];
      await api.createUser({
        ...draftRow,
        folderIds: resolvedFolders,
      });
      setDraftRow(
        createEmptyDraft(
          folderFilter !== 'all' && folderFilter !== 'unassigned'
            ? [folderFilter]
            : [],
        ),
      );
      onNotify(
        resolvedFolders.length > 1
          ? `Personal registrado en ${resolvedFolders.length} carpetas.`
          : 'Personal registrado correctamente.',
        'success',
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudo guardar el registro.',
        'error',
      );
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const rows = await parseUsersFromExcel(file);
      if (rows.length === 0) {
        onNotify(
          'El archivo Excel no contiene filas válidas con Nombre o Correo.',
          'error',
        );
        return;
      }
      setPendingImport({ fileName: file.name, rows });
      const activeIsSpecific =
        folderFilter !== 'all' && folderFilter !== 'unassigned';
      setImportUseExcelColumn(!activeIsSpecific);
      setImportTargetFolderIds(activeIsSpecific ? [folderFilter] : []);
      setImportNewFolderName('');
    } catch {
      onNotify(
        'No se pudo leer el archivo. Asegúrate de usar formato .xlsx, .xls o .csv.',
        'error',
      );
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingImport) return;
    setIsImporting(true);
    try {
      let targetFolders: string[] | null = importUseExcelColumn
        ? null
        : [...importTargetFolderIds];

      if (importNewFolderName.trim()) {
        const newFolder = await api.createFolder({
          name: importNewFolderName.trim(),
          description: `Base importada desde ${pendingImport.fileName}`,
          accentColor: '#14B8A6',
        });
        targetFolders = [...(targetFolders ?? []), newFolder.id];
      }

      const res = await api.bulkImportUsers(pendingImport.rows, targetFolders);
      onNotify(
        `${res.importedCount} registros importados desde ${pendingImport.fileName}.`,
        'success',
      );
      setPendingImport(null);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Error al importar registros.',
        'error',
      );
    } finally {
      setIsImporting(false);
    }
  };

  const handleAssignFolderToSelected = async () => {
    if (selectedIds.size === 0) return;
    try {
      const finalFolderIds = [...batchFolderIds];

      if (showQuickFolderInput && quickFolderName.trim()) {
        const createdFolder = await api.createFolder({
          name: quickFolderName.trim(),
          description: 'Carpeta creada desde el panel de registro.',
          accentColor: '#14B8A6',
        });
        finalFolderIds.push(createdFolder.id);
        setQuickFolderName('');
        setShowQuickFolderInput(false);
      }

      const res = await api.assignUsersToFolder(
        Array.from(selectedIds),
        finalFolderIds,
        batchMode,
      );
      onNotify(
        finalFolderIds.length === 0
          ? `${res.updated} usuarios quitados de carpetas.`
          : `${res.updated} usuarios guardados en ${finalFolderIds.length} ${
              finalFolderIds.length === 1 ? 'carpeta' : 'carpetas'
            }.`,
        'success',
      );
      setSelectedIds(new Set());
      setBatchFolderIds([]);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Error al asignar carpetas.',
        'error',
      );
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.size === 0) return;
    try {
      const res = await api.bulkDeleteUsers(Array.from(selectedIds));
      setSelectedIds(new Set());
      onNotify(`${res.deletedCount} registros eliminados.`, 'info');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Error al eliminar registros.',
        'error',
      );
    }
  };

  const handleExportCurrent = () => {
    const rowsToExport =
      selectedIds.size > 0
        ? users.filter((u) => selectedIds.has(u.id))
        : filteredUsers;
    if (rowsToExport.length === 0) {
      onNotify('No hay registros visibles para exportar.', 'error');
      return;
    }
    const baseName =
      folderFilter !== 'all' && folderFilter !== 'unassigned'
        ? `base_${(folderMap.get(folderFilter)?.name ?? 'carpeta')
            .toLowerCase()
            .replace(/\s+/g, '_')}.xlsx`
        : 'base_clientes_completa.xlsx';
    exportUsersToExcel(rowsToExport, folders, baseName);
    onNotify(
      `Archivo Excel exportado con ${rowsToExport.length} cuentas.`,
      'success',
    );
  };

  const handleDeleteSingle = async (id: string) => {
    try {
      await api.deleteUser(id);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Error al eliminar fila.',
        'error',
      );
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-white">
      {/* Top Contextual Bar */}
      <header className="flex flex-wrap items-center justify-between gap-4 px-6 py-3.5 bg-white border-b border-[#CBD5E1] shrink-0">
        <div className="min-w-0 pl-10 lg:pl-0">
          <h1 className="text-[19px] font-bold tracking-tight text-[#0F172A]">
            Registrar usuarios
          </h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-[#64748B]">
            <span className="tabular-nums font-medium text-[#0F172A]">
              {filteredUsers.length} registros
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums text-[#16A34A] font-medium">
              {validEmailCount} correos válidos
            </span>
            {invalidEmailCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums text-[#DC2626] font-medium">
                  {invalidEmailCount} con error de formato
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>16 columnas (A–P) · desliza horizontalmente para ver todos los campos</span>
          </div>
        </div>

        {/* Compact Excel Dropdown + Nueva Fila */}
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileChange}
            className="hidden"
          />

          <div ref={excelMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setExcelMenuOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#0F172A] transition-colors whitespace-nowrap shrink-0"
            >
              <I8Excel className="h-4 w-4" />
              <span>Excel</span>
              <I8ChevronDown className="h-3.5 w-3.5" />
            </button>

            {excelMenuOpen && (
              <div className="absolute right-0 top-full mt-1.5 z-30 w-56 bg-white border border-[#94A3B8] rounded-lg shadow-xl p-1.5 space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setExcelMenuOpen(false);
                    downloadExcelTemplate();
                    onNotify(
                      'Plantilla plantilla_usuarios.xlsx descargada.',
                      'success',
                    );
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 text-[12px] font-medium text-[#0F172A] bg-white border border-transparent hover:border-[#CBD5E1] rounded-md"
                >
                  <I8Excel className="h-4 w-4 shrink-0" />
                  Descargar plantilla Excel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExcelMenuOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 text-[12px] font-medium text-[#0F172A] bg-white border border-transparent hover:border-[#CBD5E1] rounded-md"
                >
                  <I8Upload className="h-4 w-4 shrink-0" />
                  Importar archivo Excel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExcelMenuOpen(false);
                    handleExportCurrent();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 text-[12px] font-medium text-[#0F172A] bg-white border border-transparent hover:border-[#CBD5E1] rounded-md"
                >
                  <I8Download className="h-4 w-4 shrink-0" />
                  {selectedIds.size > 0
                    ? `Exportar seleccionados (${selectedIds.size})`
                    : 'Exportar base a Excel'}
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleAddBlankRow}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0F172A] border border-[#0F172A] rounded-lg hover:bg-[#1E293B] transition-colors whitespace-nowrap shrink-0"
          >
            <I8Plus className="h-4 w-4" />
            Nueva fila
          </button>
        </div>
      </header>

      {/* Active Missing-Fields Alert Banner (when redirected from SendPanel) */}
      {activeMissingMap && (
        <div className="px-6 py-3 bg-white border-b-2 border-[#DC2626] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 text-[13px] text-[#0F172A]">
            <I8AlertCircle className="h-4 w-4 shrink-0" />
            <span>
              <strong className="font-bold text-[#DC2626]">
                Faltan celdas por llenar ({Object.keys(activeMissingMap).length} registros):
              </strong>{' '}
              completa las celdas marcadas en rojo para poder realizar el envío.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlyMissingFilter((v) => !v)}
              className="px-3 py-1.5 text-[12px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#0F172A]"
            >
              {onlyMissingFilter ? 'Ver todos los registros' : 'Ver solo incompletos'}
            </button>
            {onClearMissingHighlight && (
              <button
                type="button"
                onClick={onClearMissingHighlight}
                className="p-1.5 rounded-lg bg-white border border-transparent hover:border-[#CBD5E1]"
                aria-label="Cerrar aviso de celdas faltantes"
              >
                <I8Close className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Excel Import Confirmation Strip */}
      {pendingImport && (
        <div className="px-6 py-3.5 bg-white border-b-2 border-[#0F172A] flex flex-wrap items-center justify-between gap-4 shrink-0">
          <div className="text-[13px] text-[#0F172A]">
            <span className="font-semibold">{pendingImport.fileName}</span>
            <span className="mx-2 text-[#94A3B8]">·</span>
            <span className="tabular-nums font-semibold text-[#16A34A]">
              {pendingImport.rows.length} filas listas
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-[12px] text-[#334155] cursor-pointer">
              <input
                type="checkbox"
                checked={importUseExcelColumn}
                onChange={(e) => setImportUseExcelColumn(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#0F172A]"
              />
              Usar columna Carpeta del Excel
            </label>

            {!importUseExcelColumn && (
              <MultiFolderSelect
                folders={folders}
                selectedIds={importTargetFolderIds}
                onChange={setImportTargetFolderIds}
                placeholder="Elegir 1 o varias carpetas..."
                align="right"
              />
            )}

            <input
              type="text"
              value={importNewFolderName}
              onChange={(e) => setImportNewFolderName(e.target.value)}
              placeholder="+ Crear carpeta adicional (opc.)"
              className="h-9 px-2.5 text-[12px] bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F172A]"
            />

            <button
              type="button"
              disabled={isImporting}
              onClick={handleConfirmImport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-white bg-[#0F172A] border border-[#0F172A] rounded-lg hover:bg-[#1E293B] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <I8Check className="h-4 w-4" />
              {isImporting ? 'Importando...' : 'Confirmar'}
            </button>
            <button
              type="button"
              onClick={() => setPendingImport(null)}
              className="p-1.5 rounded-lg bg-white border border-transparent hover:border-[#CBD5E1]"
              aria-label="Cancelar importación"
            >
              <I8Close className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Search, Folder Filter, & Batch Multi-Folder Assignment Toolbar */}
      <div className="px-6 py-2.5 bg-white border-b border-[#CBD5E1] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-sm">
            <I8Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar en cualquier celda, dato extra o carpeta..."
              className="w-full h-9 pl-9 pr-3 text-[13px] bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F172A]"
            />
          </div>

          <select
            value={folderFilter}
            onChange={(e) => {
              setFolderFilter(e.target.value);
              setSelectedIds(new Set());
            }}
            aria-label="Filtrar por carpeta"
            className="h-9 px-3 text-[13px] bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
          >
            <option value="all">Todas las carpetas ({users.length})</option>
            <option value="unassigned">
              Sin carpeta ({users.filter((u) => u.folderIds.length === 0).length})
            </option>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name} (
                {users.filter((u) => u.folderIds.includes(f.id)).length})
              </option>
            ))}
          </select>
        </div>

        {selectedIds.size > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] font-semibold text-[#0F172A] tabular-nums">
              {selectedIds.size} seleccionados
            </span>

            <select
              value={batchMode}
              onChange={(e) =>
                setBatchMode(e.target.value as 'add' | 'replace')
              }
              aria-label="Modo de asignación"
              className="h-9 px-2.5 text-[12px] bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A]"
            >
              <option value="add">Agregar a carpetas</option>
              <option value="replace">Reemplazar carpetas</option>
            </select>

            <MultiFolderSelect
              folders={folders}
              selectedIds={batchFolderIds}
              onChange={setBatchFolderIds}
              placeholder="Elegir 1 o varias..."
              align="right"
            />

            {!showQuickFolderInput ? (
              <button
                type="button"
                onClick={() => setShowQuickFolderInput(true)}
                title="Crear carpeta nueva al guardar"
                className="h-9 px-2.5 inline-flex items-center gap-1 text-[12px] text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#0F172A]"
              >
                <I8FolderAdd className="h-4 w-4" />
              </button>
            ) : (
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={quickFolderName}
                  onChange={(e) => setQuickFolderName(e.target.value)}
                  placeholder="Nueva carpeta"
                  className="h-9 w-36 px-2.5 text-[12px] bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F172A]"
                />
                <button
                  type="button"
                  onClick={() => {
                    setShowQuickFolderInput(false);
                    setQuickFolderName('');
                  }}
                  className="p-1 rounded bg-white border border-transparent hover:border-[#CBD5E1]"
                >
                  <I8Close className="h-4 w-4" />
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={
                batchMode === 'add' &&
                batchFolderIds.length === 0 &&
                !quickFolderName.trim()
              }
              onClick={handleAssignFolderToSelected}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-[12px] font-medium text-white bg-[#0F172A] border border-[#0F172A] rounded-lg hover:bg-[#1E293B] disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <I8FolderInput className="h-4 w-4" />
              Guardar
            </button>

            <button
              type="button"
              onClick={handleDeleteSelected}
              className="inline-flex items-center gap-1.5 h-9 px-2.5 text-[12px] font-medium text-[#DC2626] bg-white border border-[#FCA5A5] rounded-lg hover:border-[#DC2626] whitespace-nowrap shrink-0"
            >
              <I8Trash className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div className="text-[12px] text-[#64748B]">
            Haz clic en cualquier celda para editar · Enter guarda al instante
          </div>
        )}
      </div>

      {/* Excel-like High-Density Editable Spreadsheet (16 Columns A–P) */}
      <div className="flex-1 overflow-auto bg-white">
        <table className="w-full border-collapse text-left text-[13px] min-w-[2380px] bg-white">
          <thead className="sticky top-0 z-10 bg-white text-[#475569] border-b-2 border-[#CBD5E1]">
            <tr>
              <th className="w-10 px-3 py-2.5 border-r border-[#CBD5E1] text-center bg-white">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAll}
                  aria-label="Seleccionar todos"
                  className="h-4 w-4 rounded accent-[#0F172A]"
                />
              </th>
              <th className="w-11 px-2 py-2.5 border-r border-[#CBD5E1] text-center font-mono text-[11px] font-medium text-[#64748B] bg-white">
                #
              </th>
              {LEAD_COLUMNS.map((col) => (
                <th
                  key={col.field}
                  className={`${col.widthClass} px-3 py-2 border-r border-[#CBD5E1] font-semibold text-[#0F172A] bg-white`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate">
                      <span className="font-mono text-[11px] text-[#94A3B8] mr-1.5">
                        {col.letter}
                      </span>
                      {col.label}
                    </span>
                  </div>
                  <div className="font-mono text-[10px] font-normal text-[#94A3B8] mt-0.5">
                    {col.token}
                  </div>
                </th>
              ))}
              <th className="w-[190px] px-3 py-2 border-r border-[#CBD5E1] font-semibold text-[#0F172A] bg-white">
                <div>
                  <span className="font-mono text-[11px] text-[#94A3B8] mr-1.5">
                    N
                  </span>
                  Carpetas
                </div>
                <div className="font-mono text-[10px] font-normal text-[#94A3B8] mt-0.5">
                  1 o varias
                </div>
              </th>
              <th className="w-[105px] px-3 py-2 border-r border-[#CBD5E1] font-semibold text-[#0F172A] bg-white">
                <div>
                  <span className="font-mono text-[11px] text-[#94A3B8] mr-1.5">
                    O
                  </span>
                  Estado
                </div>
                <div className="font-mono text-[10px] font-normal text-[#94A3B8] mt-0.5">
                  Estatus
                </div>
              </th>
              <th className="w-[210px] px-3 py-2 border-r border-[#CBD5E1] font-semibold text-[#0F172A] bg-white">
                <div>
                  <span className="font-mono text-[11px] text-[#94A3B8] mr-1.5">
                    P
                  </span>
                  Notas
                </div>
                <div className="font-mono text-[10px] font-normal text-[#94A3B8] mt-0.5">
                  {'{{notas}}'}
                </div>
              </th>
              <th className="w-11 px-2 py-2.5 text-center font-medium text-[#64748B] bg-white">
                <span className="sr-only">Acciones</span>
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#E2E8F0] bg-white">
            {filteredUsers.map((user, index) => {
              const isSelected = selectedIds.has(user.id);
              const emailValid = EMAIL_REGEX.test(user.email.trim());
              const rowMissingSet = activeMissingMap?.[user.id];
              const isEditing = (field: EditableField) =>
                editingCell?.userId === user.id && editingCell?.field === field;

              const renderTextCell = (
                field: TextEditableField,
                placeholder: string,
                isEmail = false,
                isMono = false,
              ) => {
                const isMissingHighlight = Boolean(rowMissingSet?.has(field));

                if (isEditing(field)) {
                  return (
                    <input
                      autoFocus
                      type={isEmail ? 'email' : 'text'}
                      value={editValue}
                      onChange={(e) => setEditValue(e.target.value)}
                      onBlur={() => commitEdit(user, field, editValue)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          void commitEdit(user, field, editValue);
                        } else if (e.key === 'Escape') {
                          setEditingCell(null);
                        }
                      }}
                      className="w-full h-full px-3 py-2 text-[13px] bg-white text-[#0F172A] outline-2 -outline-offset-2 outline-[#0F172A]"
                    />
                  );
                }

                const value = user[field] ?? '';
                return (
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => startEditing(user, field)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        startEditing(user, field);
                      }
                    }}
                    className={`w-full min-h-[38px] px-3 py-2 flex items-center justify-between gap-2 cursor-text bg-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#0F172A] ${
                      isMissingHighlight
                        ? 'outline-2 -outline-offset-2 outline-[#DC2626]'
                        : ''
                    }`}
                  >
                    <span
                      className={`truncate ${
                        isMissingHighlight && !value
                          ? 'text-[#DC2626] font-medium text-[12px]'
                          : !value
                            ? 'text-[#94A3B8] italic'
                            : isEmail && !emailValid
                              ? 'text-[#DC2626] font-mono text-[12px]'
                              : isMono
                                ? 'font-mono text-[12px] text-[#334155]'
                                : 'text-[#0F172A]'
                      }`}
                    >
                      {value || (isMissingHighlight ? 'Falta llenar' : placeholder)}
                    </span>
                    {((isEmail && value && !emailValid) ||
                      (isMissingHighlight && !value)) && (
                      <span
                        title={
                          isMissingHighlight && !value
                            ? 'Campo requerido por la plantilla de correo'
                            : 'Formato de correo inválido'
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#DC2626] shrink-0"
                      >
                        <I8AlertCircle className="h-4 w-4" />
                      </span>
                    )}
                  </div>
                );
              };

              return (
                <tr
                  key={user.id}
                  className={`group bg-white ${
                    isSelected ? 'outline-1 -outline-offset-1 outline-[#0F172A]' : ''
                  }`}
                >
                  <td className="px-3 py-0 border-r border-[#E2E8F0] text-center bg-white">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleRow(user.id)}
                      aria-label={`Seleccionar ${user.fullName || user.email}`}
                      className="h-4 w-4 rounded accent-[#0F172A]"
                    />
                  </td>
                  <td className="px-2 py-0 border-r border-[#E2E8F0] text-center font-mono text-[11px] text-[#64748B] tabular-nums bg-white">
                    {index + 1}
                  </td>
                  {LEAD_COLUMNS.map((col) => (
                    <td
                      key={col.field}
                      className="p-0 border-r border-[#E2E8F0] bg-white"
                    >
                      {renderTextCell(
                        col.field,
                        col.placeholder,
                        col.isEmail,
                        col.isMono,
                      )}
                    </td>
                  ))}
                  <td className="p-0 border-r border-[#E2E8F0] bg-white">
                    <MultiFolderSelect
                      compact
                      folders={folders}
                      selectedIds={user.folderIds}
                      onChange={(nextIds) => void commitUserFolders(user, nextIds)}
                      placeholder="Sin carpeta"
                      ariaLabel={`Carpetas de ${user.fullName}`}
                    />
                  </td>
                  <td className="p-0 border-r border-[#E2E8F0] bg-white">
                    <select
                      value={user.status}
                      onChange={(e) =>
                        void commitEdit(user, 'status', e.target.value)
                      }
                      aria-label={`Estado de ${user.fullName}`}
                      className={`w-full min-h-[38px] px-2.5 py-1.5 text-[12px] font-medium bg-white focus:outline-2 focus:-outline-offset-2 focus:outline-[#0F172A] cursor-pointer ${
                        user.status === 'activo'
                          ? 'text-[#16A34A]'
                          : user.status === 'pendiente'
                            ? 'text-[#D97706]'
                            : 'text-[#64748B]'
                      }`}
                    >
                      <option value="activo">Activo</option>
                      <option value="pendiente">Pendiente</option>
                      <option value="inactivo">Inactivo</option>
                    </select>
                  </td>
                  <td className="p-0 border-r border-[#E2E8F0] bg-white">
                    {renderTextCell('notes', 'Agregar nota...')}
                  </td>
                  <td className="px-2 py-0 text-center bg-white">
                    <button
                      type="button"
                      onClick={() => handleDeleteSingle(user.id)}
                      className="p-1.5 text-[#64748B] hover:text-[#DC2626] opacity-75 group-hover:opacity-100 transition-colors rounded bg-white"
                      title="Eliminar registro"
                      aria-label={`Eliminar ${user.fullName}`}
                    >
                      <I8Trash className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              );
            })}

            {/* Direct Excel-style Quick Entry Row (All 16 columns) */}
            <tr className="bg-white border-t-2 border-[#CBD5E1] border-b border-[#E2E8F0]">
              <td className="px-3 py-2 border-r border-[#E2E8F0] text-center bg-white">
                <I8Plus className="h-4 w-4 mx-auto" />
              </td>
              <td className="px-2 py-2 border-r border-[#E2E8F0] text-center font-mono text-[11px] text-[#64748B] tabular-nums bg-white">
                +
              </td>
              {LEAD_COLUMNS.map((col) => (
                <td
                  key={col.field}
                  className="p-0 border-r border-[#E2E8F0] bg-white"
                >
                  <input
                    type={col.isEmail ? 'email' : 'text'}
                    value={draftRow[col.field]}
                    onChange={(e) =>
                      setDraftRow((r) => ({
                        ...r,
                        [col.field]: e.target.value,
                      }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleSaveDraftRow();
                    }}
                    placeholder={col.draftPlaceholder}
                    className={`w-full h-[38px] px-3 ${
                      col.isMono ? 'text-[12px] font-mono' : 'text-[13px]'
                    } bg-white text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-2 focus:-outline-offset-2 focus:outline-[#0F172A]`}
                  />
                </td>
              ))}
              <td className="p-0 border-r border-[#E2E8F0] bg-white">
                <MultiFolderSelect
                  compact
                  folders={folders}
                  selectedIds={draftRow.folderIds}
                  onChange={(nextIds) =>
                    setDraftRow((r) => ({ ...r, folderIds: nextIds }))
                  }
                  placeholder="Elegir 1 o varias..."
                  ariaLabel="Carpetas para el nuevo registro"
                />
              </td>
              <td className="p-0 border-r border-[#E2E8F0] bg-white">
                <select
                  value={draftRow.status}
                  onChange={(e) =>
                    setDraftRow((r) => ({
                      ...r,
                      status: e.target.value as ClientStatus,
                    }))
                  }
                  className="w-full h-[38px] px-2.5 text-[12px] bg-white text-[#0F172A] focus:outline-2 focus:-outline-offset-2 focus:outline-[#0F172A]"
                >
                  <option value="activo">Activo</option>
                  <option value="pendiente">Pendiente</option>
                  <option value="inactivo">Inactivo</option>
                </select>
              </td>
              <td className="p-0 border-r border-[#E2E8F0] bg-white">
                <input
                  type="text"
                  value={draftRow.notes}
                  onChange={(e) =>
                    setDraftRow((r) => ({ ...r, notes: e.target.value }))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleSaveDraftRow();
                  }}
                  placeholder="Notas rápidas..."
                  className="w-full h-[38px] px-3 text-[13px] bg-white text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-2 focus:-outline-offset-2 focus:outline-[#0F172A]"
                />
              </td>
              <td className="px-2 py-0 text-center bg-white">
                <button
                  type="button"
                  disabled={
                    isSavingDraft ||
                    (!draftRow.fullName.trim() && !draftRow.email.trim())
                  }
                  onClick={handleSaveDraftRow}
                  title="Guardar fila"
                  className="p-1.5 rounded bg-white border border-transparent hover:border-[#0F172A] disabled:opacity-30"
                >
                  <I8Check className="h-4 w-4" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>

        {filteredUsers.length === 0 && (
          <div className="py-12 px-6 text-center text-[#64748B] bg-white">
            <p className="text-[14px] font-medium text-[#0F172A]">
              No hay cuentas que coincidan con el filtro actual.
            </p>
            <p className="mt-1 text-[13px]">
              Escribe directamente en la fila inferior o importa un archivo Excel para poblar esta base.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
