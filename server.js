'use strict';

// Logans-Sub.com landing page: Express + EJS.
// The page is views/index.ejs, which pulls in views/partials/{head,header,footer}.ejs.
// Form submissions are appended to $DATA_DIR/leads.jsonl; lookbook photos are
// saved to $DATA_DIR/lookbook/ (never served publicly).

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT) || 4080;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const LEADS_FILE = path.join(DATA_DIR, 'leads.jsonl');
const PHOTO_DIR = path.join(DATA_DIR, 'lookbook');
const MAX_PHOTO_BYTES = 15 * 1024 * 1024;

fs.mkdirSync(PHOTO_DIR, { recursive: true, mode: 0o700 });

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 'loopback');
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

const signupEmail = 'me@LoganBesecker.com';
const signupKeyword = 'SUB';

// The plans, in US dollars. `price` is charged at signup and again every period; ONBOARDING_FEE is
// added to the first payment only. The prices on the page (views/index.ejs) must match these.
const ONBOARDING_FEE = 150;
const PLANS = {
  annual: { name: 'Annual Devotion', price: 1200, interval: 'year', intervalCount: 1, every: 'year' },
  monthly: { name: 'Monthly Submission', price: 200, interval: 'month', intervalCount: 1, every: 'month' },
  quarterly: { name: 'Quarterly Couture', price: 900, interval: 'month', intervalCount: 3, every: '3 months' },
};

const checkout = {
  annual: '/checkout/annual',
  monthly: '/checkout/monthly',
  quarterly: '/checkout/quarterly',
};
// Where buy buttons that don't name a plan go: both logos, the header button and the footer link.
checkout.any = checkout.monthly;

// Shared by every view and partial.
app.locals.site = {
  url: 'https://logans-sub.com',
  title: 'Logans-Sub.com — Luxury Curated Lingerie & Sub-Wear Subscription',
  description:
    "Monthly curated lingerie parcels and intimate indulgences. Dress like you're Logan's Sub. 18+ members only.",
  tagline: 'Powerful is Powerful',
  signup: {
    keyword: signupKeyword,
    email: signupEmail,
    mailto: `mailto:${signupEmail}?subject=${signupKeyword}`,
  },
  checkout,
  // SeriouslySimpleAnalytics account ID (acct_…). Its script is left off the page while this is empty.
  ssaAccount: process.env.SSA_ACCOUNT || '',
};

// Content hash appended to asset URLs so a deploy never pairs new HTML with a cached old file.
app.locals.assetVersion = (() => {
  const hash = crypto.createHash('sha256');
  for (const file of ['css/site.css', 'js/site.js', 'js/analytics.js', 'images/sub-life.jpg']) {
    hash.update(fs.readFileSync(path.join(__dirname, 'public', file)));
  }
  return hash.digest('hex').slice(0, 10);
})();

app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));

app.get('/health', (req, res) => {
  res.type('text/plain').send('ok');
});

app.get('/', (req, res) => {
  res.render('index', { year: new Date().getFullYear() });
});

// ---- Checkout (Stripe) --------------------------------------------------

const STRIPE_API = process.env.STRIPE_API || 'https://api.stripe.com/v1';
const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || '';
const usd = (n) => `$${n.toLocaleString('en-US')}`;

// A subscription at the plan's price. The onboarding fee has no `recurring` part, so Stripe puts it
// on the first invoice only. Stripe hosts the page, so no card details reach this server.
function checkoutFields(id) {
  const plan = PLANS[id];
  const { url } = app.locals.site;
  return {
    mode: 'subscription',
    'line_items[0][quantity]': 1,
    'line_items[0][price_data][currency]': 'usd',
    'line_items[0][price_data][unit_amount]': plan.price * 100,
    'line_items[0][price_data][recurring][interval]': plan.interval,
    'line_items[0][price_data][recurring][interval_count]': plan.intervalCount,
    'line_items[0][price_data][product_data][name]': plan.name,
    'line_items[1][quantity]': 1,
    'line_items[1][price_data][currency]': 'usd',
    'line_items[1][price_data][unit_amount]': ONBOARDING_FEE * 100,
    'line_items[1][price_data][product_data][name]': 'Mandatory Initiation (one-time onboarding fee)',
    'shipping_address_collection[allowed_countries][0]': 'US',
    'custom_text[submit][message]':
      `You pay ${usd(plan.price + ONBOARDING_FEE)} today, including the one-time ${usd(ONBOARDING_FEE)} ` +
      `onboarding fee. Your plan then renews at ${usd(plan.price)} every ${plan.every} until you cancel.`,
    // Tells these payments apart from other sites' in the same Stripe account.
    'metadata[app]': 'logans-sub',
    'metadata[plan]': id,
    'subscription_data[metadata][app]': 'logans-sub',
    'subscription_data[metadata][plan]': id,
    success_url: `${url}/?checkout=success`,
    cancel_url: `${url}/#membership-tiers`,
  };
}

async function createCheckout(id) {
  if (!STRIPE_SECRET_KEY) throw new Error('STRIPE_SECRET_KEY is not set (see deploy/stripe.sh)');
  const res = await fetch(`${STRIPE_API}/checkout/sessions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${STRIPE_SECRET_KEY}` },
    body: new URLSearchParams(checkoutFields(id)),
    signal: AbortSignal.timeout(10_000),
  });
  const session = await res.json();
  if (!res.ok || !session.url) {
    throw new Error(`Stripe ${res.status}: ${session.error?.message || 'no checkout URL'}`);
  }
  return session.url;
}

// Every buy button links here. Each visit opens a new Stripe checkout and sends the buyer to it.
app.get('/checkout/:plan', async (req, res, next) => {
  const id = req.params.plan;
  if (!Object.hasOwn(PLANS, id)) return next();
  res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
  if (req.method === 'HEAD') return res.end();
  if (overLimit(`checkout ${req.ip}`)) return res.redirect(303, '/?checkout=busy');
  try {
    res.redirect(303, await createCheckout(id));
  } catch (err) {
    console.error(`checkout ${id} failed: ${err.message}`);
    res.redirect(303, '/?checkout=unavailable');
  }
});

// ---- Lead capture -------------------------------------------------------

const str = (v) => (typeof v === 'string' ? v.trim() : '');

function validEmail(v) {
  const s = str(v);
  return s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : null;
}

function validPhone(v) {
  const s = str(v);
  const digits = s.replace(/\D/g, '');
  return s.length <= 32 && /^[+\d\s().-]+$/.test(s) && digits.length >= 7 && digits.length <= 15
    ? s
    : null;
}

// Per-IP limit so one client can't flood the leads file or open endless checkouts.
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 20;
const hits = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [ip, h] of hits) if (h.reset < now) hits.delete(ip);
}, RATE_WINDOW_MS).unref();

function overLimit(key) {
  const now = Date.now();
  let h = hits.get(key);
  if (!h || h.reset < now) {
    h = { count: 0, reset: now + RATE_WINDOW_MS };
    hits.set(key, h);
  }
  return ++h.count > RATE_MAX;
}

function rateLimit(req, res, next) {
  if (overLimit(req.ip)) {
    return res.status(429).json({ ok: false, error: 'Too many submissions. Please try again later.' });
  }
  next();
}

const appendLead = (lead) =>
  fs.promises.appendFile(LEADS_FILE, JSON.stringify(lead) + '\n', { mode: 0o600 });

// Identify the image by its leading bytes, not the client-supplied name or MIME type.
function imageExtension(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  const ascii = buf.toString('latin1', 0, 12);
  if (ascii.startsWith('GIF87a') || ascii.startsWith('GIF89a')) return 'gif';
  if (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP') return 'webp';
  if (ascii.slice(4, 8) === 'ftyp') {
    const brand = ascii.slice(8, 12);
    if (['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis'].includes(brand)) return 'heic';
    if (['mif1', 'msf1'].includes(brand)) return 'heif';
    if (brand === 'avif') return 'avif';
  }
  return null;
}

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PHOTO_BYTES, files: 1, fields: 10, fieldSize: 1024 },
}).single('photo');

// Lookbook: email + photo (multipart/form-data).
app.post(
  '/api/leads/lookbook',
  rateLimit,
  (req, res, next) =>
    photoUpload(req, res, (err) => {
      if (!err) return next();
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ ok: false, error: 'Photo must be 15 MB or smaller.' });
      }
      res.status(400).json({ ok: false, error: 'Please attach a single photo.' });
    }),
  async (req, res) => {
    const body = req.body || {};
    if (str(body.website)) return res.json({ ok: true });

    const email = validEmail(body.email);
    if (!email) return res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
    if (body.ageConfirmed !== 'true') {
      return res.status(400).json({ ok: false, error: 'Please confirm you are 18 or older.' });
    }
    if (!req.file) return res.status(400).json({ ok: false, error: 'Please attach a photo.' });
    const ext = imageExtension(req.file.buffer);
    if (!ext) {
      return res
        .status(415)
        .json({ ok: false, error: 'Please upload a JPEG, PNG, WebP, GIF or HEIC photo.' });
    }

    const at = new Date();
    const photo = `${at.toISOString().replace(/[:.]/g, '-')}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
    await fs.promises.writeFile(path.join(PHOTO_DIR, photo), req.file.buffer, { mode: 0o600, flag: 'wx' });
    await appendLead({ at: at.toISOString(), form: 'lookbook', email, photo, photoBytes: req.file.size });
    res.status(201).json({ ok: true });
  },
);

// Sub a Friend referral: email + phone (JSON).
app.post('/api/leads/referral', rateLimit, express.json({ limit: '10kb' }), async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};

  // Honeypot: real visitors never see the "website" field. Pretend success for bots.
  if (str(body.website)) return res.json({ ok: true });

  const email = validEmail(body.email);
  if (!email) return res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
  const phone = validPhone(body.phone);
  if (!phone) return res.status(400).json({ ok: false, error: 'Please enter a valid phone number.' });

  await appendLead({ at: new Date().toISOString(), form: 'referral', email, phone });
  res.status(201).json({ ok: true });
});

// ---- Fallbacks ----------------------------------------------------------

app.use((req, res) => {
  res.status(404).type('text/plain').send('Not found');
});

app.use((err, req, res, next) => {
  console.error(err);
  const status = err.status || err.statusCode || 500;
  if (req.path.startsWith('/api/')) {
    return res
      .status(status)
      .json({ ok: false, error: status < 500 ? 'Invalid request.' : 'Something went wrong. Please try again.' });
  }
  res.status(status).type('text/plain').send(status < 500 ? 'Bad request' : 'Internal server error');
});

app.listen(PORT, HOST, () => {
  console.log(`Logans-Sub listening on http://${HOST}:${PORT}`);
});
