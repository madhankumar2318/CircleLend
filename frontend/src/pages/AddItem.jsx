import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api from '../services/api';
import { getItemCoordinates, resolveLocationCoordinates, PIN_PREFIX_COORDINATES } from '../utils/geo';
import { useLocationFilter } from '../context/LocationContext';
import IndianLocationPicker from '../components/IndianLocationPicker';
import ImageCropModal from '../components/ImageCropModal';
import {
  PlusCircle,
  AlertCircle,
  ArrowLeft,
  Upload,
  CheckCircle2,
  Image as ImageIcon,
  Coins,
  HeartHandshake,
  Crop,
  Trash2,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { compressImage } from '../utils/imageCompressor';
import { ACCEPTED_IMAGE_TYPES, isUnsupportedCameraFormat, checkImageDecodable } from '../utils/imageUtils';

const CATEGORIES = [
  'Electronics',
  'Tools & DIY',
  'Outdoors & Camping',
  'Home & Kitchen',
  'Books & Study',
  'Sports & Fitness',
  'Party & Games',
];

const AddItem = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const toast = useToast();
  const { userCoords, selectedLocation } = useLocationFilter();

  const fromWishlistId = searchParams.get('fromWishlistId');
  const fromWishlistOfferId = searchParams.get('fromWishlistOfferId');
  const prefillTitle = searchParams.get('title') || '';
  const prefillCategory = searchParams.get('category') || '';
  const initialOfferMessage = searchParams.get('offerMessage') || '';

  const [formData, setFormData] = useState({
    title: prefillTitle,
    description: '',
    category: CATEGORIES.includes(prefillCategory) ? prefillCategory : '',
    dailyRate: '',
    securityDeposit: '',
  });

  // Structured Indian location states for lending pickup point
  const [locationData, setLocationData] = useState({
    pincode: '',
    state: '',
    district: '',
    area: '',
    landmark: '',
  });
  const [pickedTownCoords, setPickedTownCoords] = useState(null);

  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [originalImageSrc, setOriginalImageSrc] = useState('');
  const [isCropOpen, setIsCropOpen] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const unsupported = isUnsupportedCameraFormat(file);
    if (!file.type.startsWith('image/') && !unsupported) {
      setError('Please select a valid image file (PNG, JPG, WEBP)');
      return;
    }

    const probeUrl = URL.createObjectURL(file);
    const canDecode = await checkImageDecodable(probeUrl);
    URL.revokeObjectURL(probeUrl);
    if (!canDecode) {
      const msg = unsupported
        ? 'This iPhone HEIC/camera format cannot be previewed in this browser. Pick a JPG/PNG photo or take a screenshot of it first.'
        : 'Could not read this image file. Please select a valid PNG, JPG, or WEBP photo.';
      setError(msg);
      toast.error(msg);
      return;
    }

    setSelectedFile(file);
    setError('');

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (dataUrl) {
        setPreviewUrl(dataUrl);
        setOriginalImageSrc(dataUrl);
        setIsCropOpen(true);
      }
    };
    reader.onerror = () => {
      const objUrl = URL.createObjectURL(file);
      setPreviewUrl(objUrl);
      setOriginalImageSrc(objUrl);
      setIsCropOpen(true);
    };
    reader.readAsDataURL(file);
  };

  const handleCropApplied = (croppedFile, croppedUrl) => {
    setSelectedFile(croppedFile);
    setPreviewUrl(croppedUrl);
    setIsCropOpen(false);
    setError('');
  };

  const handleRemovePhoto = () => {
    setSelectedFile(null);
    setPreviewUrl('');
    setOriginalImageSrc('');
  };

  const handleUploadImage = async () => {
    if (!selectedFile) return null;
    setUploadingImage(true);
    try {
      const compressedFile = await compressImage(selectedFile, { maxWidth: 1280, maxHeight: 1280, quality: 0.75 });
      const uploadData = new FormData();
      uploadData.append('file', compressedFile);

      const response = await api.post('/files/upload', uploadData, { timeout: 45000 });
      return response.data.fileUrl;
    } catch (err) {
      if (err.response?.status === 502 || err.response?.status === 503 || err.response?.status === 504) {
        throw new Error('Server was in standby and is now waking up. Please click "Post Item for Lending" again now.');
      }
      const msg = err.response?.data?.message || err.message || 'Failed to upload photo';
      throw new Error(msg);
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    // Category is mandatory
    if (!formData.category) {
      setError('Please choose a valid Category for your item.');
      return;
    }

    // Photo is mandatory (upload from device)
    if (!selectedFile) {
      setError('Item photo is required. Please upload an image from your device (PNG, JPG, WEBP).');
      return;
    }

    // Description is mandatory
    if (!formData.description.trim()) {
      setError('Description & Guidelines are required. Please describe the item condition and rules.');
      return;
    }

    // Location validation
    if (!/^[1-9][0-9]{5}$/.test((locationData.pincode || '').trim())) {
      setError('Please enter a valid 6-digit Indian PIN code.');
      return;
    }
    if (!locationData.district || !locationData.state) {
      setError('Please select your State and District for the pickup location.');
      return;
    }
    if (!locationData.area?.trim()) {
      setError('Please enter or choose your Town / Area / Locality.');
      return;
    }

    setLoading(true);

    try {
      // Upload device file to secure file storage
      const finalImageUrl = await handleUploadImage();

      // Combine structured location into comprehensive pickup address
      const formattedLocation = [
        locationData.landmark,
        locationData.area,
        locationData.district,
        locationData.state,
        locationData.pincode ? `(${locationData.pincode})` : ''
      ]
        .filter(Boolean)
        .join(', ');

      // High-precision coordinates resolution from PIN code and town database:
      let sampleCoords = pickedTownCoords ? { ...pickedTownCoords } : null;

      if (!sampleCoords && locationData.pincode && PIN_PREFIX_COORDINATES[locationData.pincode]) {
        sampleCoords = { ...PIN_PREFIX_COORDINATES[locationData.pincode] };
      }

      if (!sampleCoords && locationData.pincode && locationData.pincode.length === 6) {
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 2000);
          const pinRes = await fetch(
            `https://nominatim.openstreetmap.org/search?postalcode=${locationData.pincode}&country=India&format=json&limit=1`,
            { signal: controller.signal }
          );
          clearTimeout(timeoutId);
          if (pinRes.ok) {
            const pinData = await pinRes.json();
            if (pinData && pinData[0]?.lat && pinData[0]?.lon) {
              sampleCoords = {
                lat: parseFloat(pinData[0].lat),
                lng: parseFloat(pinData[0].lon),
              };
            }
          }
        } catch {}
      }

      if (!sampleCoords) {
        try {
          const geoQuery = [locationData.area, locationData.district, locationData.state, locationData.pincode]
            .filter(Boolean)
            .join(', ');
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 2000);
          const nomRes = await fetch(
            `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(geoQuery)}&format=json&limit=1&countrycodes=in`,
            { signal: controller.signal }
          );
          clearTimeout(timeoutId);
          if (nomRes.ok) {
            const nomData = await nomRes.json();
            if (nomData && nomData[0]?.lat && nomData[0]?.lon) {
              sampleCoords = {
                lat: parseFloat(nomData[0].lat),
                lng: parseFloat(nomData[0].lon),
              };
            }
          }
        } catch {}
      }

      if (!sampleCoords) {
        sampleCoords = resolveLocationCoordinates(formattedLocation, userCoords) ||
                       getItemCoordinates({ location: formattedLocation, id: Date.now() });
      }

      const itemRes = await api.post('/items', {
        ...formData,
        dailyRate: formData.dailyRate ? Math.max(0, parseFloat(formData.dailyRate)) : 0,
        securityDeposit: formData.securityDeposit ? Math.max(0, parseFloat(formData.securityDeposit)) : 0,
        imageUrl: finalImageUrl,
        location: formattedLocation,
        pincode: locationData.pincode || null,
        state: locationData.state || null,
        district: locationData.district || null,
        town: locationData.area || null,
        latitude: sampleCoords?.lat || null,
        longitude: sampleCoords?.lng || null,
      });

      const createdItemId = itemRes?.data?.id;

      if (fromWishlistOfferId && createdItemId) {
        try {
          await api.patch(`/wishlists/offers/${fromWishlistOfferId}/link-item`, {
            itemId: createdItemId,
          });
          toast.success('🎉 Item listed and linked to your wishlist chat!');
          navigate(`/wishlist?chatOfferId=${fromWishlistOfferId}`);
          return;
        } catch (linkErr) {
          toast.warning(linkErr.response?.data?.message || 'Item listed! Returning to Wishlist.');
          navigate('/wishlist');
          return;
        }
      }

      if (fromWishlistId && createdItemId) {
        try {
          const messageToSend =
            initialOfferMessage.trim() ||
            `Hi! I just listed my ${formData.title.trim()} on CircleLend so you can book it safely with PIN & deposit protection.`;
          const offerRes = await api.post(`/wishlists/${fromWishlistId}/offers`, {
            message: messageToSend,
            linkedItemId: createdItemId,
          });
          toast.success('🎉 Item listed & safe offer sent!');
          if (offerRes?.data?.id) {
            navigate(`/wishlist?chatOfferId=${offerRes.data.id}`);
          } else {
            navigate('/wishlist');
          }
          return;
        } catch (offerErr) {
          toast.warning(offerErr.response?.data?.message || 'Item listed! Open Wishlist to finish connecting.');
          navigate('/wishlist');
          return;
        }
      }

      toast.success('🎉 Your item has been listed to the community catalog!');
      navigate('/dashboard');
    } catch (err) {
      if (err.response?.status === 401 || err.response?.status === 403) {
        setError('Your session has expired. Please log in again to post your item.');
      } else if (err.response?.status === 502 || err.response?.status === 503 || err.response?.status === 504) {
        setError('The server was in standby and is now waking up. Please click "Post Item for Lending" again now.');
      } else {
        setError(err.response?.data?.message || err.message || 'Failed to list item.');
      }
    } finally {
      setLoading(false);
      setUploadingImage(false);
    }
  };

  const hasPhoto = !!selectedFile;

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5 sm:space-y-6">
      <button
        onClick={() => navigate(-1)}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-600 dark:text-gray-400 hover:text-emerald-600 dark:hover:text-emerald-400 transition"
      >
        <ArrowLeft className="w-4 h-4" />
        Back
      </button>

      <div className="bg-white dark:bg-slate-900 p-5 sm:p-8 rounded-3xl border border-gray-200 dark:border-slate-800 shadow-xs space-y-5 sm:space-y-6">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white tracking-tight">Post an Item for Lending</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Share what you don't regularly use with your community 🇮🇳
          </p>
        </div>

        {(fromWishlistId || fromWishlistOfferId) && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200 text-xs leading-relaxed">
            <HeartHandshake className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Fulfilling a Community Wishlist Request</p>
              <p className="opacity-90 mt-0.5">
                Once published, this item links automatically to your wishlist offer so the requester can book safely using CircleLend&apos;s PIN, QR &amp; caution deposit protection.
              </p>
            </div>
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 rounded-xl text-sm">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Item Title & Category */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1">Item Title *</label>
              <input
                type="text"
                name="title"
                required
                value={formData.title}
                onChange={handleChange}
                placeholder="e.g. DSLR Camera or Drill"
                className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus:ring-2 focus:ring-emerald-500 outline-none transition text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1">Category *</label>
              <select
                name="category"
                required
                value={formData.category}
                onChange={handleChange}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 dark:border-slate-700 focus:ring-2 focus:ring-emerald-500 outline-none transition text-sm bg-white dark:bg-slate-800 text-gray-900 dark:text-gray-100 font-medium"
              >
                <option value="">-- Choose Category * --</option>
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Structured Indian Pickup Location Box */}
          <IndianLocationPicker
            locationData={locationData}
            setLocationData={(updater) => {
              setPickedTownCoords(null);
              setLocationData(updater);
            }}
            selectedLocation={selectedLocation}
            variant="item"
            onCoordsResolved={setPickedTownCoords}
          />

          {/* Photo Upload Box - MANDATORY */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300">
                Item Photo * <span className="text-xs font-normal text-gray-500 dark:text-gray-400">(Upload from device - PNG, JPG, WEBP)</span>
              </label>
              {hasPhoto && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Photo Ready
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch gap-4">
              <label className="w-full sm:w-1/2 flex flex-col items-center justify-center p-6 border-2 border-dashed border-gray-300 dark:border-slate-700 rounded-2xl cursor-pointer hover:border-emerald-500 dark:hover:border-emerald-500 hover:bg-emerald-50/50 dark:hover:bg-slate-800 transition bg-slate-50 dark:bg-slate-800/40">
                <Upload className="w-8 h-8 text-emerald-600 dark:text-emerald-400 mb-2" />
                <span className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  {previewUrl ? 'Choose Another Photo' : 'Upload from Device'}
                </span>
                <span className="text-[10px] text-gray-400 dark:text-gray-500 mt-0.5">PNG, JPG, WEBP up to 10MB</span>
                <input
                  type="file"
                  accept={ACCEPTED_IMAGE_TYPES}
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>

              {/* Preview + Crop/Remove Controls */}
              <div className="w-full sm:w-1/2 space-y-2">
                <div className="w-full h-44 rounded-2xl bg-slate-100 dark:bg-slate-950 border border-gray-200 dark:border-slate-700 overflow-hidden flex items-center justify-center relative">
                  {previewUrl ? (
                    <img src={previewUrl} alt="Preview" className="w-full h-full object-contain" />
                  ) : (
                    <div className="flex flex-col items-center text-gray-400 dark:text-gray-500">
                      <ImageIcon className="w-8 h-8 mb-1" />
                      <span className="text-xs">No image selected yet</span>
                    </div>
                  )}
                </div>

                {previewUrl && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsCropOpen(true)}
                      className="flex-1 py-2 px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 text-xs font-bold flex items-center justify-center gap-1.5 transition"
                    >
                      <Crop className="w-3.5 h-3.5" />
                      <span>Crop / Adjust</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleRemovePhoto}
                      className="py-2 px-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70 text-xs font-semibold flex items-center justify-center gap-1 transition"
                      title="Remove Photo"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Description - MANDATORY */}
          <div>
            <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1">Description & Guidelines *</label>
            <textarea
              name="description"
              required
              rows={4}
              value={formData.description}
              onChange={handleChange}
              placeholder="Describe condition, accessories included, rules, or any instructions for borrowers..."
              className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus:ring-2 focus:ring-emerald-500 outline-none transition text-sm"
            />
          </div>

          {/* Pricing & Refundable Security Deposit Section */}
          <div className="p-4 sm:p-5 bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/60 rounded-2xl space-y-4">
            <div className="flex items-center gap-2">
              <div className="p-2 bg-emerald-600 text-white rounded-xl shadow-xs">
                <Coins className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-gray-900 dark:text-white uppercase tracking-wider">
                  Rental Pricing & Advance Deposit (Optional)
                </h4>
                <p className="text-[11px] text-gray-500 dark:text-gray-400">
                  Set daily borrow rent and refundable advance caution deposit, or leave as ₹0 for free sharing.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                  Daily Rental Fee (₹ / day)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-xs font-bold text-gray-400">₹</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    name="dailyRate"
                    value={formData.dailyRate}
                    onChange={handleChange}
                    placeholder="0 (Free to borrow)"
                    className="w-full pl-7 pr-3 py-2.5 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-white text-xs focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>
                <span className="text-[10px] text-gray-400 mt-1 block">Leave 0 if you are lending for free.</span>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                  Advance Security Deposit (₹)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-xs font-bold text-gray-400">₹</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    name="securityDeposit"
                    value={formData.securityDeposit}
                    onChange={handleChange}
                    placeholder="0 (No advance deposit)"
                    className="w-full pl-7 pr-3 py-2.5 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-white text-xs focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>
                <span className="text-[10px] text-gray-400 mt-1 block">Upfront deposit returned to borrower minus rental fee.</span>
              </div>
            </div>

            {(Number(formData.dailyRate) > 0 || Number(formData.securityDeposit) > 0) && (
              <div className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-emerald-100 dark:border-slate-800 text-[11px] text-gray-600 dark:text-gray-300 space-y-1">
                <span className="font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                  💡 Net Settlement Preview (Example: 1-Day Borrow)
                </span>
                <p>
                  • Upfront Advance collected at pickup: <strong>₹{Number(formData.securityDeposit) || 0}</strong>
                </p>
                <p>
                  • Rental charge earned: <strong>₹{Number(formData.dailyRate) || 0}</strong>
                </p>
                <p>
                  • Net refund you return to neighbor: <strong>₹{Math.max(0, (Number(formData.securityDeposit) || 0) - (Number(formData.dailyRate) || 0))}</strong>
                </p>
              </div>
            )}
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={loading || uploadingImage}
            className="w-full flex justify-center items-center gap-2 py-3 px-4 rounded-xl shadow-sm text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 focus:ring-2 focus:ring-offset-2 focus:ring-emerald-500 transition disabled:opacity-50"
          >
            <PlusCircle className="w-4 h-4" />
            {loading || uploadingImage ? 'Uploading Photo & Publishing...' : 'Post Item for Lending'}
          </button>
        </form>
      </div>

      {/* WhatsApp-style Photo Crop & Adjust Modal */}
      <ImageCropModal
        isOpen={isCropOpen}
        imageSrc={originalImageSrc || previewUrl}
        fileName={selectedFile?.name || 'item-photo.jpg'}
        onClose={() => setIsCropOpen(false)}
        onApply={handleCropApplied}
      />
    </div>
  );
};

export default AddItem;
