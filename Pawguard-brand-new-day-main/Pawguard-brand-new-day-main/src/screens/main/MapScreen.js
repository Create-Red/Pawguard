import React, { useEffect, useState } from 'react';

import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';

import OsmMap from '../../components/OsmMap';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '../../components/Icon';
import Glass from '../../components/Glass';

import { supabase } from '../../config/supabase';
import { colors, fonts, tones } from '../../Theme';

// The harness uploads every ~10 s. If nothing has arrived for this long,
// treat the device as offline (allows for a few missed uploads).
const LIVE_WINDOW_MS = 2 * 60 * 1000;

const toMs = (ts) => {
  const t = ts ? new Date(ts).getTime() : NaN;
  return Number.isFinite(t) ? t : null;
};

export default function MapScreen({ route }) {
  const dog = route?.params?.dog;
  const insets = useSafeAreaInsets();

  const [sensor, setSensor] = useState(null);
  const [loading, setLoading] = useState(true);
  // Time of the latest reading of ANY kind (with or without a GPS fix)
  const [lastSeen, setLastSeen] = useState(null);
  // Ticks so the pill flips to "Offline" even when no new data arrives
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);

  // ---------------------------------------------------------
  // Load latest GPS location (readings belong to the DOG,
  // so a lent or transferred device never shows another dog's trail)
  // ---------------------------------------------------------

  const loadLatestLocation = async () => {
    if (!dog?.id) {
      setLoading(false);
      return;
    }

    try {
      // Latest reading of any kind, to know if the device is still sending
      const { data: latest } = await supabase
        .from('sensor_data')
        .select('timestamp_utc')
        .eq('dog_id', dog.id)
        .order('timestamp_utc', { ascending: false })
        .limit(1)
        .maybeSingle();

      setLastSeen(toMs(latest?.timestamp_utc));

      const { data, error } = await supabase
        .from('sensor_data')
        .select('*')
        .eq('dog_id', dog.id)
        .not('latitude', 'is', null)
        .not('longitude', 'is', null)
        .order('timestamp_utc', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) {
        console.log('GPS DATA ERROR:', error.message);
        return;
      }

      setSensor(data);
    } finally {
      setLoading(false);
    }
  };

  // ---------------------------------------------------------
  // Initial load
  // ---------------------------------------------------------

  useEffect(() => {
    loadLatestLocation();
  }, [dog?.id]);

  // ---------------------------------------------------------
  // Realtime GPS updates (by dog)
  // ---------------------------------------------------------

  useEffect(() => {
    if (!dog?.id) return;

    const channel = supabase
      .channel(`gps-${dog.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'sensor_data',
          filter: `dog_id=eq.${dog.id}`,
        },
        (payload) => {
          const newData = payload.new;

          // Any new reading means the device is on
          setLastSeen(toMs(newData.timestamp_utc) ?? Date.now());
          setNow(Date.now());

          // Only update map if GPS exists
          if (newData.latitude != null && newData.longitude != null) {
            setSensor(newData);
          }
        }
      )
      .subscribe((status) => {
        console.log('GPS Realtime:', status);
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [dog?.id]);

  // ---------------------------------------------------------
  // Loading
  // ---------------------------------------------------------

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.ink} />
        <Text style={styles.loadingText}>Loading location...</Text>
      </View>
    );
  }

  // ---------------------------------------------------------
  // No GPS
  // ---------------------------------------------------------

  if (!sensor || sensor.latitude == null || sensor.longitude == null) {
    return (
      <View style={styles.center}>
        <View style={[styles.emptyIcon, { backgroundColor: tones.beige.bg }]}>
          <Icon name="location-outline" size={40} color={tones.beige.pillText} />
        </View>
        <Text style={styles.emptyTitle}>Location unavailable</Text>
        <Text style={styles.emptyText}>
          Waiting for the device to send GPS data.
        </Text>
      </View>
    );
  }

  // ---------------------------------------------------------
  // Map
  // ---------------------------------------------------------

  const latitude = Number(sensor.latitude);
  const longitude = Number(sensor.longitude);

  const tone = tones.brand;

  // ---------------------------------------------------------
  // Live / No GPS fix / Offline status
  // ---------------------------------------------------------
  const locationAt = toMs(sensor.timestamp_utc);
  const seenAt = Math.max(lastSeen ?? 0, locationAt ?? 0) || null;
  const deviceOnline = seenAt != null && now - seenAt <= LIVE_WINDOW_MS;
  const locationFresh = locationAt != null && now - locationAt <= LIVE_WINDOW_MS;

  let status;
  if (deviceOnline && locationFresh) {
    status = { label: 'Live', bg: tone.pill, color: tone.pillText };
  } else if (deviceOnline) {
    // Device is sending readings but has no GPS fix (e.g. indoors)
    status = { label: 'No GPS fix', bg: 'rgba(0,0,0,0.06)', color: colors.muted };
  } else {
    status = { label: 'Offline', bg: 'rgba(0,0,0,0.06)', color: colors.muted };
  }

  const extras = [];
  if (sensor.satellites != null) extras.push(`${sensor.satellites} satellites`);
  if (sensor.altitude != null) {
    extras.push(`${Number(sensor.altitude).toFixed(1)} m altitude`);
  }

  return (
    <View style={styles.container}>
      <OsmMap
        style={styles.map}
        center={{ latitude, longitude }}
        zoom={16}
        markers={[
          {
            id: 'dog',
            latitude,
            longitude,
            color: colors.accent,
            title: dog?.name || 'Your Dog',
          },
        ]}
      />

      {/* Bottom pastel panel */}
      <Glass radius={30} intensity={60} style={StyleSheet.flatten([styles.infoPanel, { bottom: 20 + insets.bottom }])}>
        <View style={styles.panelTop}>
          <Text style={[styles.updated, { color: tone.sub }]} numberOfLines={1}>
            {sensor.timestamp_utc
              ? new Date(sensor.timestamp_utc).toLocaleString([], {
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                })
              : 'Unknown time'}
          </Text>
          <View style={[styles.pill, { backgroundColor: status.bg }]}>
            <Text style={[styles.pillText, { color: status.color }]}>{status.label}</Text>
          </View>
        </View>

        <Text style={[styles.dogName, { color: tone.text }]} numberOfLines={1}>
          {dog?.name || 'Your Dog'}
        </Text>

        {extras.length > 0 && (
          <Text style={[styles.extras, { color: tone.sub }]}>
            {extras.join('  •  ')}
          </Text>
        )}

        <View style={styles.tiles}>
          <View style={styles.tile}>
            <Text style={styles.tileLabel}>Latitude</Text>
            <Text style={styles.tileValue}>{latitude.toFixed(6)}</Text>
          </View>
          <View style={styles.tile}>
            <Text style={styles.tileLabel}>Longitude</Text>
            <Text style={styles.tileValue}>{longitude.toFixed(6)}</Text>
          </View>
        </View>
      </Glass>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.white,
  },
  map: {
    width: '100%',
    height: '100%',
  },

  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 30,
    backgroundColor: colors.white,
  },
  loadingText: {
    marginTop: 12,
    fontFamily: fonts.regular,
    color: colors.muted,
  },
  emptyIcon: {
    width: 96,
    height: 96,
    borderRadius: 48,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 18,
  },
  emptyTitle: {
    fontFamily: fonts.medium,
    fontSize: 22,
    color: colors.ink,
  },
  emptyText: {
    fontFamily: fonts.regular,
    textAlign: 'center',
    marginTop: 8,
    color: colors.muted,
  },

  infoPanel: {
    position: 'absolute',
    bottom: 20, // + safe area (set inline); no tab bar on this screen any more
    left: 20,
    right: 20,
    borderRadius: 30,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 16,
  },
  panelTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  updated: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 13,
    marginRight: 10,
  },
  pill: {
    paddingHorizontal: 14,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
  },
  pillText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    letterSpacing: 0.4,
  },
  dogName: {
    fontFamily: fonts.medium,
    fontSize: 26,
    marginTop: 14,
  },
  extras: {
    fontFamily: fonts.regular,
    fontSize: 13,
    marginTop: 2,
  },
  tiles: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },
  tile: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.6)',
    borderRadius: 18,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  tileLabel: {
    fontFamily: fonts.regular,
    fontSize: 12,
    letterSpacing: 0.6,
    color: colors.tileLabel,
  },
  tileValue: {
    fontFamily: fonts.medium,
    fontSize: 16,
    color: colors.ink,
    marginTop: 2,
  },
});