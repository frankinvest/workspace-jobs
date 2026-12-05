export interface MinbaoBetaInput {
  explosiveOutputYoyPct: number;
  unitValueYoyPct: number;
  miningCapexYoyPct: number;
  channelInventoryYoyPct: number;
  eDetonatorYoyPct: number;
  chemInputYoyPct: number;
  ureaPriceRmb: number;
  capacityUtilPct: number;
  cr10SharePct: number;
}

export type MinbaoRegimeCode =
  | 'BETA_RECOVERY'
  | 'L_BOTTOM'
  | 'BETA_DOWN_ALPHA_ONLY'
  | 'AVOID_BETA';

export interface MinbaoBetaResult {
  total: number;
  regime: MinbaoRegimeCode;
  regimeLabel: string;
  regimeAdvice: string;
  breakdown: {
    demandPrice: number;
    inventoryQuality: number;
    costSpread: number;
    policySupply: number;
  };
  flags: string[];
}

export interface MinbaoStockScreenerInput {
  /** 应收账款 / 净资产 (%) */
  receivablesToEquityPct: number;
  /** 爆破工程服务占总收入比例 (%) */
  blastingServiceSharePct: number;
  /** 现场混装产能占比 (%) */
  bulkMixSharePct: number;
  /** 经营现金流持续为负或与净利背离 */
  negativeCashflow: boolean;
  /** 收入靠并购堆大但毛利率下滑 */
  maMarginDrop: boolean;
  /** 区域单一且本地需求向下(东部老矿区) */
  weakSingleRegion: boolean;
  /** 依赖政府补助撑利润 */
  subsidyDependent: boolean;
  /** 存在安全事故/记录瑕疵 */
  safetyFlaw: boolean;
  /** 卡位西部增量区(新疆/西藏/川藏/出海) */
  westOrOverseasAlpha: boolean;
  /** 分红稳定且资产负债率健康 */
  healthyDividend: boolean;
}

export type ScreenerVerdict = 'PASS_ALPHA' | 'WATCH_CAUTIOUS' | 'REJECT_MINEFIELD';

export interface MinbaoStockScreenerResult {
  score: number;
  verdict: ScreenerVerdict;
  verdictLabel: string;
  advice: string;
  vetoes: string[];
  warnings: string[];
  strengths: string[];
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function lerp(val: number, x0: number, y0: number, x1: number, y1: number): number {
  if (x1 === x0) return y0;
  const t = clamp((val - x0) / (x1 - x0), 0, 1);
  return y0 + t * (y1 - y0);
}

export function computeMinbaoBetaScore(input: MinbaoBetaInput): MinbaoBetaResult {
  // 1. Demand & Price Momentum (0-30)
  const outputPts = lerp(input.explosiveOutputYoyPct, -8, 1, 5, 14);
  const pricePts = lerp(input.unitValueYoyPct, -8, 1, 5, 10);
  const capexPts = lerp(input.miningCapexYoyPct, -5, 0, 10, 6);
  const demandPrice = Math.round(clamp(outputPts + pricePts + capexPts, 0, 30));

  // 2. Inventory & Structure Quality (0-25): rising channel inventory & falling e-detonator = bearish
  const invPts = lerp(input.channelInventoryYoyPct, 35, 1, -10, 14);
  const detPts = lerp(input.eDetonatorYoyPct, -20, 1, 10, 11);
  const inventoryQuality = Math.round(clamp(invPts + detPts, 0, 25));

  // 3. Cost Spread (0-25): lower urea & lower chemical inflation = better margin relief
  const chemSpread = input.unitValueYoyPct - input.chemInputYoyPct; // currently -5.5 - 16.8 = -22.3
  const spreadPts = lerp(chemSpread, -25, 2, 5, 15);
  const ureaPts = lerp(input.ureaPriceRmb, 2500, 1, 1500, 10);
  const costSpread = Math.round(clamp(spreadPts + ureaPts, 0, 25));

  // 4. Policy & Consolidation (0-20)
  const utilPts = lerp(input.capacityUtilPct, 65, 3, 78, 12);
  const crPts = lerp(input.cr10SharePct, 55, 2, 75, 8);
  const policySupply = Math.round(clamp(utilPts + crPts, 0, 20));

  const total = clamp(demandPrice + inventoryQuality + costSpread + policySupply, 0, 100);

  const flags: string[] = [];
  if (input.explosiveOutputYoyPct < 0) {
    flags.push(`炸药产量同比 ${input.explosiveOutputYoyPct.toFixed(2)}%：矿企仍未启动新采区扩产，行业 β 向下`);
  } else {
    flags.push(`炸药产量转正 (+${input.explosiveOutputYoyPct.toFixed(2)}%)：矿山资本开支真拐点初现`);
  }
  if (input.channelInventoryYoyPct > 15) {
    flags.push(`高危库存警报：销售企业库存同比 +${input.channelInventoryYoyPct.toFixed(1)}%，货压中间渠道`);
  }
  if (input.eDetonatorYoyPct < -10) {
    flags.push(`消费降级信号：电子雷管产量 ${input.eDetonatorYoyPct.toFixed(1)}%，下游回流低价导爆管`);
  }
  if (input.ureaPriceRmb <= 1800) {
    flags.push(`上游边际缓和：尿素期货 ¥${input.ureaPriceRmb.toFixed(0)}/吨处于相对低位，关注硝酸铵传导`);
  } else if (input.ureaPriceRmb >= 2200) {
    flags.push(`成本承压：尿素期货 ¥${input.ureaPriceRmb.toFixed(0)}/吨偏高，炸药毛利继续受挤压`);
  }

  let regime: MinbaoRegimeCode;
  let regimeLabel: string;
  let regimeAdvice: string;

  if (total >= 72 && input.explosiveOutputYoyPct > 0 && input.channelInventoryYoyPct <= 0) {
    regime = 'BETA_RECOVERY';
    regimeLabel = '行业 β 拐点确立 · 矿企扩产共振';
    regimeAdvice = '产量转正叠加渠道去库完成，可顺周期布局西部混装龙头与核心民爆资产';
  } else if (total >= 52) {
    regime = 'L_BOTTOM';
    regimeLabel = 'L 型筑底 · 关注西部与混装 α';
    regimeAdvice = '行业整体难有 V 型反转，仅在严守排雷红线前提下精选西部增量区与装备卖水人';
  } else if (total >= 35) {
    regime = 'BETA_DOWN_ALPHA_ONLY';
    regimeLabel = '行业 β 向下 · 严控排雷 / 仅盯局部 α';
    regimeAdvice = '量价齐跌 + 渠道堆库 + 成本刚性，回避行业 β 博弈；只跟踪现金流干净的极少数凤毛麟角';
  } else {
    regime = 'AVOID_BETA';
    regimeLabel = '深度承压 · 坚决回避行业 β';
    regimeAdvice = '四重牢笼全面收紧，利润负杠杆放大，优先以排雷防守为主，等待矿企新开矿区拐点';
  }

  return {
    total,
    regime,
    regimeLabel,
    regimeAdvice,
    breakdown: { demandPrice, inventoryQuality, costSpread, policySupply },
    flags,
  };
}

export function evaluateMinbaoStock(input: MinbaoStockScreenerInput): MinbaoStockScreenerResult {
  const vetoes: string[] = [];
  const warnings: string[] = [];
  const strengths: string[] = [];

  let score = 60;

  // Hard red lines (原文第六节六大排雷)
  if (input.receivablesToEquityPct > 100) {
    vetoes.push(`应收账款占净资产 ${input.receivablesToEquityPct}% (>100%)：触及一票否决红线，直接排除`);
    score -= 35;
  } else if (input.receivablesToEquityPct > 50) {
    warnings.push(`应收账款占净资产 ${input.receivablesToEquityPct}% (>50%)：回款风险偏高，高度警惕`);
    score -= 16;
  } else if (input.receivablesToEquityPct <= 30) {
    strengths.push(`应收占净资产仅 ${input.receivablesToEquityPct}%，资产负债表干净`);
    score += 10;
  }

  if (input.negativeCashflow) {
    vetoes.push('经营现金流连年为负或与净利润严重背离：纸面利润不可信，直接排除');
    score -= 25;
  } else {
    strengths.push('经营现金流为正且匹配净利，具备穿越下行周期底气');
    score += 8;
  }

  if (input.subsidyDependent) {
    vetoes.push('利润高度依赖政府补助：主业造血能力不足，直接排除');
    score -= 20;
  }

  if (input.safetyFlaw) {
    vetoes.push('安全记录存在瑕疵：民爆高危行业停产整改风险致命，直接排除');
    score -= 30;
  }

  if (input.maMarginDrop) {
    warnings.push('收入靠并购堆大但毛利率下行：商誉减值与整合拖累风险高');
    score -= 12;
  }

  if (input.weakSingleRegion) {
    warnings.push('区域过于单一且本地需求下行：受 300 公里运输牢笼锁死，难外溢突围');
    score -= 12;
  }

  // Business model balance
  if (input.blastingServiceSharePct > 55) {
    warnings.push(`爆破工程服务占比 ${input.blastingServiceSharePct}% (>50%)：乙方垫资重、拉低综合毛利率`);
    score -= 10;
  } else {
    strengths.push(`爆破服务占比 ${input.blastingServiceSharePct}% (≤50%)，保留炸药高毛利现金牛属性`);
    score += 6;
  }

  if (input.bulkMixSharePct >= 45) {
    strengths.push(`现场混装产能占比 ${input.bulkMixSharePct}% (高于行业均值)，粘性与壁垒强`);
    score += 8;
  }

  if (input.westOrOverseasAlpha) {
    strengths.push('卡位西部增量区(新疆/西藏/川藏)或出海矿山，拥有局部需求 α');
    score += 12;
  }

  if (input.healthyDividend) {
    strengths.push('低负债 + 稳定分红，具备安全边际');
    score += 8;
  }

  score = clamp(Math.round(score), 0, 100);

  let verdict: ScreenerVerdict;
  let verdictLabel: string;
  let advice: string;

  if (vetoes.length > 0 || score < 40) {
    verdict = 'REJECT_MINEFIELD';
    verdictLabel = '🚫 一票否决 · 排雷剔除';
    advice = '触犯原文核心财务/安全排雷红线，在应收出清与现金流转正前坚决不碰。';
  } else if (score >= 75 && warnings.length === 0) {
    verdict = 'PASS_ALPHA';
    verdictLabel = '✅ 凤毛麟角 · 纳入 α 观察池';
    advice = '全部排雷红线通过且具备区域/混装护城河，可结合估值水位与大宗/工程节奏择机跟踪。';
  } else {
    verdict = 'WATCH_CAUTIOUS';
    verdictLabel = '⚠️ 谨慎观察 · 存在结构瑕疵';
    advice = '未触发致命雷区但存在毛利率/区域/垫资隐忧，需严格要求估值折价，不宜追高。';
  }

  return { score, verdict, verdictLabel, advice, vetoes, warnings, strengths };
}
