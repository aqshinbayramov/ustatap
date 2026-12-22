export async function apiRequest(endpoint, options = {}) {
  const token = localStorage.getItem('ustatap_token');
  const isFormData = options.body instanceof FormData;

  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const response = await fetch(`/api${endpoint}`, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || 'Sorğu zamanı xəta baş verdi.');
  }

  return data;
}

export function isVideoMedia(url, mediaType) {
  if (mediaType === 'video') return true;
  if (!url) return false;
  return /\.(mp4|webm|mov|avi)$/i.test(url);
}