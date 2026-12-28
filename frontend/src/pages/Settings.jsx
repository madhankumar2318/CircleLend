import React, { useState, useEffect, useRef } from 'react';
import { useScrollLock } from '../hooks/useScrollLock';
import { 
  User, 
  Mail, 
  Phone, 
  MapPin, 
  FileText, 
  Camera, 
  Sparkles, 
  Save, 
  Loader2, 
  Trash2, 
  Star,
  LogOut,
  ShieldCheck,
  KeyRound,
  Eye,
  EyeOff,
  AlertTriangle,
  History,
  CheckCircle2,
  Lock,
  ShieldAlert,
  Crop
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../context/LanguageContext';
import { useLocationFilter } from '../context/LocationContext';
import { compressImage } from '../utils/imageCompressor';
import { resolveItemImageUrl, ACCEPTED_IMAGE_TYPES, isUnsupportedCameraFormat, checkImageDecodable } from '../utils/imageUtils';
import ImageCropModal from '../components/ImageCropModal';

const Settings = () => {
  const { user, updateUser, logout } = useAuth();
  const { t } = useLanguage();
  const { clearLocation } = useLocationFilter();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const currentTab = tabParam === 'security' ? 'security' : 'profile';

  const toast = useToast();
  const fileInputRef = useRef(null);

  const [saving, setSaving] = useState(false);
  const [savingPrivacyToggle, setSavingPrivacyToggle] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [cropModal, setCropModal] = useState({
    isOpen: false,
    src: '',
    fileName: 'avatar.jpg',
    isObjectUrl: false,
  });
  const [trustScore, setTrustScore] = useState(null);

  // 🔒 Security & Password Form States
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);

  // ⚠️ Danger Zone & Privacy Modal States
  const [deactivateModalOpen, setDeactivateModalOpen] = useState(false);
  const [purgeHistoryModalOpen, setPurgeHistoryModalOpen] = useState(false);
  useScrollLock(deactivateModalOpen || purgeHistoryModalOpen);
  const [deactivatePassword, setDeactivatePassword] = useState('');
  const [showDeactivatePassword, setShowDeactivatePassword] = useState(false);
  const [deactivateConfirmation, setDeactivateConfirmation] = useState('');
  const [deactivateReason, setDeactivateReason] = useState('');
  const [deactivatingAccount, setDeactivatingAccount] = useState(false);

  const stripIndiaPrefix = (rawPhone) => {
    if (!rawPhone) return '';
    let digits = String(rawPhone).replace(/\D/g, '');
    if (digits.length === 12 && digits.startsWith('91')) {
      digits = digits.slice(2);
    } else if (digits.length === 11 && digits.startsWith('0')) {
      digits = digits.slice(1);
    }
    return digits.slice(0, 10);
  };

  const [formData, setFormData] = useState(() => ({
    fullName: user?.fullName || '',
    email: user?.email || '',
    phone: stripIndiaPrefix(user?.phone),
    neighborhood: user?.neighborhood || '',
    bio: user?.bio || '',
    avatarUrl: user?.avatarUrl || '',
    hidePhoneNumber: Boolean(user?.hidePhoneNumber),
  }));

  // Fetch latest profile details & trust score silently in background
  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const res = await api.get('/users/profile');
        if (res.data) {
          setFormData({
            fullName: res.data.fullName || '',
            email: res.data.email || '',
            phone: stripIndiaPrefix(res.data.phone),
            neighborhood: res.data.neighborhood || '',
            bio: res.data.bio || '',
            avatarUrl: res.data.avatarUrl || '',
            hidePhoneNumber: Boolean(res.data.hidePhoneNumber),
          });
        }
        if (user?.id) {
          const trustRes = await api.get(`/users/${user.id}/trust-score`);
          setTrustScore(trustRes.data);
        }
      } catch (err) {
        console.error('Failed to load user profile', err);
        if (user) {
          setFormData({
            fullName: user.fullName || '',
            email: user.email || '',
            phone: stripIndiaPrefix(user.phone),
            neighborhood: user.neighborhood || '',
            bio: user.bio || '',
            avatarUrl: user.avatarUrl || '',
            hidePhoneNumber: Boolean(user.hidePhoneNumber),
          });
        }
      }
    };

    fetchProfile();
  }, [user?.id, user?.avatarUrl]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    if (name === 'phone') {
      const digitsOnly = value.replace(/\D/g, '').slice(0, 10);
      setFormData((prev) => ({ ...prev, phone: digitsOnly }));
      return;
    }
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const closeCropModal = () => {
    if (cropModal.isObjectUrl && cropModal.src) {
      URL.revokeObjectURL(cropModal.src);
    }
    setCropModal({ isOpen: false, src: '', fileName: 'avatar.jpg', isObjectUrl: false });
  };

  // Step 1: Open circular crop/alignment modal when user picks a decodable photo
  const handleAvatarFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file) return;

    const unsupported = isUnsupportedCameraFormat(file);
    if (!file.type.startsWith('image/') && !unsupported) {
      toast.error('Please select an image file (JPG, PNG, or WebP).');
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const canDecode = await checkImageDecodable(objectUrl);
    if (!canDecode) {
      URL.revokeObjectURL(objectUrl);
      toast.error(
        unsupported
          ? 'This iPhone HEIC/camera format cannot be previewed in this browser. Pick a JPG/PNG photo or take a screenshot of it first.'
          : 'Could not read this photo file. Please select a JPG, PNG, or WebP image.'
      );
      return;
    }

    setCropModal({
      isOpen: true,
      src: objectUrl,
      fileName: file.name || 'avatar.jpg',
      isObjectUrl: true,
    });
  };

  const handleAdjustExistingAvatar = async () => {
    if (!formData.avatarUrl) return;
    const resolved = resolveItemImageUrl(formData.avatarUrl);
    try {
      // Bypass cached non-CORS image response so canvas export succeeds cleanly
      const resp = await fetch(resolved, { mode: 'cors', cache: 'reload' });
      if (resp.ok) {
        const blob = await resp.blob();
        const objectUrl = URL.createObjectURL(blob);
        setCropModal({
          isOpen: true,
          src: objectUrl,
          fileName: 'avatar.jpg',
          isObjectUrl: true,
        });
        return;
      }
    } catch {
      // Fallback to direct URL if fetch fails
    }
    setCropModal({
      isOpen: true,
      src: resolved,
      fileName: 'avatar.jpg',
      isObjectUrl: false,
    });
  };

  // Step 2: Compress, upload, and persist cropped avatar immediately across desktop & mobile
  const handleCroppedAvatarApply = async (croppedFile, croppedPreviewUrl) => {
    if (croppedPreviewUrl) {
      URL.revokeObjectURL(croppedPreviewUrl);
    }
    closeCropModal();

    setUploadingAvatar(true);
    try {
      const compressedBlob = await compressImage(croppedFile, {
        maxWidth: 640,
        maxHeight: 640,
        quality: 0.85,
        maxSizeKB: 180,
      });

      const uploadData = new FormData();
      uploadData.append('file', compressedBlob, croppedFile.name || 'avatar.jpg');

      const uploadRes = await api.post('/files/upload', uploadData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      const photoUrl = uploadRes.data.fileUrl || uploadRes.data.url;
      const saveRes = await api.patch('/users/avatar', { avatarUrl: photoUrl });
      const persistedUrl = saveRes.data?.avatarUrl || photoUrl;

      setFormData((prev) => ({ ...prev, avatarUrl: persistedUrl }));
      if (user) {
        updateUser({ ...user, avatarUrl: persistedUrl });
      }
      toast.success('Profile photo updated! ✨');
    } catch (err) {
      console.error('Failed to upload avatar', err);
      toast.error(err.response?.data?.message || 'Failed to upload photo. Please try again.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setUploadingAvatar(true);
    try {
      await api.patch('/users/avatar', { avatarUrl: '' });
      setFormData((prev) => ({ ...prev, avatarUrl: '' }));
      if (user) {
        updateUser({ ...user, avatarUrl: null });
      }
      toast.success('Profile photo removed.');
    } catch (err) {
      console.error('Failed to remove avatar', err);
      toast.error(err.response?.data?.message || 'Failed to remove profile photo.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleToggleHidePhone = async () => {
    if (savingPrivacyToggle) return;
    const nextValue = !formData.hidePhoneNumber;

    // Optimistic UI & AuthContext update so navigating away keeps the choice immediately
    setFormData((prev) => ({ ...prev, hidePhoneNumber: nextValue }));
    if (user) {
      updateUser({ ...user, hidePhoneNumber: nextValue });
    }

    setSavingPrivacyToggle(true);
    try {
      const res = await api.patch('/users/privacy/hide-phone', {
        hidePhoneNumber: nextValue,
      });
      const persisted = Boolean(res.data?.hidePhoneNumber ?? nextValue);
      setFormData((prev) => ({ ...prev, hidePhoneNumber: persisted }));
      if (user) {
        updateUser({ ...user, hidePhoneNumber: persisted });
      }
      toast.success(
        persisted
          ? 'Phone number is now hidden everywhere (+91 **********) 🔒'
          : 'Phone number will unlock after request acceptance'
      );
    } catch (err) {
      // Revert on failure
      setFormData((prev) => ({ ...prev, hidePhoneNumber: !nextValue }));
      if (user) {
        updateUser({ ...user, hidePhoneNumber: !nextValue });
      }
      toast.error(err.response?.data?.message || 'Failed to update phone privacy setting.');
    } finally {
      setSavingPrivacyToggle(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.fullName.trim()) {
      toast.error('Full name is required.');
      return;
    }
    if (!formData.email.trim()) {
      toast.error('Email address is required.');
      return;
    }

    if (formData.phone && formData.phone.length !== 10) {
      toast.error('Please enter a valid 10-digit Indian mobile number.');
      return;
    }

    const formattedPhone = formData.phone ? `+91 ${formData.phone}` : '';

    setSaving(true);
    try {
      const res = await api.put('/users/profile', {
        fullName: formData.fullName.trim(),
        email: formData.email.trim(),
        phone: formattedPhone,
        neighborhood: formData.neighborhood.trim(),
        bio: formData.bio.trim(),
        avatarUrl: formData.avatarUrl,
        hidePhoneNumber: Boolean(formData.hidePhoneNumber),
      });

      updateUser(
        {
          ...user,
          fullName: res.data.fullName,
          email: res.data.email,
          phone: res.data.phone,
          neighborhood: res.data.neighborhood,
          bio: res.data.bio,
          avatarUrl: res.data.avatarUrl,
          hidePhoneNumber: Boolean(res.data.hidePhoneNumber),
        },
        res.data.token
      );

      toast.success(t('savedSuccess', 'Profile and neighborhood identity updated! ✨'));
    } catch (err) {
      console.error('Failed to update profile', err);
      toast.error(err.response?.data?.message || 'Failed to update profile details.');
    } finally {
      setSaving(false);
    }
  };

  const getInitials = (name) => {
    if (!name) return 'U';
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    const newPwd = passwordForm.newPassword;
    const isStrong =
      newPwd.length >= 8 &&
      /[A-Z]/.test(newPwd) &&
      /[a-z]/.test(newPwd) &&
      /\d/.test(newPwd) &&
      /[@$!%*?&#_~^+=.-]/.test(newPwd);

    if (!isStrong) {
      toast.error('New password must be at least 8 characters with uppercase, lowercase, number, and special character.');
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      toast.error('New passwords do not match. Please verify.');
      return;
    }
    setChangingPassword(true);
    try {
      await api.put('/users/change-password', {
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      // Backend blacklists the current JWT and revokes refresh tokens upon password change
      await logout(false);
      toast.success('Password changed successfully! Please sign in with your new password. 🔒');
      navigate('/login');
    } catch (err) {
      console.error('Failed to change password', err);
      const detailMessage = err.response?.data?.details
        ? Object.values(err.response.data.details).join(', ')
        : '';
      toast.error(
        detailMessage ||
          err.response?.data?.message ||
          'Failed to update password. Please check your current password.'
      );
    } finally {
      setChangingPassword(false);
    }
  };

  const handleClearHistory = () => {
    clearLocation();
    [
      'shareit_search_history',
      'shareit_voice_last_query',
      'shareit_voice_last_matched',
      'shareit_pwa_prompt_dismissed',
    ].forEach((key) => {
      try {
        localStorage.removeItem(key);
      } catch {
        // Ignore browser storage access errors
      }
    });
    setPurgeHistoryModalOpen(false);
    toast.success('Cached location and local browser data cleared! Location reset to All India. 🧹');
  };

  const handleDeactivateAccount = async (e) => {
    e.preventDefault();
    if (deactivateConfirmation.trim() !== 'DELETE') {
      toast.error('Please type DELETE to confirm deactivation.');
      return;
    }
    if (!deactivatePassword) {
      toast.error('Please enter your password.');
      return;
    }
    setDeactivatingAccount(true);
    try {
      await api.delete('/users/account', {
        data: {
          password: deactivatePassword,
          reason: deactivateReason || 'User requested deactivation',
        },
      });
      setDeactivateModalOpen(false);
      toast.success('Your account has been deactivated. Goodbye neighbor! 👋');
      logout();
      navigate('/login');
    } catch (err) {
      console.error('Failed to deactivate account', err);
      toast.error(err.response?.data?.message || 'Failed to deactivate account. Ensure you have no active borrowed items.');
    } finally {
      setDeactivatingAccount(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 animate-fade-in">
      {currentTab === 'profile' ? (
        <div className="space-y-8">
          {/* Header */}
          <div className="border-b border-slate-300/80 dark:border-slate-800 pb-5">
            <h1 className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white flex items-center gap-2.5">
              <User className="w-7 h-7 text-emerald-600 dark:text-emerald-400" />
              {t('settingsTitle')}
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              {t('settingsSubtitle')}
            </p>
          </div>

          {/* Main Profile Form Card */}
          <div className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm">
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Avatar Upload Header */}
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 pb-6 border-b border-slate-200 dark:border-slate-800">
            <div className="relative group">
              <div className="w-24 h-24 rounded-full overflow-hidden bg-gradient-to-tr from-emerald-600 to-teal-500 text-white flex items-center justify-center font-black text-3xl shadow-md border-2 border-emerald-500/40 dark:border-slate-700">
                {formData.avatarUrl ? (
                  <img
                    src={resolveItemImageUrl(formData.avatarUrl)}
                    alt={formData.fullName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span>{getInitials(formData.fullName || user?.fullName)}</span>
                )}
              </div>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingAvatar}
                className="absolute bottom-0 right-0 p-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-full shadow-md transition border-2 border-white dark:border-slate-900"
                title={t('uploadPhoto')}
              >
                {uploadingAvatar ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Camera className="w-4 h-4" />
                )}
              </button>

              <input
                type="file"
                ref={fileInputRef}
                onChange={handleAvatarFileChange}
                accept={ACCEPTED_IMAGE_TYPES}
                className="hidden"
              />
            </div>

            <div className="space-y-1.5 text-center sm:text-left flex-1">
              <h3 className="text-base font-bold text-gray-900 dark:text-white">
                {t('profileAvatarTitle')}
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400 max-w-md">
                {t('profileAvatarDesc')}
              </p>
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingAvatar}
                  className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-transparent rounded-xl text-xs font-semibold shadow-2xs transition"
                >
                  {uploadingAvatar ? 'Saving...' : t('uploadPhoto')}
                </button>
                {formData.avatarUrl && (
                  <>
                    <button
                      type="button"
                      onClick={handleAdjustExistingAvatar}
                      disabled={uploadingAvatar}
                      className="px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs font-semibold transition flex items-center gap-1"
                    >
                      <Crop className="w-3.5 h-3.5" />
                      Adjust / Crop
                    </button>
                    <button
                      type="button"
                      onClick={handleRemoveAvatar}
                      disabled={uploadingAvatar}
                      className="px-3 py-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl text-xs font-semibold transition flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {t('remove')}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Personal Details Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {/* Full Name */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-gray-700 dark:text-gray-300">
                {t('fullName')} <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-gray-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  name="fullName"
                  value={formData.fullName}
                  onChange={handleInputChange}
                  required
                  placeholder={t('fullName')}
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-2xl border border-slate-300 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 text-sm text-gray-900 dark:text-white shadow-2xs focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none transition"
                />
              </div>
            </div>

            {/* Email */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-gray-700 dark:text-gray-300">
                {t('email')} <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-gray-400 absolute left-3.5 top-3" />
                <input
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleInputChange}
                  required
                  placeholder="you@example.com"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-2xl border border-slate-300 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 text-sm text-gray-900 dark:text-white shadow-2xs focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none transition"
                />
              </div>
            </div>

            {/* Phone Number */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold text-gray-700 dark:text-gray-300">
                  {t('phone')}
                </label>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 dark:bg-transparent dark:border-transparent dark:px-0 dark:py-0 dark:text-emerald-400 font-semibold">
                  Verified Contact
                </span>
              </div>
              <div className="flex items-center rounded-2xl border border-slate-300 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 shadow-2xs focus-within:ring-2 focus-within:ring-emerald-500 focus-within:border-emerald-500 transition overflow-hidden">
                <div className="flex items-center gap-1.5 pl-3.5 pr-3 py-2.5 bg-slate-100 dark:bg-slate-900 border-r border-slate-300 dark:border-slate-800 text-sm font-bold text-slate-700 dark:text-gray-300 select-none flex-shrink-0">
                  <Phone className="w-4 h-4 text-gray-400" />
                  <span>+91</span>
                </div>
                <input
                  type="tel"
                  inputMode="numeric"
                  name="phone"
                  maxLength={10}
                  value={formData.phone}
                  onChange={handleInputChange}
                  placeholder="9876543210"
                  className="w-full px-3.5 py-2.5 bg-transparent text-sm text-gray-900 dark:text-white outline-none"
                />
              </div>

              {/* Always Hide Phone Number Privacy Toggle */}
              <button
                type="button"
                onClick={handleToggleHidePhone}
                disabled={savingPrivacyToggle}
                className={`w-full mt-2 p-3 rounded-2xl border text-left transition flex items-center justify-between gap-3 ${
                  formData.hidePhoneNumber
                    ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800'
                    : 'bg-slate-50/80 dark:bg-slate-950/40 border-slate-300 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-700 shadow-2xs'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <Lock
                    className={`w-4 h-4 mt-0.5 flex-shrink-0 ${
                      formData.hidePhoneNumber
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-gray-400'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-gray-900 dark:text-white">
                      Always hide my phone number
                    </div>
                    <p className="text-[11px] text-gray-500 dark:text-gray-400 leading-snug mt-0.5">
                      Keep your number masked even after a borrow request is accepted. Use built-in Chat instead.
                    </p>
                  </div>
                </div>
                <span
                  className={`relative inline-flex h-5 w-10 flex-shrink-0 items-center rounded-full transition-colors ${
                    formData.hidePhoneNumber
                      ? 'bg-emerald-600'
                      : 'bg-gray-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                      formData.hidePhoneNumber ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                </span>
              </button>
            </div>

            {/* Neighborhood / Apartment Tag */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold text-gray-700 dark:text-gray-300">
                  {t('neighborhood')}
                </label>
              </div>
              <div className="relative">
                <MapPin className="w-4 h-4 text-gray-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  name="neighborhood"
                  value={formData.neighborhood}
                  onChange={handleInputChange}
                  placeholder="e.g. Area, Town, or City"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-2xl border border-slate-300 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 text-sm text-gray-900 dark:text-white shadow-2xs focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none transition"
                />
              </div>
              <p className="text-[11px] text-gray-400">
                {t('neighborhoodDesc')}
              </p>
            </div>
          </div>

          {/* Neighbor Bio / Introduction */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold text-gray-700 dark:text-gray-300">
                {t('bio')}
              </label>
              <span className="text-[11px] text-gray-400">
                {formData.bio.length}/1000
              </span>
            </div>
            <div className="relative">
              <FileText className="w-4 h-4 text-gray-400 absolute left-3.5 top-3.5" />
              <textarea
                name="bio"
                rows={3}
                value={formData.bio}
                onChange={handleInputChange}
                maxLength={1000}
                placeholder="e.g., DIY enthusiast & gardener — happy to lend power drills, ladder, car pressure washer, and camping gear! Let's build a greener neighborhood together."
                className="w-full pl-10 pr-3.5 py-3 rounded-2xl border border-slate-300 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 text-sm text-gray-900 dark:text-white shadow-2xs focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none transition resize-none"
              />
            </div>
            <p className="text-[11px] text-gray-400">
              {t('bioDesc')}
            </p>
          </div>

          {/* Submit Button */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-2xl text-xs sm:text-sm font-bold transition flex items-center gap-2 shadow-sm"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t('saving')}</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>{t('saveProfile')}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Live Neighborhood Identity Card Preview */}
      <div className="bg-gradient-to-br from-emerald-50/90 via-teal-50/60 to-white dark:from-emerald-500/5 dark:via-teal-500/5 dark:to-transparent border border-emerald-300 dark:border-emerald-500/20 rounded-3xl p-6 sm:p-7 space-y-4 shadow-2xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300">
            <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>{t('livePreviewTitle')}</span>
          </div>
          <span className="text-[10px] uppercase font-bold tracking-wider px-2.5 py-0.5 bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-transparent rounded-full">
            {t('communityCard')}
          </span>
        </div>

        <div className="p-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-300 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-full overflow-hidden bg-gradient-to-tr from-emerald-600 to-teal-500 text-white flex items-center justify-center font-black text-xl shadow-xs border border-emerald-400/30 flex-shrink-0">
              {formData.avatarUrl ? (
                <img
                  src={resolveItemImageUrl(formData.avatarUrl)}
                  alt={formData.fullName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span>{getInitials(formData.fullName || user?.fullName)}</span>
              )}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="font-bold text-gray-900 dark:text-white text-base">
                  {formData.fullName || user?.fullName || 'Neighbor'}
                </h4>
                <span className="px-2 py-0.5 bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-transparent rounded-md text-[10px] font-bold">
                  {t('verifiedNeighbor')}
                </span>
              </div>

              <div className="flex items-center gap-3 text-xs text-gray-500 dark:text-gray-400 mt-1 flex-wrap">
                {formData.neighborhood ? (
                  <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                    <MapPin className="w-3.5 h-3.5" />
                    {formData.neighborhood}
                  </span>
                ) : (
                  <span className="text-gray-400 italic">{t('noNeighborhoodSet')}</span>
                )}
                {formData.phone && (
                  <span className="flex items-center gap-1 text-gray-600 dark:text-gray-400">
                    <Phone className="w-3 h-3 text-emerald-500" />
                    {t('phoneVerified')}
                  </span>
                )}
              </div>
            </div>
          </div>

          {trustScore && (
            <div className="flex items-center gap-2 self-end sm:self-auto px-3 py-1.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-xl text-xs shadow-2xs">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
              <span className="font-black text-amber-800 dark:text-amber-200">
                {trustScore.averageRating?.toFixed(1) || '5.0'}
              </span>
              <span className="text-gray-400 text-[11px]">
                ({trustScore.totalReviews || 0})
              </span>
            </div>
          )}
        </div>

        {formData.bio && (
          <p className="text-xs text-gray-600 dark:text-gray-300 italic bg-white/80 dark:bg-slate-900/70 p-3 rounded-xl border border-slate-300/80 dark:border-slate-800">
            "{formData.bio}"
          </p>
        )}
      </div>

      {/* 🚪 Session & Sign Out Card inside Settings */}
      <div className="p-6 bg-white dark:bg-slate-900 border border-rose-200 dark:border-slate-800 rounded-3xl shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="p-3 bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 rounded-2xl border border-rose-200 dark:border-rose-900/40 flex-shrink-0">
            <LogOut className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-gray-900 dark:text-white">
              {t('signOutTitle')}
            </h4>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              {t('signOutDesc')}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            logout();
            navigate('/login');
          }}
          className="px-5 py-2.5 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800 rounded-2xl text-xs font-bold transition flex items-center gap-2 shadow-2xs whitespace-nowrap self-end sm:self-auto"
        >
          <LogOut className="w-4 h-4" />
          <span>{t('signOutButton')}</span>
        </button>
      </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Security Header */}
          <div className="border-b border-slate-300/80 dark:border-slate-800 pb-5">
            <h1 className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white flex items-center gap-2.5">
              <ShieldCheck className="w-7 h-7 text-emerald-600 dark:text-emerald-400" />
              <span>{t('securitySectionTitle', 'Security & Data Management')}</span>
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              {t('securitySectionDesc', 'Manage your account credentials, clear on-device search traces, and safely control your account lifecycle.')}
            </p>
          </div>

          {/* 🔑 Change Password Card */}
          <div className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
            <div className="flex items-center gap-3 pb-5 border-b border-slate-200 dark:border-slate-800">
              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-transparent rounded-2xl flex-shrink-0">
                <KeyRound className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-white">
                  Change Password
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  Update your credentials regularly to keep your shared tools and borrower account safe.
                </p>
              </div>
            </div>

            <form onSubmit={handlePasswordChange} className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
              <div className="lg:col-span-7 space-y-4">
                {/* Current Password */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-gray-700 dark:text-gray-300">
                    Current Password
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      type={showCurrentPassword ? 'text' : 'password'}
                      required
                      value={passwordForm.currentPassword}
                      onChange={(e) => setPasswordForm((p) => ({ ...p, currentPassword: e.target.value }))}
                      placeholder="Enter current password"
                      className="w-full pl-10 pr-10 py-2.5 rounded-2xl border border-slate-300 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 text-sm text-gray-900 dark:text-white shadow-2xs focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPassword((prev) => !prev)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition"
                    >
                      {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* New Password */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-gray-700 dark:text-gray-300">
                    New Password
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={passwordForm.newPassword}
                      onChange={(e) => setPasswordForm((p) => ({ ...p, newPassword: e.target.value }))}
                      placeholder="New password (min 8 chars)"
                      className="w-full pl-10 pr-10 py-2.5 rounded-2xl border border-slate-300 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 text-sm text-gray-900 dark:text-white shadow-2xs focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition"
                    >
                      {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Confirm New Password */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-gray-700 dark:text-gray-300">
                    Confirm New Password
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      required
                      value={passwordForm.confirmPassword}
                      onChange={(e) => setPasswordForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                      placeholder="Re-enter new password"
                      className="w-full pl-10 pr-10 py-2.5 rounded-2xl border border-slate-300 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 text-sm text-gray-900 dark:text-white shadow-2xs focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition"
                    >
                      {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={
                      changingPassword ||
                      !passwordForm.currentPassword ||
                      passwordForm.newPassword.length < 8 ||
                      !/[A-Z]/.test(passwordForm.newPassword) ||
                      !/[a-z]/.test(passwordForm.newPassword) ||
                      !/\d/.test(passwordForm.newPassword) ||
                      !/[@$!%*?&#_~^+=.-]/.test(passwordForm.newPassword) ||
                      passwordForm.newPassword !== passwordForm.confirmPassword
                    }
                    className="w-full sm:w-auto justify-center px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-2xl text-xs sm:text-sm font-bold transition flex items-center gap-2 shadow-sm"
                  >
                    {changingPassword ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Updating Password...</span>
                      </>
                    ) : (
                      <>
                        <KeyRound className="w-4 h-4" />
                        <span>Update Password</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Password Strength & Requirements Side Panel */}
              {(() => {
                const passwordRules = [
                  {
                    label: 'At least 8 characters long',
                    met: passwordForm.newPassword.length >= 8,
                  },
                  {
                    label: 'Uppercase & lowercase letters (A-Z, a-z)',
                    met: /[A-Z]/.test(passwordForm.newPassword) && /[a-z]/.test(passwordForm.newPassword),
                  },
                  {
                    label: 'At least one number (0-9)',
                    met: /\d/.test(passwordForm.newPassword),
                  },
                  {
                    label: 'At least one special character (@, $, !, %, *, ?, &, #, etc.)',
                    met: /[@$!%*?&#_~^+=.-]/.test(passwordForm.newPassword),
                  },
                  {
                    label: 'Passwords match perfectly',
                    met: Boolean(
                      passwordForm.newPassword &&
                      passwordForm.confirmPassword &&
                      passwordForm.newPassword === passwordForm.confirmPassword
                    ),
                  },
                ];
                const metCount = passwordRules.filter((r) => r.met).length;

                return (
                  <div className="lg:col-span-5 bg-slate-50/90 dark:bg-slate-950/60 rounded-2xl border border-slate-300 dark:border-slate-800 p-5 shadow-2xs space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-gray-800 dark:text-gray-200">
                        <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                        <span>Password Requirements</span>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          metCount === passwordRules.length
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-gray-400 border-slate-300 dark:border-slate-700'
                        }`}
                      >
                        {metCount}/{passwordRules.length}
                      </span>
                    </div>

                    <div className="space-y-2.5 text-xs">
                      {passwordRules.map((rule) => (
                        <div key={rule.label} className="flex items-start gap-2">
                          <CheckCircle2
                            className={`w-3.5 h-3.5 mt-0.5 flex-shrink-0 transition-colors ${
                              rule.met
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-gray-300 dark:text-slate-700'
                            }`}
                          />
                          <span
                            className={
                              rule.met
                                ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                                : 'text-gray-500 dark:text-gray-400'
                            }
                          >
                            {rule.label}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                      <p className="text-[11px] text-gray-500 dark:text-gray-400 leading-relaxed">
                        Choose a unique password you don&apos;t reuse elsewhere to protect your rentals, chats, and deposit history.
                      </p>
                    </div>
                  </div>
                );
              })()}
            </form>
          </div>

          {/* 🧹 Data Privacy & Query History Card */}
          <div className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
            <div className="flex items-start gap-3.5">
              <div className="p-3 bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-transparent rounded-2xl flex-shrink-0">
                <History className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-gray-900 dark:text-white">
                  Clear Cached Location & Local History
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400 max-w-xl">
                  Reset saved locality, cached GPS coordinates (back to All India), search/voice caches, and temporary browser preferences on this device.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPurgeHistoryModalOpen(true)}
              className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-gray-200 border border-slate-300 dark:border-transparent rounded-2xl text-xs font-bold transition flex items-center gap-2 shadow-2xs whitespace-nowrap self-end sm:self-auto"
            >
              <Trash2 className="w-4 h-4 text-gray-500" />
              <span>Purge Local History</span>
            </button>
          </div>

          {/* ⚠️ Danger Zone: Account Deactivation */}
          <div className="bg-rose-50/70 dark:bg-rose-950/20 border border-rose-300 dark:border-rose-900/50 rounded-3xl p-6 sm:p-8 shadow-sm space-y-4">
            <div className="flex items-center gap-3 pb-3 border-b border-rose-200/80 dark:border-rose-900/30">
              <div className="p-3 bg-rose-100 dark:bg-rose-900/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-transparent rounded-2xl flex-shrink-0">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div>
                <span className="text-[10px] uppercase font-black tracking-widest text-rose-600 dark:text-rose-400">
                  DANGER ZONE
                </span>
                <h3 className="text-base font-bold text-gray-900 dark:text-white">
                  Deactivate or Delete Account
                </h3>
              </div>
            </div>

            <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">
              Deactivating your account will instantly take all your shared tools offline, cancel pending neighborhood requests, and permanently end your session. 
              <strong className="text-rose-600 dark:text-rose-400"> Note:</strong> Deactivation is strictly blocked if you currently hold unreturned equipment borrowed from neighbors.
            </p>

            <div className="pt-2 flex justify-start">
              <button
                type="button"
                onClick={() => {
                  setDeactivateConfirmation('');
                  setDeactivatePassword('');
                  setDeactivateReason('');
                  setDeactivateModalOpen(true);
                }}
                className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-2xl text-xs sm:text-sm font-bold transition flex items-center gap-2 shadow-sm"
              >
                <AlertTriangle className="w-4 h-4" />
                <span>Deactivate Account</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ⚠️ Safety Account Deactivation Confirmation Modal */}
      {deactivateModalOpen && (
        <div className="fixed inset-0 !mt-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm overscroll-contain animate-fade-in">
          <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/60 rounded-3xl max-w-md w-full p-6 sm:p-7 shadow-2xl space-y-5 animate-scale-in">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-rose-100 dark:bg-rose-900/40 text-rose-600 dark:text-rose-400 rounded-2xl flex-shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                  Deactivate Account
                </h3>
                <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                  This action is permanent and immediate
                </p>
              </div>
            </div>

            <p className="text-xs text-gray-600 dark:text-gray-400">
              Please enter your current password and type <strong className="font-mono text-rose-600 dark:text-rose-400">DELETE</strong> below to confirm.
            </p>

            <form onSubmit={handleDeactivateAccount} className="space-y-4">
              {/* Reason (Optional) */}
              <div className="space-y-1">
                <label className="block text-xs font-bold text-gray-700 dark:text-gray-300">
                  Reason for leaving (Optional)
                </label>
                <input
                  type="text"
                  value={deactivateReason}
                  onChange={(e) => setDeactivateReason(e.target.value)}
                  placeholder="e.g., Relocated to another city"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs text-gray-900 dark:text-white focus:ring-2 focus:ring-rose-500 outline-none"
                />
              </div>

              {/* Password Confirmation */}
              <div className="space-y-1">
                <label className="block text-xs font-bold text-gray-700 dark:text-gray-300">
                  Confirm Password <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showDeactivatePassword ? 'text' : 'password'}
                    required
                    value={deactivatePassword}
                    onChange={(e) => setDeactivatePassword(e.target.value)}
                    placeholder="Enter your current password"
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-gray-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs text-gray-900 dark:text-white focus:ring-2 focus:ring-rose-500 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowDeactivatePassword((prev) => !prev)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition"
                    title={showDeactivatePassword ? 'Hide password' : 'Show password'}
                    aria-label={showDeactivatePassword ? 'Hide password' : 'Show password'}
                  >
                    {showDeactivatePassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Confirmation Phrase */}
              <div className="space-y-1">
                <label className="block text-xs font-bold text-gray-700 dark:text-gray-300">
                  Type <span className="font-mono text-rose-600 dark:text-rose-400 font-black">DELETE</span> to confirm <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={deactivateConfirmation}
                  onChange={(e) => setDeactivateConfirmation(e.target.value)}
                  placeholder="Type DELETE"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-rose-300 dark:border-rose-900/60 bg-rose-50/30 dark:bg-rose-950/20 text-xs font-mono font-bold text-gray-900 dark:text-white focus:ring-2 focus:ring-rose-500 outline-none"
                />
              </div>

              {/* Modal Buttons */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setDeactivateModalOpen(false)}
                  disabled={deactivatingAccount}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-800 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    deactivatingAccount ||
                    deactivateConfirmation.trim() !== 'DELETE' ||
                    !deactivatePassword
                  }
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white transition flex items-center gap-2 shadow-xs"
                >
                  {deactivatingAccount ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Deactivating...</span>
                    </>
                  ) : (
                    <span>Permanently Deactivate</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 🧹 Purge Local History Confirmation Modal */}
      {purgeHistoryModalOpen && (
        <div
          onClick={() => setPurgeHistoryModalOpen(false)}
          className="fixed inset-0 !mt-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm overscroll-contain animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-3xl max-w-md w-full p-6 sm:p-7 shadow-2xl space-y-5 animate-scale-in"
          >
            <div className="flex items-center gap-3">
              <div className="p-3 bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-transparent rounded-2xl flex-shrink-0">
                <History className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                  Purge Local History & Location?
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">
                  Browser privacy cleanup
                </p>
              </div>
            </div>

            <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">
              This clears your saved locality and cached GPS coordinates (resetting your filter to All India), along with any local search, voice, or banner caches on this browser. Your account, listings, theme, and login session won&apos;t be affected.
            </p>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setPurgeHistoryModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-700 dark:text-gray-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearHistory}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white transition flex items-center gap-2 shadow-sm"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Confirm Purge</span>
              </button>
            </div>
          </div>
        </div>
      )}
      <ImageCropModal
        isOpen={cropModal.isOpen}
        imageSrc={cropModal.src}
        fileName={cropModal.fileName}
        initialAspectId="1:1"
        lockAspect
        circularOverlay
        onClose={closeCropModal}
        onApply={handleCroppedAvatarApply}
        onChooseAnother={() => {
          closeCropModal();
          fileInputRef.current?.click();
        }}
      />
    </div>
  );
};

export default Settings;
