// Vercel serverless function used by vercel.json rewrites for share links:
//   /?product=<id>  and  /?shop=<id>
// It fetches the product/store from Supabase and injects title, description
// and image Open Graph tags into the SPA shell so WhatsApp/Telegram/X previews
// show the actual item instead of the generic homepage card.
import fs from 'node:fs';
import path from 'node:path';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let cachedEnv: Record<string, string> | null = null;

const readRepoEnvFile = (): Record<string, string> => {
  if (cachedEnv) return cachedEnv;
  cachedEnv = {};
  const candidates = [
    path.join(process.cwd(), 'env.local'),
    path.join(process.cwd(), '.env.local'),
    path.join(process.cwd(), '.env'),
  ];
  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      for (const rawLine of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eq = line.indexOf('=');
        if (eq <= 0) continue;
        const key = line.slice(0, eq).trim();
        let value = line.slice(eq + 1).trim();
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
          value = value.slice(1, -1);
        }
        cachedEnv[key] = value;
      }
      break;
    } catch { /* try next candidate */ }
  }
  return cachedEnv;
};

const getEnv = (...keys: string[]): string => {
  for (const key of keys) {
    const fromProcess = process.env[key];
    if (fromProcess) return fromProcess;
    const fromFile = readRepoEnvFile()[key];
    if (fromFile) return fromFile;
  }
  return '';
};

const escapeHtml = (value: string): string =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const formatNaira = (value: unknown): string => {
  const amount = Math.round(Number(value) || 0);
  return '₦' + String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
};

const truncate = (value: string, max: number): string => {
  const clean = value.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trim()}…` : clean;
};

const parseFirstImage = (raw: unknown): string => {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const first = parsed.find(item => typeof item === 'string' && item.trim());
      return first || '';
    }
  } catch { /* raw URL string */ }
  return raw.trim();
};

const absoluteUrl = (value: string, origin: string): string => {
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) return value;
  // Inline data/blob images cannot be fetched by social preview crawlers.
  if (/^(data|blob):/i.test(value)) return '';
  return `${origin}${value.startsWith('/') ? '' : '/'}${value}`;
};

const setMeta = (html: string, key: string, content: string): string => {
  const escaped = escapeHtml(content);
  const re = new RegExp(
    `(<meta\\s+(?:property|name)=["']${escapeRegExp(key)}["']\\s+content=["'])[^"']*(["'])`,
    'i',
  );
  if (re.test(html)) return html.replace(re, `$1${escaped}$2`);
  return html.replace('</head>', `    <meta property="${escapeRegExp(key)}" content="${escaped}" />\n  </head>`);
};

const removeMeta = (html: string, key: string): string =>
  html.replace(new RegExp(`\\s*<meta\\s+(?:property|name)=["']${escapeRegExp(key)}["'][^>]*>`, 'gi'), '');

const applyMeta = (
  html: string,
  meta: { title: string; description: string; image: string; url: string; imageAlt?: string },
): string => {
  let out = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(meta.title)}</title>`);
  out = out.replace(
    /(<link\s+rel=["']canonical["']\s+href=["'])[^"']*(["'])/i,
    `$1${escapeHtml(meta.url)}$2`,
  );
  out = setMeta(out, 'description', meta.description);
  out = setMeta(out, 'og:title', meta.title);
  out = setMeta(out, 'og:description', meta.description);
  out = setMeta(out, 'og:url', meta.url);
  out = setMeta(out, 'og:image', meta.image);
  out = setMeta(out, 'og:image:alt', meta.imageAlt || meta.title);
  out = removeMeta(out, 'og:image:width');
  out = removeMeta(out, 'og:image:height');
  out = setMeta(out, 'twitter:card', 'summary_large_image');
  out = setMeta(out, 'twitter:title', meta.title);
  out = setMeta(out, 'twitter:description', meta.description);
  out = setMeta(out, 'twitter:image', meta.image);
  return out;
};

const supabaseSelect = async (query: string): Promise<any[] | null> => {
  const supabaseUrl = getEnv('VITE_SUPABASE_URL', 'SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL').replace(/\/+$/, '');
  const anonKey = getEnv('VITE_SUPABASE_ANON_KEY', 'SUPABASE_ANON_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY');
  if (!supabaseUrl || !anonKey) return null;
  try {
    const response = await fetch(`${supabaseUrl}/rest/v1/${query}`, {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        Accept: 'application/json',
      },
    });
    if (!response.ok) return null;
    const data = await response.json();
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
};

export default async function handler(req: any, res: any) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'naira-bulk.vercel.app');
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0];
  const origin = `${proto}://${host}`;

  let html = '';
  try {
    const shell = await fetch(`${origin}/index.html`, { headers: { 'x-meta-shell': '1' } });
    if (shell.ok) html = await shell.text();
  } catch { /* fall back to minimal shell below */ }

  if (!html) {
    html = '<!doctype html><html lang="en"><head><meta charset="UTF-8"><title>NairaBulk</title><meta name="description" content="Buy and sell anything in Nigeria. Nationwide delivery."></head><body><div id="root"></div></body></html>';
  }

  const productId = typeof req.query?.product === 'string' ? req.query.product : '';
  const shopId = typeof req.query?.shop === 'string' ? req.query.shop : '';
  const fallbackImage = `${origin}/icon-512.png`;

  try {
    if (productId && UUID_RE.test(productId)) {
      const rows = await supabaseSelect(
        `products?id=eq.${encodeURIComponent(productId)}&select=title,price,image,location,category,description&limit=1`,
      );
      const product = rows?.[0];
      if (product?.title) {
        const price = formatNaira(product.price);
        const location = product.location ? ` in ${product.location}` : '';
        const title = `${truncate(String(product.title), 70)} — ${price} | NairaBulk`;
        const description = product.description
          ? truncate(String(product.description), 160)
          : `Buy ${product.title}${location} on NairaBulk. Nationwide delivery in Nigeria.`;
        const image = absoluteUrl(parseFirstImage(product.image), origin) || fallbackImage;
        html = applyMeta(html, {
          title,
          description,
          image,
          url: `${origin}/?product=${encodeURIComponent(productId)}`,
          imageAlt: String(product.title),
        });
      }
    } else if (shopId && UUID_RE.test(shopId)) {
      const sellers = await supabaseSelect(
        `public_profiles?id=eq.${encodeURIComponent(shopId)}&select=name,username,bio,profile_picture&limit=1`,
      );
      const seller = sellers?.[0];
      if (seller?.name) {
        const products = await supabaseSelect(
          `products?seller_id=eq.${encodeURIComponent(shopId)}&select=image&order=created_at.desc&limit=1`,
        );
        const productImage = absoluteUrl(parseFirstImage(products?.[0]?.image), origin);
        const profileImage = absoluteUrl(String(seller.profile_picture || ''), origin);
        const image = productImage || profileImage || fallbackImage;
        const title = `${truncate(String(seller.name), 60)} (@${seller.username}) — NairaBulk Store`;
        const description = seller.bio
          ? truncate(String(seller.bio), 160)
          : `Shop from ${seller.name} on NairaBulk — buy and sell safely with nationwide delivery in Nigeria.`;
        html = applyMeta(html, {
          title,
          description,
          image,
          url: `${origin}/?shop=${encodeURIComponent(shopId)}`,
          imageAlt: `${seller.name} on NairaBulk`,
        });
      }
    }
  } catch (err) {
    console.error('product-meta:', err);
  }

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
  res.status(200).send(html);
}
