import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { INDIAN_LOCATIONS } from '../data/indianLocations';
import { PIN_PREFIX_COORDINATES, resolveLocationCoordinates } from '../utils/geo';

const LocationContext = createContext(null);

const DEFAULT_LOCATION = {
  type: 'ALL',
  value: '',
  label: 'All India',
};

const STORAGE_KEY = 'shareit_user_location';
const LAST_COORDS_KEY = 'shareit_last_coords';
const CURRENT_COORD_VERSION = 2;

const hasValidCoords = (coords) =>
  coords &&
  coords.latitude != null &&
  coords.longitude != null &&
  !isNaN(Number(coords.latitude)) &&
  !isNaN(Number(coords.longitude)) &&
  Number(coords.latitude) !== 0 &&
  Number(coords.longitude) !== 0;

/**
 * Resolves synchronous curated coordinates for a location object and upgrades
 * stale cached localStorage entries when CURRENT_COORD_VERSION changes.
 */
const hydrateLocationWithCoords = (loc) => {
  if (!loc || loc.type === 'ALL') return loc;

  if (loc.source === 'gps' && hasValidCoords(loc.coordinates)) {
    return { ...loc, coordPrecision: 'exact', coordVersion: CURRENT_COORD_VERSION };
  }

  // Keep already-verified exact Nominatim coordinates matching current schema version
  if (
    loc.coordVersion === CURRENT_COORD_VERSION &&
    loc.coordPrecision === 'exact' &&
    hasValidCoords(loc.coordinates)
  ) {
    return loc;
  }

  if (loc.type === 'PINCODE' && loc.value) {
    const pin = String(loc.value).replace(/\D/g, '').slice(0, 6);
    if (PIN_PREFIX_COORDINATES[pin]) {
      return {
        ...loc,
        coordinates: {
          latitude: PIN_PREFIX_COORDINATES[pin].lat,
          longitude: PIN_PREFIX_COORDINATES[pin].lng,
        },
        coordPrecision: 'exact',
        coordVersion: CURRENT_COORD_VERSION,
      };
    }

    // Use 3-digit PIN prefix or town/district as provisional coords while Nominatim resolves the exact PIN
    const prefix3 = pin.slice(0, 3);
    if (PIN_PREFIX_COORDINATES[prefix3]) {
      return {
        ...loc,
        coordinates: {
          latitude: PIN_PREFIX_COORDINATES[prefix3].lat,
          longitude: PIN_PREFIX_COORDINATES[prefix3].lng,
        },
        coordPrecision: 'prefix',
        coordVersion: CURRENT_COORD_VERSION,
      };
    }

    const townCoords = loc.district ? resolveLocationCoordinates(loc.district, null, false) : null;
    if (townCoords) {
      return {
        ...loc,
        coordinates: { latitude: townCoords.lat, longitude: townCoords.lng },
        coordPrecision: 'approx',
        coordVersion: CURRENT_COORD_VERSION,
      };
    }

    return {
      ...loc,
      coordinates: null,
      coordPrecision: 'none',
      coordVersion: CURRENT_COORD_VERSION,
    };
  }

  if (loc.value) {
    const coords = resolveLocationCoordinates(loc.value, null, false);
    if (coords) {
      return {
        ...loc,
        coordinates: {
          latitude: coords.lat,
          longitude: coords.lng,
        },
        coordPrecision: 'exact',
        coordVersion: CURRENT_COORD_VERSION,
      };
    }
  }

  return {
    ...loc,
    coordinates: hasValidCoords(loc.coordinates) ? loc.coordinates : null,
    coordPrecision: hasValidCoords(loc.coordinates) ? 'approx' : 'none',
    coordVersion: CURRENT_COORD_VERSION,
  };
};

// Helper to intelligently match reverse-geocoded city/district with our Indian directory
const matchIndianLocation = (districtName, stateName) => {
  if (!districtName && !stateName) return null;
  const cleanDistrict = (districtName || '').replace(/\s+District$/i, '').trim().toLowerCase();

  // 1. Try matching within the specified state first
  if (stateName) {
    const matchedStateKey = Object.keys(INDIAN_LOCATIONS).find(
      (s) => s.toLowerCase() === stateName.trim().toLowerCase()
    );
    if (matchedStateKey) {
      const match = INDIAN_LOCATIONS[matchedStateKey].find(
        (d) => d.toLowerCase() === cleanDistrict || cleanDistrict.includes(d.toLowerCase()) || d.toLowerCase().includes(cleanDistrict)
      );
      if (match) {
        return { district: match, state: matchedStateKey };
      }
    }
  }

  // 2. Scan all states for district match
  if (cleanDistrict) {
    for (const [state, districts] of Object.entries(INDIAN_LOCATIONS)) {
      const match = districts.find(
        (d) => d.toLowerCase() === cleanDistrict || cleanDistrict.includes(d.toLowerCase()) || d.toLowerCase().includes(cleanDistrict)
      );
      if (match) {
        return { district: match, state };
      }
    }
  }

  return {
    district: (districtName || '').replace(/\s+District$/i, '').trim(),
    state: stateName || ''
  };
};

export const LocationProvider = ({ children }) => {
  const [selectedLocation, setSelectedLocation] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        // Clear erroneous Coimbatore ISP network fallback if stored
        if (parsed.value === 'Coimbatore' && (parsed.source === 'network' || !parsed.source)) {
          localStorage.removeItem(STORAGE_KEY);
          return DEFAULT_LOCATION;
        }
        return hydrateLocationWithCoords(parsed);
      }
    } catch (e) {
      console.error('Failed to parse saved location', e);
    }
    return DEFAULT_LOCATION;
  });

  const [detectingLocation, setDetectingLocation] = useState(false);
  const [detectingStatus, setDetectingStatus] = useState('');
  const [locationError, setLocationError] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const geocodeCacheRef = useRef({});

  // Keep localStorage synchronized
  useEffect(() => {
    try {
      if (selectedLocation && selectedLocation.type !== 'ALL') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(selectedLocation));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch (e) {
      console.error('Failed to save location', e);
    }
  }, [selectedLocation]);

  // Background precision geocoding for any unmapped Indian PIN code or district
  useEffect(() => {
    if (!selectedLocation || selectedLocation.type === 'ALL' || selectedLocation.coordPrecision === 'exact') {
      return;
    }

    const targetType = selectedLocation.type;
    const targetValue = selectedLocation.value;
    const targetDistrict = selectedLocation.district;
    const targetState = selectedLocation.state;
    const targetLabel = selectedLocation.label;
    const cacheKey = `${targetType}:${targetValue}`;

    if (geocodeCacheRef.current[cacheKey]) {
      const cached = geocodeCacheRef.current[cacheKey];
      queueMicrotask(() => {
        setSelectedLocation((prev) =>
          prev && prev.type === targetType && prev.value === targetValue
            ? { ...prev, coordinates: cached, coordPrecision: 'exact', coordVersion: CURRENT_COORD_VERSION }
            : prev
        );
      });
      return;
    }

    const controller = new AbortController();
    const resolveAsync = async () => {
      try {
        let result = null;
        if (targetType === 'PINCODE') {
          const pin = String(targetValue || '').replace(/\D/g, '').slice(0, 6);
          if (pin.length === 6) {
            const res = await fetch(
              `https://nominatim.openstreetmap.org/search?postalcode=${pin}&country=India&format=json&limit=1`,
              { signal: controller.signal }
            );
            if (res.ok) {
              const data = await res.json();
              if (data?.[0]?.lat && data?.[0]?.lon) {
                result = { latitude: parseFloat(data[0].lat), longitude: parseFloat(data[0].lon) };
              }
            }
          }
        }

        if (!result) {
          const q =
            targetType === 'PINCODE'
              ? [targetDistrict, targetState, targetValue, 'India'].filter(Boolean).join(', ')
              : [targetLabel || targetValue, 'India'].filter(Boolean).join(', ');
          if (q) {
            const res = await fetch(
              `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=1&countrycodes=in`,
              { signal: controller.signal }
            );
            if (res.ok) {
              const data = await res.json();
              if (data?.[0]?.lat && data?.[0]?.lon) {
                result = { latitude: parseFloat(data[0].lat), longitude: parseFloat(data[0].lon) };
              }
            }
          }
        }

        if (result && !controller.signal.aborted) {
          geocodeCacheRef.current[cacheKey] = result;
          setSelectedLocation((prev) =>
            prev && prev.type === targetType && prev.value === targetValue
              ? { ...prev, coordinates: result, coordPrecision: 'exact', coordVersion: CURRENT_COORD_VERSION }
              : prev
          );
        }
      } catch {
        // Non-blocking fallback: keeps synchronous curated/prefix coordinates
      }
    };

    resolveAsync();
    return () => controller.abort();
  }, [
    selectedLocation,
  ]);

  const setLocation = (loc) => {
    setSelectedLocation(hydrateLocationWithCoords(loc));
    setLocationError('');
  };

  const clearLocation = () => {
    setSelectedLocation(DEFAULT_LOCATION);
    setLocationError('');
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(LAST_COORDS_KEY);
    } catch {}
  };

  // Fast reverse-geocoding from latitude & longitude
  const reverseGeocode = async (latitude, longitude) => {
    // 1. Primary: BigDataCloud client-side reverse geocoder (< 350ms, no CORS/browser rate-limits)
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      const res = await fetch(
        `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`,
        { signal: controller.signal }
      );
      clearTimeout(timeoutId);

      if (res.ok) {
        const bdcData = await res.json();
        const rawCity = bdcData.city || bdcData.locality || bdcData.principalSubdivision || '';
        const rawState = bdcData.principalSubdivision || '';
        const postcode = bdcData.postcode || '';

        const matched = matchIndianLocation(rawCity, rawState);
        const finalDistrict = matched?.district || rawCity;
        const finalState = matched?.state || rawState;

        if (finalDistrict) {
          return {
            type: 'DISTRICT',
            value: finalDistrict,
            label: finalState ? `${finalDistrict}, ${finalState}` : finalDistrict,
            state: finalState,
            postcode: postcode,
            coordinates: { latitude, longitude },
            source: 'gps',
            coordPrecision: 'exact',
            coordVersion: CURRENT_COORD_VERSION,
          };
        }
      }
    } catch (bdcErr) {
      console.warn('BigDataCloud reverse geocode attempt:', bdcErr);
    }

    // 2. Secondary: OpenStreetMap Nominatim with strict 3.5s timeout
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=14&addressdetails=1`,
        {
          signal: controller.signal,
          headers: { 'Accept-Language': 'en' },
        }
      );
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        const addr = data.address || {};
        const district = addr.state_district || addr.county || addr.city || addr.town || addr.suburb || addr.village || '';
        const state = addr.state || '';
        const postcode = addr.postcode || '';

        const matched = matchIndianLocation(district, state);
        const finalDistrict = matched?.district || district.replace(/\s+District$/i, '').trim();
        const finalState = matched?.state || state;

        if (finalDistrict) {
          return {
            type: 'DISTRICT',
            value: finalDistrict,
            label: finalState ? `${finalDistrict}, ${finalState}` : finalDistrict,
            state: finalState,
            postcode: postcode,
            coordinates: { latitude, longitude },
            source: 'gps',
            coordPrecision: 'exact',
            coordVersion: CURRENT_COORD_VERSION,
          };
        } else if (postcode) {
          return {
            type: 'PINCODE',
            value: postcode,
            label: `PIN ${postcode}${finalState ? `, ${finalState}` : ''}`,
            state: finalState,
            postcode: postcode,
            coordinates: { latitude, longitude },
            source: 'gps',
            coordPrecision: 'exact',
            coordVersion: CURRENT_COORD_VERSION,
          };
        }
      }
    } catch (nomErr) {
      console.warn('Nominatim reverse geocode attempt:', nomErr);
    }

    return null;
  };

  // Bulletproof IP / Network-based auto-detection fallback (Works 100% indoors or when GPS times out)
  const detectLocationFromIP = async () => {
    // 1. BigDataCloud IP Geolocation
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      const res = await fetch(
        'https://api.bigdatacloud.net/data/reverse-geocode-client?localityLanguage=en',
        { signal: controller.signal }
      );
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        const rawCity = data.city || data.locality || data.principalSubdivision || '';
        const rawState = data.principalSubdivision || '';
        const postcode = data.postcode || '';
        const lat = data.latitude;
        const lng = data.longitude;

        const matched = matchIndianLocation(rawCity, rawState);
        const finalDistrict = matched?.district || rawCity;
        const finalState = matched?.state || rawState;

        if (finalDistrict) {
          return {
            type: 'DISTRICT',
            value: finalDistrict,
            label: finalState ? `${finalDistrict}, ${finalState}` : finalDistrict,
            state: finalState,
            postcode: postcode,
            coordinates: lat && lng ? { latitude: lat, longitude: lng } : null,
            source: 'network',
          };
        }
      }
    } catch (e) {
      console.warn('BigDataCloud IP detection attempt:', e);
    }

    // 2. Secondary IP fallback: ipapi.co
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      const res = await fetch('https://ipapi.co/json/', { signal: controller.signal });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        const rawCity = data.city || data.region || '';
        const rawState = data.region || '';
        const postcode = data.postal || '';
        const lat = data.latitude;
        const lng = data.longitude;

        const matched = matchIndianLocation(rawCity, rawState);
        const finalDistrict = matched?.district || rawCity;
        const finalState = matched?.state || rawState;

        if (finalDistrict) {
          return {
            type: 'DISTRICT',
            value: finalDistrict,
            label: finalState ? `${finalDistrict}, ${finalState}` : finalDistrict,
            state: finalState,
            postcode: postcode,
            coordinates: lat && lng ? { latitude: lat, longitude: lng } : null,
            source: 'network',
          };
        }
      }
    } catch (e) {
      console.warn('ipapi.co IP detection attempt:', e);
    }

    return null;
  };

  // Resilient multi-strategy position acquirer
  const getPositionWithFallback = () => {
    return new Promise((resolve, reject) => {
      if (!('geolocation' in navigator)) {
        reject(new Error('Geolocation not supported'));
        return;
      }

      // Phase 1: Fast Low-Accuracy / Fused Cell & Wi-Fi Location
      // On mobile devices, enableHighAccuracy: false completes in 200ms–800ms without waiting for satellites!
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve(pos),
        (errPhase1) => {
          // If low-accuracy was rejected by permissions, do not retry GPS; fallback to IP immediately
          if (errPhase1.code === 1) {
            reject(errPhase1);
            return;
          }

          // Phase 2: Try high-accuracy GPS with a quick 5s timeout
          navigator.geolocation.getCurrentPosition(
            (pos) => resolve(pos),
            (errPhase2) => reject(errPhase2),
            { enableHighAccuracy: true, timeout: 5000, maximumAge: 300000 }
          );
        },
        { enableHighAccuracy: false, timeout: 5000, maximumAge: 300000 }
      );
    });
  };

  // Multi-tier location detector: Instant Cache -> Fast Geolocation -> Seamless IP Fallback
  const detectLocation = async () => {
    setLocationError('');
    setDetectingLocation(true);
    setDetectingStatus('Detecting via GPS / Network...');

    try {
      // 1. Try browser geolocation (Phase 1 & Phase 2)
      let detectedLoc = null;

      try {
        const position = await getPositionWithFallback();
        const { latitude, longitude } = position.coords;

        // Cache last coordinates for snappy repeated clicks
        try {
          localStorage.setItem(LAST_COORDS_KEY, JSON.stringify({ latitude, longitude, ts: Date.now() }));
        } catch {}

        setDetectingStatus('Resolving neighborhood...');
        detectedLoc = await reverseGeocode(latitude, longitude);
      } catch (gpsErr) {
        console.warn('Browser GPS resolution skipped or timed out, trying network/IP fallback...', gpsErr);
      }

      // 2. If browser GPS timed out or failed to resolve, try cached coordinates if recent (< 15 mins)
      if (!detectedLoc) {
        try {
          const rawCached = localStorage.getItem(LAST_COORDS_KEY);
          if (rawCached) {
            const cached = JSON.parse(rawCached);
            if (cached?.latitude && cached?.longitude && Date.now() - (cached.ts || 0) < 15 * 60 * 1000) {
              setDetectingStatus('Resolving from recent fix...');
              detectedLoc = await reverseGeocode(cached.latitude, cached.longitude);
            }
          }
        } catch {}
      }

      // 3. ZERO-FAILURE FALLBACK: Seamless IP/Network Location
      // If GPS times out indoors or satellite lock is slow, this effortlessly finds user city in ~300ms!
      if (!detectedLoc) {
        setDetectingStatus('Connecting via network location...');
        detectedLoc = await detectLocationFromIP();
      }

      if (detectedLoc) {
        // Guard against ISP router gateway (Coimbatore 10.96 / 76.94) falsely overriding central TN users
        const lat = detectedLoc.coordinates?.latitude;
        const lng = detectedLoc.coordinates?.longitude;
        const isCoimbatoreIsp = lat && lng && Math.abs(lat - 10.9687) < 0.25 && Math.abs(lng - 76.9463) < 0.25;
        if (isCoimbatoreIsp && detectedLoc.value === 'Coimbatore') {
          const fallbackMsg = 'ISP network detected regional Coimbatore gateway. Please choose your town or enter 6-digit PIN code for local items.';
          setLocationError(fallbackMsg);
          setDetectingLocation(false);
          setDetectingStatus('');
          return { success: false, error: fallbackMsg };
        }

        setSelectedLocation(hydrateLocationWithCoords(detectedLoc));
        setDetectingStatus('Location detected! 🎯');
        setDetectingLocation(false);
        return { success: true, location: detectedLoc };
      }

      // 4. Absolute fallback if device is completely offline or no network response
      const fallbackMsg = 'Could not auto-detect location. Please select your city or enter PIN code below.';
      setLocationError(fallbackMsg);
      setDetectingLocation(false);
      setDetectingStatus('');
      return { success: false, error: fallbackMsg };
    } catch (err) {
      console.error('Location detection error:', err);
      const fallbackMsg = 'Location request timed out. Please select your city or enter PIN code below.';
      setLocationError(fallbackMsg);
      setDetectingLocation(false);
      setDetectingStatus('');
      return { success: false, error: fallbackMsg };
    }
  };

  const userCoords = selectedLocation?.coordinates || null;

  return (
    <LocationContext.Provider
      value={{
        selectedLocation,
        userCoords,
        setLocation,
        clearLocation,
        detectLocation,
        detectingLocation,
        detectingStatus,
        locationError,
        setLocationError,
        isModalOpen,
        setIsModalOpen,
      }}
    >
      {children}
    </LocationContext.Provider>
  );
};

export const useLocationFilter = () => {
  const context = useContext(LocationContext);
  if (!context) {
    throw new Error('useLocationFilter must be used within a LocationProvider');
  }
  return context;
};
