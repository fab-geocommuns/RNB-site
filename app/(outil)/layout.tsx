import { StartDsfrOnHydration } from '@codegouvfr/react-dsfr/next-app-router';

// Outils internes plein écran : pas d'en-tête du site, la page porte sa
// propre barre compacte (logo, titre, actions).
export default function ToolLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <StartDsfrOnHydration />
      {children}
    </>
  );
}
