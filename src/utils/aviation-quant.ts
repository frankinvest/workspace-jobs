export interface CycleScoreInput {
  fleetGrowthPct: number;
  supplyDemandSpreadPp: number;
  loadFactorPct: number;
  bareFareYoyPct: number;
  brentUsd: number;
  usdcnh: number;
  intlRecoveryPct: number;
  us10yPct: number;
  /** 'window' (2026Q4-2027Q2), 'caution' (2027H2), 'exit' (2028+) */
  windowPhase?: 'window' | 'caution' | 'exit';
}

export type RegimeCode = 'STRONG_LONG' | 'ACCUMULATE' | 'NEUTRAL' | 'DEFENSIVE';

export interface CycleScoreResult {
  total: number;
  regime: RegimeCode;
  regimeLabel: string;
  regimeAdvice: string;
  breakdown: {
    supply: number;
    demandPrice: number;
    macroCost: number;
    windowIntl: number;
  };
  flags: string[];
}

export interface ElasticityInput {
  baseProfitB: number;
  soeFuelCostAnnualB: number;
  brentBaselineUsd: number;
  fare1PctProfitImpactB: number;
  loadFactor1PpProfitImpactB: number;
  fx1PctProfitImpactB: number;
  fuelSurchargePassThroughRatio: number;
  /** Interactive scenario levers */
  brentUsd: number;
  fareChangePct: number;
  loadFactorDeltaPp: number;
  /** Positive = USD strengthens / RMB depreciates (%) */
  fxChangePct: number;
  applyFuelPassThrough: boolean;
}

export interface AllocationRecommendation {
  leasing: number;
  lcc: number;
  soe: number;
  cash: number;
}

export interface ElasticityResult {
  fuelSavingsB: number;
  fareImpactB: number;
  surchargeGivebackB: number;
  loadFactorImpactB: number;
  fxImpactB: number;
  projectedProfitB: number;
  swingVsBaseB: number;
  allocation: AllocationRecommendation;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function lerpScore(val: number, x0: number, y0: number, x1: number, y1: number): number {
  if (x1 === x0) return y0;
  const t = clamp((val - x0) / (x1 - x0), 0, 1);
  return y0 + t * (y1 - y0);
}

export function computeCycleScore(input: CycleScoreInput): CycleScoreResult {
  // 1. Supply tightness (0-25): lower fleet growth = tighter supply
  const supply = Math.round(
    input.fleetGrowthPct <= 1.5
      ? 25
      : input.fleetGrowthPct <= 3.0
        ? lerpScore(input.fleetGrowthPct, 1.5, 25, 3.0, 16)
        : lerpScore(input.fleetGrowthPct, 3.0, 16, 5.5, 4),
  );

  // 2. Demand & Pricing Power (0-25)
  const spreadPts =
    input.supplyDemandSpreadPp >= 2.0
      ? 10
      : input.supplyDemandSpreadPp >= 0
        ? lerpScore(input.supplyDemandSpreadPp, 0, 5, 2.0, 10)
        : lerpScore(input.supplyDemandSpreadPp, -2.0, 0, 0, 5);

  const lfPts =
    input.loadFactorPct >= 86.5
      ? 8
      : input.loadFactorPct >= 85.0
        ? lerpScore(input.loadFactorPct, 85.0, 5, 86.5, 8)
        : lerpScore(input.loadFactorPct, 82.0, 1, 85.0, 5);

  const farePts =
    input.bareFareYoyPct >= 4.0
      ? 7
      : input.bareFareYoyPct >= 0
        ? lerpScore(input.bareFareYoyPct, 0, 4.5, 4.0, 7)
        : lerpScore(input.bareFareYoyPct, -6.0, 0, 0, 4.5);

  const demandPrice = Math.round(clamp(spreadPts + lfPts + farePts, 0, 25));

  // 3. Macro Cost Relief: Brent + USD/CNH (0-30)
  const brentPts =
    input.brentUsd <= 75
      ? 22
      : input.brentUsd <= 85
        ? lerpScore(input.brentUsd, 75, 22, 85, 17)
        : input.brentUsd <= 100
          ? lerpScore(input.brentUsd, 85, 17, 100, 8)
          : lerpScore(input.brentUsd, 100, 8, 125, 0);

  const fxPts =
    input.usdcnh <= 7.0
      ? 8
      : input.usdcnh <= 7.25
        ? lerpScore(input.usdcnh, 7.0, 8, 7.25, 5)
        : lerpScore(input.usdcnh, 7.25, 5, 7.5, 0);

  const macroCost = Math.round(clamp(brentPts + fxPts, 0, 30));

  // 4. Cycle Window + International + Rates (0-20)
  const phase = input.windowPhase ?? 'window';
  const windowPts = phase === 'window' ? 10 : phase === 'caution' ? 5 : 1;
  const intlPts = lerpScore(input.intlRecoveryPct, 75, 1, 98, 6);
  const ratePts = lerpScore(input.us10yPct, 5.0, 1, 3.5, 4);
  const windowIntl = Math.round(clamp(windowPts + intlPts + ratePts, 0, 20));

  const total = clamp(supply + demandPrice + macroCost + windowIntl, 0, 100);

  const flags: string[] = [];
  if (input.brentUsd < 85) {
    flags.push('布油跌破 $85 催化线：三大航盈利反转弹性全面打开');
  } else if (input.brentUsd >= 100) {
    flags.push('布油高于 $100 高压区：油价严重侵蚀三大航净利，回避裸多');
  } else {
    flags.push('布油处于 $85–$100 临界区：紧盯地缘缓和与油价下破催化');
  }

  if (input.supplyDemandSpreadPp < 0) {
    flags.push('警告：供需差转负，供给过剩信号触发');
  }
  if (input.loadFactorPct < 85) {
    flags.push('警告：客座率跌破 85% 警戒线，挺价基础动摇');
  }
  if (input.usdcnh >= 7.3) {
    flags.push('汇率风险：USD/CNH 走弱，航司美元负债汇兑损益承压');
  }
  if (phase === 'caution') {
    flags.push('节奏提示：临近 2027H2 供给松动期，防范股价提前 1-2 季度见顶');
  }

  let regime: RegimeCode;
  let regimeLabel: string;
  let regimeAdvice: string;

  if (total >= 78 && input.brentUsd <= 88 && input.supplyDemandSpreadPp >= 0) {
    regime = 'STRONG_LONG';
    regimeLabel = '强多头窗口 · 戴维斯双击';
    regimeAdvice = '供给刚性 + 成本拐点共振，可提高三大航波段弹性仓位，同时保留租赁/廉航底仓';
  } else if (total >= 62) {
    regime = 'ACCUMULATE';
    regimeLabel = '左侧蓄势 · 等待油价拐点';
    regimeAdvice = '供给逻辑硬但成本仍在高压区，优先配置飞机租赁(卖水人)与低成本航司，三大航轻仓观察';
  } else if (total >= 45) {
    regime = 'NEUTRAL';
    regimeLabel = '震荡观望 · 结构分化';
    regimeAdvice = '胜率与赔率尚不对称，严控高杠杆航司敞口，仅保留低成本阿尔法或现金观察';
  } else {
    regime = 'DEFENSIVE';
    regimeLabel = '逻辑证伪 · 防守回避';
    regimeAdvice = '高油价/汇率贬值或供需转弱触发风控线，清仓纯周期弹性标的，转向现金防守';
  }

  return {
    total,
    regime,
    regimeLabel,
    regimeAdvice,
    breakdown: { supply, demandPrice, macroCost, windowIntl },
    flags,
  };
}

export function simulateSoeElasticity(input: ElasticityInput): ElasticityResult {
  const oilPctDelta = (input.brentUsd - input.brentBaselineUsd) / input.brentBaselineUsd;
  // Oil drop => positive fuel savings (after ~25% tax shield => 0.75 net impact factor)
  const rawFuelSavingsB = -oilPctDelta * input.soeFuelCostAnnualB * 0.75;

  // When oil drops, fuel surcharge declines & fare discipline loosens partially
  const surchargeGivebackB =
    input.applyFuelPassThrough && rawFuelSavingsB > 0
      ? -rawFuelSavingsB * input.fuelSurchargePassThroughRatio
      : 0;

  const fareImpactB = input.fareChangePct * input.fare1PctProfitImpactB;
  const loadFactorImpactB = input.loadFactorDeltaPp * input.loadFactor1PpProfitImpactB;
  const fxImpactB = input.fxChangePct * input.fx1PctProfitImpactB;

  const swingVsBaseB =
    rawFuelSavingsB + surchargeGivebackB + fareImpactB + loadFactorImpactB + fxImpactB;
  const projectedProfitB = input.baseProfitB + swingVsBaseB;

  let allocation: AllocationRecommendation;
  if (projectedProfitB >= 10 && input.brentUsd <= 85) {
    allocation = { leasing: 30, lcc: 30, soe: 30, cash: 10 };
  } else if (projectedProfitB >= 2) {
    allocation = { leasing: 35, lcc: 30, soe: 15, cash: 20 };
  } else if (projectedProfitB >= -6) {
    allocation = { leasing: 35, lcc: 25, soe: 5, cash: 35 };
  } else {
    allocation = { leasing: 20, lcc: 15, soe: 0, cash: 65 };
  }

  const r1 = (n: number) => Math.round(n * 10) / 10;
  return {
    fuelSavingsB: r1(rawFuelSavingsB),
    fareImpactB: r1(fareImpactB),
    surchargeGivebackB: r1(surchargeGivebackB),
    loadFactorImpactB: r1(loadFactorImpactB),
    fxImpactB: r1(fxImpactB),
    projectedProfitB: r1(projectedProfitB),
    swingVsBaseB: r1(swingVsBaseB),
    allocation,
  };
}
