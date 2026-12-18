import React, { useState, useEffect, useRef } from 'react';
import { INDIAN_LOCATIONS } from '../data/indianLocations';
import { sortIndiaPostOffices } from '../utils/geo';
import { MapPin, Loader2, Search, CheckCircle2, X } from 'lucide-react';

const matchDistrictInState = (stateKey, rawDistrict) => {
  if (!rawDistrict) return '';
  const cleaned = rawDistrict.replace(/\s+district$/i, '').trim();
  const list = INDIAN_LOCATIONS[stateKey] || [];
  return (
    list.find(
      (d) =>
        d.toLowerCase() === cleaned.toLowerCase() ||
        d.toLowerCase().split('(')[0].trim() === cleaned.toLowerCase()
    ) || cleaned
  );
};

const matchStateKey = (rawState) => {
  if (!rawState) return '';
  const cleaned = rawState.trim().toLowerCase();
  return Object.keys(INDIAN_LOCATIONS).find((s) => s.toLowerCase() === cleaned) || rawState.trim();
};

/**
 * Merges town/locality suggestions while eliminating un-pinned duplicates when
 * a PIN-verified entry with the same name already exists.
 */
const dedupeTownCandidates = (candidates) => {
  const byName = new Map();
  const extras = [];

  candidates.forEach((cand) => {
    const name = (cand?.name || '').trim();
    if (!name) return;
    const key = name.toLowerCase();
    const cleanPin = /^\d{6}$/.test(cand.pincode || '') ? cand.pincode : '';
    const normalized = { ...cand, name, pincode: cleanPin };

    const existing = byName.get(key);
    if (!existing) {
      byName.set(key, normalized);
      return;
    }

    // Drop any un-pinned duplicate if either entry has a PIN; merge coordinates if helpful
    if (!existing.pincode && cleanPin) {
      byName.set(key, {
        ...normalized,
        lat: normalized.lat ?? existing.lat ?? null,
        lng: normalized.lng ?? existing.lng ?? null,
      });
      return;
    }
    if (existing.pincode && !cleanPin) {
      byName.set(key, {
        ...existing,
        lat: existing.lat ?? normalized.lat ?? null,
        lng: existing.lng ?? normalized.lng ?? null,
      });
      return;
    }
    if (existing.pincode === cleanPin) {
      byName.set(key, {
        ...existing,
        lat: existing.lat ?? normalized.lat ?? null,
        lng: existing.lng ?? normalized.lng ?? null,
      });
      return;
    }
    // Distinct 6-digit PINs sharing the exact same locality name
    if (!extras.some((e) => e.name.toLowerCase() === key && e.pincode === cleanPin)) {
      extras.push(normalized);
    }
  });

  return [...byName.values(), ...extras];
};

/**
 * Unified Indian pickup/community location picker supporting:
 * 1. Direct 6-digit PIN lookup (auto-fills State, District & all local POs under that PIN)
 * 2. Manual State + District selection with live Town / Area / Locality search
 *    (India Post + OpenStreetMap Nominatim) plus free-form typing so no town is ever missing.
 */
const IndianLocationPicker = ({
  locationData,
  setLocationData,
  selectedLocation,
  isOpen = true,
  variant = 'item', // 'item' | 'wishlist'
  onCoordsResolved,
}) => {
  const [pincodeLoading, setPincodeLoading] = useState(false);
  const [pincodeMessage, setPincodeMessage] = useState('');
  const [pinPostOffices, setPinPostOffices] = useState([]);
  const [filterPinByTyping, setFilterPinByTyping] = useState(false);
  const [districtHubs, setDistrictHubs] = useState([]);
  const [townSearchResults, setTownSearchResults] = useState([]);
  const [townSearchLoading, setTownSearchLoading] = useState(false);
  const [isTownDropdownOpen, setIsTownDropdownOpen] = useState(false);

  const townContainerRef = useRef(null);
  const didPrefillRef = useRef(false);

  // Close town suggestions when clicking outside
  useEffect(() => {
    const handleOutside = (e) => {
      if (townContainerRef.current && !townContainerRef.current.contains(e.target)) {
        setIsTownDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Reset prefill guard when modal closes
  useEffect(() => {
    if (!isOpen) {
      didPrefillRef.current = false;
    }
  }, [isOpen]);

  const lookupPincode = async (pin, preferredArea = null) => {
    if (!pin || pin.length !== 6) return;
    setPincodeLoading(true);
    try {
      const response = await fetch(`https://api.postalpincode.in/pincode/${pin}`);
      const data = await response.json();

      if (data && data[0]?.Status === 'Success' && data[0]?.PostOffice?.length > 0) {
        const sortedPOs = sortIndiaPostOffices(data[0].PostOffice);
        const firstPO = sortedPOs[0];

        const matchedState = matchStateKey(firstPO.State || '');
        const matchedDistrict = matchDistrictInState(matchedState, firstPO.District || '');

        const poNames = [...new Set(sortedPOs.map((po) => po.Name).filter(Boolean))];
        setPinPostOffices(
          poNames.map((name) => ({
            name,
            pincode: pin,
            district: matchedDistrict,
            state: matchedState,
          }))
        );
        setFilterPinByTyping(false);

        const bestPO = preferredArea || poNames[0] || '';
        setLocationData((prev) => ({
          ...prev,
          pincode: pin,
          state: matchedState,
          district: matchedDistrict,
          area: bestPO || prev.area,
        }));

        if (!preferredArea) {
          setPincodeMessage(
            variant === 'wishlist'
              ? `✅ Verified: ${bestPO ? `${bestPO}, ` : ''}${matchedDistrict}, ${matchedState} (${pin})`
              : `✅ Verified: ${matchedDistrict}, ${matchedState}`
          );
        }
      } else if (!preferredArea) {
        setPincodeMessage('⚠️ Invalid Indian PIN code. Please check.');
      }
    } catch {
      if (!preferredArea) {
        setPincodeMessage('⚠️ Could not verify PIN code online. You can type your town below.');
      }
    } finally {
      setPincodeLoading(false);
    }
  };

  // Pre-fill once from active header location filter
  useEffect(() => {
    if (!isOpen || didPrefillRef.current) return;
    if (!selectedLocation || selectedLocation.type === 'ALL') return;
    didPrefillRef.current = true;

    if (selectedLocation.type === 'PINCODE' && selectedLocation.value) {
      const pin = String(selectedLocation.value).replace(/\D/g, '').slice(0, 6);
      if (pin.length === 6) {
        queueMicrotask(() => {
          setLocationData((prev) => ({ ...prev, pincode: pin }));
          lookupPincode(pin);
        });
        return;
      }
    }

    if (selectedLocation.state) {
      const cleanDist = matchDistrictInState(
        selectedLocation.state,
        selectedLocation.district || selectedLocation.value || ''
      );
      queueMicrotask(() => {
        setLocationData((prev) => ({
          ...prev,
          state: selectedLocation.state,
          district: cleanDist || prev.district,
        }));
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, selectedLocation]);

  // Load initial India Post district-hub names when district is chosen without a PIN
  useEffect(() => {
    const dist = locationData.district?.trim();
    if (!dist || locationData.pincode?.length === 6) {
      return undefined;
    }
    const cleanQuery = dist.replace(/\([^)]*\)/g, '').trim();
    if (!cleanQuery) return undefined;

    const controller = new AbortController();
    fetch(`https://api.postalpincode.in/postoffice/${encodeURIComponent(cleanQuery)}`, {
      signal: controller.signal,
    })
      .then((res) => res.json())
      .then((data) => {
        if (controller.signal.aborted) return;
        if (Array.isArray(data) && data[0]?.Status === 'Success' && Array.isArray(data[0].PostOffice)) {
          const items = [];
          const seen = new Set();
          data[0].PostOffice.forEach((po) => {
            if (locationData.state && po.State?.toLowerCase() !== locationData.state.toLowerCase()) {
              return;
            }
            const name = (po.Block && po.Block !== 'NA' ? po.Block : po.Name || '').trim();
            if (!name || seen.has(name.toLowerCase())) return;
            seen.add(name.toLowerCase());
            items.push({
              name,
              pincode: po.Pincode || '',
              district: matchDistrictInState(locationData.state, po.District || dist),
              state: matchStateKey(po.State || locationData.state),
            });
          });
          setDistrictHubs(items.sort((a, b) => a.name.localeCompare(b.name)));
        } else {
          setDistrictHubs([]);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setDistrictHubs([]);
      });

    return () => controller.abort();
  }, [locationData.district, locationData.state, locationData.pincode]);

  // Live pan-India town/locality search as user types in Town / Area / Locality (2+ chars)
  useEffect(() => {
    const query = locationData.area?.trim() || '';
    const dist = locationData.district?.trim() || '';
    const st = locationData.state?.trim() || '';

    if (!isTownDropdownOpen || query.length < 2 || locationData.pincode?.length === 6) {
      return undefined;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setTownSearchLoading(true);
      try {
        const cleanDist = dist.replace(/\([^)]*\)/g, '').trim();
        const nomQuery = [query, cleanDist, st, 'India'].filter(Boolean).join(', ');

        const [postRes, nomRes] = await Promise.allSettled([
          fetch(`https://api.postalpincode.in/postoffice/${encodeURIComponent(query)}`, {
            signal: controller.signal,
          }).then((r) => (r.ok ? r.json() : null)),
          fetch(
            `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(nomQuery)}&format=json&addressdetails=1&limit=6&countrycodes=in`,
            { signal: controller.signal, headers: { 'Accept-Language': 'en' } }
          ).then((r) => (r.ok ? r.json() : null)),
        ]);

        if (controller.signal.aborted) return;

        const rawCandidates = [];

        // 1. OpenStreetMap Nominatim matches (places/boundaries/localities; ignore road/highway names)
        if (nomRes.status === 'fulfilled' && Array.isArray(nomRes.value)) {
          nomRes.value.forEach((place) => {
            if (place.class === 'highway' || place.type === 'road') return;
            const addr = place.address || {};
            const townName = (
              place.name ||
              addr.town ||
              addr.city ||
              addr.village ||
              addr.suburb ||
              ''
            ).trim();
            const rawDist = (addr.state_district || addr.county || addr.city || '').replace(/\s+district$/i, '').trim();
            const rawState = (addr.state || '').trim();
            if (!townName) return;
            const distVariants = dist
              .toLowerCase()
              .replace(/[()]/g, ',')
              .split(',')
              .map((w) => w.trim())
              .filter(Boolean);
            const districtMatches =
              !dist ||
              !rawDist ||
              distVariants.some(
                (v) => rawDist.toLowerCase().includes(v) || v.includes(rawDist.toLowerCase())
              );
            if (!districtMatches) {
              return;
            }
            rawCandidates.push({
              name: townName,
              pincode: /^\d{6}$/.test(addr.postcode || '') ? addr.postcode : '',
              district: rawDist || cleanDist,
              state: rawState || st,
              lat: place.lat ? parseFloat(place.lat) : null,
              lng: place.lon ? parseFloat(place.lon) : null,
            });
          });
        }

        // 2. India Post town/post-office matches (accurate PIN codes across India)
        if (postRes.status === 'fulfilled' && Array.isArray(postRes.value) && postRes.value[0]?.Status === 'Success') {
          const poList = postRes.value[0].PostOffice || [];
          const sortedPOs = [...poList].sort((a, b) => {
            const aMatch = cleanDist && a.District?.toLowerCase() === cleanDist.toLowerCase() ? 0 : 1;
            const bMatch = cleanDist && b.District?.toLowerCase() === cleanDist.toLowerCase() ? 0 : 1;
            return aMatch - bMatch;
          });
          sortedPOs.slice(0, 10).forEach((po) => {
            const poDistrict = (po.District || '').trim();
            const poState = (po.State || '').trim();
            if (st && poState && poState.toLowerCase() !== st.toLowerCase()) return;
            if (cleanDist && poDistrict && poDistrict.toLowerCase() !== cleanDist.toLowerCase()) return;
            rawCandidates.push({
              name: (po.Name || '').trim(),
              pincode: po.Pincode || '',
              district: poDistrict,
              state: poState,
            });
          });
        }

        const merged = dedupeTownCandidates(rawCandidates);

        // Prefer entries that match query closely and include a verified PIN code
        merged.sort((a, b) => {
          const aExact = a.name.toLowerCase().startsWith(query.toLowerCase()) ? 0 : 1;
          const bExact = b.name.toLowerCase().startsWith(query.toLowerCase()) ? 0 : 1;
          if (aExact !== bExact) return aExact - bExact;
          return (b.pincode ? 1 : 0) - (a.pincode ? 1 : 0);
        });

        setTownSearchResults(merged.slice(0, 10));
      } catch {
        if (!controller.signal.aborted) {
          setTownSearchResults([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setTownSearchLoading(false);
        }
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [locationData.area, locationData.district, locationData.state, locationData.pincode, isTownDropdownOpen]);

  const handlePincodeChange = (e) => {
    const pin = e.target.value.replace(/\D/g, '').slice(0, 6);
    setLocationData((prev) => ({ ...prev, pincode: pin }));
    setPincodeMessage('');
    setPinPostOffices([]);
    setFilterPinByTyping(false);
    setTownSearchResults([]);

    if (pin.length === 6) {
      lookupPincode(pin);
    }
  };

  const handleStateChange = (e) => {
    const selectedState = e.target.value;
    setLocationData((prev) => ({
      ...prev,
      state: selectedState,
      district: '',
      area: '',
      pincode: '',
    }));
    setPincodeMessage('');
    setPinPostOffices([]);
    setDistrictHubs([]);
    setTownSearchResults([]);
  };

  const handleDistrictChange = (e) => {
    const selectedDistrict = e.target.value;
    setLocationData((prev) => ({
      ...prev,
      district: selectedDistrict,
      area: '',
      pincode: '',
    }));
    setPincodeMessage('');
    setPinPostOffices([]);
    setTownSearchResults([]);
  };

  const handlePickTownSuggestion = (sug) => {
    const nextState = matchStateKey(sug.state || locationData.state);
    const nextDistrict = matchDistrictInState(nextState, sug.district || locationData.district);
    setLocationData((prev) => ({
      ...prev,
      area: sug.name,
      district: nextDistrict || prev.district,
      state: nextState || prev.state,
      pincode: sug.pincode || prev.pincode,
    }));
    if (sug.pincode) {
      setPincodeMessage(`✅ Auto-filled PIN ${sug.pincode} for ${sug.name}`);
      if (/^\d{6}$/.test(sug.pincode)) {
        lookupPincode(sug.pincode, sug.name);
      }
    }
    if (sug.lat && sug.lng && onCoordsResolved) {
      onCoordsResolved({ lat: sug.lat, lng: sug.lng });
    }
    setIsTownDropdownOpen(false);
  };

  const availableDistricts = INDIAN_LOCATIONS[locationData.state] || [];
  const areaQuery = (locationData.area || '').trim().toLowerCase();

  // Combine PIN POs (if 6-digit PIN), live town search hits, and matching district hubs
  const displayedSuggestions = (() => {
    if (locationData.pincode?.length === 6 && pinPostOffices.length > 0) {
      return filterPinByTyping && areaQuery
        ? pinPostOffices.filter((p) => p.name.toLowerCase().includes(areaQuery))
        : pinPostOffices;
    }
    if (areaQuery.length >= 2) {
      const matchingHubs = districtHubs.filter((h) => h.name.toLowerCase().includes(areaQuery));
      return dedupeTownCandidates([...townSearchResults, ...matchingHubs]).slice(0, 10);
    }
    return districtHubs.slice(0, 12);
  })();

  const previewAddress =
    variant === 'wishlist'
      ? [
          locationData.area,
          locationData.landmark,
          locationData.district,
          locationData.state,
          locationData.pincode ? `(${locationData.pincode})` : '',
        ]
          .filter(Boolean)
          .join(', ')
      : '';

  return (
    <div
      className={
        variant === 'wishlist'
          ? 'p-4 bg-slate-50 dark:bg-slate-800/40 border border-gray-200 dark:border-slate-800 rounded-2xl space-y-3.5'
          : 'p-5 bg-slate-50/80 dark:bg-slate-950/50 border border-gray-200 dark:border-slate-800 rounded-2xl space-y-4'
      }
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-gray-800 dark:text-gray-200">
          <MapPin className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <span>{variant === 'wishlist' ? 'Your Location in India 🇮🇳 *' : 'Pickup / Handover Location 🇮🇳 *'}</span>
        </div>
        <span className="text-[10px] text-gray-400 hidden sm:inline">6-digit PIN required (auto-fills details)</span>
      </div>

      {/* PIN Code Lookup */}
      <div>
        <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
          {variant === 'wishlist'
            ? '6-Digit PIN Code (Auto-Fills City & Town, e.g. 621211) *'
            : '6-Digit Indian PIN Code (Auto-Fills State, District & Town) *'}
        </label>
        <div className="relative">
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            required
            pattern="^[1-9][0-9]{5}$"
            title="Please enter a valid 6-digit Indian PIN code (e.g. 621211)"
            value={locationData.pincode}
            onChange={handlePincodeChange}
            placeholder="Enter 6-digit PIN code *"
            className="w-full pl-3.5 pr-10 py-2.5 bg-white dark:bg-slate-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 rounded-xl border border-gray-300 dark:border-slate-700 text-xs font-semibold focus:ring-2 focus:ring-emerald-500 outline-none tracking-wider"
          />
          <div className="absolute right-3 top-2.5">
            {pincodeLoading ? (
              <Loader2 className="w-4 h-4 animate-spin text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Search className="w-4 h-4 text-gray-400" />
            )}
          </div>
        </div>
        {pincodeMessage && (
          <p
            className={`text-[11px] mt-1 font-medium ${
              pincodeMessage.includes('✅')
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-amber-700 dark:text-amber-400'
            }`}
          >
            {pincodeMessage}
          </p>
        )}
      </div>

      {/* State and District Dropdowns */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">State / UT *</label>
          <select
            value={locationData.state}
            onChange={handleStateChange}
            required
            className="w-full px-3 py-2.5 bg-white dark:bg-slate-800 text-gray-900 dark:text-gray-100 rounded-xl border border-gray-300 dark:border-slate-700 text-xs focus:ring-2 focus:ring-emerald-500 outline-none font-medium"
          >
            <option value="">-- Choose State / UT * --</option>
            {locationData.state && !INDIAN_LOCATIONS[locationData.state] && (
              <option value={locationData.state}>{locationData.state}</option>
            )}
            {Object.keys(INDIAN_LOCATIONS).map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
            District / City *
          </label>
          <select
            value={locationData.district}
            onChange={handleDistrictChange}
            required
            disabled={!locationData.state}
            className="w-full px-3 py-2.5 bg-white dark:bg-slate-800 text-gray-900 dark:text-gray-100 rounded-xl border border-gray-300 dark:border-slate-700 text-xs focus:ring-2 focus:ring-emerald-500 outline-none font-medium disabled:bg-gray-100 dark:disabled:bg-slate-800/50 disabled:text-gray-400"
          >
            <option value="">{locationData.state ? '-- Choose District * --' : '-- Choose State First --'}</option>
            {locationData.district && !availableDistricts.includes(locationData.district) && (
              <option value={locationData.district}>{locationData.district}</option>
            )}
            {[...availableDistricts]
              .sort((a, b) => a.localeCompare(b))
              .map((dist) => (
                <option key={dist} value={dist}>
                  {dist}
                </option>
              ))}
          </select>
        </div>
      </div>

      {/* Town / Area / Locality Combobox (Search any town OR type freely) & Landmark */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div ref={townContainerRef} className="relative">
          <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
            Town / Area / Locality *
          </label>
          <div className="relative">
            <input
              type="text"
              value={locationData.area}
              onFocus={() => {
                setFilterPinByTyping(false);
                setIsTownDropdownOpen(true);
              }}
              onChange={(e) => {
                setFilterPinByTyping(true);
                setLocationData((prev) => ({ ...prev, area: e.target.value }));
                setIsTownDropdownOpen(true);
              }}
              placeholder={
                locationData.district
                  ? 'Type your town (e.g. Musiri, Lalgudi)...'
                  : 'Select District first or type town'
              }
              required={variant === 'item'}
              className="w-full pl-3 pr-8 py-2.5 bg-white dark:bg-slate-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 rounded-xl border border-gray-300 dark:border-slate-700 text-xs focus:ring-2 focus:ring-emerald-500 outline-none font-medium"
            />
            <div className="absolute right-2.5 top-2.5 flex items-center">
              {townSearchLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
              ) : (
                locationData.area && (
                  <button
                    type="button"
                    onClick={() => {
                      setFilterPinByTyping(true);
                      setLocationData((prev) => ({ ...prev, area: '' }));
                      setIsTownDropdownOpen(true);
                    }}
                    className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 p-0.5"
                    title="Clear town"
                    aria-label="Clear town"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )
              )}
            </div>
          </div>

          {isTownDropdownOpen && (displayedSuggestions.length > 0 || (areaQuery.length >= 2 && !townSearchLoading)) && (
            <div className="absolute left-0 right-0 top-full mt-1.5 z-30 max-h-52 overflow-y-auto rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl divide-y divide-gray-100 dark:divide-slate-800">
              {displayedSuggestions.map((sug, idx) => (
                <button
                  key={`${sug.name}-${sug.pincode || idx}`}
                  type="button"
                  onClick={() => handlePickTownSuggestion(sug)}
                  className="w-full px-3 py-2 text-left text-xs hover:bg-emerald-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2 transition"
                >
                  <span className="font-semibold text-gray-800 dark:text-gray-100 truncate">{sug.name}</span>
                  <span className="text-[10px] text-gray-400 dark:text-gray-500 shrink-0">
                    {sug.pincode ? (
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {sug.pincode}
                      </span>
                    ) : (
                      sug.district
                    )}
                  </span>
                </button>
              ))}
              {areaQuery.length >= 2 &&
                !displayedSuggestions.some((s) => s.name.toLowerCase() === areaQuery) && (
                  <button
                    type="button"
                    onClick={() => setIsTownDropdownOpen(false)}
                    className="w-full px-3 py-2 text-left text-[11px] bg-slate-50 dark:bg-slate-800/60 hover:bg-emerald-50 dark:hover:bg-slate-800 text-emerald-700 dark:text-emerald-300 font-semibold transition"
                  >
                    Use "{locationData.area.trim()}"
                  </button>
                )}
            </div>
          )}
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
            {variant === 'wishlist' ? 'Street / Landmark (Optional)' : 'Landmark / Street / Gate (Optional)'}
          </label>
          <input
            type="text"
            value={locationData.landmark}
            onChange={(e) => setLocationData((prev) => ({ ...prev, landmark: e.target.value }))}
            placeholder={
              variant === 'wishlist' ? 'E.g. Near Bus Stand / Temple' : 'Enter landmark or street (optional)'
            }
            className="w-full px-3 py-2.5 bg-white dark:bg-slate-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 rounded-xl border border-gray-300 dark:border-slate-700 text-xs focus:ring-2 focus:ring-emerald-500 outline-none"
          />
        </div>
      </div>

      {/* Live Address Preview Pill for Wishlist */}
      {previewAddress && (
        <div className="pt-1 flex items-center gap-1.5 text-[11px] text-gray-600 dark:text-gray-300 bg-white dark:bg-slate-900/80 p-2.5 rounded-xl border border-gray-200 dark:border-slate-700">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
          <span className="truncate">
            Neighbors will see:{' '}
            <strong className="text-emerald-700 dark:text-emerald-300 font-semibold">{previewAddress}</strong>
          </span>
        </div>
      )}
    </div>
  );
};

export default IndianLocationPicker;
