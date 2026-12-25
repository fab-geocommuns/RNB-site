import maplibregl from 'maplibre-gl';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as Sentry from '@sentry/nextjs';
import Alert from '@codegouvfr/react-dsfr/Alert';
import styles from '@/styles/mapComp.module.scss';
import { DEFAULT_STYLE } from '@/components/map/useMapLayers';
import LayersSwitcher from '@/components/map/LayersSwitcher';
import { MapLayer } from '@/stores/map/map-slice';
import Toaster from '@/components/contribution/toaster';
import TrophyWon from '@/components/games/trophy/trophyWon';

type UseMapParams = {
  disabledLayers?: MapLayer[];
  layersKey: string;
};

/**
 * Création de la carte MapLibre
 */
export const useMap = (params: UseMapParams) => {
  const { disabledLayers = [], layersKey } = params;
  const [map, setMap] = useState<maplibregl.Map>();
  const [isMapUnavailable, setIsMapUnavailable] = useState(false);
  const mapContainerRef = useRef<HTMLDivElement>(null);

  // Composant conteneur de la carte
  const mapContainer = useMemo(
    () => (
      <>
        {isMapUnavailable ? (
          <div className={styles.mapUnavailable}>
            <Alert
              as="h2"
              severity="warning"
              className={styles.mapUnavailableAlert}
              title="La carte ne peut pas s'afficher"
              description="Ce navigateur ne permet pas l'affichage graphique (WebGL) dont la carte a besoin. Activez l'accélération matérielle dans ses réglages, ou ouvrez cette page dans un autre navigateur."
            />
          </div>
        ) : (
          // Own fragment: otherwise React reuses the map's div, still at opacity 0, for the alert
          <>
            <div className={styles.map} ref={mapContainerRef} />
            <LayersSwitcher
              disabledLayers={disabledLayers}
              layersKey={layersKey}
            />
          </>
        )}
        <Toaster></Toaster>
        <TrophyWon />
      </>
    ),
    [isMapUnavailable],
  );

  // Initialisation de la carte
  useEffect(() => {
    if (
      !!mapContainerRef.current &&
      !mapContainerRef.current.classList.contains('maplibregl-map')
    ) {
      mapContainerRef.current.style.opacity = '0';

      let newMap: maplibregl.Map;
      try {
        newMap = new maplibregl.Map({
          container: mapContainerRef.current,
          center: [2.852577494863663, 46.820936580547134],
          zoom: 5,
          maxZoom: 23,
          attributionControl: false,
          style: DEFAULT_STYLE,
        });
      } catch (error) {
        console.error('Map creation failed:', error);
        Sentry.captureException(error);
        setIsMapUnavailable(true);
        return;
      }

      newMap.once('load', () => {
        newMap.resize();
        // the component may have unmounted before 'load' fires
        if (mapContainerRef.current) {
          mapContainerRef.current.style.opacity = '1';
        }
      });

      // disable map rotation using right click + drag
      newMap.dragRotate.disable();

      // disable map rotation using touch rotation gesture
      newMap.touchZoomRotate.disableRotation();

      setMap(newMap);

      // tears down the map (and its pending 'load' listener) on unmount
      return () => {
        newMap.remove();
      };
    }
  }, []);

  return {
    map,
    mapContainer,
  };
};
