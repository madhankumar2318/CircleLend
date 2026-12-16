import React, { useState, useMemo, useEffect } from 'react';
import { useLocationFilter } from '../context/LocationContext';
import { useScrollLock } from '../hooks/useScrollLock';
import { INDIAN_LOCATIONS } from '../data/indianLocations';
import { 
  MapPin, 
  Search, 
  X, 
  Check, 
  Globe2 
} from 'lucide-react';

const POPULAR_HUBS = [
  { city: 'Tiruchirappalli', state: 'Tamil Nadu' },
  { city: 'Chennai', state: 'Tamil Nadu' },
  { city: 'Madurai', state: 'Tamil Nadu' },
  { city: 'Salem', state: 'Tamil Nadu' },
  { city: 'Coimbatore', state: 'Tamil Nadu' },
  { city: 'Bengaluru', state: 'Karnataka' },
  { city: 'Hyderabad', state: 'Telangana' },
  { city: 'Mumbai', state: 'Maharashtra' },
  { city: 'Delhi', state: 'Delhi (NCT)' },
  { city: 'Kochi', state: 'Kerala' },
];

const LocationModal = () => {
  const {
    isModalOpen,
    setIsModalOpen,
    selectedLocation,
    setLocation,
    clearLocation,
  } = useLocationFilter();
  useScrollLock(Boolean(isModalOpen));

  const [searchQuery, setSearchQuery] = useState('');
  const [pinLookup, setPinLookup] = useState({
    query: '',
    place: '',
    meta: null,
    status: 'idle', // 'idle' | 'found' | 'invalid' | 'error'
  });

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!/^\d{6}$/.test(trimmed)) {
      return;
    }
    let cancelled = false;
    fetch(`https://api.postalpincode.in/pincode/${trimmed}`)
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        const entry = Array.isArray(data) ? data[0] : null;
        const poList = entry?.Status === 'Success' && entry?.PostOffice;
        const po = Array.isArray(poList)
          ? poList.find((p) => p.BranchType === 'Sub Post Office' || p.BranchType === 'Head Post Office') || poList[0]
          : null;
        if (po) {
          const rawName = (po.Name || '').replace(/\s+(S\.O|B\.O|H\.O)\.?$/i, '').trim();
          const town = rawName || (po.Block && po.Block !== 'NA' ? po.Block : '');
          const parts = [town, po.District, po.State].filter(Boolean);
          setPinLookup({
            query: trimmed,
            place: [...new Set(parts)].join(', '),
            meta: {
              town,
              district: po.District || '',
              state: po.State || '',
            },
            status: 'found',
          });
        } else {
          setPinLookup({
            query: trimmed,
            place: '',
            meta: null,
            status: entry?.Status === 'Error' ? 'invalid' : 'error',
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPinLookup({
            query: trimmed,
            place: '',
            meta: null,
            status: 'error',
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [searchQuery]);

  // Separate district-wide entries from specific city/town PIN entries so searching
  // "Tiruchirappalli" offers both whole-district browsing and PIN-only filtering.
  const { districtEntries, pinEntries } = useMemo(() => {
    const districts = [];
    const seenDistricts = new Set();
    Object.entries(INDIAN_LOCATIONS).forEach(([state, stateDistricts]) => {
      stateDistricts.forEach((d) => {
        const key = d.toLowerCase();
        if (!seenDistricts.has(key)) {
          seenDistricts.add(key);
          districts.push({
            kind: 'district',
            district: d,
            displayName: d,
            state,
            pincode: null,
          });
        }
      });
    });

    const pins = [
      // Regional & Tamil Nadu PINs
      { kind: 'pincode', district: 'Musiri', displayName: 'Musiri', parentDistrict: 'Tiruchirappalli', state: 'Tamil Nadu', pincode: '621211' },
      { kind: 'pincode', district: 'Tiruchirappalli', displayName: 'Tiruchirappalli City', parentDistrict: 'Tiruchirappalli', state: 'Tamil Nadu', pincode: '620001' },
      { kind: 'pincode', district: 'Srirangam', displayName: 'Srirangam', parentDistrict: 'Tiruchirappalli', state: 'Tamil Nadu', pincode: '620006' },
      { kind: 'pincode', district: 'Lalgudi', displayName: 'Lalgudi', parentDistrict: 'Tiruchirappalli', state: 'Tamil Nadu', pincode: '621601' },
      { kind: 'pincode', district: 'Thuraiyur', displayName: 'Thuraiyur', parentDistrict: 'Tiruchirappalli', state: 'Tamil Nadu', pincode: '621010' },
      { kind: 'pincode', district: 'Manapparai', displayName: 'Manapparai', parentDistrict: 'Tiruchirappalli', state: 'Tamil Nadu', pincode: '621306' },
      { kind: 'pincode', district: 'Kulithalai', displayName: 'Kulithalai', parentDistrict: 'Karur', state: 'Tamil Nadu', pincode: '639104' },
      { kind: 'pincode', district: 'Chennai', displayName: 'Chennai GPO', parentDistrict: 'Chennai', state: 'Tamil Nadu', pincode: '600001' },
      { kind: 'pincode', district: 'Coimbatore', displayName: 'Coimbatore City', parentDistrict: 'Coimbatore', state: 'Tamil Nadu', pincode: '641001' },
      { kind: 'pincode', district: 'Madurai', displayName: 'Madurai City', parentDistrict: 'Madurai', state: 'Tamil Nadu', pincode: '625001' },
      { kind: 'pincode', district: 'Salem', displayName: 'Salem City', parentDistrict: 'Salem', state: 'Tamil Nadu', pincode: '636001' },
      { kind: 'pincode', district: 'Erode', displayName: 'Erode City', parentDistrict: 'Erode', state: 'Tamil Nadu', pincode: '638001' },
      { kind: 'pincode', district: 'Karur', displayName: 'Karur City', parentDistrict: 'Karur', state: 'Tamil Nadu', pincode: '639001' },
      { kind: 'pincode', district: 'Thanjavur', displayName: 'Thanjavur City', parentDistrict: 'Thanjavur', state: 'Tamil Nadu', pincode: '613001' },
      // Pan-India Metro PINs
      { kind: 'pincode', district: 'New Delhi', displayName: 'New Delhi GPO', parentDistrict: 'New Delhi', state: 'Delhi (NCT)', pincode: '110001' },
      { kind: 'pincode', district: 'Mumbai', displayName: 'Mumbai GPO', parentDistrict: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
      { kind: 'pincode', district: 'Pune', displayName: 'Pune City', parentDistrict: 'Pune', state: 'Maharashtra', pincode: '411001' },
      { kind: 'pincode', district: 'Hyderabad', displayName: 'Hyderabad GPO', parentDistrict: 'Hyderabad', state: 'Telangana', pincode: '500001' },
      { kind: 'pincode', district: 'Bengaluru', displayName: 'Bengaluru GPO', parentDistrict: 'Bengaluru', state: 'Karnataka', pincode: '560001' },
      { kind: 'pincode', district: 'Kochi', displayName: 'Kochi City', parentDistrict: 'Kochi', state: 'Kerala', pincode: '682001' },
      { kind: 'pincode', district: 'Kolkata', displayName: 'Kolkata GPO', parentDistrict: 'Kolkata', state: 'West Bengal', pincode: '700001' },
      { kind: 'pincode', district: 'Ahmedabad', displayName: 'Ahmedabad GPO', parentDistrict: 'Ahmedabad', state: 'Gujarat', pincode: '380001' },
      { kind: 'pincode', district: 'Jaipur', displayName: 'Jaipur GPO', parentDistrict: 'Jaipur', state: 'Rajasthan', pincode: '302001' },
    ];

    return { districtEntries: districts, pinEntries: pins };
  }, []);

  const filteredDistricts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return [];
    const isDigitsOnly = /^\d+$/.test(query);
    if (isDigitsOnly) {
      // Wait until at least 3 PIN digits are entered before showing PIN suggestions
      if (query.length < 3) return [];
      return pinEntries
        .filter((item) => item.pincode && item.pincode.startsWith(query))
        .slice(0, 10);
    }
    const matchingDistricts = districtEntries.filter(
      (item) =>
        item.district.toLowerCase().includes(query) ||
        item.state.toLowerCase().includes(query)
    );
    const matchingPins = pinEntries.filter(
      (item) =>
        item.displayName.toLowerCase().includes(query) ||
        item.district.toLowerCase().includes(query) ||
        (item.parentDistrict && item.parentDistrict.toLowerCase().includes(query)) ||
        item.state.toLowerCase().includes(query)
    );
    return [...matchingDistricts, ...matchingPins].slice(0, 10);
  }, [districtEntries, pinEntries, searchQuery]);

  if (!isModalOpen) return null;

  const handleSelect = (district, state, pincode = null, parentDistrict = null) => {
    if (pincode) {
      setLocation({
        type: 'PINCODE',
        value: pincode,
        label: `${district} (${pincode})`,
        state,
        district,
        parentDistrict: parentDistrict || undefined,
      });
    } else {
      setLocation({
        type: 'DISTRICT',
        value: district,
        label: `${district} (District)`,
        state,
        district,
      });
    }
    setIsModalOpen(false);
    setSearchQuery('');
  };

  const handleSelectHub = (hub) => {
    handleSelect(hub.city, hub.state);
  };

  const trimmedQuery = searchQuery.trim();
  const isShortPinDigits = /^\d{1,2}$/.test(trimmedQuery);
  const isPartialPin = /^\d{3,5}$/.test(trimmedQuery);
  const isFullPin = /^\d{6}$/.test(trimmedQuery);
  const activePinLookup = isFullPin && pinLookup.query === trimmedQuery ? pinLookup : null;
  const pinPlace = activePinLookup?.place || '';
  const pinMeta = activePinLookup?.meta || null;
  const pinLookupStatus = !isFullPin ? 'idle' : activePinLookup ? activePinLookup.status : 'loading';

  const handleSelectPincode = (pin) => {
    const resolvedLabel = pinMeta?.town ? `${pinMeta.town} (${pin})` : `PIN ${pin}`;
    setLocation({
      type: 'PINCODE',
      value: pin,
      label: resolvedLabel,
      district: pinMeta?.town || pinMeta?.district || undefined,
      parentDistrict: pinMeta?.district || undefined,
      state: pinMeta?.state || undefined,
    });
    setIsModalOpen(false);
    setSearchQuery('');
  };

  return (
    <div className="fixed inset-0 !mt-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm overscroll-contain animate-fade-in">
      <div 
        className="bg-white dark:bg-slate-900 w-full max-w-lg rounded-3xl border border-gray-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh] transition-all"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 sm:p-6 border-b border-gray-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 sm:p-2.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
              <MapPin className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-gray-900 dark:text-white">
                Select Your Location
              </h2>
              <p className="text-[11px] sm:text-xs text-gray-500 dark:text-gray-400">
                Discover items available for lending in your neighborhood 🇮🇳
              </p>
            </div>
          </div>
          <button
            onClick={() => setIsModalOpen(false)}
            className="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 rounded-xl hover:bg-gray-100 dark:hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 sm:space-y-6 flex-1">
          {/* Direct Search Input */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
              Search by Town, City, District, or 6-Digit PIN Code
            </label>
            <div className="relative">
              <Search className="absolute left-3.5 top-3 text-gray-400 w-4 h-4" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="E.g. Tiruchirappalli, Madurai, Chennai, 620001..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none text-sm text-gray-800 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 transition"
                autoFocus
              />
            </div>

            {/* Numeric PIN guidance & live 6-digit lookup */}
            {isShortPinDigits && (
              <p className="mt-1.5 px-1 text-[11px] text-gray-500 dark:text-gray-400">
                Type at least 3 digits to see PIN suggestions, or enter a full 6-digit PIN code.
              </p>
            )}

            {isPartialPin && (
              <p className="mt-1.5 px-1 text-[11px] text-emerald-700 dark:text-emerald-400">
                Keep typing all 6 digits ({trimmedQuery.length}/6) to look up any Indian PIN code.
              </p>
            )}

            {isFullPin && (
              pinLookupStatus === 'invalid' ? (
                <div className="w-full mt-2 p-2.5 text-left text-xs bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 font-medium rounded-xl border border-amber-300 dark:border-amber-800">
                  No Indian post office found for PIN <strong className="font-mono">{trimmedQuery}</strong>. Please check the digits.
                </div>
              ) : (
                <button
                  onClick={() => handleSelectPincode(trimmedQuery)}
                  disabled={pinLookupStatus === 'loading'}
                  className="w-full mt-2 p-2.5 text-left text-xs bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-medium rounded-xl border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 disabled:opacity-75 transition flex items-center justify-between gap-2"
                >
                  <span>
                    {pinLookupStatus === 'loading' ? (
                      <>Looking up PIN <strong className="font-mono">{trimmedQuery}</strong>...</>
                    ) : pinPlace ? (
                      <>
                        <strong className="font-bold">{pinPlace}</strong> ({trimmedQuery})
                      </>
                    ) : (
                      <>Filter items matching PIN code: <strong className="font-mono">{trimmedQuery}</strong></>
                    )}
                  </span>
                  {pinLookupStatus !== 'loading' && <span className="font-bold whitespace-nowrap">Apply &rarr;</span>}
                </button>
              )
            )}

            {/* Autocomplete Search Dropdown */}
            {filteredDistricts.length > 0 && (
              <div className="mt-2 max-h-48 overflow-y-auto rounded-xl border border-gray-200 dark:border-slate-800 divide-y divide-gray-100 dark:divide-slate-800 bg-white dark:bg-slate-900 shadow-lg">
                {filteredDistricts.map((item) => (
                  <button
                    key={item.pincode ? `pin-${item.pincode}` : `dist-${item.state}-${item.district}`}
                    onClick={() => handleSelect(item.district, item.state, item.pincode, item.parentDistrict)}
                    className="w-full px-4 py-2.5 text-left text-xs hover:bg-emerald-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2 group transition"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-gray-800 dark:text-gray-100">
                        {item.displayName || item.district}
                      </span>
                      {item.pincode && (
                        <span className="ml-1.5 text-emerald-600 dark:text-emerald-400 font-mono font-bold">
                          ({item.pincode})
                        </span>
                      )}
                      <span className="text-gray-400 dark:text-gray-500 ml-1.5">
                        • {item.state}
                      </span>
                    </div>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap flex-shrink-0 ${
                        item.pincode
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {item.pincode ? 'PIN Only' : 'Whole District'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Popular Hubs / 1-Click Quick Chips */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
              Quick Selection & Popular Hubs
            </div>
            <div className="flex flex-wrap gap-2">
              {POPULAR_HUBS.map((hub) => {
                const isCurrent =
                  (hub.pincode && selectedLocation?.value === hub.pincode) ||
                  (selectedLocation?.value?.toLowerCase() === hub.city.toLowerCase());

                return (
                  <button
                    key={hub.city}
                    onClick={() => handleSelectHub(hub)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium transition flex items-center gap-1.5 ${
                      isCurrent
                        ? 'bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-500/50'
                        : 'bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-slate-700 border border-transparent dark:border-slate-700/50'
                    }`}
                  >
                    <MapPin className="w-3 h-3" />
                    <span>{hub.label || hub.city}</span>
                    {isCurrent && <Check className="w-3 h-3 ml-0.5" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-3.5 sm:p-4 bg-gray-50 dark:bg-slate-900/60 border-t border-gray-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <button
            onClick={() => {
              clearLocation();
              setIsModalOpen(false);
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-600 dark:text-gray-400 hover:text-emerald-600 dark:hover:text-emerald-400 transition"
          >
            <Globe2 className="w-3.5 h-3.5" />
            Show All Items (All India)
          </button>

          {selectedLocation?.type !== 'ALL' && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                Active: <strong>{selectedLocation.label}</strong>
              </span>
              <button
                type="button"
                onClick={() => clearLocation()}
                className="text-[11px] text-gray-400 hover:text-red-500 underline font-semibold ml-1 transition"
                title="Reset active location"
              >
                Clear
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default LocationModal;
