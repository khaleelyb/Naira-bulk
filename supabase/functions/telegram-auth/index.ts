// Supabase Edge Function: telegram-auth
// Deploy with JWT verification enabled; the app calls this with its legacy anon key
// and the function validates Telegram's signed initData itself.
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

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const email = `telegram-${telegramUser.id}@telegram.nairabulk.app`;
    const { data: existing, error: lookupError } = await supabase
      .from('users')
      .select('id,is_admin')
      .eq('telegram_id', telegramUser.id)
      .maybeSingle();
    if (lookupError) throw lookupError;

    const name = [telegramUser.first_name, telegramUser.last_name].filter(Boolean).join(' ') || `Telegram ${telegramUser.id}`;
    const username = (telegramUser.username || `tg_${telegramUser.id}`).replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase();
    const profilePicture = telegramUser.photo_url || `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(name)}`;
    if (!existing) {
      const { error: createError } = await supabase.auth.admin.createUser({
        email,
        email_confirm: true,
        user_metadata: {
          name,
          username,
          profile_picture: profilePicture,
          telegram_id: String(telegramUser.id),
          telegram_username: telegramUser.username ?? null,
        },
      });
      if (createError) throw createError;
    }

    const { error: updateError } = await supabase
      .from('users')
      .update({
        name,
        telegram_username: telegramUser.username ?? null,
        ...(telegramUser.photo_url ? { profile_picture: telegramUser.photo_url } : {}),
        ...(adminIds.includes(telegramUser.id) ? { is_admin: true } : {}),
      })
      .eq('telegram_id', telegramUser.id);
    if (updateError) throw updateError;

    const { data: link, error: linkError } = await supabase.auth.admin.generateLink({
      type: 'magiclink',
      email,
    });
    if (linkError) throw linkError;
    const tokenHash = link.properties?.hashed_token;
    if (!tokenHash) throw new Error('Could not create a Telegram sign-in link');

    return new Response(JSON.stringify({ email, tokenHash }), {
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
