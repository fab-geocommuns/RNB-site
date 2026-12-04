import Hero from '@/components/home/Hero';
import UseCases from '@/components/home/UseCases';
import Databases from '@/components/home/Databases';
import ToolsAndServices from '@/components/home/ToolsAndServices';
import Governance from '@/components/home/Governance';
import ContributionSummary from '@/components/home/ContributionSummary';
import ResultsConfettiBlock from '@/components/games/summerGames/resultsConfettiBlock';
import * as Sentry from '@sentry/nextjs';
import { Suspense } from 'react';

import { getBreakingNews, getUseCases } from '@/utils/blog';

import { getDatabases } from '@/utils/databases';
import { loadContributionSummaries } from '@/utils/contributionSummary';

// External data is cached for 5 minutes. A failing call only hides its block.
const HOME_DATA_REVALIDATE = 300;

const logError = (source: string) => (error: unknown) => {
  console.error(`Error fetching ${source}:`, error);
  Sentry.captureException(error, { tags: { source } });
  return null;
};

// « Participer au RNB » section, streamed apart from the rest of the page: the
// summaries API may take up to its timeout (30 s) when its cache is cold, and
// must not hold the page meanwhile. Hidden when the API fails (the loader logs
// the error).
async function ContributionSummarySection() {
  const summaries = await loadContributionSummaries();
  return <ContributionSummary summaries={summaries} />;
}

export default async function Home() {
  const [breakingNews, useCases, availableDatabases] = await Promise.all([
    getBreakingNews(HOME_DATA_REVALIDATE).catch(logError('breaking news')),
    getUseCases(1, HOME_DATA_REVALIDATE).catch(logError('use cases')),
    getDatabases(HOME_DATA_REVALIDATE).catch(logError('databases')),
  ]);

  return (
    <>
      <Hero />
      <div className="fr-container">
        {breakingNews?.featured && (
          <>
            <div className="fr-grid-row">
              <div className="fr-col-12 fr-col-md-8 fr-col-offset-md-2">
                <div
                  dangerouslySetInnerHTML={{ __html: breakingNews.html || '' }}
                ></div>
              </div>
            </div>
          </>
        )}
        <div className="fr-grid-row fr-mt-6w">
          <div className="fr-col-12 fr-col-md-8 fr-col-offset-md-2">
            <ResultsConfettiBlock />
          </div>
        </div>
        {!!useCases && <UseCases useCases={useCases} />}
        <Suspense fallback={null}>
          <ContributionSummarySection />
        </Suspense>
        {availableDatabases && <Databases databases={availableDatabases} />}
        <ToolsAndServices />
        <Governance />
      </div>
    </>
  );
}
