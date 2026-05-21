import { supabase } from './supabase';
import { Platform } from 'react-native';
import type { NewProductFromScan, ScanResponse } from '../types';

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

  return authorizedRequest('/api/scans', {
    body: payload,
    method: 'POST',
  }) as Promise<ScanResponse>;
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
