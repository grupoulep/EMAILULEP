import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { PublicSurveyView } from './components/PublicSurveyView.tsx';
import './index.css';
import { getPublicSurveyTokenFromLocation } from './utils/surveyFields.ts';

const LazyWorkspaceApp = lazy(() => import('./App.tsx'));

const publicSurveyToken = getPublicSurveyTokenFromLocation();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    {publicSurveyToken ? (
      <PublicSurveyView surveyId={publicSurveyToken} />
    ) : (
      <Suspense
        fallback={
          <div className="min-h-screen flex items-center justify-center bg-white">
            <div className="h-8 w-8 rounded-full border-2 border-[#CBD5E1] border-t-[#2563EB] animate-spin" />
          </div>
        }
      >
        <LazyWorkspaceApp />
      </Suspense>
    )}
  </ErrorBoundary>,
);
