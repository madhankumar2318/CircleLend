import axios from 'axios';

const getBaseUrl = () => {
  return import.meta.env.VITE_API_URL || '/api';
};

const api = axios.create({
  baseURL: getBaseUrl(),
  timeout: 60000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Automatically attach Bearer token to outgoing requests if available
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    if (config.data instanceof FormData) {
      delete config.headers['Content-Type'];
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Concurrency mutex and queue for token refreshing to prevent race conditions
let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

// Response interceptor to handle unauthorized status with seamless queued token refresh
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // Automatic cold-start retry: If Render backend is waking up (502, 503, 504, or network timeout)
    const status = error.response?.status;
    const isColdStartError =
      status === 502 ||
      status === 503 ||
      status === 504 ||
      error.code === 'ECONNABORTED' ||
      (!error.response && (error.message?.includes('Network Error') || error.message?.includes('timeout')));

    if (
      isColdStartError &&
      originalRequest &&
      (originalRequest._coldStartRetryCount || 0) < 2
    ) {
      originalRequest._coldStartRetryCount = (originalRequest._coldStartRetryCount || 0) + 1;
      const delayMs = originalRequest._coldStartRetryCount === 1 ? 2500 : 4000;
      console.warn(
        `Backend standby/cold-start detected (${status ? 'HTTP ' + status : error.code || 'Network Error'}). Retrying attempt #${originalRequest._coldStartRetryCount} in ${delayMs / 1000}s...`,
        originalRequest.url
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      return api(originalRequest);
    }

    // Only intercept 401 Unauthorized for protected endpoints
    if (
      error.response &&
      error.response.status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !originalRequest.url?.includes('/auth/login') &&
      !originalRequest.url?.includes('/auth/register') &&
      !originalRequest.url?.includes('/auth/refresh') &&
      !originalRequest.url?.includes('/requests/verify-receipt/') &&
      !(
        originalRequest.method?.toLowerCase() === 'get' &&
        (originalRequest.url === '/wishlists' || originalRequest.url?.startsWith('/wishlists?'))
      )
    ) {
      const fallbackRefreshToken = localStorage.getItem('refreshToken');
      if (!fallbackRefreshToken) {
        // Genuine unauthenticated state: clear credentials and redirect
        localStorage.removeItem('token');
        localStorage.removeItem('refreshToken');
        localStorage.removeItem('user');
        if (typeof window !== 'undefined' && !window.location.pathname.includes('/login') && !window.location.pathname.includes('/register')) {
          window.location.href = '/login';
        }
        return Promise.reject(error);
      }

      // If another request is currently refreshing the token, queue this request
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            originalRequest.headers = originalRequest.headers || {};
            originalRequest.headers.Authorization = `Bearer ${token}`;
            return api(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshResponse = await axios.post(
          `${api.defaults.baseURL}/auth/refresh`,
          { refreshToken: fallbackRefreshToken },
          { withCredentials: true }
        );

        const newAccessToken = refreshResponse.data?.token;
        if (newAccessToken) {
          localStorage.setItem('token', newAccessToken);
          if (refreshResponse.data.refreshToken) {
            localStorage.setItem('refreshToken', refreshResponse.data.refreshToken);
          }

          processQueue(null, newAccessToken);

          originalRequest.headers = originalRequest.headers || {};
          originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
          return api(originalRequest);
        } else {
          throw new Error('No new access token provided in refresh response');
        }
      } catch (refreshError) {
        processQueue(refreshError, null);

        // CRITICAL DEPLOYMENT GUARD:
        // Only log out if the backend explicitly rejected the refresh token as invalid/expired (HTTP 401/403).
        // If the backend is restarting/deploying (HTTP 502/503/504) or temporarily unreachable (network error),
        // DO NOT log the user out! Keep credentials safe in localStorage so they remain logged in once the server completes deployment.
        const isDefinitiveAuthRejection =
          refreshError.response &&
          (refreshError.response.status === 401 || refreshError.response.status === 403);

        if (isDefinitiveAuthRejection) {
          localStorage.removeItem('token');
          localStorage.removeItem('refreshToken');
          localStorage.removeItem('user');
          if (typeof window !== 'undefined' && !window.location.pathname.includes('/login') && !window.location.pathname.includes('/register')) {
            window.location.href = '/login';
          }
        }

        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

export default api;
