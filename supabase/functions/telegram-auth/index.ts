// Supabase Edge Function: telegram-auth
// Deploy with: supabase functions deploy telegram-auth --no-verify-jwt
// Secret: TELEGRAM_BOT_TOKEN

import { createClient } from 'npm:@supabase/supabase-js@2.39.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

async function hmacSha256(key: ArrayBuffer, data: string): Promise<ArrayBuffer> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  return crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(data));
}

function hex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes)).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function validateTelegramInitData(initData: string, botToken: string) {
  if (!initData) throw new Error('Missing Telegram initData');
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) throw new Error('Missing Telegram signature');

  params.delete('hash');
  const dataCheckString = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('\n');

  const secretKey = await hmacSha256(new TextEncoder().encode('WebAppData').buffer, botToken);
  const secretKeyBytes = await crypto.subtle.importKey(
    'raw', secretKey, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', secretKeyBytes, new TextEncoder().encode(dataCheckString));
  if (hex(signature) !== hash) throw new Error('Invalid Telegram signature');

  const authDate = Number(params.get('auth_date') ?? '0');
  if (!authDate || Date.now() / 1000 - authDate > 24 * 60 * 60) throw new Error('Telegram initData expired');

  const rawUser = params.get('user');
  if (!rawUser) throw new Error('Missing Telegram user');
  return JSON.parse(rawUser) as {
    id: number;
    first_name?: string;
    last_name?: string;
    username?: string;
    photo_url?: string;
  };
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: corsHeaders });

  try {
    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
    if (!botToken) throw new Error('TELEGRAM_BOT_TOKEN is not configured');

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const adminIds = (Deno.env.get('ADMIN_TELEGRAM_IDS') ?? '').split(',').map(v => Number(v.trim())).filter(Boolean);

    const { initData } = await req.json();
    const telegramUser = await validateTelegramInitData(initData, botToken);

    const supabase = createClient(supabaseUrl, serviceRoleKey);
    const { data: existing, error: lookupError } = await supabase
      .from('users')
      .select('*')
      .eq('telegram_id', telegramUser.id)
      .maybeSingle();
    if (lookupError) throw lookupError;

    let row = existing;
    if (!row) {
      const name = [telegramUser.first_name, telegramUser.last_name].filter(Boolean).join(' ') || `Telegram ${telegramUser.id}`;
      const base = (telegramUser.username || `tg_${telegramUser.id}`).replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase();

      let username = base;
      for (let suffix = 1; suffix < 1000; suffix++) {
        const { data: clash } = await supabase.from('users').select('id').eq('username', username).maybeSingle();
        if (!clash) break;
        username = `${base}_${suffix}`;
      }

      const profilePicture = telegramUser.photo_url || `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(name)}`;
      const { data: created, error: createError } = await supabase
        .from('users')
        .insert({
          name,
          username,
          profile_picture: profilePicture,
          telegram_id: telegramUser.id,
          telegram_username: telegramUser.username ?? null,
          is_admin: adminIds.includes(telegramUser.id),
        })
        .select('*')
        .single();
      if (createError) throw createError;
      row = created;
    } else {
      const name = [telegramUser.first_name, telegramUser.last_name].filter(Boolean).join(' ') || row.name;
      const { data: updated } = await supabase
        .from('users')
        .update({
          name,
          telegram_username: telegramUser.username ?? null,
          ...(telegramUser.photo_url ? { profile_picture: telegramUser.photo_url } : {}),
          ...(adminIds.includes(telegramUser.id) ? { is_admin: true } : {}),
        })
        .eq('telegram_id', telegramUser.id)
        .select('*')
        .single();
      if (updated) row = updated;
    }

    const user = {
      id: row.id,
      name: row.name,
      username: row.username,
      profilePicture: row.profile_picture,
      phone: row.phone ?? undefined,
      bio: row.bio ?? undefined,
      email: row.email ?? undefined,
      address: row.address ?? undefined,
      isVerified: row.is_verified ?? false,
      isBoosted: row.is_boosted ?? false,
      boostedUntil: row.boosted_until ?? null,
      isApprovedSeller: row.is_approved_seller ?? false,
      isAdmin: row.is_admin === true || adminIds.includes(telegramUser.id),
      telegramId: row.telegram_id ?? telegramUser.id,
      telegramUsername: row.telegram_username ?? telegramUser.username,
    };

    return new Response(JSON.stringify({ user }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : 'Authentication failed' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
