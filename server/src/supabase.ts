import { createClient } from '@supabase/supabase-js';
import { config } from './config.js';

export const admin = createClient(config.SUPABASE_URL, config.SUPABASE_SECRET_KEY, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

export async function requireUser(authorization?: string) {
  const token = authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!token) {
    throw Object.assign(new Error('Missing bearer token.'), { status: 401 });
  }

  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) {
    throw Object.assign(new Error('Invalid or expired session.'), { status: 401 });
  }

  return data.user;
}

export async function requireMembership(shopId: string, userId: string) {
  const { data, error } = await admin
    .from('shop_members')
    .select('role')
    .eq('shop_id', shopId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data) {
    throw Object.assign(new Error('User is not a member of this shop.'), { status: 403 });
  }

  return data.role as 'owner' | 'staff';
}

