import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../services/api';
import { useLocationFilter } from '../context/LocationContext';
import { 
  Search, 
  Tag, 
  MapPin, 
  Sparkles, 
  X, 
  Compass, 
  Star, 
  CheckCircle2, 
  Clock, 
  Mic, 
  Car,
  ArrowUpDown,
} from 'lucide-react';
import FavoriteButton from '../components/FavoriteButton';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import {
  calculateSmartDistance,
  getShortLocality,
  getItemCoordinates,
  getRoadRouteKey,
  getCachedRoadDistance,
  fetchRoadDistance,
} from '../utils/geo';
import { ItemCardSkeleton } from '../components/SkeletonCard';

// Preserve district town filter options across SPA route switches so the dropdown never flickers out
const townCacheByScope = new Map();
import VoiceSearchModal from '../components/VoiceSearchModal';
import ScrollableStrip from '../components/ScrollableStrip';
import { resolveItemImageUrl, handleImageError } from '../utils/imageUtils';

const CATEGORIES = [
  'All',
  'Electronics',
  'Tools & DIY',
  'Outdoors & Camping',
  'Home & Kitchen',
  'Books & Study',
  'Sports & Fitness',
  'Party & Games',
];

const RADIUS_OPTIONS = [
  { label: 'All Distances', value: null },
  { label: '1 km', value: 1 },
  { label: '3 km', value: 3 },
  { label: '5 km', value: 5 },
  { label: '10 km', value: 10 },
  { label: '25 km', value: 25 },
];

const Home = () => {
  const navigate = useNavigate();
  const { 
    selectedLocation, 
    userCoords, 
    setLocation,
    setIsModalOpen, 
    clearLocation 
  } = useLocationFilter();

  const { user } = useAuth();
  const { t } = useLanguage();

  const getCategoryLabel = (cat) => {
    switch (cat) {
      case 'All': return t('all');
      case 'Electronics': return t('electronics');
      case 'Tools & DIY': return t('toolsDIY');
      case 'Outdoors & Camping': return t('outdoorsCamping');
      case 'Home & Kitchen': return t('homeKitchen');
      case 'Books & Study': return t('booksStudy');
      case 'Sports & Fitness': return t('sportsFitness');
      case 'Party & Games': return t('partyGames');
      default: return cat;
    }
  };

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [favoriteIds, setFavoriteIds] = useState(new Set());
  
  // Distance Slider / Radius Filter State
  const [distanceRadius, setDistanceRadius] = useState(null); // null = all, or number in km

  // New Features: "Available Today" Filter, Instant Autocomplete & Sort
  const [availableTodayOnly, setAvailableTodayOnly] = useState(false);
  const [isScrollingCats, setIsScrollingCats] = useState(false);
  const [sortBy, setSortBy] = useState('newest'); // 'newest' | 'nearest' | 'rating'
  const [townFilter, setTownFilter] = useState({ scopeKey: '', town: '' });
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const searchContainerRef = useRef(null);
  const fetchSeqRef = useRef(0);

  // Multilingual Voice Search States
  const [isVoiceModalOpen, setIsVoiceModalOpen] = useState(false);
  const [activeVoiceMapping, setActiveVoiceMapping] = useState(null);
  const [roadRoutesMap, setRoadRoutesMap] = useState({});

  useEffect(() => {
    const fetchFavoriteIds = async () => {
      if (!user) {
        setFavoriteIds(new Set());
        return;
      }
      try {
        const res = await api.get('/favorites/ids');
        setFavoriteIds(new Set(res.data || []));
      } catch (err) {
        console.warn('Could not load favorite IDs', err);
      }
    };

    fetchFavoriteIds();
  }, [user]);

  const handleFavoriteToggle = (itemId, isNowFav) => {
    setFavoriteIds((prev) => {
      const next = new Set(prev);
      if (isNowFav) {
        next.add(itemId);
      } else {
        next.delete(itemId);
      }
      return next;
    });
  };

  const fetchItems = async (customQuery = null) => {
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    try {
      const params = {};
      if (selectedCategory && selectedCategory !== 'All') {
        params.category = selectedCategory;
      }
      const queryToSearch = customQuery !== null ? customQuery : search;
      if (queryToSearch && queryToSearch.trim()) {
        params.search = queryToSearch.trim();
      }
      if (selectedLocation && selectedLocation.type !== 'ALL' && selectedLocation.value && !distanceRadius) {
        params.location = selectedLocation.value;
      }
      const response = await api.get('/items', { params });
      if (seq === fetchSeqRef.current) {
        setItems(response.data);
      }
    } catch (err) {
      if (seq === fetchSeqRef.current) {
        console.error('Failed to load items', err);
      }
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  };

  const handleVoiceSearchSubmit = (mappedResult) => {
    setActiveVoiceMapping(mappedResult);
    const query = mappedResult.mappedKeyword || mappedResult.original;
    setSearch(query);
    setIsSearchFocused(false);
    fetchItems(mappedResult.combinedQuery || query);
  };

  const hasRadiusFilter = Boolean(distanceRadius);
  const locationFetchKey = hasRadiusFilter
    ? 'RADIUS_MODE'
    : `${selectedLocation?.type || 'ALL'}:${selectedLocation?.value || ''}`;

  useEffect(() => {
    fetchItems();
  }, [selectedCategory, hasRadiusFilter, locationFetchKey]);

  // Handle clicking outside autocomplete dropdown to close it
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target)) {
        setIsSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setIsSearchFocused(false);
    fetchItems();
  };

  // Instant Search Autocomplete Suggestions (top 6 matches)
  const searchSuggestions = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return [];
    return items
      .filter((item) =>
        item.title?.toLowerCase().includes(query) ||
        item.category?.toLowerCase().includes(query) ||
        item.description?.toLowerCase().includes(query)
      )
      .slice(0, 6);
  }, [items, search]);

  const getItemTownLabel = (item) => {
    const structuredTown = item?.town?.trim();
    if (structuredTown) return structuredTown;
    const fallback = getShortLocality(item?.location)?.trim();
    if (
      fallback &&
      fallback.toLowerCase() !== 'local community' &&
      fallback.toLowerCase() !== item?.district?.trim().toLowerCase()
    ) {
      return fallback;
    }
    return '';
  };

  // Build town filter options dynamically from the loaded district's items (zero CSV / hardcoded lists)
  const { districtTownOptions, townTotalCount } = useMemo(() => {
    if (selectedLocation?.type !== 'DISTRICT' || hasRadiusFilter) {
      return { districtTownOptions: [], townTotalCount: 0 };
    }
    if (loading && items.length === 0) {
      const cached = townCacheByScope.get(locationFetchKey);
      if (cached) {
        return { districtTownOptions: cached.options, townTotalCount: cached.totalCount };
      }
      return { districtTownOptions: [], townTotalCount: null };
    }
    const counts = new Map();
    items.forEach((item) => {
      const town = getItemTownLabel(item);
      if (!town) return;
      const key = town.toLowerCase();
      const existing = counts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(key, { key, label: town, count: 1 });
      }
    });
    const options = Array.from(counts.values()).sort((a, b) => a.label.localeCompare(b.label));
    if (!loading) {
      townCacheByScope.set(locationFetchKey, { options, totalCount: items.length });
    }
    return { districtTownOptions: options, townTotalCount: items.length };
  }, [items, loading, selectedLocation?.type, hasRadiusFilter, locationFetchKey]);

  const rawSelectedTown =
    selectedLocation?.type === 'DISTRICT' && !hasRadiusFilter && townFilter.scopeKey === locationFetchKey
      ? townFilter.town
      : '';
  const selectedTown = districtTownOptions.some(
    (opt) => opt.key === rawSelectedTown.toLowerCase()
  )
    ? rawSelectedTown
    : '';

  // Filter & Sort items pipeline
  const displayItems = useMemo(() => {
    let result = [...items];

    // 0. Specific town inside selected district (defaults to "" = All Towns)
    if (selectedTown) {
      const townKey = selectedTown.toLowerCase();
      result = result.filter((item) => getItemTownLabel(item).toLowerCase() === townKey);
    }

    // 1. "Available Today" filter
    if (availableTodayOnly) {
      result = result.filter(
        (item) => item.status === 'AVAILABLE' && !item.isBookedToday
      );
    }

    // 2. Distance radius filter from user coords
    if (distanceRadius && userCoords?.latitude && userCoords?.longitude) {
      result = result.filter((item) => {
        const smart = calculateSmartDistance(userCoords, item, selectedLocation?.label);
        const dist = smart?.distanceKm;
        return dist != null && dist <= distanceRadius;
      });
    }

    // 3. Sorting Options
    if (sortBy === 'nearest' && userCoords?.latitude && userCoords?.longitude) {
      result.sort((a, b) => {
        const smartA = calculateSmartDistance(userCoords, a, selectedLocation?.label);
        const smartB = calculateSmartDistance(userCoords, b, selectedLocation?.label);
        const dA = smartA ? smartA.distanceKm : 999999;
        const dB = smartB ? smartB.distanceKm : 999999;
        return (dA || 999999) - (dB || 999999);
      });
    } else if (sortBy === 'rating') {
      result.sort((a, b) => (b.averageRating || 0) - (a.averageRating || 0));
    } else {
      // Newest listings first
      result.sort((a, b) => (b.id || 0) - (a.id || 0));
    }

    return result;
  }, [items, selectedTown, availableTodayOnly, distanceRadius, userCoords, sortBy, selectedLocation?.label]);

  const handleRadiusClick = (radiusVal) => {
    setDistanceRadius(radiusVal);
    // If user clicks a specific radius while on "All India", prompt location selection modal
    if (radiusVal && selectedLocation?.type === 'ALL' && (!userCoords?.latitude || !userCoords?.longitude)) {
      setIsModalOpen(true);
    }
  };

  const handleShowAll = () => {
    setDistanceRadius(null);
    setTownFilter({ scopeKey: '', town: '' });
    clearLocation();
  };

  // Deduplicated unique town-pair road routes (max 8 per view) so Home cards match Item Detail
  // while sending at most 1 OSRM request per unique origin->town pair.
  const roadRouteTargetsKey = useMemo(() => {
    if (!userCoords?.latitude || !userCoords?.longitude) return '';
    const seen = new Set();
    const entries = [];
    for (const item of displayItems) {
      const smart = calculateSmartDistance(userCoords, item, selectedLocation?.label);
      if (!smart || smart.isSameNeighborhood) continue;
      const dest = getItemCoordinates(item);
      if (!dest) continue;
      const key = getRoadRouteKey(userCoords, dest);
      if (!key || seen.has(key) || getCachedRoadDistance(userCoords, dest)) continue;
      seen.add(key);
      entries.push(key);
      if (entries.length >= 8) break;
    }
    return entries.join('|');
  }, [displayItems, userCoords, selectedLocation?.label]);

  useEffect(() => {
    if (!roadRouteTargetsKey) return undefined;
    let cancelled = false;
    const keys = roadRouteTargetsKey.split('|').filter(Boolean);

    const loadRoutesSequentially = async () => {
      for (const key of keys) {
        if (cancelled) break;
        const [originStr, destStr] = key.split('->');
        if (!originStr || !destStr) continue;
        const [oLat, oLng] = originStr.split(',').map(Number);
        const [dLat, dLng] = destStr.split(',').map(Number);
        const route = await fetchRoadDistance(
          { latitude: oLat, longitude: oLng },
          { lat: dLat, lng: dLng },
          { timeoutMs: 3000 }
        );
        if (cancelled) break;
        if (route) {
          setRoadRoutesMap((prev) => (prev[key] ? prev : { ...prev, [key]: route }));
        }
      }
    };

    loadRoutesSequentially();
    return () => {
      cancelled = true;
    };
  }, [roadRouteTargetsKey]);

  const getStatusBadge = (item) => {
    const isAvail = item.status === 'AVAILABLE' && !item.isBookedToday;
    if (isAvail) {
      return (
        <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
          Available Today
        </span>
      );
    }
    if (item.status === 'BORROWED' || item.isBookedToday) {
      return (
        <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300">
          Booked / In Use
        </span>
      );
    }
    return (
      <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-gray-100 dark:bg-slate-800 text-gray-800 dark:text-gray-300">
        {item.status}
      </span>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6 sm:space-y-8">
      {/* Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-emerald-700 via-teal-700 to-emerald-800 dark:from-emerald-600 dark:via-teal-600 dark:to-emerald-700 text-white p-6 sm:p-12 shadow-lg">
        <div className="pointer-events-none absolute -right-16 -top-16 w-72 h-72 rounded-full bg-white/10 blur-3xl" />
        <div className="relative z-10 max-w-2xl space-y-3 sm:space-y-4">
          <div className="inline-flex items-center gap-2 bg-emerald-500/30 px-3.5 py-1.5 rounded-full text-xs font-medium backdrop-blur-sm">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{t('heroTag')}</span>
          </div>
          <h1 className="text-2xl sm:text-5xl font-black tracking-tight leading-tight">
            {t('heroTitle1')} <br />
            {t('heroTitle2')}
          </h1>
          <p className="text-emerald-100 text-sm sm:text-lg">
            {t('heroSubtitle')}
          </p>
        </div>
      </div>

      {/* Search & Instant Autocomplete Dropdown */}
      <div className="space-y-3 sm:space-y-4">
        <div ref={searchContainerRef} className="relative">
          <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2.5 sm:gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-4 top-3.5 text-gray-400 w-5 h-5" />
              <input
                type="text"
                value={search}
                onFocus={() => setIsSearchFocused(true)}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setIsSearchFocused(true);
                }}
                placeholder={t('searchPlaceholder')}
                className="w-full pl-11 pr-14 sm:pr-24 py-3 rounded-2xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600 outline-none transition text-sm text-gray-800 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500"
              />
              <div className="absolute right-2.5 top-2.5 flex items-center gap-1.5">
                {search && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setActiveVoiceMapping(null);
                      fetchItems('');
                    }}
                    className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition rounded-lg"
                    title="Clear search"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setIsSearchFocused(false);
                    setIsVoiceModalOpen(true);
                  }}
                  className="px-2 py-1 text-emerald-700 dark:text-emerald-300 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/70 dark:hover:bg-emerald-900/80 border border-emerald-200 dark:border-emerald-800 rounded-xl transition flex items-center gap-1 text-xs font-bold shadow-2xs"
                  title="Search by Voice (Hindi, Tamil, Telugu, Kannada, Bengali, English...)"
                  aria-label="Search by Voice in Regional Languages"
                >
                  <Mic className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 animate-pulse" />
                  <span className="hidden sm:inline">{t('voice')}</span>
                </button>
              </div>
            </div>
            <button
              type="submit"
              className="px-6 py-3 bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-700 text-white font-semibold rounded-2xl shadow-sm transition text-sm flex items-center justify-center gap-2"
            >
              <Search className="w-4 h-4 sm:hidden" />
              <span>{t('search')}</span>
            </button>
          </form>

          {/* 🎙️ Active Voice Query Dialect Mapping Tag */}
          {activeVoiceMapping && (
            <div className="mt-2.5 flex items-center gap-2 p-2.5 px-3.5 bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-800 rounded-2xl text-xs text-emerald-900 dark:text-emerald-200">
              <Mic className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0 animate-pulse" />
              <div className="flex-1">
                <span>
                  Voice input: <strong>"{activeVoiceMapping.original}"</strong>
                </span>
                {activeVoiceMapping.matchedTerm && (
                  <span className="ml-1 text-emerald-700 dark:text-emerald-300">
                    &bull; Auto-mapped dialect <strong>"{activeVoiceMapping.matchedTerm}"</strong> ➔ catalog keyword{' '}
                    <strong>"{activeVoiceMapping.mappedKeyword}"</strong>
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveVoiceMapping(null);
                  setSearch('');
                  fetchItems('');
                }}
                className="text-emerald-600 hover:text-emerald-800 dark:hover:text-emerald-100 p-1 rounded-lg hover:bg-emerald-100/60 transition"
                title="Clear voice query"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* ⚡ Instant Search Autocomplete Suggestions Dropdown */}
          {isSearchFocused && search.trim().length >= 1 && (
            <div className="absolute top-full left-0 right-0 sm:right-auto sm:w-[500px] mt-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-2xl shadow-xl z-50 overflow-hidden divide-y divide-gray-100 dark:divide-slate-800">
              <div className="p-2.5 px-3.5 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between text-xs text-gray-500 dark:text-gray-400 font-medium">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                  Instant Matches ({searchSuggestions.length})
                </span>
                <span className="text-[10px] text-gray-400">Press Enter or click to view</span>
              </div>

              {searchSuggestions.length === 0 ? (
                <div className="p-4 text-center text-xs text-gray-500 dark:text-gray-400">
                  No matching items found for "{search}".
                </div>
              ) : (
                <div className="max-h-72 overflow-y-auto">
                  {searchSuggestions.map((sug) => {
                    const isAvail = sug.status === 'AVAILABLE' && !sug.isBookedToday;
                    return (
                      <Link
                        key={sug.id}
                        to={`/items/${sug.id}`}
                        onClick={() => setIsSearchFocused(false)}
                        className="flex items-center gap-3 p-3 hover:bg-emerald-50/70 dark:hover:bg-slate-800/70 transition"
                      >
                        <img
                          src={resolveItemImageUrl(sug.imageUrl, sug.category, sug.title)}
                          alt={sug.title}
                          className="w-10 h-10 rounded-xl object-cover flex-shrink-0 bg-slate-100 dark:bg-slate-800"
                          onError={(e) => handleImageError(e, sug.category, sug.title)}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="text-xs font-bold text-gray-900 dark:text-white truncate">
                              {sug.title}
                            </h4>
                            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md flex-shrink-0 ${
                              isAvail
                                ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                                : 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                            }`}>
                              {isAvail ? '🟢 Available Today' : '🟡 In Use'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{sug.category}</span>
                            <span>&bull;</span>
                            <span className="truncate">{sug.location || 'Local Community'}</span>
                            {sug.averageRating > 0 && (
                              <>
                                <span>&bull;</span>
                                <span className="inline-flex items-center gap-0.5 text-amber-500 font-bold">
                                  <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                                  {sug.averageRating}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Category Pills & "Available Today" Filter Chip */}
        <ScrollableStrip
          ariaLabel="Item categories"
          className="flex items-center gap-2 py-1 px-0.5"
          onScrollingChange={setIsScrollingCats}
        >
          {/* 🟢 "Available Today" Quick Filter Chip */}
          <button
            type="button"
            onClick={(e) => {
              setAvailableTodayOnly(!availableTodayOnly);
              e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition flex items-center gap-1.5 border active:scale-95 flex-shrink-0 ${
              availableTodayOnly
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs ring-2 ring-emerald-500/30'
                : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/40'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${availableTodayOnly ? 'bg-white' : 'bg-emerald-500 animate-pulse'}`}></span>
            {t('availableToday')}
            {availableTodayOnly && <CheckCircle2 className="w-3.5 h-3.5 ml-0.5" />}
          </button>

          <span className="text-gray-300 dark:text-gray-700 flex-shrink-0">|</span>

          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={(e) => {
                setSelectedCategory(cat);
                e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
              }}
              className={`px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition flex-shrink-0 ${
                selectedCategory === cat
                  ? 'bg-emerald-700 dark:bg-emerald-600 text-white shadow-sm'
                  : isScrollingCats
                    ? 'bg-emerald-500/10 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-400/50 dark:border-emerald-700/60'
                    : 'bg-white dark:bg-slate-900 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-800 shadow-2xs'
              }`}
            >
              {getCategoryLabel(cat)}
            </button>
          ))}
        </ScrollableStrip>
      </div>

      {/* Interactive Neighborhood Controls: Distance Radius, Sort, and View Mode Toggle */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 p-3.5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-300 dark:border-slate-800 shadow-sm">
        {/* Distance Radius Filter Buttons */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <span className="text-xs font-bold text-gray-700 dark:text-gray-300 flex items-center gap-1 mr-1">
            <Compass className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Radius:
          </span>
          {RADIUS_OPTIONS.map((r) => {
            const isSelected = distanceRadius === r.value;
            return (
              <button
                key={r.label}
                type="button"
                onClick={() => handleRadiusClick(r.value)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition active:scale-95 ${
                  isSelected
                    ? 'bg-emerald-700 dark:bg-emerald-600 text-white shadow-sm'
                    : 'bg-stone-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300/80 dark:border-transparent hover:bg-stone-200 dark:hover:bg-slate-700'
                }`}
              >
                {r.value === null ? t('allDistances') : r.label}
              </button>
            );
          })}

          {!userCoords?.latitude && distanceRadius && (
            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline ml-1"
            >
              <MapPin className="w-3 h-3" />
              Choose Town / PIN
            </button>
          )}

          {distanceRadius && userCoords?.latitude && (
            <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-bold bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800/60">
              ✓ Within {distanceRadius} km ({displayItems.length} found)
            </span>
          )}
        </div>

        {/* Right Controls: Active Location Chip, Town Filter & Sort Dropdown */}
        <div className="flex items-center justify-between lg:justify-end gap-2.5 flex-wrap pt-2.5 lg:pt-0 border-t lg:border-t-0 border-gray-100 dark:border-slate-800 min-w-0">
          {(selectedLocation?.type !== 'ALL' ||
            (selectedLocation?.type === 'DISTRICT' && !hasRadiusFilter && (loading || districtTownOptions.length > 0))) && (
            <div className="w-full sm:w-auto flex items-center justify-between sm:justify-start gap-2 min-w-0">
              {selectedLocation?.type !== 'ALL' && (
                <div className="inline-flex items-center h-9 sm:h-8 rounded-xl border border-emerald-300 dark:border-emerald-700/80 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 text-xs font-semibold overflow-hidden shadow-2xs min-w-0 max-w-full sm:max-w-[235px] lg:max-w-[240px]">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(true)}
                    className="inline-flex items-center gap-1.5 pl-3 pr-2.5 h-full hover:bg-emerald-100/70 dark:hover:bg-emerald-900/60 transition min-w-0"
                    title={`Change location (${selectedLocation.label})`}
                  >
                    <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                    <span className="truncate">
                      {selectedLocation.type === 'DISTRICT'
                        ? selectedLocation.district || selectedLocation.value || selectedLocation.label
                        : selectedLocation.label}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleShowAll}
                    className="px-2.5 h-full border-l border-emerald-200 dark:border-emerald-800/80 hover:bg-emerald-200/60 dark:hover:bg-emerald-800/60 text-emerald-700 dark:text-emerald-300 transition flex-shrink-0 flex items-center"
                    title="Clear location filter (Show All India)"
                    aria-label="Clear location filter"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {selectedLocation?.type === 'DISTRICT' && !hasRadiusFilter && (loading || districtTownOptions.length > 0) && (
                <div className="flex items-center gap-1.5 text-xs shrink-0 max-w-[46%] sm:max-w-none min-w-0">
                  <span className="text-gray-500 dark:text-gray-400 font-medium hidden sm:inline shrink-0">Town:</span>
                  <select
                    value={selectedTown}
                    onChange={(e) => setTownFilter({ scopeKey: locationFetchKey, town: e.target.value })}
                    aria-label="Filter by town inside district"
                    className={`h-9 sm:h-8 rounded-xl border px-2.5 text-xs font-semibold outline-none focus:ring-0 focus:border-emerald-500/70 cursor-pointer w-full sm:w-auto sm:max-w-[170px] truncate transition ${
                      selectedTown
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700/80'
                        : 'bg-slate-100 dark:bg-slate-800 text-gray-700 dark:text-gray-200 border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600'
                    }`}
                  >
                    <option value="">
                      {townTotalCount === null ? 'All Towns' : `All Towns (${townTotalCount})`}
                    </option>
                    {districtTownOptions.map((opt) => (
                      <option key={opt.key} value={opt.label}>
                        {opt.label} ({opt.count})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {/* 🔃 Sort Options */}
          <div className="flex items-center gap-2 text-xs w-full sm:w-auto">
            <span className="text-xs font-bold sm:font-medium text-gray-700 sm:text-gray-500 dark:text-gray-300 dark:sm:text-gray-400 flex items-center gap-1.5 shrink-0">
              <ArrowUpDown className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 sm:hidden" />
              Sort:
            </span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Sort listings"
              className="flex-1 sm:flex-initial h-9 sm:h-8 bg-slate-100 dark:bg-slate-800 text-gray-700 dark:text-gray-200 border border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600 rounded-xl px-2.5 text-xs font-semibold outline-none focus:ring-0 focus:border-emerald-500/70 cursor-pointer transition min-w-0"
            >
              <option value="newest">🕒 {t('newestListings')}</option>
              <option value="nearest">📍 Nearest First</option>
              <option value="rating">⭐ Highest Rated</option>
            </select>
          </div>
        </div>
      </div>

      {/* Items Grid & Empty States */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <ItemCardSkeleton key={i} />
          ))}
        </div>
        ) : displayItems.length === 0 ? (
          availableTodayOnly ? (
            <div className="text-center py-16 bg-white dark:bg-slate-900 rounded-3xl border border-dashed border-gray-300 dark:border-slate-800 p-6 space-y-3">
              <Clock className="w-12 h-12 text-emerald-500 mx-auto" />
              <h3 className="text-lg font-bold text-gray-800 dark:text-gray-100">
                No items available for pickup today
              </h3>
              <p className="text-sm text-gray-500 dark:text-gray-400 max-w-md mx-auto">
                All matching items are currently in use or booked for today. Turn off the "Available Today" filter to reserve an upcoming slot!
              </p>
              <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                {selectedTown && (
                  <button
                    type="button"
                    onClick={() => setTownFilter({ scopeKey: locationFetchKey, town: '' })}
                    className="px-4 py-2 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition"
                  >
                    Show All Towns in {selectedLocation.district || selectedLocation.value}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAvailableTodayOnly(false)}
                  className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-semibold hover:bg-emerald-700 transition"
                >
                  View All Dates & Schedule
                </button>
              </div>
            </div>
          ) : distanceRadius ? (() => {
            const nextRadius = RADIUS_OPTIONS.find((r) => r.value && r.value > distanceRadius)?.value;
            return (
              <div className="text-center py-16 bg-white dark:bg-slate-900 rounded-3xl border border-dashed border-gray-300 dark:border-slate-800 p-6 space-y-3">
                <Compass className="w-12 h-12 text-emerald-500 mx-auto" />
                <h3 className="text-lg font-bold text-gray-800 dark:text-gray-100">
                  No items within {distanceRadius} km
                </h3>
                <p className="text-sm text-gray-500 dark:text-gray-400 max-w-md mx-auto">
                  {nextRadius
                    ? 'No neighbor items were found within your selected radius. Try expanding your search distance!'
                    : 'No neighbor items were found within 25 km. Switch to all distances to browse items further away!'}
                </p>
                <div className="flex items-center justify-center gap-3 pt-2">
                  {nextRadius && (
                    <button
                      type="button"
                      onClick={() => setDistanceRadius(nextRadius)}
                      className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-semibold hover:bg-emerald-700 transition"
                    >
                      Try {nextRadius} km Radius
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDistanceRadius(null)}
                    className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${
                      nextRadius
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                        : 'bg-emerald-600 text-white hover:bg-emerald-700'
                    }`}
                  >
                    Show All Items
                  </button>
                </div>
              </div>
            );
          })() : selectedLocation?.type !== 'ALL' ? (() => {
            const fallbackDistrict =
              selectedLocation.type === 'PINCODE'
                ? selectedLocation.parentDistrict || selectedLocation.district
                : null;
            return (
            <div className="text-center py-16 bg-white dark:bg-slate-900 rounded-3xl border border-dashed border-gray-300 dark:border-slate-800 p-6">
              <MapPin className="w-12 h-12 text-emerald-500 dark:text-emerald-400 mx-auto mb-3" />
              <h3 className="text-lg font-bold text-gray-800 dark:text-gray-100">
                No items listed in {selectedLocation.label}
              </h3>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 max-w-md mx-auto">
                {fallbackDistrict
                  ? `No items matched PIN ${selectedLocation.value}. Try browsing all of ${fallbackDistrict} District or view nationwide items!`
                  : 'Nobody has shared an item in your area yet. Be the first neighbor to list something or browse nationwide items!'}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                {fallbackDistrict && (
                  <button
                    type="button"
                    onClick={() => {
                      setDistanceRadius(null);
                      setLocation({
                        type: 'DISTRICT',
                        value: fallbackDistrict,
                        label: `${fallbackDistrict} (District)`,
                        state: selectedLocation.state,
                        district: fallbackDistrict,
                      });
                    }}
                    className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-sm font-medium hover:bg-emerald-700 transition shadow-sm"
                  >
                    Browse {fallbackDistrict} (District)
                  </button>
                )}
                <Link
                  to="/add-item"
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition ${
                    fallbackDistrict
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                      : 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm'
                  }`}
                >
                  List an Item Here
                </Link>
                <button
                  type="button"
                  onClick={handleShowAll}
                  className="px-4 py-2 bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-gray-200 rounded-xl text-sm font-medium hover:bg-gray-200 dark:hover:bg-slate-700 transition"
                >
                  View Nationwide Items
                </button>
              </div>
            </div>
            );
          })() : (
            <div className="text-center py-16 bg-white dark:bg-slate-900 rounded-3xl border border-dashed border-gray-300 dark:border-slate-800">
              <Tag className="w-12 h-12 text-gray-300 dark:text-gray-600 mx-auto mb-3" />
              <h3 className="text-lg font-semibold text-gray-700 dark:text-gray-200">No items found</h3>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                Be the first person to list an item in this category!
              </p>
              <Link
                to="/add-item"
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-xl text-sm font-medium hover:bg-emerald-700 transition"
              >
                List an Item Now
              </Link>
            </div>
          )
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
            {displayItems.map((item) => {
              // Calculate real-time distance from user; prefer cached road distance so Home matches Item Detail
              let distanceBadge = null;
              let distanceTooltip = undefined;
              let isRoadBadge = false;
              if (userCoords?.latitude && userCoords?.longitude) {
                const smart = calculateSmartDistance(userCoords, item, selectedLocation?.label);
                if (smart?.formatted) {
                  distanceBadge = smart.formatted;
                  if (!smart.isSameNeighborhood) {
                    const dest = getItemCoordinates(item);
                    const routeKey = dest ? getRoadRouteKey(userCoords, dest) : '';
                    const roadRoute = routeKey
                      ? roadRoutesMap[routeKey] || getCachedRoadDistance(userCoords, dest)
                      : null;
                    if (roadRoute && Number.isFinite(roadRoute.distanceKm)) {
                      const roadDistLabel =
                        roadRoute.distanceLabel ||
                        (roadRoute.distanceKm < 1
                          ? `${Math.max(50, Math.round(roadRoute.distanceKm * 1000))} m`
                          : `${roadRoute.distanceKm.toFixed(1)} km`);
                      const locality = getShortLocality(item.location);
                      const timePart = roadRoute.formattedDuration ? `~${roadRoute.formattedDuration}` : '';
                      distanceBadge = [roadDistLabel, timePart, locality].filter(Boolean).join(' • ');
                      distanceTooltip = roadRoute.formattedDuration
                        ? `Estimated road distance & travel time (~${roadRoute.formattedDuration}). Click card for Google Maps Directions with live traffic.`
                        : 'Estimated road distance. Click card for Google Maps Directions.';
                      isRoadBadge = true;
                    }
                  }
                }
              }

              return (
                <div
                  key={item.id}
                  onClick={() => navigate(`/items/${item.id}`)}
                  className="group bg-white dark:bg-slate-900 rounded-2xl border border-slate-300 dark:border-slate-800 shadow-sm overflow-hidden hover:border-slate-400 dark:hover:border-slate-700 hover:shadow-lg dark:hover:shadow-slate-900/40 transition-all duration-200 flex flex-col cursor-pointer"
                >
                  <div className="relative h-48 bg-slate-100 dark:bg-slate-800 overflow-hidden border-b border-slate-200 dark:border-slate-800">
                    <img
                      src={resolveItemImageUrl(item.imageUrl, item.category, item.title)}
                      alt={item.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                      onError={(e) => handleImageError(e, item.category, item.title)}
                    />
                    <div className="absolute top-3 right-3">{getStatusBadge(item)}</div>
                    <div className="absolute top-3 left-3 bg-black/60 backdrop-blur-sm text-white px-2.5 py-0.5 rounded-lg text-xs font-medium">
                      {item.category}
                    </div>

                    {/* Real-time Distance Overlay Tag */}
                    {distanceBadge && (
                      <div
                        title={distanceTooltip}
                        className="absolute bottom-2.5 left-2.5 max-w-[calc(100%-3.75rem)] bg-slate-900/85 backdrop-blur-md text-white px-2.5 py-1 rounded-xl text-[11px] font-bold flex items-center gap-1 shadow-md border border-white/10"
                      >
                        {isRoadBadge && <Car className="w-3 h-3 text-emerald-400 shrink-0" />}
                        <span className="truncate">{distanceBadge}</span>
                      </div>
                    )}

                    {/* Favorite / Bookmark Heart Button */}
                    <div className="absolute bottom-2.5 right-2.5 z-10" onClick={(e) => e.stopPropagation()}>
                      <FavoriteButton
                        itemId={item.id}
                        isFavorited={favoriteIds.has(item.id)}
                        onToggle={handleFavoriteToggle}
                        size="sm"
                      />
                    </div>
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-bold text-gray-900 dark:text-white group-hover:text-emerald-500 transition line-clamp-1 flex-1">
                          {item.title}
                        </h3>
                        {item.averageRating > 0 && (
                          <div className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-500 bg-amber-50 dark:bg-amber-950/60 px-1.5 py-0.5 rounded-md flex-shrink-0">
                            <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                            <span>{item.averageRating}</span>
                          </div>
                        )}
                      </div>
                      <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-2 mt-1">
                        {item.description || 'No description provided.'}
                      </p>
                    </div>

                    <div className="mt-4 pt-3 border-t border-gray-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs text-gray-500 dark:text-gray-400">
                      <div className="flex items-center gap-1 truncate min-w-0">
                        <MapPin className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                        <span className="truncate">
                          {item.town || getShortLocality(item.location) || 'Local Community'}
                        </span>
                      </div>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                        {item.dailyRate > 0 ? `₹${item.dailyRate}/day` : 'Free'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )
      }

      {/* 🎙️ Multilingual Voice Search Modal */}
      <VoiceSearchModal
        isOpen={isVoiceModalOpen}
        onClose={() => setIsVoiceModalOpen(false)}
        onSearchSubmit={handleVoiceSearchSubmit}
      />
    </div>
  );
};

export default Home;
