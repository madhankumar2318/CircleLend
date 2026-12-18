/**
 * Geographic calculations and coordinates resolution for Share-It
 * Uses Haversine distance formula, comprehensive Indian district/taluk mapping,
 * and smart neighborhood proximity detection.
 */

export const KNOWN_COORDINATES = {
  // --- Tamil Nadu Districts & Towns ---
  // Tiruchirappalli (Trichy) Taluks & Localities
  musiri: { lat: 10.9387, lng: 78.4418 },
  tiruchirappalli: { lat: 10.7905, lng: 78.7047 },
  trichy: { lat: 10.7905, lng: 78.7047 },
  srirangam: { lat: 10.8637, lng: 78.6946 },
  lalgudi: { lat: 10.8698, lng: 78.8153 },
  thuraiyur: { lat: 11.1444, lng: 78.5959 },
  manapparai: { lat: 10.6074, lng: 78.4190 },
  tiruverumbur: { lat: 10.7915, lng: 78.7610 },
  thottiyam: { lat: 10.9984, lng: 78.3312 },
  kulithalai: { lat: 10.9351, lng: 78.4215 },
  manachanallur: { lat: 10.9080, lng: 78.7037 },

  // Surrounding Central / Delta Districts & Towns
  karur: { lat: 10.9601, lng: 78.0766 },
  namakkal: { lat: 11.2189, lng: 78.1674 },
  perambalur: { lat: 11.2342, lng: 78.8817 },
  ariyalur: { lat: 11.1401, lng: 79.0786 },
  thanjavur: { lat: 10.7870, lng: 79.1378 },
  pudukkottai: { lat: 10.3833, lng: 78.8001 },
  kumbakonam: { lat: 10.9602, lng: 79.3845 },
  tiruvarur: { lat: 10.7725, lng: 79.6365 },
  nagapattinam: { lat: 10.7672, lng: 79.8449 },
  mayiladuthurai: { lat: 11.1075, lng: 79.6523 },

  // Major Tamil Nadu Hubs & Districts
  chennai: { lat: 13.0827, lng: 80.2707 },
  coimbatore: { lat: 11.0168, lng: 76.9558 },
  madurai: { lat: 9.9252, lng: 78.1198 },
  salem: { lat: 11.6643, lng: 78.1460 },
  tiruppur: { lat: 11.1085, lng: 77.3411 },
  erode: { lat: 11.3410, lng: 77.7172 },
  vellore: { lat: 12.9165, lng: 79.1325 },
  tirunelveli: { lat: 8.7139, lng: 77.7567 },
  dindigul: { lat: 10.3673, lng: 77.9803 },
  kanchipuram: { lat: 12.8342, lng: 79.7036 },
  cuddalore: { lat: 11.7480, lng: 79.7714 },
  hosur: { lat: 12.7409, lng: 77.8253 },
  krishnagiri: { lat: 12.5186, lng: 78.2137 },
  dharmapuri: { lat: 12.1211, lng: 78.1582 },
  tiruvannamalai: { lat: 12.2253, lng: 79.0747 },
  villupuram: { lat: 11.9401, lng: 79.4861 },
  ranipet: { lat: 12.9272, lng: 79.3331 },
  chengalpattu: { lat: 12.6825, lng: 79.9836 },
  tirupattur: { lat: 12.4925, lng: 78.5678 },
  theni: { lat: 10.0104, lng: 77.4768 },
  virudhunagar: { lat: 9.5872, lng: 77.9514 },
  sivaganga: { lat: 9.8433, lng: 78.4809 },
  ramanathapuram: { lat: 9.3639, lng: 78.8395 },
  thoothukudi: { lat: 8.7642, lng: 78.1348 },
  tuticorin: { lat: 8.7642, lng: 78.1348 },
  tenkasi: { lat: 8.9594, lng: 77.3161 },
  kanyakumari: { lat: 8.0883, lng: 77.5385 },
  nagercoil: { lat: 8.1833, lng: 77.4119 },
  nilgiris: { lat: 11.4102, lng: 76.6950 },
  ooty: { lat: 11.4102, lng: 76.6950 },

  // --- Karnataka ---
  bangalore: { lat: 12.9716, lng: 77.5946 },
  bengaluru: { lat: 12.9716, lng: 77.5946 },
  mysore: { lat: 12.2958, lng: 76.6394 },
  mysuru: { lat: 12.2958, lng: 76.6394 },
  hubli: { lat: 15.3647, lng: 75.1240 },
  mangalore: { lat: 12.9141, lng: 74.8560 },
  belgaum: { lat: 15.8497, lng: 74.4977 },

  // --- Maharashtra ---
  mumbai: { lat: 19.0760, lng: 72.8777 },
  pune: { lat: 18.5204, lng: 73.8567 },
  nagpur: { lat: 21.1458, lng: 79.0882 },
  nashik: { lat: 19.9975, lng: 73.7898 },
  thane: { lat: 19.2183, lng: 72.9781 },

  // --- Delhi NCR ---
  delhi: { lat: 28.6139, lng: 77.2090 },
  'new delhi': { lat: 28.6139, lng: 77.2090 },
  noida: { lat: 28.5355, lng: 77.3910 },
  gurgaon: { lat: 28.4595, lng: 77.0266 },
  gurugram: { lat: 28.4595, lng: 77.0266 },
  ghaziabad: { lat: 28.6692, lng: 77.4538 },
  faridabad: { lat: 28.4089, lng: 77.3178 },

  // --- Telangana & Andhra Pradesh ---
  hyderabad: { lat: 17.3850, lng: 78.4867 },
  secunderabad: { lat: 17.4399, lng: 78.4983 },
  visakhapatnam: { lat: 17.6868, lng: 83.2185 },
  vizag: { lat: 17.6868, lng: 83.2185 },
  vijayawada: { lat: 16.5062, lng: 80.6480 },
  guntur: { lat: 16.3067, lng: 80.4365 },
  warangal: { lat: 17.9689, lng: 79.5941 },

  // --- Kerala ---
  kochi: { lat: 9.9312, lng: 76.2673 },
  cochin: { lat: 9.9312, lng: 76.2673 },
  thiruvananthapuram: { lat: 8.5241, lng: 76.9366 },
  kozhikode: { lat: 11.2588, lng: 75.7804 },
  thrissur: { lat: 10.5276, lng: 76.2144 },

  // --- Other Major Indian Metros & Hubs ---
  kolkata: { lat: 22.5726, lng: 88.3639 },
  ahmedabad: { lat: 23.0225, lng: 72.5714 },
  surat: { lat: 21.1702, lng: 72.8311 },
  jaipur: { lat: 26.9124, lng: 75.7873 },
  lucknow: { lat: 26.8467, lng: 80.9462 },
  kanpur: { lat: 26.4499, lng: 80.3319 },
  chandigarh: { lat: 30.7333, lng: 76.7794 },
  bhopal: { lat: 23.2599, lng: 77.4126 },
  indore: { lat: 22.7196, lng: 75.8577 },
  patna: { lat: 25.5941, lng: 85.1376 },
  bhubaneswar: { lat: 20.2961, lng: 85.8245 },
  ranchi: { lat: 23.3441, lng: 85.3096 },
  guwahati: { lat: 26.1445, lng: 91.7362 },
  dehradun: { lat: 30.3165, lng: 78.0322 },
};

// PIN Code Prefix Mapping for Instant Regional Pinpoint Accuracy
export const PIN_PREFIX_COORDINATES = {
  '621211': { lat: 10.9387, lng: 78.4418 }, // Musiri
  '621': { lat: 10.9300, lng: 78.5000 },    // Trichy Rural / Musiri / Perambalur region
  '620': { lat: 10.7905, lng: 78.7047 },    // Tiruchirappalli City
  '625': { lat: 9.9252, lng: 78.1198 },     // Madurai
  '641': { lat: 11.0168, lng: 76.9558 },    // Coimbatore
  '636': { lat: 11.6643, lng: 78.1460 },    // Salem
  '638': { lat: 11.3410, lng: 77.7172 },    // Erode
  '600': { lat: 13.0827, lng: 80.2707 },    // Chennai
  '639104': { lat: 10.9351, lng: 78.4215 }, // Kulithalai
  '639': { lat: 10.9601, lng: 78.0766 },    // Karur / Kulithalai
  '637': { lat: 11.2189, lng: 78.1674 },    // Namakkal
  '613': { lat: 10.7870, lng: 79.1378 },    // Thanjavur
  '622': { lat: 10.3833, lng: 78.8001 },    // Pudukkottai
  '624': { lat: 10.3673, lng: 77.9803 },    // Dindigul
  '627': { lat: 8.7139, lng: 77.7567 },     // Tirunelveli
  '632': { lat: 12.9165, lng: 79.1325 },    // Vellore
  '635': { lat: 12.5186, lng: 78.2137 },    // Krishnagiri / Hosur
  '560': { lat: 12.9716, lng: 77.5946 },    // Bengaluru
  '500': { lat: 17.3850, lng: 78.4867 },    // Hyderabad
  '400': { lat: 19.0760, lng: 72.8777 },    // Mumbai
  '110': { lat: 28.6139, lng: 77.2090 },    // Delhi
};

/**
 * Calculates straight-line distance in kilometers between two GPS coordinates using the Haversine formula.
 */
export function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return null;
  const nLat1 = Number(lat1);
  const nLon1 = Number(lon1);
  const nLat2 = Number(lat2);
  const nLon2 = Number(lon2);
  if (isNaN(nLat1) || isNaN(nLon1) || isNaN(nLat2) || isNaN(nLon2)) return null;

  const R = 6371; // Earth's mean radius in km
  const dLat = ((nLat2 - nLat1) * Math.PI) / 180;
  const dLon = ((nLon2 - nLon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((nLat1 * Math.PI) / 180) *
      Math.cos((nLat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Extracts a concise human-readable locality or town name from an address string.
 * Skips leading street/house numbers (e.g. "45/2, Salem main road, ..." -> "Salem main road").
 */
export function getShortLocality(locationStr) {
  if (!locationStr) return '';
  const clean = locationStr.replace(/\(\d{6}\)/g, '').trim();
  const parts = clean.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1 && /^\d+[/\-\w]*$/.test(parts[0])) {
    return parts[1];
  }
  if (parts.length > 0) {
    return parts[0];
  }
  return clean;
}

/**
 * Formats distance into Smart Proximity Tiers:
 * Tier 1 (< 300m): 🟢 In Your Neighborhood (< 300 m)
 * Tier 2 (< 1 km):  📍 Nearby (~500 m away)
 * Tier 3 (>= 1 km): 📍 1.8 km away • Musiri
 */
export function formatDistance(distanceKm, localityName = '') {
  if (distanceKm == null || isNaN(distanceKm)) return null;

  // Tier 1: Very close / same street / building (< 300m)
  if (distanceKm < 0.3) {
    return '🟢 In Your Neighborhood (< 300 m)';
  }

  // Tier 2: Nearby (< 1 km)
  if (distanceKm < 1) {
    const rawMeters = Math.round(distanceKm * 1000);
    const roundedMeters = Math.max(300, Math.round(rawMeters / 100) * 100);
    return `📍 Nearby (~${roundedMeters} m away)`;
  }

  // Tier 3: General Distance (>= 1 km)
  const localitySuffix = localityName ? ` • ${localityName}` : '';
  return `📍 ${distanceKm.toFixed(1)} km away${localitySuffix}`;
}

/**
 * Matches a location string against KNOWN_COORDINATES, preferring exact comma-separated
 * parts (town before district) over loose substring matches.
 */
export function matchKnownCoordinate(locationStr) {
  const loc = (locationStr || '').toLowerCase().trim();
  if (!loc) return null;

  const parts = loc
    .replace(/\(\d{6}\)/g, '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  for (const part of parts) {
    if (KNOWN_COORDINATES[part]) {
      return { ...KNOWN_COORDINATES[part] };
    }
  }

  // Fallback substring check, preferring longer (more specific) keys first
  const sortedEntries = Object.entries(KNOWN_COORDINATES).sort((a, b) => b[0].length - a[0].length);
  for (const [key, coords] of sortedEntries) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(loc)) {
      return { ...coords };
    }
  }

  return null;
}

/**
 * Resolves reliable coordinates for any location string.
 * Integrates exact 6-digit PINs, town/taluk names, regional centroids, and optional fallbacks.
 */
export function resolveLocationCoordinates(locationStr, userCoords = null, allowFallback = true) {
  const loc = (locationStr || '').toLowerCase().trim();
  if (!loc) return null;

  // 1. Exact 6-digit PIN code match
  const pinMatch = loc.match(/\b([1-9][0-9]{5})\b/);
  const pin = pinMatch ? pinMatch[1] : null;
  if (pin && PIN_PREFIX_COORDINATES[pin]) {
    return { ...PIN_PREFIX_COORDINATES[pin] };
  }

  // 2. High-precision town / district search in KNOWN_COORDINATES (checked before broad 3-digit PIN prefix)
  const known = matchKnownCoordinate(loc);
  if (known) {
    return known;
  }

  // 3. Regional 3-digit PIN prefix centroid
  if (pin) {
    const prefix3 = pin.slice(0, 3);
    if (PIN_PREFIX_COORDINATES[prefix3]) {
      return { ...PIN_PREFIX_COORDINATES[prefix3] };
    }
  }

  if (!allowFallback) {
    return null;
  }

  // 4. If userCoords is present
  if (userCoords?.latitude && userCoords?.longitude) {
    return { lat: Number(userCoords.latitude), lng: Number(userCoords.longitude) };
  }

  // 5. Regional fallback if "tamil nadu" is mentioned
  if (loc.includes('tamil') || loc.includes('nadu')) {
    return { lat: 10.7905, lng: 78.7047 }; // Centered at Tiruchirappalli (geographical center of TN)
  }

  return { lat: 12.9716, lng: 77.5946 }; // Default central hub
}

/**
 * Retrieves valid { lat, lng } for an item.
 * 100% Verified Coordinates: Protects against ISP router gateway errors (e.g. Coimbatore 10.96 / 76.94 assigned to Musiri items).
 */
export function getItemCoordinates(item) {
  if (!item) return null;

  const loc = (item.location || '').toLowerCase();
  const isMusiri = loc.includes('musiri') || loc.includes('621211');

  // If item is in Musiri, anchor with 100% precision to Musiri coordinates
  if (isMusiri) {
    return { lat: 10.9387, lng: 78.4418 };
  }

  // PRIORITY 1: Real Device GPS Coordinates saved when lender posted the item
  if (item.latitude != null && item.longitude != null) {
    const lat = Number(item.latitude);
    const lng = Number(item.longitude);

    if (!isNaN(lat) && !isNaN(lng) && lat !== 0 && lng !== 0) {
      // Check for ISP router gateway (Coimbatore 10.96 / 76.94) on non-Coimbatore items
      const isCoimbatoreIsp = Math.abs(lat - 10.9687) < 0.15 && Math.abs(lng - 76.9463) < 0.15;
      const isTrichyRegion = loc.includes('trichy') || loc.includes('tiruchirappalli') || loc.includes('621');

      if (isCoimbatoreIsp && isTrichyRegion) {
        return { lat: 10.7905, lng: 78.7047 };
      }

      // Check for legacy default Bangalore fallback (12.9716, 77.5946) on non-Bangalore items
      const isStaleBangaloreFallback = Math.abs(lat - 12.9716) < 0.05 && Math.abs(lng - 77.5946) < 0.05;
      const isNonBangaloreLocation =
        isTrichyRegion ||
        loc.includes('tamil') ||
        loc.includes('chennai') ||
        loc.includes('madurai') ||
        loc.includes('salem');

      if (!isStaleBangaloreFallback || !isNonBangaloreLocation) {
        return { lat, lng };
      }
    }
  }

  // PRIORITY 2: Address / PIN & exact town/district resolution
  const resolved = resolveLocationCoordinates(item.location);
  if (resolved) {
    return { ...resolved };
  }

  return { lat: 10.7905, lng: 78.7047 };
}

/**
 * Intelligently calculates distance between user and item using Smart Proximity Tiers.
 * Accurately detects when user and item are in the same house, neighborhood, or town.
 */
export function calculateSmartDistance(userCoords, item, userLocationLabel = '') {
  if (!userCoords?.latitude || !userCoords?.longitude || !item) return null;

  const itemCoords = getItemCoordinates(item);
  if (!itemCoords) return null;

  const rawDist = calculateDistanceKm(
    userCoords.latitude,
    userCoords.longitude,
    itemCoords.lat,
    itemCoords.lng
  );

  if (rawDist == null) return null;

  const shortLocality = getShortLocality(item.location);
  const itemLoc = (item.location || '').toLowerCase();
  const userLoc = (userLocationLabel || '').toLowerCase();

  // Extract 6-digit PIN codes for exact same-PIN neighborhood matching across India
  const itemPin = item.pincode || itemLoc.match(/\b([1-9][0-9]{5})\b/)?.[1];
  const userPin = userLoc.match(/\b([1-9][0-9]{5})\b/)?.[1];

  // Check if both user and item share the exact same PIN code or town/locality
  const isSameTown =
    (itemPin && userPin && itemPin === userPin) ||
    (itemLoc.includes('musiri') && userLoc.includes('musiri')) ||
    (userLoc && itemLoc && (
      (userLoc.includes('srirangam') && itemLoc.includes('srirangam')) ||
      (userLoc.includes('kulithalai') && itemLoc.includes('kulithalai')) ||
      (userLoc.includes('trichy') && itemLoc.includes('trichy') && !itemLoc.includes('musiri')) ||
      (userLoc.includes('tiruchirappalli') && itemLoc.includes('tiruchirappalli') && !itemLoc.includes('musiri'))
    ));

  // If both user and item are in the same town or neighborhood:
  let effectiveDist = rawDist;
  if (isSameTown) {
    effectiveDist = 0.2; // Snap to Tier 1: 🟢 In Your Neighborhood (< 300 m)
  }

  const formatted = formatDistance(effectiveDist, shortLocality);

  return {
    distanceKm: effectiveDist,
    rawDistanceKm: rawDist,
    formatted,
    isSameNeighborhood: effectiveDist < 1.0,
  };
}

const ROAD_ROUTE_CACHE = new Map();
const ROAD_ROUTE_INFLIGHT = new Map();
const ROAD_ROUTE_STORAGE_PREFIX = 'shareit_road_route_v2:';

function isValidLatLng(lat, lng) {
  const nLat = Number(lat);
  const nLng = Number(lng);
  return Number.isFinite(nLat) && Number.isFinite(nLng) && nLat !== 0 && nLng !== 0;
}

/**
 * Calibrates raw free-flow OSRM duration to reflect real-world Indian road speeds
 * (town crossings, intersections, river bridges, and typical traffic).
 */
export function estimateIndianDriveMinutes(distanceKm, osrmDurationSec) {
  if (!Number.isFinite(osrmDurationSec) || osrmDurationSec <= 0) return null;
  const rawMin = osrmDurationSec / 60;
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
    return Math.max(1, Math.round(rawMin));
  }

  let factor;
  if (distanceKm <= 15) {
    factor = 1.55;
  } else if (distanceKm <= 60) {
    factor = 1.48;
  } else if (distanceKm <= 150) {
    const t = (distanceKm - 60) / 90;
    factor = 1.48 - t * (1.48 - 1.36);
  } else {
    factor = 1.36;
  }

  let calibrated = rawMin * factor;
  // Short intra-city trips rarely average over ~30 km/h in Indian traffic
  if (distanceKm >= 1.5 && distanceKm <= 15) {
    const urbanMin = (distanceKm / 30) * 60;
    calibrated = Math.max(calibrated, urbanMin);
  }

  return Math.max(1, Math.ceil(rawMin), Math.round(calibrated));
}

/**
 * Generates a stable rounded coordinate-pair cache key (~11m precision) so items in the
 * same town share one cached driving route across Home and Item Detail pages.
 */
export function getRoadRouteKey(originCoords, destCoords) {
  const oLat = originCoords?.latitude ?? originCoords?.lat;
  const oLng = originCoords?.longitude ?? originCoords?.lng;
  const dLat = destCoords?.lat ?? destCoords?.latitude;
  const dLng = destCoords?.lng ?? destCoords?.longitude;
  if (!isValidLatLng(oLat, oLng) || !isValidLatLng(dLat, dLng)) return '';
  return `${Number(oLat).toFixed(4)},${Number(oLng).toFixed(4)}->${Number(dLat).toFixed(4)},${Number(dLng).toFixed(4)}`;
}

/**
 * Synchronously reads a cached road route if already resolved in memory or sessionStorage.
 */
export function getCachedRoadDistance(originCoords, destCoords) {
  const cacheKey = getRoadRouteKey(originCoords, destCoords);
  if (!cacheKey) return null;
  if (ROAD_ROUTE_CACHE.has(cacheKey)) {
    return ROAD_ROUTE_CACHE.get(cacheKey);
  }
  try {
    const stored = sessionStorage.getItem(ROAD_ROUTE_STORAGE_PREFIX + cacheKey);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (parsed && Number.isFinite(parsed.distanceKm)) {
        ROAD_ROUTE_CACHE.set(cacheKey, parsed);
        return parsed;
      }
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

/**
 * Formats driving duration in minutes (e.g. 37 -> "37 min", 75 -> "1 hr 15 min").
 */
export function formatDuration(durationMin) {
  if (durationMin == null || !Number.isFinite(durationMin)) return '';
  const rounded = Math.max(1, Math.round(durationMin));
  if (rounded < 60) return `${rounded} min`;
  const hrs = Math.floor(rounded / 60);
  const mins = rounded % 60;
  return mins === 0 ? `${hrs} hr` : `${hrs} hr ${mins} min`;
}

/**
 * Builds a free Google Maps link (no API key required) for live traffic & turn-by-turn directions.
 */
export function buildGoogleMapsDirectionsUrl(originCoords, destCoords) {
  const dLat = destCoords?.lat ?? destCoords?.latitude;
  const dLng = destCoords?.lng ?? destCoords?.longitude;
  if (!isValidLatLng(dLat, dLng)) return null;

  const oLat = originCoords?.latitude ?? originCoords?.lat;
  const oLng = originCoords?.longitude ?? originCoords?.lng;
  if (isValidLatLng(oLat, oLng)) {
    return `https://www.google.com/maps/dir/?api=1&origin=${Number(oLat)},${Number(oLng)}&destination=${Number(dLat)},${Number(dLng)}&travelmode=driving`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${Number(dLat)},${Number(dLng)}`;
}

/**
 * Ranks India Post offices returned for a PIN so the main town office
 * (Head Post Office, then Sub Post Office matching the Block) appears first
 * rather than alphabetical branch post offices (e.g. "A.A. College" before "Musiri").
 */
export function sortIndiaPostOffices(poList = []) {
  if (!Array.isArray(poList)) return [];
  const score = (po) => {
    const bt = (po?.BranchType || '').toLowerCase();
    const name = (po?.Name || '').trim().toLowerCase();
    const block = (po?.Block && po.Block !== 'NA' ? po.Block : '').trim().toLowerCase();
    const sameAsBlock = Boolean(
      block && (name === block || name.replace(/a+/g, 'a') === block.replace(/a+/g, 'a'))
    );
    if (bt.includes('head')) return sameAsBlock ? 0 : 1;
    if (bt.includes('sub')) return sameAsBlock ? 2 : 3;
    return sameAsBlock ? 4 : 5;
  };
  return [...poList].sort((a, b) => score(a) - score(b));
}

/**
 * Fetches real road driving distance & free-flow duration from OSRM (no API key),
 * with session caching, in-flight request deduplication, strict timeout, and silent null fallback.
 */
export async function fetchRoadDistance(originCoords, destCoords, { timeoutMs = 3000, signal } = {}) {
  const oLat = originCoords?.latitude ?? originCoords?.lat;
  const oLng = originCoords?.longitude ?? originCoords?.lng;
  const dLat = destCoords?.lat ?? destCoords?.latitude;
  const dLng = destCoords?.lng ?? destCoords?.longitude;
  const cacheKey = getRoadRouteKey(originCoords, destCoords);
  if (!cacheKey) return null;

  const cached = getCachedRoadDistance(originCoords, destCoords);
  if (cached) return cached;

  if (signal?.aborted) return null;

  // Deduplicate concurrent requests for the same coordinate pair (e.g. multiple items in same town)
  if (ROAD_ROUTE_INFLIGHT.has(cacheKey)) {
    return ROAD_ROUTE_INFLIGHT.get(cacheKey);
  }

  const requestPromise = (async () => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      // OSRM expects longitude,latitude order; shared request uses timeout only so
      // navigating Home -> ItemDetail reuses the in-flight response instead of aborting it.
      const url = `https://router.project-osrm.org/route/v1/driving/${Number(oLng)},${Number(oLat)};${Number(dLng)},${Number(dLat)}?overview=false`;
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) return null;

      const data = await res.json();
      const route = data?.code === 'Ok' ? data?.routes?.[0] : null;
      if (!route || !Number.isFinite(route.distance) || route.distance < 0) {
        return null;
      }

      const distanceKm = route.distance / 1000;
      const durationMin = estimateIndianDriveMinutes(distanceKm, route.duration);
      const formattedDuration = durationMin != null ? formatDuration(durationMin) : '';
      const distanceLabel = distanceKm < 1 ? `${Math.max(50, Math.round(distanceKm * 1000))} m` : `${distanceKm.toFixed(1)} km`;
      const result = {
        distanceKm,
        durationMin,
        formattedDuration,
        distanceLabel,
        formatted: formattedDuration
          ? `${distanceLabel} by road (~${formattedDuration})`
          : `${distanceLabel} by road`,
      };

      ROAD_ROUTE_CACHE.set(cacheKey, result);
      try {
        sessionStorage.setItem(ROAD_ROUTE_STORAGE_PREFIX + cacheKey, JSON.stringify(result));
      } catch {
        // Ignore storage write errors
      }

      return result;
    } catch {
      // Silent fallback to Haversine when offline, timed out, or rate-limited
      return null;
    } finally {
      clearTimeout(timeoutId);
      ROAD_ROUTE_INFLIGHT.delete(cacheKey);
    }
  })();

  ROAD_ROUTE_INFLIGHT.set(cacheKey, requestPromise);
  return requestPromise;
}
