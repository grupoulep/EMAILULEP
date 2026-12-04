import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Ocurrió un error inesperado.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Unhandled application error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-white p-6">
          <div className="max-w-md w-full bg-white border border-[#CBD5E1] rounded-xl p-6 text-center space-y-3">
            <h1 className="text-[16px] font-bold text-[#0F172A]">
              No se pudo completar la operación
            </h1>
            <p className="text-[13px] text-[#475569] leading-relaxed">
              Ocurrió un inconveniente al sincronizar tus datos. Recarga la
              página para continuar.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-[13px] font-medium text-white bg-[#0F172A] rounded-lg hover:bg-[#1E293B]"
            >
              Recargar
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
