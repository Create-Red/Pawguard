// components/OsmMap.js
// Free map (Leaflet, Esri street and satellite tiles) shown inside a WebView.
// No Google Maps, no API key, no billing. Works in Expo Go and in the APK.
//
//   <OsmMap
//     ref={mapRef}
//     style={...}
//     center={{ latitude, longitude }}   // first view
//     zoom={16}
//     markers={[{ id, latitude, longitude, color, title }]}
//     onMarkerPress={(id) => ...}
//     onMapPress={() => ...}
//   />
//
//   A "Map / Satellite" button sits on the map (position: togglePosition,
//   'topright' by default; pass showLayerToggle={false} to hide it).
//
//   mapRef.current.flyTo({ latitude, longitude }, 17)
//   mapRef.current.setSatellite(true)
//   mapRef.current.fitAll([{ latitude, longitude }, ...], { top, right, bottom, left })

import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { colors } from '../Theme';

const LEAFLET = 'https://unpkg.com/leaflet@1.9.4/dist';

// Map tiles: Esri World Street Map (same free source as the satellite view).
// Free with attribution for non-commercial use; no API key or card needed.
// (CARTO tiles started showing "API key required", so they are no longer used.)
const TILES =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';
const ATTRIBUTION = 'Map &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors';

// Satellite photos: Esri World Imagery, free with attribution for
// non-commercial use like a school project; no API key or card needed.
// Street and place names are drawn on top so it stays easy to read.
const SAT_TILES =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const SAT_LABELS =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';
const SAT_ATTRIBUTION = 'Imagery &copy; Esri, Maxar, Earthstar Geographics';

const buildHtml = (center, zoom, opts) => `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<link rel="stylesheet" href="${LEAFLET}/leaflet.css" />
<style>
  html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #EEF1EC; }
  .leaflet-control-attribution { font-size: 10px; }
  .leaflet-tooltip { font-family: -apple-system, Roboto, sans-serif; font-size: 13px; }
  .pg-toggle {
    display: flex; background: #fff; border-radius: 10px; overflow: hidden;
    box-shadow: 0 1px 4px rgba(0,0,0,.25); font-family: -apple-system, Roboto, sans-serif;
  }
  .pg-toggle button {
    border: 0; background: transparent; padding: 7px 11px; font-size: 13px; color: #333;
  }
  .pg-toggle button.on { background: #2E7D32; color: #fff; }
</style>
</head>
<body>
<div id="map"></div>
<script src="${LEAFLET}/leaflet.js"></script>
<script>
  (function () {
    function send(msg) {
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(msg));
    }
    if (!window.L) { send({ type: 'error', message: 'Map library could not load. Check the internet connection.' }); return; }

    var map = L.map('map', { zoomControl: false, attributionControl: true })
      .setView([${center.latitude}, ${center.longitude}], ${zoom});
    var street = L.tileLayer('${TILES}', { maxZoom: 20, maxNativeZoom: 19, attribution: '${ATTRIBUTION}' });
    var satellite = L.layerGroup([
      L.tileLayer('${SAT_TILES}', { maxZoom: 20, maxNativeZoom: 19, attribution: '${SAT_ATTRIBUTION}' }),
      L.tileLayer('${SAT_LABELS}', { maxZoom: 20, maxNativeZoom: 19 })
    ]);
    var isSat = ${opts.satellite ? 'true' : 'false'};
    (isSat ? satellite : street).addTo(map);
    map.attributionControl.setPrefix(false);

    var btnMap, btnSat;
    function setSatellite(on) {
      if (on === isSat) return;
      isSat = on;
      if (on) { map.removeLayer(street); satellite.addTo(map); }
      else { map.removeLayer(satellite); street.addTo(map); }
      if (btnMap) { btnMap.className = on ? '' : 'on'; btnSat.className = on ? 'on' : ''; }
      send({ type: 'layer', satellite: on });
    }

    if (${opts.showToggle ? 'true' : 'false'}) {
      var Toggle = L.Control.extend({
        onAdd: function () {
          var box = L.DomUtil.create('div', 'pg-toggle');
          btnMap = L.DomUtil.create('button', isSat ? '' : 'on', box);
          btnMap.textContent = 'Map';
          btnSat = L.DomUtil.create('button', isSat ? 'on' : '', box);
          btnSat.textContent = 'Satellite';
          L.DomEvent.disableClickPropagation(box);
          L.DomEvent.on(btnMap, 'click', function () { setSatellite(false); });
          L.DomEvent.on(btnSat, 'click', function () { setSatellite(true); });
          return box;
        }
      });
      new Toggle({ position: '${opts.position}' }).addTo(map);
    }

    var layers = {};
    map.on('click', function () { send({ type: 'mapPress' }); });

    window.pg = {
      setSatellite: setSatellite,
      setMarkers: function (list) {
        var seen = {};
        list.forEach(function (m) {
          seen[m.id] = true;
          var style = { radius: 11, color: '#ffffff', weight: 3, fillColor: m.color || '#2E7D32', fillOpacity: 1 };
          var layer = layers[m.id];
          if (!layer) {
            layer = L.circleMarker([m.latitude, m.longitude], style).addTo(map);
            layer.on('click', function (e) {
              L.DomEvent.stopPropagation(e);
              send({ type: 'markerPress', id: m.id });
            });
            layers[m.id] = layer;
          } else {
            layer.setLatLng([m.latitude, m.longitude]);
            layer.setStyle(style);
          }
          layer.unbindTooltip();
          if (m.title) layer.bindTooltip(m.title, { direction: 'top', offset: [0, -10] });
        });
        Object.keys(layers).forEach(function (id) {
          if (!seen[id]) { map.removeLayer(layers[id]); delete layers[id]; }
        });
      },
      flyTo: function (lat, lng, zoom) {
        map.flyTo([lat, lng], zoom || map.getZoom(), { duration: 0.4 });
      },
      fitAll: function (points, pad) {
        if (!points.length) return;
        if (points.length === 1) { map.flyTo(points[0], 16, { duration: 0.4 }); return; }
        map.flyToBounds(points, {
          paddingTopLeft: [pad.left, pad.top],
          paddingBottomRight: [pad.right, pad.bottom],
          maxZoom: 17,
          duration: 0.4
        });
      }
    };
    send({ type: 'ready' });
  })();
</script>
</body>
</html>`;

const OsmMap = forwardRef(function OsmMap(
  {
    style,
    center,
    zoom = 15,
    markers = [],
    onMarkerPress,
    onMapPress,
    onError,
    satellite = false, // start in satellite view
    showLayerToggle = true, // show the Map / Satellite button
    togglePosition = 'topright', // 'topleft' | 'topright' | 'bottomleft' | 'bottomright'
    onLayerChange, // (isSatellite) => ...
  },
  ref
) {
  const webRef = useRef(null);
  const [ready, setReady] = useState(false);

  // Build the page once (the first center/zoom); later moves use flyTo/fitAll
  const firstView = useRef({ center, zoom, satellite, showLayerToggle, togglePosition });
  const html = useMemo(() => {
    const f = firstView.current;
    return buildHtml(f.center || { latitude: 8.4542, longitude: 124.6319 }, f.zoom, {
      satellite: f.satellite,
      showToggle: f.showLayerToggle,
      position: f.togglePosition,
    });
  }, []);

  // Commands sent before the map finishes loading wait here
  const readyRef = useRef(false);
  const queue = useRef([]);
  const run = (js) => {
    if (!readyRef.current) {
      queue.current.push(js);
      return;
    }
    webRef.current?.injectJavaScript(`try{${js}}catch(e){};true;`);
  };

  useImperativeHandle(ref, () => ({
    flyTo: (point, z) => point && run(`pg.flyTo(${point.latitude}, ${point.longitude}, ${z || 0})`),
    fitAll: (points, pad = { top: 60, right: 60, bottom: 60, left: 60 }) =>
      run(`pg.fitAll(${JSON.stringify(points.map((p) => [p.latitude, p.longitude]))}, ${JSON.stringify(pad)})`),
    setSatellite: (on) => run(`pg.setSatellite(${on ? 'true' : 'false'})`),
  }));

  // Send markers whenever they change (after the map is ready)
  const markersJson = JSON.stringify(
    markers.map((m) => ({
      id: String(m.id),
      latitude: Number(m.latitude),
      longitude: Number(m.longitude),
      color: m.color,
      title: m.title || '',
    }))
  );
  useEffect(() => {
    if (ready) run(`pg.setMarkers(${markersJson})`);
  }, [ready, markersJson]);

  const onMessage = (e) => {
    let msg;
    try {
      msg = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (msg.type === 'ready') {
      readyRef.current = true;
      setReady(true);
      const waiting = queue.current;
      queue.current = [];
      waiting.forEach(run);
    }
    else if (msg.type === 'markerPress') onMarkerPress?.(msg.id);
    else if (msg.type === 'mapPress') onMapPress?.();
    else if (msg.type === 'layer') onLayerChange?.(msg.satellite);
    else if (msg.type === 'error') {
      console.log('MAP ERROR:', msg.message);
      onError?.(msg.message);
    }
  };

  return (
    <View style={[styles.wrap, style]}>
      <WebView
        ref={webRef}
        source={{ html, baseUrl: 'https://pawguard.app/' }}
        originWhitelist={['*']}
        onMessage={onMessage}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        setSupportMultipleWindows={false}
        applicationNameForUserAgent="PawGuard/1.0"
        style={styles.web}
      />
      {!ready && (
        <View style={styles.loading} pointerEvents="none">
          <ActivityIndicator color={colors.ink} />
        </View>
      )}
    </View>
  );
});

export default OsmMap;

const styles = StyleSheet.create({
  wrap: { overflow: 'hidden', backgroundColor: '#EEF1EC' },
  web: { flex: 1, backgroundColor: 'transparent' },
  loading: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
  },
});