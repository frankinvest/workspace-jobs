// Vercel serverless function: 全球大宗期货 + 美股/亚太/中国指数聚合 (ESM) — Optimized v12.
//
//   GET /api/global-markets
//   GET /api/global-markets?refresh=1
//
// 优化要点 (v11 → v12):
//   1. 新浪国内期货 13 个品种合并为 1 次批量请求 (hq.sinajs.cn/list=nf_CU0,...);
//   2. 腾讯指数 7 个品种合并为 1 次批量请求 (qt.gtimg.cn/q=usINX,hkHSI,sh000001,...);
//   3. 开启 Vercel Edge CDN 缓存 (s-maxage=120, stale-while-revalidate=300)，
//      并保留 stale-while-error 容错（上游全挂时回退上一次成功快照）;
//   4. 支持 ?refresh=1 手动刷新，返回结构 100% 兼容现有前端 GlobalMarketsBoard。

import https from 'node:https';

const TIMEOUT_MS = 7500;
const USER_AGENT = 'Mozilla/5.0 (Jobs-GlobalMarkets/12)';
const CACHE_TTL_MS = 5 * 60 * 1000;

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

const CATEGORIES = {
  energy: {
    label: '能源',
    items: [
      { code: 'CL=F', nameZh: 'WTI 原油', unit: 'USD/桶', src: 'yahoo' },
      { code: 'BZ=F', nameZh: '布伦特原油', unit: 'USD/桶', src: 'yahoo', featured: true },
      { code: 'NG=F', nameZh: '天然气', unit: 'USD/MMBtu', src: 'yahoo' },
      { code: 'HO=F', nameZh: '取暖油', unit: 'USD/加仑', src: 'yahoo' },
      { code: 'RB=F', nameZh: 'RBOB 汽油', unit: 'USD/加仑', src: 'yahoo' },
    ],
  },
  precious: {
    label: '贵金属',
    items: [
      { code: 'GC=F', nameZh: 'COMEX 黄金', unit: 'USD/盎司', src: 'yahoo', featured: true },
      { code: 'SI=F', nameZh: 'COMEX 白银', unit: 'USD/盎司', src: 'yahoo' },
      { code: 'HG=F', nameZh: 'COMEX 铜', unit: 'USD/磅', src: 'yahoo' },
      { code: 'PL=F', nameZh: 'NYMEX 铂金', unit: 'USD/盎司', src: 'yahoo' },
      { code: 'PA=F', nameZh: 'NYMEX 钯金', unit: 'USD/盎司', src: 'yahoo' },
    ],
  },
  metals: {
    label: '有色金属',
    items: [
      { code: 'nf_CU0', nameZh: '沪铜主力', unit: '元/吨', src: 'sina' },
      { code: 'nf_AL0', nameZh: '沪铝主力', unit: '元/吨', src: 'sina' },
      { code: 'nf_ZN0', nameZh: '沪锌主力', unit: '元/吨', src: 'sina' },
      { code: 'nf_NI0', nameZh: '沪镍主力', unit: '元/吨', src: 'sina' },
      { code: 'nf_SN0', nameZh: '沪锡主力', unit: '元/吨', src: 'sina' },
      { code: 'nf_PB0', nameZh: '沪铅主力', unit: '元/吨', src: 'sina' },
    ],
  },
  agriculture: {
    label: '农产品',
    items: [
      { code: 'nf_SR0', nameZh: '郑商所白糖', unit: '元/吨', src: 'sina' },
      { code: 'nf_CF0', nameZh: '郑商所棉花', unit: '元/吨', src: 'sina' },
      { code: 'nf_M0', nameZh: '大商所豆粕', unit: '元/吨', src: 'sina' },
      { code: 'nf_Y0', nameZh: '大商所豆油', unit: '元/吨', src: 'sina' },
      { code: 'nf_P0', nameZh: '大商所棕榈', unit: '元/吨', src: 'sina' },
      { code: 'nf_C0', nameZh: '大商所玉米', unit: '元/吨', src: 'sina' },
      { code: 'nf_I0', nameZh: '大商所铁矿', unit: '元/吨', src: 'sina' },
      { code: 'ZC=F', nameZh: 'CBOT 玉米', unit: '¢/蒲式耳', src: 'yahoo' },
      { code: 'ZW=F', nameZh: 'CBOT 小麦', unit: '¢/蒲式耳', src: 'yahoo' },
      { code: 'ZS=F', nameZh: 'CBOT 大豆', unit: '¢/蒲式耳', src: 'yahoo' },
      { code: 'SB=F', nameZh: 'ICE 11 号糖', unit: '¢/磅', src: 'yahoo' },
      { code: 'KC=F', nameZh: 'ICE 阿拉比卡咖啡', unit: '¢/磅', src: 'yahoo' },
      { code: 'CT=F', nameZh: 'ICE 棉花', unit: '¢/磅', src: 'yahoo' },
    ],
  },
  us_index: {
    label: '美股指数',
    items: [
      { code: 'usINX', nameZh: '标普 500', unit: '点', src: 'tencent', featured: true },
      { code: 'usIXIC', nameZh: '纳斯达克综合', unit: '点', src: 'tencent', featured: true },
      { code: 'usDJI', nameZh: '道琼斯工业', unit: '点', src: 'tencent' },
    ],
  },
  us_bond: {
    label: '美债收益率',
    items: [
      { code: '^IRX', nameZh: '3 个月期美债收益率', unit: '%', src: 'yahoo', featured: true },
      { code: '^TNX', nameZh: '10 年期美债收益率', unit: '%', src: 'yahoo', featured: true },
    ],
  },
  asia_index: {
    label: '亚太指数',
    items: [
      { code: 'hkHSI', nameZh: '恒生指数', unit: '点', src: 'tencent' },
      { code: '^N225', nameZh: '日经 225', unit: '点', src: 'yahoo', featured: true },
      { code: '^KS11', nameZh: '韩国 KOSPI', unit: '点', src: 'yahoo', featured: true },
      { code: '^TWII', nameZh: '台湾加权', unit: '点', src: 'yahoo' },
    ],
  },
  cn_index: {
    label: '中国指数',
    items: [
      { code: 'sh000001', nameZh: '上证指数', unit: '点', src: 'tencent', featured: true },
      { code: 'sz399001', nameZh: '深证成指', unit: '点', src: 'tencent' },
      { code: 'sz399673', nameZh: '创业板50', unit: '点', src: 'tencent' },
    ],
  },
};

function parseTencentDateTime(s) {
  if (!s || typeof s !== 'string') return null;
  try {
    if (s.includes('-') && s.includes(':')) {
      return new Date(s.replace(' ', 'T') + '-04:00').getTime();
    }
    if (/^\d{14}$/.test(s)) {
      const y = s.slice(0, 4);
      const mo = s.slice(4, 6);
      const d = s.slice(6, 8);
      const h = s.slice(8, 10);
      const mi = s.slice(10, 12);
      const se = s.slice(12, 14);
      return new Date(`${y}-${mo}-${d}T${h}:${mi}:${se}+08:00`).getTime();
    }
  } catch {
    return null;
  }
  return null;
}

function parseSinaFuturesTime(dateStr, timeStr) {
  if (!dateStr || !timeStr) return null;
  try {
    const t = String(timeStr).padStart(6, '0');
    return new Date(`${dateStr}T${t.slice(0, 2)}:${t.slice(2, 4)}:${t.slice(4, 6)}+08:00`).getTime();
  } catch {
    return null;
  }
}

// Batched Tencent index fetcher (1 request for all Tencent indices)
async function fetchTencentBatch(codes) {
  const map = {};
  if (!codes.length) return map;
  try {
    const text = await fetchUrl('https://qt.gtimg.cn/q=' + codes.join(','), {}, 'gbk');
    if (!text) return map;
    for (const line of text.split(';')) {
      const m = line.match(/v_([A-Za-z0-9_]+)="([^"]+)"/);
      if (!m) continue;
      const code = m[1];
      const parts = m[2].split('~');
      const price = parseFloat(parts[3]);
      const change = parseFloat(parts[31]);
      const changePct = parseFloat(parts[32]);
      if (isNaN(price) || price <= 0) continue;
      const prevClose = !isNaN(change) ? price - change : NaN;
      map[code] = {
        price,
        prevClose: !isNaN(prevClose) ? prevClose : null,
        changePct: !isNaN(changePct) ? changePct : null,
        source: 'tencent',
        asOf: parseTencentDateTime(parts[30]) || Date.now(),
      };
    }
  } catch {
    // Handled gracefully per item
  }
  return map;
}

// Batched Sina domestic futures fetcher (1 request for all nf_* futures)
async function fetchSinaFuturesBatch(codes) {
  const map = {};
  if (!codes.length) return map;
  try {
    const text = await fetchUrl(
      'https://hq.sinajs.cn/list=' + codes.join(','),
      { Referer: 'https://finance.sina.com.cn/' },
      'gbk',
    );
    if (!text) return map;
    for (const line of text.split(';')) {
      const m = line.match(/hq_str_([A-Za-z0-9_]+)="([^"]+)"/);
      if (!m) continue;
      const code = m[1];
      const parts = m[2].split(',');
      if (parts.length < 11) continue;
      const price = parseFloat(parts[8]);
      const prevClose = parseFloat(parts[10]);
      if (isNaN(price) || price <= 0) continue;
      const changePct =
        !isNaN(prevClose) && prevClose > 0 ? ((price - prevClose) / prevClose) * 100 : null;
      map[code] = {
        price,
        prevClose: isNaN(prevClose) ? null : prevClose,
        changePct,
        source: 'sina',
        asOf: parseSinaFuturesTime(parts[17], parts[1]) || Date.now(),
      };
    }
  } catch {
    // Handled gracefully per item
  }
  return map;
}

async function fetchYahooQuote(code) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(code)}?interval=1d&range=2d`;
  try {
    const text = await fetchUrl(url, { Accept: 'application/json' });
    if (!text) return null;
    const json = JSON.parse(text);
    const result = json?.chart?.result?.[0];
    if (!result) return null;
    const meta = result.meta || {};
    const price = meta.regularMarketPrice;
    const prevClose = meta.chartPreviousClose || meta.previousClose;
    const changePct =
      typeof meta.regularMarketChangePercent === 'number'
        ? meta.regularMarketChangePercent
        : typeof price === 'number' && typeof prevClose === 'number' && prevClose > 0
          ? ((price - prevClose) / prevClose) * 100
          : null;
    if (typeof price !== 'number' || price <= 0) return null;
    return {
      price,
      prevClose: typeof prevClose === 'number' ? prevClose : null,
      changePct: typeof changePct === 'number' ? changePct : null,
      source: 'yahoo',
      asOf: meta.regularMarketTime ? meta.regularMarketTime * 1000 : Date.now(),
    };
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  try {
    const forceRefresh = req?.query?.refresh === '1';
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Cache-Control',
      forceRefresh ? 'no-store, max-age=0' : 'public, s-maxage=120, stale-while-revalidate=300',
    );

    if (req.method !== 'GET') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    const now = Date.now();
    if (!forceRefresh && cache.data && cache.expiresAt > now) {
      res.status(200).json({ ...cache.data, cached: true });
      return;
    }

    // Group codes by source to maximize batching
    const tencentCodes = [];
    const sinaCodes = [];
    const yahooCodes = [];
    for (const cat of Object.values(CATEGORIES)) {
      for (const item of cat.items) {
        if (item.src === 'tencent') tencentCodes.push(item.code);
        else if (item.src === 'sina') sinaCodes.push(item.code);
        else if (item.src === 'yahoo') yahooCodes.push(item.code);
      }
    }

    const [tencentMap, sinaMap, yahooEntries] = await Promise.all([
      fetchTencentBatch(tencentCodes),
      fetchSinaFuturesBatch(sinaCodes),
      Promise.all(yahooCodes.map(async (code) => [code, await fetchYahooQuote(code)])),
    ]);

    const quoteMap = { ...tencentMap, ...sinaMap };
    for (const [code, quote] of yahooEntries) {
      if (quote) quoteMap[code] = quote;
    }

    const errors = [];
    const categories = {};
    const sources = new Set();

    for (const [catKey, cat] of Object.entries(CATEGORIES)) {
      categories[catKey] = {
        label: cat.label,
        items: cat.items.map((item) => {
          const r = quoteMap[item.code];
          if (r && typeof r.price === 'number' && r.price > 0) {
            sources.add(r.source);
            return {
              code: item.code,
              nameZh: item.nameZh,
              unit: item.unit,
              featured: !!item.featured,
              price: r.price,
              prevClose: r.prevClose,
              changePct: r.changePct,
              source: r.source,
              asOf: r.asOf,
            };
          }
          errors.push({ code: item.code, src: item.src });
          return {
            code: item.code,
            nameZh: item.nameZh,
            unit: item.unit,
            featured: !!item.featured,
            price: null,
            prevClose: null,
            changePct: null,
            source: 'none',
            asOf: null,
          };
        }),
      };
    }

    // Stale-while-error fallback: if everything failed, serve previous good snapshot
    if (sources.size === 0 && cache.data) {
      res.status(200).json({ ...cache.data, cached: true, staleFallback: true });
      return;
    }

    let source;
    if (sources.size === 0) source = 'none';
    else if (sources.size === 1) source = Array.from(sources)[0];
    else source = Array.from(sources).sort().join('+');

    const payload = {
      categories,
      asOf: Date.now(),
      source,
      errors: errors.length > 0 ? errors : undefined,
    };

    if (sources.size > 0) {
      cache = { data: payload, expiresAt: now + CACHE_TTL_MS };
    }
    res.status(200).json(payload);
  } catch (err) {
    console.error('[api/global-markets] unhandled error:', err);
    if (cache.data) {
      res.status(200).json({ ...cache.data, cached: true, staleFallback: true });
      return;
    }
    try {
      res.status(500).json({ error: err && err.message ? err.message : String(err) });
    } catch {
      /* headers sent */
    }
  }
}
