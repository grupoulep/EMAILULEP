import { useEffect, useMemo, useRef, useState } from 'react';
import {
  I8ChevronDown,
  I8ChevronRight,
  I8Close,
  I8Download,
  I8Edit,
  I8Folder,
  I8FolderAdd,
  I8FolderOpen,
  I8More,
  I8PanelClose,
  I8PanelOpen,
  I8SendPlane,
  I8Trash,
  I8Users,
  I8UsersSheet,
} from './Icons8';
import type { ClientUser, Folder } from '../types';
import { api } from '../utils/api';
import { exportUsersToExcel } from '../utils/excel';
import { formatUserFriendlyFirestoreError } from '../utils/firebase';
import { MultiFolderSelect } from './MultiFolderSelect';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const ACCENT_SWATCHES = [
  { label: 'Turquesa', hex: '#2DD4BF' },
  { label: 'Esmeralda', hex: '#34D399' },
  { label: 'Ámbar', hex: '#FBBF24' },
  { label: 'Acero', hex: '#94A3B8' },
  { label: 'Coral', hex: '#FB7185' },
];

interface FoldersPanelProps {
  folders: Folder[];
  users: ClientUser[];
  onOpenFolderInSheet: (folderId: string) => void;
  onSendToFolder: (folderId: string) => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export function FoldersPanel({
  folders,
  users,
  onOpenFolderInSheet,
  onSendToFolder,
  onNotify,
}: FoldersPanelProps) {
  const [selectedKey, setSelectedKey] = useState<string>(
    folders[0]?.id ?? 'unassigned',
  );
  const [treeOpen, setTreeOpen] = useState(true);
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(
    () => new Set(folders.map((f) => f.id)),
  );
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const actionsMenuRef = useRef<HTMLDivElement | null>(null);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newParentId, setNewParentId] = useState<string>('');
  const [newColor, setNewColor] = useState(ACCENT_SWATCHES[0].hex);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [isEditingFolder, setIsEditingFolder] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editParentId, setEditParentId] = useState('');
  const [editColor, setEditColor] = useState(ACCENT_SWATCHES[0].hex);
  const folderEditTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const folderEditRef = useRef<{
    isEditingFolder: boolean;
    selectedFolder: Folder | null;
    editName: string;
    editDescription: string;
    editParentId: string;
    editColor: string;
  }>({
    isEditingFolder: false,
    selectedFolder: null,
    editName: '',
    editDescription: '',
    editParentId: '',
    editColor: ACCENT_SWATCHES[0].hex,
  });

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        actionsMenuRef.current &&
        !actionsMenuRef.current.contains(e.target as Node)
      ) {
        setActionsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const selectedFolder = useMemo(
    () => folders.find((f) => f.id === selectedKey) ?? null,
    [folders, selectedKey],
  );

  const rootFolders = useMemo(
    () =>
      folders.filter(
        (f) => !f.parentId || !folders.some((p) => p.id === f.parentId),
      ),
    [folders],
  );

  const childrenByParent = useMemo(() => {
    const map = new Map<string, Folder[]>();
    for (const f of folders) {
      if (f.parentId) {
        const list = map.get(f.parentId) ?? [];
        list.push(f);
        map.set(f.parentId, list);
      }
    }
    return map;
  }, [folders]);

  const getDescendantIds = (folderId: string): string[] => {
    const result: string[] = [folderId];
    const queue = [folderId];
    while (queue.length > 0) {
      const current = queue.shift()!;
      const children = childrenByParent.get(current) ?? [];
      for (const child of children) {
        if (!result.includes(child.id)) {
          result.push(child.id);
          queue.push(child.id);
        }
      }
    }
    return result;
  };

  const countUniqueUsersInSubtree = (folderId: string): number => {
    const scope = new Set(getDescendantIds(folderId));
    return users.filter((u) => u.folderIds.some((id) => scope.has(id))).length;
  };

  const visibleUsers = useMemo(() => {
    if (selectedKey === 'unassigned') {
      return users.filter((u) => u.folderIds.length === 0);
    }
    if (!selectedFolder) return [];
    const scopeIds = new Set(getDescendantIds(selectedFolder.id));
    return users.filter((u) => u.folderIds.some((id) => scopeIds.has(id)));
  }, [users, selectedKey, selectedFolder, childrenByParent]);

  const folderNameMap = useMemo(
    () => new Map(folders.map((f) => [f.id, f.name])),
    [folders],
  );

  const validCount = visibleUsers.filter((u) =>
    EMAIL_REGEX.test(u.email.trim()),
  ).length;
  const invalidCount = visibleUsers.length - validCount;
  const unassignedCount = users.filter((u) => u.folderIds.length === 0).length;

  const toggleNodeExpand = (folderId: string) => {
    setExpandedNodes((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      onNotify('Escribe un nombre para la carpeta.', 'error');
      return;
    }
    setIsSubmitting(true);
    try {
      const created = await api.createFolder({
        name: newName.trim(),
        description: newDescription.trim(),
        parentId: newParentId || null,
        accentColor: newColor,
      });
      setSelectedKey(created.id);
      if (created.parentId) {
        setExpandedNodes((prev) => new Set(prev).add(created.parentId!));
      }
      setNewName('');
      setNewDescription('');
      setNewParentId('');
      setShowCreateForm(false);
      onNotify(`Carpeta "${created.name}" creada.`, 'success');
    } catch (err) {
      onNotify(
        formatUserFriendlyFirestoreError(err, 'No se pudo crear la carpeta.'),
        'error',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  folderEditRef.current = {
    isEditingFolder,
    selectedFolder,
    editName,
    editDescription,
    editParentId,
    editColor,
  };

  const beginEditFolder = () => {
    if (!selectedFolder) return;
    setEditName(selectedFolder.name);
    setEditDescription(selectedFolder.description);
    setEditParentId(selectedFolder.parentId ?? '');
    setEditColor(selectedFolder.accentColor);
    setIsEditingFolder(true);
    setActionsMenuOpen(false);
  };

  // Automatic debounced save while editing an existing folder
  useEffect(() => {
    if (!isEditingFolder || !selectedFolder) return;
    const trimmedName = editName.trim();
    if (!trimmedName) return;

    const trimmedDesc = editDescription.trim();
    const normalizedParent = editParentId || null;
    const changed =
      trimmedName !== selectedFolder.name ||
      trimmedDesc !== selectedFolder.description ||
      normalizedParent !== selectedFolder.parentId ||
      editColor !== selectedFolder.accentColor;

    if (!changed) return;

    if (folderEditTimerRef.current) {
      clearTimeout(folderEditTimerRef.current);
    }
    folderEditTimerRef.current = setTimeout(() => {
      folderEditTimerRef.current = null;
      void api
        .updateFolder(selectedFolder.id, {
          name: trimmedName,
          description: trimmedDesc,
          parentId: normalizedParent,
          accentColor: editColor,
        })
        .catch((err) => {
          onNotify(
            formatUserFriendlyFirestoreError(
              err,
              'No se pudo guardar la carpeta en la nube.',
            ),
            'error',
          );
        });
    }, 800);

    return () => {
      if (folderEditTimerRef.current) {
        clearTimeout(folderEditTimerRef.current);
        folderEditTimerRef.current = null;
      }
    };
  }, [
    isEditingFolder,
    selectedFolder,
    editName,
    editDescription,
    editParentId,
    editColor,
    onNotify,
  ]);

  // Flush any pending folder edit if user leaves the section before 800ms
  useEffect(() => {
    return () => {
      if (folderEditTimerRef.current) {
        clearTimeout(folderEditTimerRef.current);
        folderEditTimerRef.current = null;
      }
      const state = folderEditRef.current;
      if (!state.isEditingFolder || !state.selectedFolder) return;
      const trimmedName = state.editName.trim();
      if (!trimmedName) return;
      const trimmedDesc = state.editDescription.trim();
      const normalizedParent = state.editParentId || null;
      const changed =
        trimmedName !== state.selectedFolder.name ||
        trimmedDesc !== state.selectedFolder.description ||
        normalizedParent !== state.selectedFolder.parentId ||
        state.editColor !== state.selectedFolder.accentColor;
      if (!changed) return;

      void api
        .updateFolder(state.selectedFolder.id, {
          name: trimmedName,
          description: trimmedDesc,
          parentId: normalizedParent,
          accentColor: state.editColor,
        })
        .catch((err) => {
          onNotify(
            formatUserFriendlyFirestoreError(
              err,
              'No se pudo guardar la carpeta en la nube.',
            ),
            'error',
          );
        });
    };
  }, [onNotify]);

  const handleSaveFolderEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFolder || !editName.trim()) return;
    if (folderEditTimerRef.current) {
      clearTimeout(folderEditTimerRef.current);
      folderEditTimerRef.current = null;
    }
    try {
      await api.updateFolder(selectedFolder.id, {
        name: editName.trim(),
        description: editDescription.trim(),
        parentId: editParentId || null,
        accentColor: editColor,
      });
      setIsEditingFolder(false);
      onNotify('Carpeta actualizada en la nube.', 'success');
    } catch (err) {
      onNotify(
        formatUserFriendlyFirestoreError(
          err,
          'No se pudo actualizar la carpeta.',
        ),
        'error',
      );
    }
  };

  const handleDeleteFolder = async () => {
    if (!selectedFolder) return;
    try {
      await api.deleteFolder(selectedFolder.id);
      setSelectedKey('unassigned');
      setIsEditingFolder(false);
      setActionsMenuOpen(false);
      onNotify(`Carpeta "${selectedFolder.name}" eliminada.`, 'info');
    } catch (err) {
      onNotify(
        formatUserFriendlyFirestoreError(err, 'Error al eliminar carpeta.'),
        'error',
      );
    }
  };

  const handleUpdateUserFolders = async (
    userId: string,
    nextFolderIds: string[],
  ) => {
    try {
      await api.updateUser(userId, { folderIds: nextFolderIds });
    } catch (err) {
      onNotify(
        formatUserFriendlyFirestoreError(err, 'Error al actualizar carpetas.'),
        'error',
      );
    }
  };

  const renderFolderNode = (folder: Folder, depth = 0) => {
    const isSelected = selectedKey === folder.id;
    const subFolders = childrenByParent.get(folder.id) ?? [];
    const isExpanded = expandedNodes.has(folder.id);
    const totalInSubtree = countUniqueUsersInSubtree(folder.id);

    return (
      <div key={folder.id}>
        <div
          style={{ paddingLeft: `${8 + depth * 16}px` }}
          className={`flex items-center rounded-lg border transition-colors bg-white ${
            isSelected
              ? 'border-[#0F172A] text-[#0F172A] font-semibold'
              : 'border-transparent text-[#475569] hover:border-[#CBD5E1] hover:text-[#0F172A]'
          }`}
        >
          {subFolders.length > 0 ? (
            <button
              type="button"
              onClick={() => toggleNodeExpand(folder.id)}
              aria-label={isExpanded ? 'Contraer subcarpetas' : 'Desplegar subcarpetas'}
              className="p-1 text-[#64748B] hover:text-[#0F172A] shrink-0 bg-white"
            >
              {isExpanded ? (
                <I8ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <I8ChevronRight className="h-3.5 w-3.5" />
              )}
            </button>
          ) : (
            <span className="w-5 shrink-0" />
          )}

          <button
            type="button"
            onClick={() => {
              setSelectedKey(folder.id);
              setIsEditingFolder(false);
            }}
            className="flex-1 min-w-0 pr-3 py-2 flex items-center justify-between gap-2 text-left bg-white"
          >
            <span className="flex items-center gap-2 min-w-0">
              {isSelected ? (
                <I8FolderOpen className="h-4 w-4 shrink-0" />
              ) : (
                <I8Folder className="h-4 w-4 shrink-0" />
              )}
              <span className="truncate text-[13px]">{folder.name}</span>
            </span>
            <span className="font-mono text-[12px] tabular-nums text-[#64748B] shrink-0">
              {totalInSubtree}
            </span>
          </button>
        </div>

        {subFolders.length > 0 && isExpanded && (
          <div className="mt-0.5 space-y-0.5">
            {subFolders.map((sub) => renderFolderNode(sub, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-white">
      {/* Compact Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-6 py-3.5 bg-white border-b border-[#CBD5E1] shrink-0">
        <div className="flex flex-wrap items-center gap-3 min-w-0 pl-10 lg:pl-0">
          <button
            type="button"
            onClick={() => setTreeOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-[13px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] hover:border-[#0F172A] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {treeOpen ? (
              <I8PanelClose className="h-4 w-4" />
            ) : (
              <I8PanelOpen className="h-4 w-4" />
            )}
            <span>Carpetas ({folders.length})</span>
          </button>

          {!treeOpen && (
            <select
              aria-label="Cambiar carpeta activa"
              value={selectedKey}
              onChange={(e) => {
                setSelectedKey(e.target.value);
                setIsEditingFolder(false);
              }}
              className="h-9 px-2.5 text-[13px] font-medium bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
            >
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({countUniqueUsersInSubtree(f.id)})
                </option>
              ))}
              <option value="unassigned">
                Sin carpeta asignada ({unassignedCount})
              </option>
            </select>
          )}
        </div>

        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-[13px] font-medium text-white bg-[#0F172A] border border-[#0F172A] rounded-lg hover:bg-[#1E293B] transition-colors whitespace-nowrap shrink-0"
        >
          <I8FolderAdd className="h-4 w-4" />
          Nueva carpeta
        </button>
      </header>

      {/* Create Folder Collapsible Form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateFolder}
          className="px-6 py-4 bg-white border-b border-[#CBD5E1] shrink-0"
        >
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[14px] font-semibold text-[#0F172A]">
              Crear carpeta virtual de base de datos
            </h2>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="p-1 rounded bg-white border border-transparent hover:border-[#CBD5E1]"
              aria-label="Cerrar formulario"
            >
              <I8Close className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-3">
              <label className="block text-[12px] font-medium text-[#475569] mb-1">
                Nombre de la carpeta
              </label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ej. Clientes VIP Zona Norte"
                className="w-full h-9 px-3 text-[13px] bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F172A]"
              />
            </div>

            <div className="md:col-span-4">
              <label className="block text-[12px] font-medium text-[#475569] mb-1">
                Descripción
              </label>
              <input
                type="text"
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Propósito o segmento de esta base"
                className="w-full h-9 px-3 text-[13px] bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F172A]"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-[12px] font-medium text-[#475569] mb-1">
                Carpeta padre (opcional)
              </label>
              <select
                value={newParentId}
                onChange={(e) => setNewParentId(e.target.value)}
                className="w-full h-9 px-2.5 text-[13px] bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
              >
                <option value="">Nivel raíz</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2 flex items-end justify-between gap-2">
              <div className="flex items-center gap-1.5 h-9">
                {ACCENT_SWATCHES.map((swatch) => (
                  <button
                    key={swatch.hex}
                    type="button"
                    onClick={() => setNewColor(swatch.hex)}
                    title={swatch.label}
                    className={`h-5 w-5 rounded-full transition-transform ${
                      newColor === swatch.hex
                        ? 'ring-2 ring-offset-2 ring-offset-white ring-[#0F172A] scale-110'
                        : 'opacity-75 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                  />
                ))}
              </div>
              <button
                type="submit"
                disabled={isSubmitting}
                className="h-9 px-4 text-[13px] font-medium text-white bg-[#0F172A] rounded-lg hover:bg-[#1E293B] whitespace-nowrap shrink-0"
              >
                Guardar
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Split Workspace with Collapsible Tree */}
      <div className="flex-1 flex min-h-0 overflow-hidden bg-white">
        {treeOpen && (
          <aside className="w-[270px] shrink-0 border-r border-[#CBD5E1] bg-white overflow-y-auto p-3.5">
            <div className="flex items-center justify-between px-2 mb-2">
              <span className="text-[12px] font-semibold text-[#64748B]">
                Estructura de bases
              </span>
              <button
                type="button"
                onClick={() => setTreeOpen(false)}
                className="p-1 text-[#64748B] hover:text-[#0F172A] rounded bg-white"
                aria-label="Ocultar árbol de carpetas"
              >
                <I8Close className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1">
              {rootFolders.map((folder) => renderFolderNode(folder, 0))}
            </div>

            <div className="mt-4 pt-3 border-t border-[#CBD5E1]">
              <button
                type="button"
                onClick={() => {
                  setSelectedKey('unassigned');
                  setIsEditingFolder(false);
                }}
                className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left rounded-lg border transition-colors bg-white ${
                  selectedKey === 'unassigned'
                    ? 'border-[#0F172A] text-[#0F172A] font-semibold'
                    : 'border-transparent text-[#475569] hover:border-[#CBD5E1] hover:text-[#0F172A]'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <I8Users className="h-4 w-4 shrink-0" />
                  <span className="truncate text-[13px]">Sin carpeta</span>
                </span>
                <span className="font-mono text-[12px] tabular-nums text-[#64748B] shrink-0">
                  {unassignedCount}
                </span>
              </button>
            </div>
          </aside>
        )}

        {/* Right Detail & Members Grid */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-white overflow-hidden">
          <div className="px-6 py-4 bg-white border-b border-[#CBD5E1] shrink-0">
            {selectedFolder && isEditingFolder ? (
              <form onSubmit={handleSaveFolderEdit} className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[12px] font-medium text-[#475569] mb-1">
                      Nombre
                    </label>
                    <input
                      type="text"
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full h-9 px-3 text-[13px] bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#475569] mb-1">
                      Carpeta padre
                    </label>
                    <select
                      value={editParentId}
                      onChange={(e) => setEditParentId(e.target.value)}
                      className="w-full h-9 px-2.5 text-[13px] bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
                    >
                      <option value="">Nivel raíz</option>
                      {folders
                        .filter((f) => f.id !== selectedFolder.id)
                        .map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#475569] mb-1">
                      Color identificador
                    </label>
                    <div className="flex items-center gap-2 h-9">
                      {ACCENT_SWATCHES.map((s) => (
                        <button
                          key={s.hex}
                          type="button"
                          onClick={() => setEditColor(s.hex)}
                          className={`h-5 w-5 rounded-full ${
                            editColor === s.hex
                              ? 'ring-2 ring-offset-2 ring-offset-white ring-[#0F172A]'
                              : 'opacity-75'
                          }`}
                          style={{ backgroundColor: s.hex }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#475569] mb-1">
                    Descripción
                  </label>
                  <input
                    type="text"
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    className="w-full h-9 px-3 text-[13px] bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="px-4 py-1.5 text-[13px] font-medium text-white bg-[#0F172A] rounded-lg hover:bg-[#1E293B]"
                  >
                    Guardar cambios
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditingFolder(false)}
                    className="px-3.5 py-1.5 text-[13px] font-medium text-[#475569] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#0F172A]"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-[12px] text-[#64748B]">
                    {selectedFolder ? (
                      <>
                        <span className="font-mono text-[#475569]">
                          {selectedFolder.id}
                        </span>
                        {selectedFolder.parentId && (
                          <>
                            <span aria-hidden="true">/</span>
                            <span>
                              Subcarpeta de{' '}
                              {folderNameMap.get(selectedFolder.parentId) ??
                                'Raíz'}
                            </span>
                          </>
                        )}
                      </>
                    ) : (
                      <span>Registros pendientes de clasificación</span>
                    )}
                  </div>

                  <h2 className="mt-0.5 text-[18px] font-bold text-[#0F172A]">
                    {selectedFolder ? selectedFolder.name : 'Sin carpeta asignada'}
                  </h2>

                  {selectedFolder?.description && (
                    <p className="mt-1 text-[13px] text-[#475569] max-w-2xl">
                      {selectedFolder.description}
                    </p>
                  )}

                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-[#64748B]">
                    <span className="tabular-nums font-medium text-[#0F172A]">
                      {visibleUsers.length} cuentas
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums text-[#16A34A] font-medium">
                      {validCount} listas para envío
                    </span>
                    {invalidCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums text-[#DC2626] font-medium">
                          {invalidCount} correos por corregir
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {selectedFolder && (
                  <div className="flex items-center gap-2">
                    <div ref={actionsMenuRef} className="relative">
                      <button
                        type="button"
                        onClick={() => setActionsMenuOpen((v) => !v)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:border-[#0F172A] whitespace-nowrap shrink-0"
                      >
                        <I8More className="h-4 w-4" />
                        <span>Opciones</span>
                        <I8ChevronDown className="h-3.5 w-3.5" />
                      </button>

                      {actionsMenuOpen && (
                        <div className="absolute right-0 top-full mt-1.5 z-30 w-52 bg-white border border-[#94A3B8] rounded-lg shadow-xl p-1.5 space-y-0.5">
                          <button
                            type="button"
                            onClick={beginEditFolder}
                            className="w-full flex items-center gap-2 px-2.5 py-2 text-[12px] font-medium text-[#0F172A] bg-white border border-transparent hover:border-[#CBD5E1] rounded-md"
                          >
                            <I8Edit className="h-4 w-4 shrink-0" />
                            Editar carpeta
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setActionsMenuOpen(false);
                              onOpenFolderInSheet(selectedFolder.id);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-2 text-[12px] font-medium text-[#0F172A] bg-white border border-transparent hover:border-[#CBD5E1] rounded-md"
                          >
                            <I8UsersSheet className="h-4 w-4 shrink-0" />
                            Abrir en hoja Excel
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setActionsMenuOpen(false);
                              if (visibleUsers.length === 0) {
                                onNotify(
                                  'Esta carpeta no tiene usuarios para exportar.',
                                  'error',
                                );
                                return;
                              }
                              exportUsersToExcel(
                                visibleUsers,
                                folders,
                                `carpeta_${selectedFolder.name
                                  .toLowerCase()
                                  .replace(/\s+/g, '_')}.xlsx`,
                              );
                              onNotify(
                                `Carpeta "${selectedFolder.name}" exportada.`,
                                'success',
                              );
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-2 text-[12px] font-medium text-[#0F172A] bg-white border border-transparent hover:border-[#CBD5E1] rounded-md"
                          >
                            <I8Download className="h-4 w-4 shrink-0" />
                            Exportar a Excel
                          </button>
                          <div className="my-1 border-t border-[#E2E8F0]" />
                          <button
                            type="button"
                            onClick={handleDeleteFolder}
                            className="w-full flex items-center gap-2 px-2.5 py-2 text-[12px] font-medium text-[#DC2626] bg-white border border-transparent hover:border-[#FCA5A5] rounded-md"
                          >
                            <I8Trash className="h-4 w-4 shrink-0" />
                            Eliminar carpeta
                          </button>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={visibleUsers.length === 0}
                      onClick={() => onSendToFolder(selectedFolder.id)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0F172A] border border-[#0F172A] rounded-lg hover:bg-[#1E293B] disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      <I8SendPlane className="h-4 w-4" />
                      Enviar a esta carpeta
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Contacts Table inside Selected Folder */}
          <div className="flex-1 overflow-auto p-6 bg-white">
            {visibleUsers.length === 0 ? (
              <div className="bg-white border border-[#CBD5E1] rounded-xl p-10 text-center">
                <p className="text-[15px] font-semibold text-[#0F172A]">
                  Esta carpeta aún no contiene contactos
                </p>
                <p className="mt-1 text-[13px] text-[#64748B]">
                  Asigna cuentas a una o varias carpetas desde Registrar usuarios o importa un archivo Excel.
                </p>
                {selectedFolder && (
                  <button
                    type="button"
                    onClick={() => onOpenFolderInSheet(selectedFolder.id)}
                    className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-[13px] font-medium text-white bg-[#0F172A] rounded-lg hover:bg-[#1E293B]"
                  >
                    <I8UsersSheet className="h-4 w-4" />
                    Ir a Registrar usuarios
                  </button>
                )}
              </div>
            ) : (
              <div className="bg-white border border-[#CBD5E1] rounded-xl overflow-hidden">
                <table className="w-full text-left text-[13px] border-collapse bg-white">
                  <thead className="bg-white border-b-2 border-[#CBD5E1] text-[#0F172A]">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold border-r border-[#E2E8F0]">
                        Nombre
                      </th>
                      <th className="px-4 py-2.5 font-semibold border-r border-[#E2E8F0]">
                        Correo
                      </th>
                      <th className="px-4 py-2.5 font-semibold border-r border-[#E2E8F0]">
                        Empresa
                      </th>
                      <th className="px-4 py-2.5 font-semibold border-r border-[#E2E8F0]">
                        Estado
                      </th>
                      <th className="px-4 py-2.5 font-semibold w-[220px]">
                        Carpetas asignadas
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] bg-white">
                    {visibleUsers.map((user) => {
                      const valid = EMAIL_REGEX.test(user.email.trim());
                      return (
                        <tr key={user.id} className="bg-white">
                          <td className="px-4 py-2.5 font-medium text-[#0F172A] border-r border-[#E2E8F0]">
                            {user.fullName || 'Sin nombre'}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[12px] border-r border-[#E2E8F0]">
                            <span
                              className={
                                valid ? 'text-[#334155]' : 'text-[#DC2626]'
                              }
                            >
                              {user.email || 'Sin correo'}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-[#475569] border-r border-[#E2E8F0]">
                            {user.company || '—'}
                          </td>
                          <td className="px-4 py-2.5 border-r border-[#E2E8F0]">
                            <span
                              className={`text-[12px] font-medium ${
                                user.status === 'activo'
                                  ? 'text-[#16A34A]'
                                  : user.status === 'pendiente'
                                    ? 'text-[#D97706]'
                                    : 'text-[#64748B]'
                              }`}
                            >
                              {user.status === 'activo'
                                ? 'Activo'
                                : user.status === 'pendiente'
                                  ? 'Pendiente'
                                  : 'Inactivo'}
                            </span>
                          </td>
                          <td className="px-2 py-0.5 bg-white">
                            <MultiFolderSelect
                              compact
                              align="right"
                              folders={folders}
                              selectedIds={user.folderIds}
                              onChange={(nextIds) =>
                                void handleUpdateUserFolders(user.id, nextIds)
                              }
                              placeholder="Sin carpeta"
                              ariaLabel={`Carpetas de ${user.fullName}`}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
