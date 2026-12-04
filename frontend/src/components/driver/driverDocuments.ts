import { getApiBaseUrl, getBackendBaseUrl } from '../../config/apiConfig';

export const ALLOWED_DOC_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
export const MAX_DOC_BYTES = 5 * 1024 * 1024; // 5 MB

export function validateDocumentFile(file: File): string | null {
  if (!ALLOWED_DOC_TYPES.includes(file.type)) {
    return 'Unsupported file format. Please upload JPG, PNG, WebP, or PDF.';
  }
  if (file.size > MAX_DOC_BYTES) {
    return `File exceeds 5 MB limit (${(file.size / (1024 * 1024)).toFixed(2)} MB).`;
  }
  return null;
}

export function resolveSecureDocumentUrl(fileUrl: string): string {
  if (!fileUrl) return '';
  if (fileUrl.startsWith('http://') || fileUrl.startsWith('https://')) {
    return fileUrl;
  }
  if (fileUrl.startsWith('/api/')) {
    return fileUrl;
  }
  if (fileUrl.startsWith('/uploads/')) {
    const filename = fileUrl.replace(/^\/uploads\//, '');
    return `${getApiBaseUrl()}/upload/${filename}`;
  }
  return `${getBackendBaseUrl()}${fileUrl.startsWith('/') ? '' : '/'}${fileUrl}`;
}

export function uploadDriverDocumentWithProgress(
  file: File,
  token: string,
  onProgress: (percent: number) => void
): Promise<{ fileUrl: string; filename: string; sizeBytes: number; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${getApiBaseUrl()}/upload`);
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable) {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300 && parsed.fileUrl) {
          resolve({
            fileUrl: parsed.fileUrl,
            filename: parsed.filename || file.name,
            sizeBytes: parsed.sizeBytes || file.size,
            mimeType: parsed.mimeType || file.type,
          });
        } else {
          reject(new Error(parsed.message || `Upload failed with status ${xhr.status}`));
        }
      } catch {
        reject(new Error('Invalid response from document upload service.'));
      }
    };

    xhr.onerror = () => reject(new Error('Network error during document upload.'));

    const formData = new FormData();
    formData.append('file', file);
    xhr.send(formData);
  });
}

export async function openAuthenticatedDocument(fileUrl: string, token: string): Promise<void> {
  const targetUrl = resolveSecureDocumentUrl(fileUrl);
  const res = await fetch(targetUrl, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });

  if (!res.ok) {
    let message = `Unable to open document (${res.status}).`;
    try {
      const errJson = await res.json();
      if (errJson?.message) message = errJson.message;
    } catch {
      // Keep default error message
    }
    throw new Error(message);
  }

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  window.open(objectUrl, '_blank', 'noopener,noreferrer');
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

