import Alert from '@codegouvfr/react-dsfr/Alert';
import Breadcrumb from '@codegouvfr/react-dsfr/Breadcrumb';

import ContributionDetails from '@/components/home/ContributionDetails';
import {
  loadContributionRankings,
  loadContributionSummaries,
  parsePeriod,
} from '@/utils/contributionSummary';
import pageTitle from '@/utils/pageTitle';

// Details of the « Contribuer au RNB » section of the home page, linked from
// it. Formerly /apercu-activite/details, redirected here (next.config.js). Not
// indexed.
export const metadata = pageTitle('Détail de l’activité', {
  robots: { index: false },
});

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ periode?: string | string[] }>;
}) {
  const { periode } = await searchParams;
  // the same summaries as the section, all periods, and the full rankings
  // of all periods: one request each, in parallel
  const [summaries, rankings] = await Promise.all([
    loadContributionSummaries(),
    loadContributionRankings(),
  ]);

  return (
    <main className="fr-container fr-mb-8w">
      <Breadcrumb
        currentPageLabel="Détail de l’activité"
        homeLinkProps={{ href: '/' }}
        segments={[]}
      />
      <h1>Détail de l’activité</h1>
      <p>
        Éditer le RNB est une forme de contribution dans laquelle le ou la
        contributeur·ice apporte directement une modification au contenu du RNB.
      </p>
      {summaries ? (
        <ContributionDetails
          summaries={summaries}
          rankings={rankings}
          initialPeriod={parsePeriod(periode)}
        />
      ) : (
        <Alert
          severity="warning"
          title="Détail indisponible"
          description="L’API n’a pas répondu."
        />
      )}
    </main>
  );
}
