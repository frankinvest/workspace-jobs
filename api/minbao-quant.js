// Vercel serverless function: 民爆行业量化追踪实时行情聚合 (ESM) — 纯中国股市 + 国内商品代理.
//
//   GET /api/minbao-quant
//   GET /api/minbao-quant?refresh=1
//
// 返回 JSON:
//   {
//     "macro": {
//       "urea":       { "price": 1705, "prevClose": 1719, "changePct": -0.81, "source": "sina" },
//       "cokingCoal": { ... },
//       "copper":     { ... },
//       "ironOre":    { ... }
//     },
//     "stocks": {
//       "002096": { "price": ..., "prevClose": ..., "changePct": ..., "source": "tencent" },
//       ... (10 只纯 A 股民爆核心标的)
//     },
//     "asOf": 1764912000000,
//     "cached": false,
//     "errors": []
//   }

import https from 'node:https';

const TIMEOUT_MS = 6500;
const USER_AGENT = 'Mozilla/5.0 (Jobs-MinbaoQuant/1.0)';
const CACHE_TTL_MS = 5 * 60 * 1000;

const CN_CODES = [
  '002096', // 易普力
  '002827', // 高争民爆
  '603227', // 雪峰科技
  '002917', // 金奥博
  '002497', // 雅化集团
  '002683', // 广东宏大
  '002226', // 江南化工
  '603977', // 国泰集团
  '003002', // 壶化股份
  '002037', // 保利联合
];

const FUTURES_MAP = {
  nf_UR0: 'urea',       // 郑商所尿素主力 (硝酸铵/合成氨成本同源代理)
  nf_JM0: 'cokingCoal', // 大商所焦煤主力 (煤炭采掘需求代理)
  nf_CU0: 'copper',     // 沪铜主力 (有色矿山景气代理)
  nf_I0: 'ironOre',     // 大商所铁矿主力 (黑色矿山采掘代理)
};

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

function prefixOf(code) {
  if (code.startsWith('6') || code.startsWith('9') || code.startsWith('5')) return 'sh';
  if (code.startsWith('8') || code.startsWith('4')) return 'bj';
  return 'sz';
}

async function fetchSinaFuturesBatch(errors) {
  const out = { urea: null, cokingCoal: null, copper: null, ironOre: null };
  const codes = Object.keys(FUTURES_MAP);
  try {
    const raw = await fetchUrl(
      'https://hq.sinajs.cn/list=' + codes.join(','),
      { Referer: 'https://finance.sina.com.cn/' },
      'gbk',
    );
    for (const line of raw.split(';')) {
      const m = line.match(/hq_str_(nf_\w+)="([^"]+)"/);
      if (!m) continue;
      const key = FUTURES_MAP[m[1]];
      if (!key) continue;
      const parts = m[2].split(',');
      if (parts.length < 11) continue;
      const price = parseFloat(parts[8]);
      const prevClose = parseFloat(parts[10]);
      if (Number.isFinite(price) && price > 0) {
        out[key] = {
          price: round(price, 1),
          prevClose: Number.isFinite(prevClose) && prevClose > 0 ? round(prevClose, 1) : null,
          changePct: calcChangePct(price, prevClose),
          source: 'sina',
        };
      }
    }
  } catch (err) {
    errors.push(`futures_sina: ${err.message}`);
  }
  return out;
}

async function fetchCnStocksBatch(errors) {
  const out = {};
  const q = CN_CODES.map((c) => prefixOf(c) + c).join(',');
  try {
    const raw = await fetchUrl(`https://qt.gtimg.cn/q=${q}`, {}, 'gbk');
    for (const line of raw.split(';')) {
      const m = line.match(/v_(?:sh|sz|bj)(\d{6})="([^"]+)"/);
      if (!m) continue;
      const code = m[1];
      const parts = m[2].split('~');
      const price = parseFloat(parts[3]);
      const prevClose = parseFloat(parts[4]);
      if (Number.isFinite(price) && price > 0) {
        out[code] = {
          price: round(price, 2),
          prevClose: Number.isFinite(prevClose) && prevClose > 0 ? round(prevClose, 2) : null,
          changePct: calcChangePct(price, prevClose),
          source: 'tencent',
        };
      }
    }
  } catch (err) {
    errors.push(`cn_tencent: ${err.message}`);
  }

  // Fallback to Sina batch if any code missed
  const missed = CN_CODES.filter((c) => !out[c]);
  if (missed.length > 0) {
    try {
      const sq = missed.map((c) => prefixOf(c) + c).join(',');
      const raw = await fetchUrl(
        `https://hq.sinajs.cn/list=${sq}`,
        { Referer: 'https://finance.sina.com.cn/' },
        'gbk',
      );
      for (const line of raw.split(';')) {
        const m = line.match(/hq_str_(?:sh|sz|bj)(\d{6})="([^"]+)"/);
        if (!m) continue;
        const code = m[1];
        const parts = m[2].split(',');
        const price = parseFloat(parts[3]);
        const prevClose = parseFloat(parts[2]);
        if (Number.isFinite(price) && price > 0) {
          out[code] = {
            price: round(price, 2),
            prevClose: Number.isFinite(prevClose) && prevClose > 0 ? round(prevClose, 2) : null,
            changePct: calcChangePct(price, prevClose),
            source: 'sina',
          };
        }
      }
    } catch (err) {
      errors.push(`cn_sina: ${err.message}`);
    }
  }
  return out;
}

export default async function handler(req, res) {
  const forceRefresh = req?.query?.refresh === '1';
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader(
    'Cache-Control',
    forceRefresh ? 'no-store, max-age=0' : 'public, s-maxage=120, stale-while-revalidate=300',
  );

  const now = Date.now();
  if (!forceRefresh && cache.data && now < cache.expiresAt) {
    res.status(200).json({ ...cache.data, cached: true });
    return;
  }

  const errors = [];
  const [macro, stocks] = await Promise.all([
    fetchSinaFuturesBatch(errors),
    fetchCnStocksBatch(errors),
  ]);

  const payload = {
    macro,
    stocks,
    asOf: now,
    cached: false,
    errors,
  };

  if (Object.keys(stocks).length > 0) {
    cache = { data: payload, expiresAt: now + CACHE_TTL_MS };
  }
  res.status(200).json(payload);
}
