import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Lock,
  Send,
  User,
  Users,
} from 'lucide-react';
import type { SurveyFieldKey } from '../types';
import {
  fetchPublicSurvey,
  submitPublicSurvey,
  type PublicSurveyRecord,
} from '../utils/publicSurveyApi';
import { SURVEY_FIELD_CATALOG } from '../utils/surveyFields';
import { GoogleIconGradientDefs, I8BrandMail } from './Icons8';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

interface PublicSurveyViewProps {
  surveyId: string;
}

type LoadState =
  | { status: 'loading' }
  | { status: 'not_found' }
  | { status: 'error'; message: string }
  | { status: 'ready'; record: PublicSurveyRecord };

function formatDateTimeEs(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('es-ES', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function PublicSurveyView({ surveyId }: PublicSurveyViewProps) {
  const [loadState, setLoadState] = useState<LoadState>({ status: 'loading' });
  const [values, setValues] = useState<Partial<Record<SurveyFieldKey, string>>>(
    {},
  );
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<SurveyFieldKey, string>>
  >({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    let active = true;
    setLoadState({ status: 'loading' });
    document.title = 'Encuesta de registro — EMAIL ULEP';

    void (async () => {
      try {
        const record = await fetchPublicSurvey(surveyId);
        if (!active) return;
        if (!record) {
          setLoadState({ status: 'not_found' });
          return;
        }
        document.title = `${record.survey.title} — EMAIL ULEP`;
        setLoadState({ status: 'ready', record });
      } catch {
        if (!active) return;
        setLoadState({
          status: 'error',
          message:
            'No se pudo cargar la encuesta en este momento. Verifica tu conexión e intenta de nuevo.',
        });
      }
    })();

    return () => {
      active = false;
    };
  }, [surveyId, retryTick]);

  const orderedFields = useMemo(() => {
    if (loadState.status !== 'ready') return [];
    const included = new Set(loadState.record.survey.fields);
    return SURVEY_FIELD_CATALOG.filter((f) => included.has(f.key));
  }, [loadState]);

  const requiredSet = useMemo(() => {
    if (loadState.status !== 'ready') return new Set<SurveyFieldKey>();
    return new Set<SurveyFieldKey>([
      'email',
      ...loadState.record.survey.requiredFields,
    ]);
  }, [loadState]);

  const handleFieldChange = (key: SurveyFieldKey, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    if (submitError) setSubmitError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loadState.status !== 'ready') return;

    const { survey, ownerId } = loadState.record;
    if (!survey.isActive || new Date(survey.expiresAt).getTime() <= Date.now()) {
      setSubmitError(
        'La vigencia de esta encuesta ha expirado o fue desactivada.',
      );
      return;
    }
    if (survey.maxUses > 0 && survey.usesCount >= survey.maxUses) {
      setSubmitError(
        survey.maxUses === 1
          ? 'Este enlace de uso único ya fue utilizado.'
          : 'Esta encuesta alcanzó el límite máximo de registros permitidos.',
      );
      return;
    }

    const errors: Partial<Record<SurveyFieldKey, string>> = {};
    for (const def of orderedFields) {
      const raw = String(values[def.key] ?? '').trim();
      if (requiredSet.has(def.key) && !raw) {
        errors[def.key] = 'Este campo es obligatorio.';
      } else if (def.key === 'email' && raw && !EMAIL_REGEX.test(raw)) {
        errors[def.key] = 'Ingresa un correo electrónico válido.';
      }
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setSubmitError('Por favor completa correctamente los campos marcados.');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await submitPublicSurvey({
        surveyId: survey.id,
        ownerId,
        folderIds: survey.folderIds,
        values,
      });
      setLoadState((prev) =>
        prev.status === 'ready'
          ? {
              status: 'ready',
              record: {
                ...prev.record,
                survey: {
                  ...prev.record.survey,
                  usesCount: prev.record.survey.usesCount + 1,
                },
              },
            }
          : prev,
      );
      setSubmitted(true);
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      if (
        rawMsg.toLowerCase().includes('permission') ||
        rawMsg.toLowerCase().includes('insufficient')
      ) {
        setSubmitError(
          'Esta encuesta ya completó su cupo, expiró o fue desactivada y no acepta más registros.',
        );
      } else {
        setSubmitError(
          rawMsg || 'No se pudieron enviar tus datos. Intenta nuevamente.',
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] py-8 px-4 sm:px-6 flex flex-col items-center justify-center">
      <GoogleIconGradientDefs />

      <div className="w-full max-w-[580px] bg-white border border-[#CBD5E1] rounded-2xl overflow-hidden shadow-xs">
        {/* Top Blue Gradient Brand Accent */}
        <div className="h-2 w-full bg-gradient-to-r from-[#1E3A8A] via-[#2563EB] to-[#38BDF8]" />

        {/* Header */}
        <div className="px-6 sm:px-8 pt-6 pb-5 border-b border-[#E2E8F0] flex items-center gap-3">
          <I8BrandMail className="h-8 w-8 shrink-0" />
          <div className="min-w-0">
            <span className="text-[12px] font-bold tracking-wide uppercase text-[#2563EB]">
              EMAIL ULEP · Encuesta de registro
            </span>
            {loadState.status === 'ready' && (
              <h1 className="text-[20px] sm:text-[22px] font-bold tracking-tight text-[#0F172A] leading-snug break-words">
                {loadState.record.survey.title}
              </h1>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="p-6 sm:p-8">
          {loadState.status === 'loading' && (
            <div className="space-y-4 py-4">
              <div className="h-5 w-2/3 bg-[#E2E8F0] rounded animate-pulse" />
              <div className="h-10 w-full bg-[#F1F5F9] rounded-lg animate-pulse" />
              <div className="h-10 w-full bg-[#F1F5F9] rounded-lg animate-pulse" />
              <div className="h-10 w-full bg-[#F1F5F9] rounded-lg animate-pulse" />
            </div>
          )}

          {loadState.status === 'not_found' && (
            <div className="py-6 text-center space-y-3">
              <div className="mx-auto h-12 w-12 rounded-full bg-[#FEF2F2] border border-[#FECACA] flex items-center justify-center">
                <Lock className="h-5 w-5 text-[#DC2626]" />
              </div>
              <h2 className="text-[18px] font-bold text-[#0F172A]">
                Enlace de encuesta no válido
              </h2>
              <p className="text-[13px] text-[#64748B] max-w-sm mx-auto">
                Esta encuesta no existe o ya fue eliminada. Solicita un enlace vigente al organizador.
              </p>
            </div>
          )}

          {loadState.status === 'error' && (
            <div className="py-6 text-center space-y-3">
              <div className="mx-auto h-12 w-12 rounded-full bg-[#FEF2F2] border border-[#FECACA] flex items-center justify-center">
                <AlertCircle className="h-5 w-5 text-[#DC2626]" />
              </div>
              <h2 className="text-[18px] font-bold text-[#0F172A]">
                No se pudo abrir la encuesta
              </h2>
              <p className="text-[13px] text-[#64748B] max-w-sm mx-auto">
                {loadState.message}
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setRetryTick((t) => t + 1)}
                  className="h-9 px-4 text-[13px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors"
                >
                  Reintentar
                </button>
              </div>
            </div>
          )}

          {loadState.status === 'ready' && (() => {
            const { survey } = loadState.record;
            const isExpired =
              new Date(survey.expiresAt).getTime() <= Date.now();
            const isExhausted =
              survey.maxUses > 0 && survey.usesCount >= survey.maxUses;
            const remainingUses =
              survey.maxUses > 0
                ? Math.max(0, survey.maxUses - survey.usesCount)
                : null;

            if (submitted) {
              return (
                <div className="py-6 text-center space-y-4">
                  <div className="mx-auto h-14 w-14 rounded-full bg-[#F0FDF4] border border-[#BBF7D0] flex items-center justify-center">
                    <CheckCircle2 className="h-7 w-7 text-[#16A34A]" />
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-[20px] font-bold text-[#0F172A]">
                      ¡Registro enviado correctamente!
                    </h2>
                    <p className="text-[13px] text-[#475569] max-w-sm mx-auto leading-relaxed">
                      {isExhausted
                        ? 'Gracias por completar la encuesta. Tus datos quedaron guardados y este enlace completó su uso permitido. Ya puedes cerrar esta ventana.'
                        : 'Gracias por completar la encuesta. Tus datos quedaron guardados con éxito. Ya puedes cerrar esta ventana.'}
                    </p>
                  </div>
                  {!isExhausted && !isExpired && survey.isActive && (
                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setValues({});
                          setFieldErrors({});
                          setSubmitError(null);
                          setSubmitted(false);
                        }}
                        className="h-9 px-4 text-[13px] font-medium text-[#2563EB] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-lg transition-colors"
                      >
                        Enviar otro registro
                      </button>
                    </div>
                  )}
                </div>
              );
            }

            if (!survey.isActive) {
              return (
                <div className="py-6 text-center space-y-3">
                  <div className="mx-auto h-12 w-12 rounded-full bg-[#F1F5F9] border border-[#CBD5E1] flex items-center justify-center">
                    <Lock className="h-5 w-5 text-[#475569]" />
                  </div>
                  <h2 className="text-[18px] font-bold text-[#0F172A]">
                    Encuesta pausada
                  </h2>
                  <p className="text-[13px] text-[#64748B] max-w-sm mx-auto">
                    Esta encuesta fue desactivada temporalmente y por el momento no recibe respuestas.
                  </p>
                </div>
              );
            }

            if (isExhausted) {
              return (
                <div className="py-6 text-center space-y-3">
                  <div className="mx-auto h-12 w-12 rounded-full bg-[#FFFBEB] border border-[#FDE68A] flex items-center justify-center">
                    <Lock className="h-5 w-5 text-[#B45309]" />
                  </div>
                  <h2 className="text-[18px] font-bold text-[#0F172A]">
                    {survey.maxUses === 1
                      ? 'Enlace ya utilizado'
                      : 'Cupo de la encuesta completado'}
                  </h2>
                  <p className="text-[13px] text-[#64748B] max-w-sm mx-auto">
                    {survey.maxUses === 1
                      ? 'Este enlace era de uso único para 1 persona y ya fue completado.'
                      : 'Esta encuesta alcanzó el límite máximo de registros permitidos y ya no acepta más envíos.'}
                  </p>
                </div>
              );
            }

            if (isExpired) {
              return (
                <div className="py-6 text-center space-y-3">
                  <div className="mx-auto h-12 w-12 rounded-full bg-[#FEF2F2] border border-[#FECACA] flex items-center justify-center">
                    <CalendarClock className="h-5 w-5 text-[#DC2626]" />
                  </div>
                  <h2 className="text-[18px] font-bold text-[#0F172A]">
                    Vigencia finalizada
                  </h2>
                  <p className="text-[13px] text-[#64748B] max-w-sm mx-auto">
                    El periodo de uso de esta encuesta venció el{' '}
                    <strong className="text-[#0F172A]">
                      {formatDateTimeEs(survey.expiresAt)}
                    </strong>
                    . Ya no se aceptan nuevos registros.
                  </p>
                </div>
              );
            }

            return (
              <form onSubmit={handleSubmit} className="space-y-5" noValidate>
                {survey.description && (
                  <p className="text-[13px] text-[#475569] leading-relaxed">
                    {survey.description}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-[12px] text-[#475569]">
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarClock className="h-4 w-4 text-[#2563EB] shrink-0" />
                    <span>
                      Disponible hasta:{' '}
                      <strong className="text-[#0F172A]">
                        {formatDateTimeEs(survey.expiresAt)}
                      </strong>
                    </span>
                  </span>

                  {survey.maxUses === 1 ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D4ED8] bg-[#EFF6FF] border border-[#BFDBFE] px-2 py-0.5 rounded-md">
                      <User className="h-3 w-3" />
                      Uso único
                    </span>
                  ) : remainingUses !== null ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D4ED8] bg-[#EFF6FF] border border-[#BFDBFE] px-2 py-0.5 rounded-md tabular-nums">
                      <Users className="h-3 w-3" />
                      {remainingUses}{' '}
                      {remainingUses === 1 ? 'lugar restante' : 'lugares restantes'}
                    </span>
                  ) : null}
                </div>

                {submitError && (
                  <div
                    role="alert"
                    className="p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-lg flex items-start gap-2 text-[13px] text-[#B91C1C]"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{submitError}</span>
                  </div>
                )}

                <div className="space-y-4">
                  {orderedFields.map((field) => {
                    const isRequired = requiredSet.has(field.key);
                    const error = fieldErrors[field.key];
                    const value = values[field.key] ?? '';

                    return (
                      <div key={field.key}>
                        <label
                          htmlFor={`public-survey-${field.key}`}
                          className="block text-[13px] font-semibold text-[#0F172A] mb-1.5"
                        >
                          {field.label}
                          {isRequired && (
                            <span className="text-[#DC2626] ml-1">*</span>
                          )}
                        </label>

                        {field.inputType === 'textarea' ? (
                          <textarea
                            id={`public-survey-${field.key}`}
                            rows={3}
                            maxLength={field.maxLength}
                            required={isRequired}
                            value={value}
                            onChange={(e) =>
                              handleFieldChange(field.key, e.target.value)
                            }
                            placeholder={field.placeholder}
                            className={`w-full px-3.5 py-2.5 text-[14px] bg-white border rounded-lg text-[#0F172A] focus:outline-none transition-colors resize-y ${
                              error
                                ? 'border-[#DC2626] focus:border-[#DC2626]'
                                : 'border-[#CBD5E1] focus:border-[#2563EB]'
                            }`}
                          />
                        ) : (
                          <input
                            id={`public-survey-${field.key}`}
                            type={field.inputType}
                            maxLength={field.maxLength}
                            required={isRequired}
                            value={value}
                            onChange={(e) =>
                              handleFieldChange(field.key, e.target.value)
                            }
                            placeholder={field.placeholder}
                            className={`w-full h-10.5 px-3.5 text-[14px] bg-white border rounded-lg text-[#0F172A] focus:outline-none transition-colors ${
                              error
                                ? 'border-[#DC2626] focus:border-[#DC2626]'
                                : 'border-[#CBD5E1] focus:border-[#2563EB]'
                            }`}
                          />
                        )}

                        {error && (
                          <p className="mt-1 text-[12px] text-[#DC2626]">
                            {error}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#1E3A8A] via-[#2563EB] to-[#0284C7] hover:brightness-105 text-white text-[14px] font-semibold transition-all disabled:opacity-60"
                  >
                    <Send className="h-4 w-4" />
                    <span>
                      {isSubmitting ? 'Enviando registro...' : 'Enviar mis datos'}
                    </span>
                  </button>
                </div>
              </form>
            );
          })()}
        </div>
      </div>

      <p className="mt-4 text-[11px] text-[#94A3B8] text-center">
        Formulario exclusivo de registro · EMAIL ULEP
      </p>
    </div>
  );
}
