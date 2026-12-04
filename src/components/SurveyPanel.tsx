import { useMemo, useState } from 'react';
import {
  CalendarClock,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Link2,
  PauseCircle,
  PlayCircle,
  Plus,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import type { ClientUser, Folder, SurveyFieldKey, SurveyLink } from '../types';
import { api } from '../utils/api';
import {
  buildLocalPreviewSurveyUrl,
  buildSurveyShareUrl,
  DEFAULT_SURVEY_FIELDS,
  DEFAULT_SURVEY_REQUIRED_FIELDS,
  isPrivateDevHost,
  PUBLIC_SURVEY_BASE_URL,
  SURVEY_FIELD_CATALOG,
} from '../utils/surveyFields';
import { I8SurveyLink } from './Icons8';
import { MultiFolderSelect } from './MultiFolderSelect';

interface SurveyPanelProps {
  surveys: SurveyLink[];
  folders: Folder[];
  users: ClientUser[];
  onGoToUsers: () => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

type UsageMode = 'single' | 'unlimited' | 'custom';

const DURATION_PRESETS: Array<{ label: string; hours: number }> = [
  { label: '1 hora', hours: 1 },
  { label: '24 horas', hours: 24 },
  { label: '3 días', hours: 72 },
  { label: '7 días', hours: 168 },
  { label: '30 días', hours: 720 },
];

function toDatetimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function addHoursDate(hours: number): Date {
  return new Date(Date.now() + hours * 60 * 60 * 1000);
}

function formatExpirationLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Fecha no válida';
  return d.toLocaleString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatRemainingTime(iso: string): string {
  const diffMs = new Date(iso).getTime() - Date.now();
  if (diffMs <= 0) return 'Vigencia vencida';
  const totalMinutes = Math.floor(diffMs / 60000);
  if (totalMinutes < 60) {
    return `Vence en ${Math.max(1, totalMinutes)} min`;
  }
  const totalHours = Math.floor(totalMinutes / 60);
  if (totalHours < 24) {
    return `Vence en ${totalHours} h`;
  }
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0
    ? `Vence en ${days} d ${remHours} h`
    : `Vence en ${days} ${days === 1 ? 'día' : 'días'}`;
}

function isSurveyExhausted(survey: SurveyLink, count: number): boolean {
  return survey.maxUses > 0 && count >= survey.maxUses;
}

export function SurveyPanel({
  surveys,
  folders,
  users,
  onGoToUsers,
  onNotify,
}: SurveyPanelProps) {
  const [title, setTitle] = useState('Registro de datos — EMAIL ULEP');
  const [description, setDescription] = useState(
    'Completa tus datos en este formulario para quedar registrado en nuestra lista de contactos.',
  );
  const [usageMode, setUsageMode] = useState<UsageMode>('unlimited');
  const [customMaxUses, setCustomMaxUses] = useState<string>('10');
  const [selectedFields, setSelectedFields] = useState<SurveyFieldKey[]>(
    DEFAULT_SURVEY_FIELDS,
  );
  const [requiredFields, setRequiredFields] = useState<SurveyFieldKey[]>(
    DEFAULT_SURVEY_REQUIRED_FIELDS,
  );
  const [folderIds, setFolderIds] = useState<string[]>([]);
  const [expiresAtInput, setExpiresAtInput] = useState<string>(() =>
    toDatetimeLocalValue(addHoursDate(72)),
  );
  const [activePresetHours, setActivePresetHours] = useState<number | null>(72);
  const [isCreating, setIsCreating] = useState(false);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDateInput, setEditDateInput] = useState<string>('');
  const [editUsageMode, setEditUsageMode] = useState<UsageMode>('unlimited');
  const [editCustomLimit, setEditCustomLimit] = useState<string>('10');
  const [busySurveyId, setBusySurveyId] = useState<string | null>(null);

  const runningOnPrivatePreview = useMemo(() => isPrivateDevHost(), []);

  const folderMap = useMemo(
    () => new Map(folders.map((f) => [f.id, f])),
    [folders],
  );

  const responseCountBySurvey = useMemo(() => {
    const counts = new Map<string, number>();
    for (const user of users) {
      if (user.surveyId) {
        counts.set(user.surveyId, (counts.get(user.surveyId) ?? 0) + 1);
      }
    }
    return counts;
  }, [users]);

  const activeSurveyCount = useMemo(
    () =>
      surveys.filter((s) => {
        const count = Math.max(s.usesCount, responseCountBySurvey.get(s.id) ?? 0);
        return (
          s.isActive &&
          new Date(s.expiresAt).getTime() > Date.now() &&
          !isSurveyExhausted(s, count)
        );
      }).length,
    [surveys, responseCountBySurvey],
  );

  const handleSelectPreset = (hours: number) => {
    setActivePresetHours(hours);
    setExpiresAtInput(toDatetimeLocalValue(addHoursDate(hours)));
  };

  const toggleFieldIncluded = (key: SurveyFieldKey) => {
    if (key === 'email') return;
    setSelectedFields((prev) => {
      if (prev.includes(key)) {
        setRequiredFields((req) => req.filter((r) => r !== key));
        return prev.filter((k) => k !== key);
      }
      return [...prev, key];
    });
  };

  const toggleFieldRequired = (key: SurveyFieldKey) => {
    if (key === 'email') return;
    if (!selectedFields.includes(key)) {
      setSelectedFields((prev) => [...prev, key]);
      setRequiredFields((prev) => (prev.includes(key) ? prev : [...prev, key]));
      return;
    }
    setRequiredFields((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const handleSelectAllFields = () => {
    setSelectedFields(SURVEY_FIELD_CATALOG.map((f) => f.key));
  };

  const handleSelectBasicFields = () => {
    setSelectedFields(DEFAULT_SURVEY_FIELDS);
    setRequiredFields(DEFAULT_SURVEY_REQUIRED_FIELDS);
  };

  const handleCopyUrl = async (surveyId: string) => {
    const shareUrl = buildSurveyShareUrl(surveyId);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedId(surveyId);
      onNotify(
        'Enlace público copiado. Cualquier persona puede abrirlo desde cualquier navegador.',
        'success',
      );
      setTimeout(() => {
        setCopiedId((cur) => (cur === surveyId ? null : cur));
      }, 2200);
    } catch {
      onNotify(
        'No se pudo copiar automáticamente. Selecciona y copia el enlace del campo.',
        'info',
      );
    }
  };

  const resolveMaxUses = (mode: UsageMode, customStr: string): number | null => {
    if (mode === 'single') return 1;
    if (mode === 'unlimited') return 0;
    const parsed = Number.parseInt(customStr, 10);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 100000) {
      return null;
    }
    return parsed;
  };

  const handleCreateSurvey = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      onNotify('Ingresa un título para la encuesta.', 'error');
      return;
    }
    const parsedDate = new Date(expiresAtInput);
    if (
      Number.isNaN(parsedDate.getTime()) ||
      parsedDate.getTime() <= Date.now()
    ) {
      onNotify(
        'Selecciona una fecha y hora de vigencia futura para el enlace.',
        'error',
      );
      return;
    }
    const resolvedMaxUses = resolveMaxUses(usageMode, customMaxUses);
    if (resolvedMaxUses === null) {
      onNotify('Ingresa un límite válido de personas (entre 1 y 100,000).', 'error');
      return;
    }

    setIsCreating(true);
    try {
      const created = await api.createSurvey({
        title: cleanTitle,
        description: description.trim(),
        fields: selectedFields,
        requiredFields,
        folderIds,
        maxUses: resolvedMaxUses,
        expiresAt: parsedDate.toISOString(),
      });
      onNotify(
        resolvedMaxUses === 1
          ? 'Enlace único (1 sola persona) creado y listo para compartir.'
          : resolvedMaxUses === 0
            ? 'Enlace público multiusuario creado y listo para compartir.'
            : `Enlace creado para hasta ${resolvedMaxUses} personas.`,
        'success',
      );
      await handleCopyUrl(created.id);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudo crear la encuesta.',
        'error',
      );
    } finally {
      setIsCreating(false);
    }
  };

  const handleToggleActive = async (survey: SurveyLink) => {
    setBusySurveyId(survey.id);
    try {
      await api.updateSurvey(survey.id, { isActive: !survey.isActive });
      onNotify(
        survey.isActive
          ? 'Encuesta pausada. El enlace ya no aceptará registros.'
          : 'Encuesta reactivada.',
        'info',
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Error al actualizar la encuesta.',
        'error',
      );
    } finally {
      setBusySurveyId(null);
    }
  };

  const handleOpenEdit = (survey: SurveyLink) => {
    if (editingId === survey.id) {
      setEditingId(null);
      return;
    }
    setEditingId(survey.id);
    const currentExpiry = new Date(survey.expiresAt);
    const nextDate =
      currentExpiry.getTime() > Date.now() ? currentExpiry : addHoursDate(72);
    setEditDateInput(toDatetimeLocalValue(nextDate));
    if (survey.maxUses === 1) {
      setEditUsageMode('single');
      setEditCustomLimit('10');
    } else if (survey.maxUses === 0) {
      setEditUsageMode('unlimited');
      setEditCustomLimit('10');
    } else {
      setEditUsageMode('custom');
      setEditCustomLimit(String(survey.maxUses));
    }
  };

  const handleSaveEdit = async (survey: SurveyLink) => {
    const parsed = new Date(editDateInput);
    if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
      onNotify('La nueva vigencia debe ser posterior a la hora actual.', 'error');
      return;
    }
    const resolvedMaxUses = resolveMaxUses(editUsageMode, editCustomLimit);
    if (resolvedMaxUses === null) {
      onNotify('Ingresa un límite válido de personas (entre 1 y 100,000).', 'error');
      return;
    }
    if (resolvedMaxUses > 0 && resolvedMaxUses < survey.usesCount) {
      onNotify(
        `Esta encuesta ya tiene ${survey.usesCount} registros. El límite debe ser mayor o igual a ${survey.usesCount}, o Ilimitado.`,
        'error',
      );
      return;
    }

    setBusySurveyId(survey.id);
    try {
      await api.updateSurvey(survey.id, {
        expiresAt: parsed.toISOString(),
        maxUses: resolvedMaxUses,
        isActive: true,
      });
      setEditingId(null);
      onNotify('Vigencia y límite de uso actualizados.', 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudo actualizar la encuesta.',
        'error',
      );
    } finally {
      setBusySurveyId(null);
    }
  };

  const handleDeleteSurvey = async (survey: SurveyLink) => {
    setBusySurveyId(survey.id);
    try {
      await api.deleteSurvey(survey.id);
      onNotify(`Encuesta "${survey.title}" eliminada.`, 'info');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudo eliminar la encuesta.',
        'error',
      );
    } finally {
      setBusySurveyId(null);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-white">
      {/* Top Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 px-6 py-3.5 bg-white border-b border-[#CBD5E1] shrink-0">
        <div className="min-w-0 pl-10 lg:pl-0">
          <div className="flex items-center gap-2.5">
            <I8SurveyLink className="h-6 w-6 shrink-0" />
            <h1 className="text-[19px] font-bold tracking-tight text-[#0F172A]">
              Encuesta de registro
            </h1>
          </div>
          <p className="mt-0.5 text-[12px] text-[#64748B]">
            Crea enlaces públicos para 1 persona o muchas personas, con vigencia configurable. Se abren en cualquier navegador sin pedir inicio de sesión.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-[12px] font-medium text-[#475569] tabular-nums">
            {activeSurveyCount}{' '}
            {activeSurveyCount === 1 ? 'enlace activo' : 'enlaces activos'} ·{' '}
            {surveys.length} total
          </span>
          <button
            type="button"
            onClick={onGoToUsers}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-[13px] font-medium text-[#0F172A] bg-white border border-[#CBD5E1] hover:border-[#0F172A] rounded-lg transition-colors whitespace-nowrap"
          >
            <Users className="h-4 w-4 text-[#2563EB]" />
            <span>Ver usuarios registrados</span>
          </button>
        </div>
      </header>

      {/* Main Two-Column Content */}
      <div className="flex-1 min-h-0 overflow-y-auto p-6">
        <div className="max-w-[1280px] mx-auto grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* LEFT: Create Unique Survey Link Form */}
          <form
            onSubmit={handleCreateSurvey}
            className="xl:col-span-5 bg-white border border-[#CBD5E1] rounded-xl p-5 space-y-5"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
              <div className="flex items-center gap-2">
                <Link2 className="h-4.5 w-4.5 text-[#2563EB]" />
                <h2 className="text-[15px] font-semibold text-[#0F172A]">
                  Crear nuevo enlace único
                </h2>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1D4ED8] bg-[#EFF6FF] border border-[#BFDBFE] px-2 py-0.5 rounded-md">
                <Globe className="h-3 w-3" />
                Acceso abierto
              </span>
            </div>

            {/* Title & Description */}
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="survey-title"
                  className="block text-[12px] font-semibold text-[#0F172A] mb-1"
                >
                  Título de la encuesta *
                </label>
                <input
                  id="survey-title"
                  type="text"
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej. Registro de asistentes — Fundación ULEP"
                  required
                  className="w-full h-9.5 px-3 text-[13px] bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div>
                <label
                  htmlFor="survey-description"
                  className="block text-[12px] font-semibold text-[#0F172A] mb-1"
                >
                  Mensaje / instrucciones para el encuestado
                </label>
                <textarea
                  id="survey-description"
                  rows={2}
                  maxLength={600}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Indica brevemente para qué se solicitan estos datos..."
                  className="w-full px-3 py-2 text-[13px] bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#2563EB] resize-none"
                />
              </div>
            </div>

            {/* Usage Mode: 1 person vs Many people vs Custom limit */}
            <div className="space-y-2.5 p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
              <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#0F172A]">
                <Users className="h-4 w-4 text-[#2563EB]" />
                <span>¿Para cuántas personas sirve este link? *</span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setUsageMode('single')}
                  className={`flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-lg border text-center transition-colors ${
                    usageMode === 'single'
                      ? 'bg-[#2563EB] border-[#1D4ED8] text-white'
                      : 'bg-white border-[#CBD5E1] text-[#334155] hover:border-[#2563EB]'
                  }`}
                >
                  <User className="h-4 w-4" />
                  <span className="text-[12px] font-semibold leading-tight">
                    1 persona
                  </span>
                  <span
                    className={`text-[10px] ${
                      usageMode === 'single' ? 'text-blue-100' : 'text-[#64748B]'
                    }`}
                  >
                    1 solo uso
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setUsageMode('unlimited')}
                  className={`flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-lg border text-center transition-colors ${
                    usageMode === 'unlimited'
                      ? 'bg-[#2563EB] border-[#1D4ED8] text-white'
                      : 'bg-white border-[#CBD5E1] text-[#334155] hover:border-[#2563EB]'
                  }`}
                >
                  <Users className="h-4 w-4" />
                  <span className="text-[12px] font-semibold leading-tight">
                    Muchas
                  </span>
                  <span
                    className={`text-[10px] ${
                      usageMode === 'unlimited'
                        ? 'text-blue-100'
                        : 'text-[#64748B]'
                    }`}
                  >
                    Ilimitado
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setUsageMode('custom')}
                  className={`flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-lg border text-center transition-colors ${
                    usageMode === 'custom'
                      ? 'bg-[#2563EB] border-[#1D4ED8] text-white'
                      : 'bg-white border-[#CBD5E1] text-[#334155] hover:border-[#2563EB]'
                  }`}
                >
                  <Plus className="h-4 w-4" />
                  <span className="text-[12px] font-semibold leading-tight">
                    Límite exacto
                  </span>
                  <span
                    className={`text-[10px] ${
                      usageMode === 'custom' ? 'text-blue-100' : 'text-[#64748B]'
                    }`}
                  >
                    Cupo fijo
                  </span>
                </button>
              </div>

              {usageMode === 'custom' && (
                <div className="pt-1 flex items-center gap-2">
                  <label
                    htmlFor="survey-max-uses"
                    className="text-[12px] font-medium text-[#334155] whitespace-nowrap"
                  >
                    Máximo de respuestas:
                  </label>
                  <input
                    id="survey-max-uses"
                    type="number"
                    min={1}
                    max={100000}
                    value={customMaxUses}
                    onChange={(e) => setCustomMaxUses(e.target.value)}
                    className="w-28 h-8.5 px-2.5 text-[13px] font-mono bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              )}

              <p className="text-[11px] text-[#64748B]">
                {usageMode === 'single'
                  ? 'Al enviarse 1 registro, el enlace se cierra automáticamente y no permite más usos.'
                  : usageMode === 'unlimited'
                    ? 'Cualquier cantidad de personas podrá registrarse hasta que venza la vigencia.'
                    : `El enlace se cerrará automáticamente al alcanzar ${customMaxUses || 'N'} registros.`}
              </p>
            </div>

            {/* Expiration / Vigencia */}
            <div className="space-y-2.5 p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
              <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#0F172A]">
                <CalendarClock className="h-4 w-4 text-[#2563EB]" />
                <span>Vigencia de uso del enlace *</span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {DURATION_PRESETS.map((preset) => (
                  <button
                    key={preset.hours}
                    type="button"
                    onClick={() => handleSelectPreset(preset.hours)}
                    className={`h-7 px-2.5 text-[12px] font-medium rounded-md border transition-colors ${
                      activePresetHours === preset.hours
                        ? 'bg-[#2563EB] border-[#1D4ED8] text-white'
                        : 'bg-white border-[#CBD5E1] text-[#334155] hover:border-[#2563EB]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div>
                <label
                  htmlFor="survey-expires"
                  className="block text-[11px] font-medium text-[#475569] mb-1"
                >
                  Fecha y hora límite exacta
                </label>
                <input
                  id="survey-expires"
                  type="datetime-local"
                  value={expiresAtInput}
                  onChange={(e) => {
                    setActivePresetHours(null);
                    setExpiresAtInput(e.target.value);
                  }}
                  required
                  className="w-full h-9 px-3 text-[13px] bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                />
              </div>
            </div>

            {/* Automatic Target Folder */}
            <div className="space-y-1.5">
              <label className="block text-[12px] font-semibold text-[#0F172A]">
                Asignar automáticamente a carpeta(s)
              </label>
              <MultiFolderSelect
                folders={folders}
                selectedIds={folderIds}
                onChange={setFolderIds}
                placeholder="Sin carpeta (opcional)"
              />
            </div>

            {/* Fields Selection */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[#0F172A]">
                  Datos que pedirá la encuesta ({selectedFields.length})
                </span>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={handleSelectBasicFields}
                    className="text-[#2563EB] hover:underline font-medium"
                  >
                    Básicos
                  </button>
                  <span className="text-[#CBD5E1]">|</span>
                  <button
                    type="button"
                    onClick={handleSelectAllFields}
                    className="text-[#2563EB] hover:underline font-medium"
                  >
                    Todos (14)
                  </button>
                </div>
              </div>

              <div className="max-h-[240px] overflow-y-auto border border-[#E2E8F0] rounded-lg divide-y divide-[#F1F5F9]">
                {SURVEY_FIELD_CATALOG.map((field) => {
                  const included = selectedFields.includes(field.key);
                  const required = requiredFields.includes(field.key);
                  return (
                    <div
                      key={field.key}
                      className="px-3 py-2 flex items-center justify-between gap-2 bg-white hover:bg-[#F8FAFC]"
                    >
                      <label className="flex items-center gap-2.5 text-[12px] text-[#0F172A] cursor-pointer min-w-0">
                        <input
                          type="checkbox"
                          checked={included}
                          disabled={field.lockedRequired}
                          onChange={() => toggleFieldIncluded(field.key)}
                          className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#2563EB]"
                        />
                        <span className="truncate font-medium">
                          {field.label}
                        </span>
                      </label>

                      <button
                        type="button"
                        disabled={field.lockedRequired || !included}
                        onClick={() => toggleFieldRequired(field.key)}
                        className={`text-[11px] px-2 py-0.5 rounded border transition-colors shrink-0 ${
                          field.lockedRequired
                            ? 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D4ED8] font-medium cursor-default'
                            : !included
                              ? 'bg-[#F8FAFC] border-[#E2E8F0] text-[#94A3B8] cursor-not-allowed'
                              : required
                                ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C] font-medium'
                                : 'bg-white border-[#CBD5E1] text-[#64748B] hover:border-[#0F172A]'
                        }`}
                      >
                        {required ? 'Obligatorio' : 'Opcional'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={isCreating}
              className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#1E3A8A] via-[#2563EB] to-[#0284C7] hover:brightness-105 text-white text-[13px] font-semibold transition-all disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              <span>
                {isCreating
                  ? 'Generando enlace único...'
                  : 'Generar enlace único de encuesta'}
              </span>
            </button>
          </form>

          {/* RIGHT: Generated Survey Links List */}
          <div className="xl:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold text-[#0F172A]">
                Enlaces de encuesta creados ({surveys.length})
              </h2>
              <span className="text-[12px] text-[#64748B]">
                Abiertos para cualquier persona y navegador · sin inicio de sesión
              </span>
            </div>

            {runningOnPrivatePreview && (
              <div className="p-3.5 bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl flex items-start gap-2.5 text-[12px] text-[#1E3A8A] leading-relaxed">
                <Globe className="h-4 w-4 text-[#2563EB] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p>
                    Los enlaces para compartir usan tu dominio público{' '}
                    <strong className="font-mono">
                      {PUBLIC_SURVEY_BASE_URL.replace(/\/$/, '')}
                    </strong>{' '}
                    para que cualquier persona pueda abrirlos en cualquier navegador sin iniciar sesión.
                  </p>
                  <p className="text-[#1D4ED8]">
                    <strong>Importante:</strong> publica esta versión actualizada en GitHub Pages para que el dominio público muestre la encuesta sin pedir cuenta. No compartas enlaces de la vista previa (solo funcionan con tu correo).
                  </p>
                </div>
              </div>
            )}

            {surveys.length === 0 ? (
              <div className="bg-white border border-dashed border-[#CBD5E1] rounded-xl p-10 text-center space-y-2">
                <div className="mx-auto h-11 w-11 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center">
                  <I8SurveyLink className="h-6 w-6" />
                </div>
                <h3 className="text-[15px] font-semibold text-[#0F172A]">
                  Aún no has creado ningún enlace de encuesta
                </h3>
                <p className="text-[13px] text-[#64748B] max-w-md mx-auto">
                  Elige si el link es para 1 persona o muchas, define la vigencia y genera tu enlace público. Quien lo abra solo verá el formulario y sus datos llegarán directo a Registrar usuarios.
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {surveys.map((survey) => {
                  const isExpired =
                    new Date(survey.expiresAt).getTime() <= Date.now();
                  const responsesCount = Math.max(
                    survey.usesCount,
                    responseCountBySurvey.get(survey.id) ?? 0,
                  );
                  const exhausted = isSurveyExhausted(survey, responsesCount);

                  const statusLabel = !survey.isActive
                    ? 'Pausada'
                    : exhausted
                      ? survey.maxUses === 1
                        ? 'Usada (1/1)'
                        : 'Cupo lleno'
                      : isExpired
                        ? 'Expirada'
                        : 'Activa';
                  const statusClasses = !survey.isActive
                    ? 'bg-[#F8FAFC] text-[#475569] border-[#CBD5E1]'
                    : exhausted
                      ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                      : isExpired
                        ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                        : 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]';

                  const shareUrl = buildSurveyShareUrl(survey.id);
                  const localPreviewUrl = buildLocalPreviewSurveyUrl(survey.id);
                  const isBusy = busySurveyId === survey.id;
                  const isEditing = editingId === survey.id;

                  const usageSummary =
                    survey.maxUses === 1
                      ? `1 persona (${Math.min(responsesCount, 1)}/1)`
                      : survey.maxUses > 1
                        ? `Cupo: ${responsesCount}/${survey.maxUses}`
                        : `Ilimitado (${responsesCount})`;

                  return (
                    <div
                      key={survey.id}
                      className="bg-white border border-[#CBD5E1] rounded-xl p-4 space-y-3.5"
                    >
                      {/* Card Header */}
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-[15px] font-semibold text-[#0F172A] break-words">
                              {survey.title}
                            </h3>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold border rounded-md ${statusClasses}`}
                            >
                              {statusLabel}
                            </span>
                          </div>
                          {survey.description && (
                            <p className="text-[12px] text-[#64748B] line-clamp-2">
                              {survey.description}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#1D4ED8] bg-[#EFF6FF] border border-[#BFDBFE] px-2.5 py-1 rounded-lg shrink-0 tabular-nums">
                          {survey.maxUses === 1 ? (
                            <User className="h-3.5 w-3.5" />
                          ) : (
                            <Users className="h-3.5 w-3.5" />
                          )}
                          <span>{usageSummary}</span>
                        </div>
                      </div>

                      {/* Unique Public Link Bar */}
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          readOnly
                          aria-label={`Enlace público de ${survey.title}`}
                          value={shareUrl}
                          onFocus={(e) => e.currentTarget.select()}
                          className="flex-1 min-w-[210px] h-9 px-3 text-[12px] font-mono bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-[#0F172A]"
                        />
                        <button
                          type="button"
                          onClick={() => void handleCopyUrl(survey.id)}
                          className="inline-flex items-center gap-1.5 h-9 px-3 text-[12px] font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors shrink-0"
                        >
                          {copiedId === survey.id ? (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              <span>Copiado</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Copiar link</span>
                            </>
                          )}
                        </button>
                        <a
                          href={shareUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 h-9 px-3 text-[12px] font-medium rounded-lg bg-white border border-[#CBD5E1] hover:border-[#0F172A] text-[#0F172A] transition-colors shrink-0"
                        >
                          <ExternalLink className="h-3.5 w-3.5 text-[#2563EB]" />
                          <span>Abrir</span>
                        </a>
                        {runningOnPrivatePreview && (
                          <a
                            href={localPreviewUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Solo para que tú pruebes en esta vista previa privada — no compartir este enlace"
                            className="inline-flex items-center gap-1 h-9 px-2.5 text-[12px] font-medium rounded-lg bg-[#F8FAFC] border border-[#CBD5E1] hover:border-[#2563EB] text-[#475569] hover:text-[#1D4ED8] transition-colors shrink-0"
                          >
                            <span>Vista previa (solo tú)</span>
                          </a>
                        )}
                      </div>

                      {/* Meta Info Row */}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-[#475569]">
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarClock className="h-3.5 w-3.5 text-[#2563EB]" />
                          <span>
                            Vigencia:{' '}
                            <strong>{formatExpirationLabel(survey.expiresAt)}</strong>{' '}
                            <span className="text-[#64748B]">
                              ({formatRemainingTime(survey.expiresAt)})
                            </span>
                          </span>
                        </span>
                        <span className="text-[#64748B]">
                          {survey.fields.length} campos solicitados
                        </span>
                        {survey.folderIds.length > 0 && (
                          <span className="text-[#64748B]">
                            Carpeta:{' '}
                            <strong className="text-[#0F172A]">
                              {survey.folderIds
                                .map((fid) => folderMap.get(fid)?.name ?? fid)
                                .join(', ')}
                            </strong>
                          </span>
                        )}
                      </div>

                      {/* Inline Edit Expiration & Usage Limit Form */}
                      {isEditing && (
                        <div className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                                Nueva vigencia
                              </label>
                              <input
                                type="datetime-local"
                                value={editDateInput}
                                onChange={(e) => setEditDateInput(e.target.value)}
                                className="w-full h-8.5 px-2.5 text-[12px] bg-white border border-[#CBD5E1] rounded-md text-[#0F172A]"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                                Tipo de uso
                              </label>
                              <div className="flex items-center gap-1.5">
                                <select
                                  value={editUsageMode}
                                  onChange={(e) =>
                                    setEditUsageMode(e.target.value as UsageMode)
                                  }
                                  className="flex-1 h-8.5 px-2 text-[12px] bg-white border border-[#CBD5E1] rounded-md text-[#0F172A]"
                                >
                                  <option value="single">1 persona (1 uso)</option>
                                  <option value="unlimited">Muchas (ilimitado)</option>
                                  <option value="custom">Límite exacto</option>
                                </select>
                                {editUsageMode === 'custom' && (
                                  <input
                                    type="number"
                                    min={Math.max(1, survey.usesCount)}
                                    max={100000}
                                    value={editCustomLimit}
                                    onChange={(e) =>
                                      setEditCustomLimit(e.target.value)
                                    }
                                    className="w-20 h-8.5 px-2 text-[12px] font-mono bg-white border border-[#CBD5E1] rounded-md text-[#0F172A]"
                                  />
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleSaveEdit(survey)}
                              className="h-8 px-3 text-[12px] font-semibold bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-md disabled:opacity-60"
                            >
                              Guardar cambios
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="h-8 px-2.5 text-[12px] text-[#64748B] hover:text-[#0F172A]"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Footer Action Controls */}
                      <div className="pt-2.5 border-t border-[#F1F5F9] flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleActive(survey)}
                            className="inline-flex items-center gap-1.5 h-8 px-2.5 text-[12px] font-medium bg-white border border-[#CBD5E1] hover:border-[#0F172A] text-[#0F172A] rounded-md transition-colors disabled:opacity-50"
                          >
                            {survey.isActive ? (
                              <>
                                <PauseCircle className="h-3.5 w-3.5 text-[#475569]" />
                                <span>Pausar</span>
                              </>
                            ) : (
                              <>
                                <PlayCircle className="h-3.5 w-3.5 text-[#16A34A]" />
                                <span>Reactivar</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleOpenEdit(survey)}
                            className="inline-flex items-center gap-1.5 h-8 px-2.5 text-[12px] font-medium bg-white border border-[#CBD5E1] hover:border-[#0F172A] text-[#0F172A] rounded-md transition-colors disabled:opacity-50"
                          >
                            <CalendarClock className="h-3.5 w-3.5 text-[#2563EB]" />
                            <span>Vigencia y cupo</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeleteSurvey(survey)}
                          className="inline-flex items-center gap-1 h-8 px-2.5 text-[12px] font-medium text-[#DC2626] hover:bg-[#FEF2F2] rounded-md transition-colors disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Eliminar</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
