import { useEffect, useRef, useState } from 'react';
import { GoogleIconGradientDefs, I8BrandMail } from './Icons8';

interface WorkspaceLoaderProps {
  phase: 'auth' | 'data';
  targetPercent: number;
  loadedCount: number;
  totalCount: number;
  statusLabel: string;
  isDataReady: boolean;
  onComplete?: () => void;
  onRetry?: () => void;
}

export function WorkspaceLoader({
  phase,
  targetPercent,
  loadedCount,
  totalCount,
  statusLabel,
  isDataReady,
  onComplete,
  onRetry,
}: WorkspaceLoaderProps) {
  const [displayPercent, setDisplayPercent] = useState(1);
  const [showSlowRetry, setShowSlowRetry] = useState(false);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  // Smoothly animate the displayed integer from 1 up to 100 following real loading progress
  useEffect(() => {
    const ceiling = isDataReady
      ? 100
      : phase === 'auth'
        ? Math.max(18, Math.min(24, targetPercent))
        : Math.max(25, Math.min(96, targetPercent));

    const timer = setInterval(() => {
      setDisplayPercent((prev) => {
        if (isDataReady) {
          if (prev >= 100) return 100;
          const remaining = 100 - prev;
          const step = remaining > 20 ? 6 : remaining > 8 ? 3 : 2;
          return Math.min(100, prev + step);
        }

        if (prev < ceiling) {
          const gap = ceiling - prev;
          const step = gap > 18 ? 3 : gap > 6 ? 2 : 1;
          return Math.min(ceiling, prev + step);
        }

        // Gentle creep while waiting on network so counter feels alive without falsely hitting 100%
        const softCap = phase === 'auth' ? 23 : 94;
        if (prev < softCap) {
          return prev + 1;
        }
        return prev;
      });
    }, isDataReady ? 22 : 65);

    return () => clearInterval(timer);
  }, [phase, targetPercent, isDataReady]);

  // Fire onComplete right after the bar visibly reaches 100%
  useEffect(() => {
    if (!isDataReady || displayPercent < 100 || completedRef.current) return;
    const doneTimer = setTimeout(() => {
      if (completedRef.current) return;
      completedRef.current = true;
      onCompleteRef.current?.();
    }, 140);
    return () => clearTimeout(doneTimer);
  }, [isDataReady, displayPercent]);

  // Offer a manual retry button if the network takes longer than 7 seconds
  useEffect(() => {
    if (isDataReady) {
      setShowSlowRetry(false);
      return;
    }
    const slowTimer = setTimeout(() => {
      setShowSlowRetry(true);
    }, 7000);
    return () => clearTimeout(slowTimer);
  }, [isDataReady]);

  const clampedPercent = Math.max(1, Math.min(100, displayPercent));

  return (
    <div className="min-h-screen flex items-center justify-center bg-white p-6">
      <GoogleIconGradientDefs />
      <div
        role="progressbar"
        aria-label="Cargando espacio de trabajo"
        aria-valuemin={1}
        aria-valuemax={100}
        aria-valuenow={clampedPercent}
        className="w-full max-w-md bg-white border border-[#CBD5E1] rounded-2xl p-8 space-y-6"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white border border-[#CBD5E1] flex items-center justify-center shrink-0">
              <I8BrandMail className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h1 className="text-[16px] font-bold tracking-tight text-[#0F172A] truncate">
                EMAIL ULEP
              </h1>
              <p className="text-[12px] text-[#64748B] truncate">
                {phase === 'auth'
                  ? 'Verificando tu sesión'
                  : 'Sincronizando base en la nube'}
              </p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <span className="font-mono text-[28px] font-bold tracking-tight text-[#0F172A] tabular-nums leading-none">
              {clampedPercent}%
            </span>
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="w-full h-2.5 bg-[#F1F5F9] rounded-full overflow-hidden border border-[#E2E8F0]">
            <div
              className="h-full w-full bg-[#0F172A] origin-left transition-transform duration-150 ease-out"
              style={{ transform: `scaleX(${clampedPercent / 100})` }}
            />
          </div>

          <div className="flex items-center justify-between gap-3 text-[12px] text-[#475569]">
            <span className="truncate">{statusLabel}</span>
            {phase === 'data' && totalCount > 0 && (
              <span className="font-mono tabular-nums text-[#64748B] shrink-0">
                {loadedCount}/{totalCount}
              </span>
            )}
          </div>
        </div>

        {showSlowRetry && onRetry && (
          <div className="pt-3 border-t border-[#E2E8F0] flex items-center justify-between gap-3">
            <span className="text-[12px] text-[#64748B]">
              La conexión está tardando más de lo normal.
            </span>
            <button
              type="button"
              onClick={onRetry}
              className="px-3 py-1.5 text-[12px] font-medium text-[#0F172A] bg-white border border-[#0F172A] rounded-lg hover:bg-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Reintentar
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
