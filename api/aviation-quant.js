// Vercel serverless function: 航空周期量化追踪实时行情聚合 (ESM).
//
//   GET /api/aviation-quant
//
// 返回 JSON:
//   {
//     "macro": {
//       "brent":  { "price": 88.5, "prevClose": 89.2, "changePct": -0.78, "asOf": ... },
//       "wti":    { ... },
//       "usdcnh": { ... },
//       "us10y":  { ... }
//     },
//     "stocks": {
//       "601111": { "price": 7.65, "prevClose": 7.58, "changePct": 0.92, "source": "eastmoney" },
//       "2588.HK": { ... },
//       "AER": { ... }
//     },
//     "asOf": 1764912000000,
//     "cached": false,
//     "errors": []
//   }
//
// 缓存: 5 分钟内存缓存；所有外部源均有超时保护，单源失败不阻断整体返回。

import https from 'node:https';

const TIMEOUT_MS = 6500;
const USER_AGENT = 'Mozilla/5.0 (Jobs-AviationQuant)';
const CACHE_TTL_MS = 5 * 60 * 1000;

const CN_CODES = ['601021', '603885', '600029', '601111', '600115', '600009', '600004', '600221'];

let cache = { data: null, expiresAt: 0 };

function fetchUrl(rawUrl, headers = {}, encoding = 'utf-8') {
  return new Promise((resolve, reject) => {
    let u;
    try {
      u = new URL(rawUrl);
    } catch {
      reject(new Error('invalid url'));
      return;
    }
    const req = https.get(
      {
        hostname: u.hostname,
        path: u.pathname + u.search,
        headers: { 'User-Agent': USER_AGENT, ...headers },
        timeout: TIMEOUT_MS,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          if (res.statusCode && res.statusCode >= 400) {
            reject(new Error(`http ${res.statusCode}`));
            return;
          }
          const buf = Buffer.concat(chunks);
          const text = encoding === 'gbk' ? buf.toString('latin1') : buf.toString('utf-8');
          resolve(text);
        });
        res.on('error', reject);
      },
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

function round(val, digits = 2) {
  if (val == null || !Number.isFinite(val)) return null;
  const f = 10 ** digits;
  return Math.round(val * f) / f;
}

function calcChangePct(price, prevClose) {
  if (!Number.isFinite(price) || !Number.isFinite(prevClose) || prevClose <= 0) return null;
  return round(((price - prevClose) / prevClose) * 100, 2);
}

async function fetchYahooQuote(symbol, digits = 2) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=5d`;
  const raw = await fetchUrl(url);
  const parsed = JSON.parse(raw);
  const meta = parsed?.chart?.result?.[0]?.meta;
  if (!meta) throw new Error(`yahoo empty ${symbol}`);
  const price = Number(meta.regularMarketPrice);
  const prevClose = Number(meta.chartPreviousClose ?? meta.previousClose);
  if (!Number.isFinite(price) || price <= 0) throw new Error(`yahoo invalid price ${symbol}`);
  const asOf = meta.regularMarketTime ? Number(meta.regularMarketTime) * 1000 : Date.now();
  return {
    price: round(price, digits),
    prevClose: Number.isFinite(prevClose) && prevClose > 0 ? round(prevClose, digits) : null,
    changePct: calcChangePct(price, prevClose),
    asOf,
    source: 'yahoo',
  };
}

function marketSecid(code) {
  return code.startsWith('6') || code.startsWith('9') || code.startsWith('5') ? '1' : '0';
}

function tencentPrefix(code) {
  if (code.startsWith('6') || code.startsWith('9') || code.startsWith('5')) return 'sh';
  if (code.startsWith('8') || code.startsWith('4')) return 'bj';
  return 'sz';
}

async function fetchCnFromTencent(codes) {
  const query = codes.map((c) => `${tencentPrefix(c)}${c}`).join(',');
  const raw = await fetchUrl(`https://qt.gtimg.cn/q=${query}`, {}, 'gbk');
  const out = {};
  for (const line of raw.split(';')) {
    const m = line.match(/v_(?:sh|sz|bj)(\d{6})="([^"]+)"/);
    if (!m) continue;
    const code = m[1];
    const parts = m[2].split('~');
    const price = Number(parts[3]);
    const prevClose = Number(parts[4]);
    if (Number.isFinite(price) && price > 0) {
      out[code] = {
        price: round(price, 2),
        prevClose: Number.isFinite(prevClose) && prevClose > 0 ? round(prevClose, 2) : null,
        changePct: calcChangePct(price, prevClose),
        source: 'tencent',
      };
    }
  }
  if (Object.keys(out).length === 0) throw new Error('tencent empty');
  return out;
}

async function fetchCnSingleEastmoney(code) {
  const secid = `${marketSecid(code)}.${code}`;
  const raw = await fetchUrl(
    `https://push2.eastmoney.com/api/qt/stock/get?secid=${secid}&fields=f43,f60`,
  );
  const data = JSON.parse(raw)?.data;
  if (!data) throw new Error(`eastmoney empty ${code}`);
  const price = Number(data.f43) / 100;
  const prevClose = Number(data.f60) / 100;
  if (!Number.isFinite(price) || price <= 0) throw new Error(`eastmoney invalid ${code}`);
  return {
    price: round(price, 2),
    prevClose: Number.isFinite(prevClose) && prevClose > 0 ? round(prevClose, 2) : null,
    changePct: calcChangePct(price, prevClose),
    source: 'eastmoney',
  };
}

async function fetchHkFromTencent(code5) {
  const raw = await fetchUrl(`https://qt.gtimg.cn/q=hk${code5}`, {}, 'gbk');
  const m = raw.match(/v_hk\d+="([^"]+)"/);
  if (!m) throw new Error(`tencent hk empty ${code5}`);
  const parts = m[1].split('~');
  const price = Number(parts[3]);
  const prevClose = Number(parts[4]);
  if (!Number.isFinite(price) || price <= 0) throw new Error(`tencent hk invalid ${code5}`);
  return {
    price: round(price, 2),
    prevClose: Number.isFinite(prevClose) && prevClose > 0 ? round(prevClose, 2) : null,
    changePct: calcChangePct(price, prevClose),
    source: 'tencent',
  };
}

async function fetchCnBatch(errors) {
  try {
    return await fetchCnFromTencent(CN_CODES);
  } catch (err) {
    errors.push(`cn_tencent: ${err.message}`);
  }
  // Fallback: parallel Eastmoney
  const out = {};
  await Promise.all(
    CN_CODES.map(async (code) => {
      try {
        out[code] = await fetchCnSingleEastmoney(code);
      } catch (err) {
        errors.push(`cn_em_${code}: ${err.message}`);
      }
    }),
  );
  return out;
}

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');

  const now = Date.now();
  const forceRefresh = req?.query?.refresh === '1';
  if (!forceRefresh && cache.data && now < cache.expiresAt) {
    res.status(200).json({ ...cache.data, cached: true });
    return;
  }

  const errors = [];
  const macro = { brent: null, wti: null, usdcnh: null, us10y: null };
  const stocks = {};

  const tasks = [
    fetchYahooQuote('BZ=F', 2)
      .then((q) => { macro.brent = q; })
      .catch((e) => errors.push(`brent: ${e.message}`)),
    fetchYahooQuote('CL=F', 2)
      .then((q) => { macro.wti = q; })
      .catch((e) => errors.push(`wti: ${e.message}`)),
    fetchYahooQuote('CNH=X', 4)
      .catch(() => fetchYahooQuote('CNY=X', 4))
      .then((q) => { macro.usdcnh = q; })
      .catch((e) => errors.push(`usdcnh: ${e.message}`)),
    fetchYahooQuote('^TNX', 2)
      .then((q) => { macro.us10y = q; })
      .catch((e) => errors.push(`us10y: ${e.message}`)),
    fetchCnBatch(errors).then((cnMap) => {
      Object.assign(stocks, cnMap);
    }),
    fetchHkFromTencent('02588')
      .catch(() => fetchYahooQuote('2588.HK', 2))
      .then((q) => { stocks['2588.HK'] = q; })
      .catch((e) => errors.push(`2588.HK: ${e.message}`)),
    fetchYahooQuote('AER', 2)
      .then((q) => { stocks['AER'] = q; })
      .catch((e) => errors.push(`AER: ${e.message}`)),
  ];

  await Promise.all(tasks);

  const payload = {
    macro,
    stocks,
    asOf: now,
    cached: false,
    errors,
  };

  cache = { data: payload, expiresAt: now + CACHE_TTL_MS };
  res.status(200).json(payload);
}
