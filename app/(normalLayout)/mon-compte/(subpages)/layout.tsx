import AccountSideMenu from './AccountSideMenu';

export default function MyAccountLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="fr-container">
      <div className="fr-grid-row fr-grid-row--gutters fr-py-12v">
        {/* On smaller screens the header menu holds the same links */}
        <div className="fr-col-lg-3 fr-hidden fr-unhidden-lg">
          <AccountSideMenu />
        </div>
        <div className="fr-col-12 fr-col-lg-9">{children}</div>
      </div>
    </div>
  );
}
