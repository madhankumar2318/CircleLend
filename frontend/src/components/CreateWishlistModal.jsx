import React, { useState } from 'react';
import api from '../services/api';
import { useLocationFilter } from '../context/LocationContext';
import IndianLocationPicker from './IndianLocationPicker';
import { X, Sparkles, AlertCircle, Loader2, ShieldCheck } from 'lucide-react';
import { useScrollLock } from '../hooks/useScrollLock';

const CATEGORIES = [
  'Electronics',
  'Tools & DIY',
  'Outdoors & Camping',
  'Home & Kitchen',
  'Books & Study',
  'Sports & Fitness',
  'Party & Games',
];

const URGENCIES = [
  { label: '⚡ Urgently Today', value: 'Urgently Today' },
  { label: '⏳ Within 2 Days', value: 'Within 2 Days' },
  { label: '📅 This Weekend', value: 'This Weekend' },
  { label: '🌿 Flexible', value: 'Flexible' },
];

const CreateWishlistModal = ({ isOpen, onClose, onSuccess }) => {
  useScrollLock(Boolean(isOpen));
  const { selectedLocation } = useLocationFilter();

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    category: 'Electronics',
    urgency: 'Urgently Today',
  });

  // Structured Indian Location State
  const [locationData, setLocationData] = useState({
    pincode: '',
    state: '',
    district: '',
    area: '',
    landmark: '',
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleChange = (e) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!formData.title.trim()) {
      setError('Please specify what item you are looking for.');
      return;
    }

    if (formData.description.trim().length < 10) {
      setError('Please add details (at least 10 characters) explaining why you need the item and for how many days.');
      return;
    }

    if (!/^[1-9][0-9]{5}$/.test((locationData.pincode || '').trim())) {
      setError('Please enter a valid 6-digit Indian PIN code so neighbors know where you are asking from.');
      return;
    }

    if (!locationData.district || !locationData.state) {
      setError('Please provide your State and District so neighbors know where you are asking from.');
      return;
    }

    // Combine structured location into clear, standardized format
    const formattedLocation = [
      locationData.area,
      locationData.landmark,
      locationData.district,
      locationData.state,
      locationData.pincode ? `(${locationData.pincode})` : '',
    ]
      .filter(Boolean)
      .join(', ');

    setLoading(true);
    try {
      await api.post('/wishlists', {
        ...formData,
        title: formData.title.trim(),
        description: formData.description.trim(),
        location: formattedLocation,
        pincode: locationData.pincode || null,
        state: locationData.state || null,
        district: locationData.district || null,
        town: locationData.area || null,
      });
      onSuccess();
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to post item request.');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 !mt-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm overscroll-contain animate-fade-in">
      <div 
        className="bg-white dark:bg-slate-900 w-full max-w-lg rounded-3xl border border-gray-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 sm:p-6 border-b border-gray-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 sm:p-2.5 rounded-2xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-gray-900 dark:text-white">
                Post a Community Request
              </h2>
              <p className="text-[11px] sm:text-xs text-gray-500 dark:text-gray-400">
                Ask neighbors in your area to lend an item you need
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 rounded-xl hover:bg-gray-100 dark:hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1">
          {error && (
            <div className="flex items-center gap-2 p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 rounded-xl text-xs">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Item Title */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
              What do you need to borrow? *
            </label>
            <input
              type="text"
              name="title"
              value={formData.title}
              onChange={handleChange}
              placeholder="e.g. Projector, Drill, or Tent"
              required
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-gray-800 dark:text-gray-100 focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>

          {/* Category & Urgency */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                Category *
              </label>
              <select
                name="category"
                value={formData.category}
                onChange={handleChange}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-gray-800 dark:text-gray-100 focus:ring-2 focus:ring-emerald-500 outline-none"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                When do you need it?
              </label>
              <select
                name="urgency"
                value={formData.urgency}
                onChange={handleChange}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-gray-800 dark:text-gray-100 focus:ring-2 focus:ring-emerald-500 outline-none"
              >
                {URGENCIES.map((u) => (
                  <option key={u.value} value={u.value}>
                    {u.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 🇮🇳 Structured Indian Location Picker Box */}
          <IndianLocationPicker
            locationData={locationData}
            setLocationData={setLocationData}
            selectedLocation={selectedLocation}
            isOpen={Boolean(isOpen)}
            variant="wishlist"
          />

          {/* Privacy Reassurance Banner */}
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/50 text-emerald-900 dark:text-emerald-200 text-[11px] leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <span>
              <strong>Privacy Protected:</strong> Only your general neighbourhood (Town, District, State) is shown publicly. Street details, phone numbers &amp; emails stay hidden, and replies remain private between you and each helper.
            </span>
          </div>

          {/* Details / Notes */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
              Details &amp; Duration * <span className="font-normal text-gray-500 dark:text-gray-400">(Why you need it &amp; for how many days)</span>
            </label>
            <textarea
              name="description"
              rows={2}
              required
              minLength={10}
              value={formData.description}
              onChange={handleChange}
              placeholder="E.g. Needed for a 2-day family wedding shoot from Friday 9 AM to Sunday 6 PM. Will handle safely and return on time!"
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-gray-800 dark:text-gray-100 focus:ring-2 focus:ring-emerald-500 outline-none resize-none"
            />
          </div>

          {/* Submit Button */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-sm font-bold shadow-md transition flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Posting Request...</span>
                </>
              ) : (
                <span>Post to Community 🚀</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CreateWishlistModal;
