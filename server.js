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

// Direct-to-checkout links: each puts one plan in the cart and opens checkout. The number is the
// plan's variant ID in the shop. Prices there include the one-time onboarding fee.
const checkoutUrl = (variantId) => `https://shop.logans-sub.com/cart/${variantId}:1`;
const checkout = {
  annual: checkoutUrl('43579159773393'),
  monthly: checkoutUrl('43579144962257'),
  quarterly: checkoutUrl('43579157610705'),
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

// Per-IP limit so one client can't flood the leads file.
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 20;
const hits = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [ip, h] of hits) if (h.reset < now) hits.delete(ip);
}, RATE_WINDOW_MS).unref();

function rateLimit(req, res, next) {
  const now = Date.now();
  let h = hits.get(req.ip);
  if (!h || h.reset < now) {
    h = { count: 0, reset: now + RATE_WINDOW_MS };
    hits.set(req.ip, h);
  }
  if (++h.count > RATE_MAX) {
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
