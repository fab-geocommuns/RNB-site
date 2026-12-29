export default function MyAccountLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="fr-container">
      <div className="fr-grid-row fr-grid-row--gutters fr-py-12v">
        <div className="fr-col-12 fr-col-lg-9">{children}</div>
      </div>
    </div>
  );
}
