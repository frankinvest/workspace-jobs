// Vercel serverless function: stock price proxy (ESM) — Optimized v2.
//
//   GET /api/price?codes=600015,000001,300750
//
// 优化要点:
//   1. 优先用 1 次腾讯批量请求 (qt.gtimg.cn/q=sh...,sz...) 拿回全部 A 股价格，
//      避免 20+ 只持仓触发 60+ 个并发 HTTPS 请求导致限流/超时；
//   2. 仅对批量请求遗漏的代码走 东方财富 + 新浪 并发竞速补漏；
//   3. 15 秒内存级微缓存 + Vercel Edge s-maxage=15, stale-while-revalidate=30，
//      盘中保持准实时，同时保护上游接口。
//   4. 100% 向后兼容原有 JSON 响应格式 { prices, source, fetchedAt }。

import https from 'node:https';

const TIMEOUT_MS = 6500;
const USER_AGENT = 'Mozilla/5.0 (Jobs-Portfolio/2.0)';
const CACHE_TTL_MS = 15 * 1000;
const MAX_CACHE_ENTRIES = 64;

const responseCache = new Map();

function marketSecid(code) {
  if (code.startsWith('6') || code.startsWith('9') || code.startsWith('5')) return '1';
  return '0';
}

function sinaPrefix(code) {
  if (code.startsWith('6') || code.startsWith('9') || code.startsWith('5')) return 'sh';
  if (code.startsWith('8') || code.startsWith('4')) return 'bj';
  return 'sz';
}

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
            reject(new Error('http ' + res.statusCode));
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

function centsToPrice(value) {
  return typeof value === 'number' && value > 0 ? value / 100 : null;
}

function normalizePrev(value) {
  return typeof value === 'number' && value > 0 && !Number.isNaN(value) ? value : null;
}

// Primary: 1 batched Tencent request for up to 60 codes per chunk
async function fetchTencentBatch(codes) {
  const out = {};
  const chunks = [];
  for (let i = 0; i < codes.length; i += 60) {
    chunks.push(codes.slice(i, i + 60));
  }
  await Promise.all(
    chunks.map(async (chunk) => {
      const q = chunk.map((c) => sinaPrefix(c) + c).join(',');
      try {
        const text = await fetchUrl('https://qt.gtimg.cn/q=' + q, {}, 'gbk');
        if (!text) return;
        for (const line of text.split(';')) {
          const match = line.match(/v_(?:sh|sz|bj)(\d{6})="([^"]+)"/);
          if (!match) continue;
          const code = match[1];
          const parts = match[2].split('~');
          const current = parseFloat(parts[3]);
          if (Number.isNaN(current) || current <= 0) continue;
          const prevClose = normalizePrev(parseFloat(parts[4]));
          out[code] = { currentPrice: current, prevClose };
        }
      } catch {
        // Handled by fallback sources below
      }
    }),
  );
  return out;
}

// Fallback 1: Eastmoney single stock
async function fetchEastMoney(code) {
  const secid = marketSecid(code) + '.' + code;
  const url =
    'https://push2.eastmoney.com/api/qt/stock/get?secid=' +
    secid +
    '&fields=f43,f60&ut=fa5fd1943c7b386f172d6893dbfba10b';
  try {
    const text = await fetchUrl(url, { Referer: 'https://quote.eastmoney.com/' });
    if (!text) return null;
    const json = JSON.parse(text);
    const currentPrice = centsToPrice(json && json.data && json.data.f43);
    if (currentPrice == null) return null;
    const prevClose = normalizePrev(centsToPrice(json && json.data && json.data.f60));
    return { currentPrice, prevClose };
  } catch {
    return null;
  }
}

// Fallback 2: Batched Sina for misses
async function fetchSinaBatch(codes) {
  const out = {};
  if (codes.length === 0) return out;
  const q = codes.map((c) => sinaPrefix(c) + c).join(',');
  try {
    const text = await fetchUrl(
      'https://hq.sinajs.cn/list=' + q,
      { Referer: 'https://finance.sina.com.cn/' },
      'gbk',
    );
    if (!text) return out;
    for (const line of text.split(';')) {
      const match = line.match(/hq_str_(?:sh|sz|bj)(\d{6})="([^"]+)"/);
      if (!match) continue;
      const code = match[1];
      const parts = match[2].split(',');
      const current = parseFloat(parts[3]);
      if (Number.isNaN(current) || current <= 0) continue;
      const prevClose = normalizePrev(parseFloat(parts[2]));
      out[code] = { currentPrice: current, prevClose };
    }
  } catch {
    // Ignore
  }
  return out;
}

export default async function handler(req, res) {
  try {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=15, stale-while-revalidate=30');

    if (req.method !== 'GET') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    const codesParam = (req.query && req.query.codes) || '';
    const rawCodes = String(codesParam)
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^\d{6}$/.test(s))
      .slice(0, 200);

    // Deduplicate while preserving order
    const codes = Array.from(new Set(rawCodes));

    if (codes.length === 0) {
      res.status(400).json({ error: 'codes param required (1-200 6-digit codes)' });
      return;
    }

    const now = Date.now();
    const cacheKey = [...codes].sort().join(',');
    const forceRefresh = req.query && req.query.refresh === '1';
    const hit = responseCache.get(cacheKey);
    if (!forceRefresh && hit && hit.expiresAt > now) {
      res.status(200).json({ ...hit.payload, cached: true });
      return;
    }

    const prices = {};
    const distinctSources = new Set();

    // Round 1: Single batched Tencent request (fast & lightweight)
    const tencentMap = await fetchTencentBatch(codes);
    const missed = [];
    for (const code of codes) {
      if (tencentMap[code]) {
        prices[code] = tencentMap[code];
        distinctSources.add('tencent');
      } else {
        prices[code] = null;
        missed.push(code);
      }
    }

    // Round 2: Fallback Sina batch + Eastmoney only for misses
    if (missed.length > 0) {
      const sinaMap = await fetchSinaBatch(missed);
      const stillMissed = [];
      for (const code of missed) {
        if (sinaMap[code]) {
          prices[code] = sinaMap[code];
          distinctSources.add('sina');
        } else {
          stillMissed.push(code);
        }
      }
      if (stillMissed.length > 0) {
        const emResults = await Promise.all(stillMissed.map((c) => fetchEastMoney(c)));
        stillMissed.forEach((code, idx) => {
          if (emResults[idx]) {
            prices[code] = emResults[idx];
            distinctSources.add('eastmoney');
          }
        });
      }
    }

    let source;
    if (distinctSources.size === 0) source = 'none';
    else if (distinctSources.size === 1) source = Array.from(distinctSources)[0];
    else source = 'mixed';

    const payload = { prices, source, fetchedAt: Date.now() };
    if (distinctSources.size > 0) {
      if (responseCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = responseCache.keys().next().value;
        responseCache.delete(oldestKey);
      }
      responseCache.set(cacheKey, { payload, expiresAt: now + CACHE_TTL_MS });
    }

    res.status(200).json(payload);
  } catch (err) {
    console.error('[api/price] unhandled error:', err);
    try {
      res.status(500).json({
        error: err && err.message ? err.message : String(err),
      });
    } catch {
      // Headers already sent
    }
  }
}
