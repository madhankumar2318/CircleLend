/**
 * Image utilities for Share-It:
 * Provides smart category and keyword-aware default fallback images,
 * robust URL resolution, and bulletproof error fallback handlers.
 */
import api from '../services/api';

// Category and title-aware high-resolution default images
export const CATEGORY_FALLBACK_IMAGES = {
  'Electronics': 'https://images.unsplash.com/photo-1550009158-9ebf69173e03?w=800&auto=format&fit=crop&q=80',
  'Tools & DIY': 'https://images.unsplash.com/photo-1581244277943-fe4a9c777189?w=800&auto=format&fit=crop&q=80',
  'Outdoors & Camping': 'https://images.unsplash.com/photo-1504280390367-361c6d9f38f4?w=800&auto=format&fit=crop&q=80',
  'Home & Kitchen': 'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?w=800&auto=format&fit=crop&q=80',
  'Books & Study': 'https://images.unsplash.com/photo-1497633762265-9d179a990aa6?w=800&auto=format&fit=crop&q=80',
  'Sports & Fitness': 'https://images.unsplash.com/photo-1517838277536-f5f99be501cd?w=800&auto=format&fit=crop&q=80',
  'Party & Games': 'https://images.unsplash.com/photo-1610890716171-6b1bb98ffd09?w=800&auto=format&fit=crop&q=80',
  'default': 'https://images.unsplash.com/photo-1586023492125-27b2c045efd7?w=800&auto=format&fit=crop&q=80',
};

// Specialized keyword-aware fallbacks for common community items
export const KEYWORD_FALLBACK_IMAGES = [
  {
    keywords: ['remote', 'tv remote', 'controller', 'remote control'],
    url: 'https://images.unsplash.com/photo-1593784991095-a205069470b6?w=800&auto=format&fit=crop&q=80',
  },
  {
    keywords: ['camera', 'dslr', 'lens', 'sony alpha', 'canon', 'nikon'],
    url: 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?w=800&auto=format&fit=crop&q=80',
  },
  {
    keywords: ['drill', 'dewalt', 'bosch', 'hammer drill', 'screwdriver'],
    url: 'https://images.unsplash.com/photo-1504148455328-c376907d081c?w=800&auto=format&fit=crop&q=80',
  },
  {
    keywords: ['projector', 'screen', 'beamer'],
    url: 'https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?w=800&auto=format&fit=crop&q=80',
  },
  {
    keywords: ['tent', 'sleeping bag', 'backpack', 'trekking'],
    url: 'https://images.unsplash.com/photo-1510312305653-8ed496efae75?w=800&auto=format&fit=crop&q=80',
  },
  {
    keywords: ['bicycle', 'bike', 'cycle'],
    url: 'https://images.unsplash.com/photo-1485965120184-e220f721d03e?w=800&auto=format&fit=crop&q=80',
  },
  {
    keywords: ['ladder', 'step ladder', 'extension ladder'],
    url: 'https://images.unsplash.com/photo-1581244277943-fe4a9c777189?w=800&auto=format&fit=crop&q=80',
  },
];

// Offline, reliable SVG placeholder if network/Unsplash is blocked
export const FALLBACK_SVG = "data:image/svg+xml;charset=UTF-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22600%22%20height%3D%22400%22%20viewBox%3D%220%200%20600%20400%22%3E%3Crect%20fill%3D%22%231e293b%22%20width%3D%22600%22%20height%3D%22400%22%2F%3E%3Ccircle%20cx%3D%22300%22%20cy%3D%22180%22%20r%3D%2250%22%20fill%3D%22none%22%20stroke%3D%22%23059669%22%20stroke-width%3D%228%22%2F%3E%3Cpath%20d%3D%22M220%20220%20L270%20160%20L310%20200%20L350%20140%20L400%20220%20Z%22%20fill%3D%22%2310b981%22%20opacity%3D%220.7%22%2F%3E%3Ctext%20x%3D%22300%22%20y%3D%22280%22%20fill%3D%22%2394a3b8%22%20font-family%3D%22sans-serif%22%20font-size%3D%2218%22%20font-weight%3D%22600%22%20text-anchor%3D%22middle%22%3ECircleLend%20Community%20Item%3C%2Ftext%3E%3C%2Fsvg%3E";

/**
 * Returns a high-quality relevant image matching the item's title or category
 */
export function getDefaultItemImage(category = '', title = '') {
  const cleanTitle = (title || '').toLowerCase();
  for (const entry of KEYWORD_FALLBACK_IMAGES) {
    if (entry.keywords.some((k) => cleanTitle.includes(k))) {
      return entry.url;
    }
  }

  if (category && CATEGORY_FALLBACK_IMAGES[category]) {
    return CATEGORY_FALLBACK_IMAGES[category];
  }

  return CATEGORY_FALLBACK_IMAGES['default'];
}

/**
 * Normalizes item image URLs, automatically re-routing legacy backend references
 * or relative paths to the active Render production backend.
 */
export function resolveItemImageUrl(url, category = '', title = '') {
  if (!url || typeof url !== 'string' || !url.trim()) {
    return getDefaultItemImage(category, title);
  }
  let cleanUrl = url.trim();

  // 1. Remap old deleted/previous Render services or localhost to current active Render backend
  if (
    cleanUrl.includes('share-it-wmi3.onrender.com') ||
    cleanUrl.includes('share-it-xd01.onrender.com') ||
    cleanUrl.includes('localhost:') ||
    cleanUrl.includes('127.0.0.1:')
  ) {
    const fileName = cleanUrl.substring(cleanUrl.lastIndexOf('/') + 1);
    return `https://circlelend.onrender.com/api/files/${fileName}`;
  }

  // 2. Remap root-relative or relative paths to active Render backend
  if (cleanUrl.startsWith('/api/files/') || cleanUrl.startsWith('/files/')) {
    const fileName = cleanUrl.substring(cleanUrl.lastIndexOf('/') + 1);
    return `https://circlelend.onrender.com/api/files/${fileName}`;
  }

  // 3. If raw filename without slash, prepend backend endpoint
  if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://') && !cleanUrl.startsWith('data:')) {
    return `https://circlelend.onrender.com/api/files/${cleanUrl}`;
  }

  return cleanUrl;
}

/**
 * Robust image error handler that breaks infinite fallback loops and cascades to reliable SVG
 */
export function handleImageError(e, category = '', title = '') {
  if (!e || !e.target) return;
  e.target.onerror = null; // Break infinite retry loop
  const fallback = getDefaultItemImage(category, title);
  if (e.target.src !== fallback) {
    e.target.src = fallback;
    e.target.onerror = () => {
      e.target.onerror = null;
      e.target.src = FALLBACK_SVG;
    };
  } else {
    e.target.src = FALLBACK_SVG;
  }
}

export const ACCEPTED_IMAGE_TYPES = 'image/*';

const KNOWN_IMAGE_EXTENSIONS = [
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.bmp',
  '.avif',
  '.heic',
  '.heif',
];

const HEIC_BRANDS = new Set([
  'heic',
  'heix',
  'hevc',
  'hevx',
  'mif1',
  'msf1',
  'heis',
  'heim',
  'hevm',
  'hevs',
]);

export function isHeicFile(file) {
  if (!file) return false;
  const type = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  return (
    type === 'image/heic' ||
    type === 'image/heif' ||
    name.endsWith('.heic') ||
    name.endsWith('.heif')
  );
}

/**
 * Checks whether the current file uses non-HEIC camera/RAW formats that browsers cannot decode natively.
 */
export function isUnsupportedCameraFormat(file) {
  if (!file) return false;
  const type = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  return (
    type === 'image/tiff' ||
    name.endsWith('.tif') ||
    name.endsWith('.tiff') ||
    name.endsWith('.dng') ||
    name.endsWith('.raw')
  );
}

function hasKnownImageExtension(file) {
  const name = (file?.name || '').toLowerCase();
  return KNOWN_IMAGE_EXTENSIONS.some((ext) => name.endsWith(ext));
}

async function hasHeicMagicBytes(file) {
  try {
    const buffer = await file.slice(0, 16).arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (bytes.length < 12) return false;
    const ftyp = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
    if (ftyp !== 'ftyp') return false;
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
    return HEIC_BRANDS.has(brand);
  } catch {
    return false;
  }
}

function loadImageElement(src) {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const probe = new Image();
    probe.onload = () => {
      if (probe.naturalWidth > 0 && probe.naturalHeight > 0) {
        resolve(probe);
      } else {
        resolve(null);
      }
    };
    probe.onerror = () => resolve(null);
    probe.src = src;
  });
}

/**
 * Verifies that the browser can actually decode a local/remote image URL.
 */
export async function checkImageDecodable(src) {
  const img = await loadImageElement(src);
  return Boolean(img);
}

async function renderImageElementToJpegFile(img, originalFileName) {
  const maxDim = 2048;
  let width = img.naturalWidth;
  let height = img.naturalHeight;
  if (width > maxDim || height > maxDim) {
    if (width >= height) {
      height = Math.round((height * maxDim) / width);
      width = maxDim;
    } else {
      width = Math.round((width * maxDim) / height);
      height = maxDim;
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not convert image in this browser.');
  }
  ctx.drawImage(img, 0, 0, width, height);
  const jpegBlob = await new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92)
  );
  if (!jpegBlob) {
    throw new Error('Could not export converted JPEG image.');
  }
  const baseName = (originalFileName || 'photo').replace(/\.[^/.]+$/, '') || 'photo';
  return new File([jpegBlob], `${baseName}.jpg`, {
    type: 'image/jpeg',
    lastModified: Date.now(),
  });
}

async function convertHeicViaClient(file) {
  let heicModule;
  try {
    heicModule = await import('heic-to/csp');
  } catch {
    return null;
  }

  const heicToFn =
    typeof heicModule?.heicTo === 'function'
      ? heicModule.heicTo
      : typeof heicModule?.default?.heicTo === 'function'
        ? heicModule.default.heicTo
        : typeof heicModule?.default === 'function'
          ? heicModule.default
          : null;

  if (!heicToFn) {
    return null;
  }

  const converted = await heicToFn({
    blob: file,
    type: 'image/jpeg',
    quality: 0.9,
  });
  const jpegBlob = Array.isArray(converted) ? converted[0] : converted;
  return jpegBlob instanceof Blob && jpegBlob.size > 0 ? jpegBlob : null;
}

async function extractBlobErrorMessage(blob, fallbackMessage) {
  try {
    if (blob instanceof Blob) {
      const text = await blob.text();
      const parsed = JSON.parse(text);
      if (parsed?.message) return parsed.message;
    }
  } catch {
    // ignore non-JSON blob responses
  }
  return fallbackMessage;
}

async function convertHeicViaServer(file) {
  if (file.size > 10 * 1024 * 1024) {
    throw new Error(
      'This iPhone HEIC photo is larger than 10MB and could not be converted on this device. Please try a smaller photo or take a screenshot of it.'
    );
  }

  const formData = new FormData();
  formData.append('file', file);

  try {
    const res = await api.post('/files/convert-preview', formData, {
      responseType: 'blob',
      timeout: 45000,
    });
    if (!(res?.data instanceof Blob) || res.data.size === 0) {
      throw new Error('Server could not convert this iPhone HEIC photo.');
    }
    return res.data;
  } catch (err) {
    const msg = await extractBlobErrorMessage(
      err?.response?.data,
      'Could not convert this iPhone HEIC photo. Please try a JPG/PNG photo or take a screenshot of it.'
    );
    throw new Error(msg);
  }
}

async function convertHeicFileToJpeg(file) {
  let jpegBlob = null;
  try {
    jpegBlob = await convertHeicViaClient(file);
  } catch (clientErr) {
    console.warn('Browser HEIC decode fell back to server converter:', clientErr?.message || clientErr);
    jpegBlob = null;
  }

  if (!jpegBlob) {
    jpegBlob = await convertHeicViaServer(file);
  }

  const baseName = (file.name || 'photo').replace(/\.[^/.]+$/, '') || 'photo';
  return new File([jpegBlob], `${baseName}.jpg`, {
    type: 'image/jpeg',
    lastModified: Date.now(),
  });
}

/**
 * Ensures any picked image (including iPhone HEIC/HEIF photos on Android & Windows)
 * is converted if needed to a browser-decodable JPEG before previewing or uploading.
 */
export async function prepareBrowserCompatibleImage(file, { onConverting } = {}) {
  if (!file || file.size === 0) {
    throw new Error('Selected photo file is empty or unreadable.');
  }

  const mime = (file.type || '').toLowerCase();
  const magicHeic = await hasHeicMagicBytes(file);
  const heicDetected = isHeicFile(file) || magicHeic;

  if (!mime.startsWith('image/') && !hasKnownImageExtension(file) && !heicDetected) {
    throw new Error('Please select a valid photo (JPG, PNG, WebP, or HEIC).');
  }

  if (isUnsupportedCameraFormat(file) && !heicDetected) {
    throw new Error(
      'This camera format (TIFF/RAW) cannot be previewed in the browser. Please choose a JPG, PNG, WebP, or HEIC photo.'
    );
  }

  const probeUrl = URL.createObjectURL(file);
  try {
    const decodedImg = await loadImageElement(probeUrl);
    if (decodedImg) {
      if (heicDetected) {
        if (typeof onConverting === 'function') onConverting();
        if (typeof decodedImg.decode === 'function') {
          await decodedImg.decode().catch(() => {});
        }
        const convertedFile = await renderImageElementToJpegFile(decodedImg, file.name);
        return { file: convertedFile, convertedFromHeic: true };
      }
      return { file, convertedFromHeic: false };
    }
  } finally {
    URL.revokeObjectURL(probeUrl);
  }

  if (heicDetected) {
    if (typeof onConverting === 'function') onConverting();
    const convertedFile = await convertHeicFileToJpeg(file);
    const verifyUrl = URL.createObjectURL(convertedFile);
    let verified = false;
    try {
      verified = await checkImageDecodable(verifyUrl);
    } finally {
      URL.revokeObjectURL(verifyUrl);
    }
    if (!verified) {
      throw new Error('Could not open the converted iPhone photo. Please try a JPG or PNG screenshot.');
    }
    return { file: convertedFile, convertedFromHeic: true };
  }

  throw new Error(
    'Could not read this photo file. Please try another JPG, PNG, or HEIC photo (if stored on Google Photos/iCloud, download it first).'
  );
}
