// Liens vers les outils externes, centrés sur un point [lon, lat].

export function banMapUrl([lon, lat]: [number, number], zoom: number) {
  // La carte de la BAN lit sa position dans le fragment, pas dans la requête.
  return `https://adresse.data.gouv.fr/carte-base-adresse-nationale#${lat.toFixed(6)}_${lon.toFixed(6)}_${zoom.toFixed(2)}`;
}

// Identifiants de couche de Remonter le temps : 19 = 1950-1965, 10 = aujourd'hui.
// Le site ignore les noms de couche Géoplateforme et retombe sur ses défauts.
export function remonterLeTempsUrl([lon, lat]: [number, number]) {
  return `https://remonterletemps.ign.fr/comparer/?lon=${lon}&lat=${lat}&z=18&layer1=19&layer2=10&mode=vSlider`;
}
