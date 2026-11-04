// Работа с приватными бакетами Supabase Storage.
// Файлы открываются только по временным ссылкам, путь начинается с team_id.

import { supabase } from './supabase.js';
import { t } from './i18n.js';

export const FIELD_PHOTOS_BUCKET = 'field-photos';
export const DOCUMENTS_BUCKET = 'documents';

export async function uploadFile(bucket, path, file) {
  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    upsert: false,
    contentType: file.type || 'application/octet-stream',
  });
  if (error) throw error;
  return path;
}

export async function signedUrl(bucket, path, expiresIn = 3600, options = undefined) {
  if (!path) return null;
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, expiresIn, options);
  if (error) throw error;
  return data ? data.signedUrl : null;
}

export async function removeFile(bucket, path) {
  if (!path) return;
  const { error } = await supabase.storage.from(bucket).remove([path]);
  if (error) throw error;
}

// Сжатие фото до ~1280px по длинной стороне перед загрузкой.
export function compressImage(file, maxSide = 1280, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      let width = img.naturalWidth || img.width;
      let height = img.naturalHeight || img.height;
      const scale = Math.min(1, maxSide / Math.max(width, height));
      width = Math.max(1, Math.round(width * scale));
      height = Math.max(1, Math.round(height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error(t('error.image_process')))),
        'image/jpeg',
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(t('error.image_process')));
    };
    img.src = url;
  });
}

export function randomId() {
  try {
    if (crypto && crypto.randomUUID) return crypto.randomUUID();
  } catch (err) {
    /* старый браузер */
  }
  return `f${Date.now()}${Math.floor(Math.random() * 1e6)}`;
}
