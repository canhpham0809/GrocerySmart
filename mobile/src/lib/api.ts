import { supabase } from './supabase';
import { Platform } from 'react-native';
import type { NewProductFromScan, ProductReference, ProductUpdate, ScanResponse } from '../types';

const apiUrl = process.env.EXPO_PUBLIC_API_URL || (Platform.OS === 'web' ? '' : undefined);

async function authorizedRequest(path: string, init: RequestInit) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;

  if (apiUrl === undefined) {
    throw new Error('Missing EXPO_PUBLIC_API_URL.');
  }

  if (!token) {
    throw new Error('Phiên đăng nhập đã hết hạn.');
  }

  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.headers ?? {}),
    },
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body.error ?? 'API request failed.');
  }

  return body;
}

async function authHeaders() {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;

  if (!token) {
    throw new Error('Phiên đăng nhập đã hết hạn.');
  }

  return {
    Authorization: `Bearer ${token}`,
  };
}

async function retryTransient<T>(run: () => Promise<T>, retries = 1) {
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message.toLowerCase() : '';
      const transient = message.includes('network') || message.includes('failed request') || message.includes('fetch');
      if (!transient || attempt === retries) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 450 * (attempt + 1)));
    }
  }

  throw lastError;
}

export async function scanProduct(shopId: string, imageUri: string) {
  const payload = new FormData();
  payload.append('shopId', shopId);

  if (Platform.OS === 'web') {
    const image = await fetch(imageUri);
    if (!image.ok) {
      throw new Error('Không đọc được ảnh vừa chụp.');
    }
    const blob = await image.blob();
    payload.append('image', blob, 'scan.jpg');
  } else {
    payload.append('image', {
      name: 'scan.jpg',
      type: 'image/jpeg',
      uri: imageUri,
    } as unknown as Blob);
  }

  return retryTransient(() => authorizedRequest('/api/scans', {
    body: payload,
    method: 'POST',
  }) as Promise<ScanResponse>);
}

export async function confirmScan(scanId: string, productId: string) {
  return authorizedRequest(`/api/scans/${scanId}/confirm`, {
    body: JSON.stringify({ productId }),
    headers: {
      'Content-Type': 'application/json',
    },
    method: 'POST',
  });
}

export async function createProductFromScan(scanId: string, product: NewProductFromScan) {
  return authorizedRequest(`/api/scans/${scanId}/products`, {
    body: JSON.stringify(product),
    headers: {
      'Content-Type': 'application/json',
    },
    method: 'POST',
  });
}

export async function getProductReferences(productId: string) {
  return authorizedRequest(`/api/products/${productId}/references`, {
    method: 'GET',
  }) as Promise<{ references: ProductReference[] }>;
}

export async function updateProduct(productId: string, product: ProductUpdate) {
  return authorizedRequest(`/api/products/${productId}`, {
    body: JSON.stringify(product),
    headers: {
      'Content-Type': 'application/json',
    },
    method: 'PUT',
  });
}

export async function deleteProduct(productId: string) {
  return authorizedRequest(`/api/products/${productId}`, {
    method: 'DELETE',
  });
}

export async function getScanPreviewUri(scanId: string) {
  if (apiUrl === undefined) {
    throw new Error('Missing EXPO_PUBLIC_API_URL.');
  }

  const response = await fetch(`${apiUrl}/api/scans/${scanId}/preview`, {
    headers: await authHeaders(),
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error ?? 'Không tải được ảnh quét tạm.');
  }

  if (Platform.OS === 'web') {
    return URL.createObjectURL(await response.blob());
  }

  const blob = await response.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('Không đọc được ảnh quét tạm.'));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });
}
