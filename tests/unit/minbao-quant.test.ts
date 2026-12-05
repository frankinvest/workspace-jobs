import { describe, it, expect } from 'vitest';
import { computeMinbaoBetaScore, evaluateMinbaoStock } from '../../src/utils/minbao-quant';

describe('minbao-quant beta scoring engine', () => {
  const baseline2026 = {
    explosiveOutputYoyPct: -4.85,
    unitValueYoyPct: -5.5,
    miningCapexYoyPct: 2.5,
    channelInventoryYoyPct: 34.3,
    eDetonatorYoyPct: -17.3,
    chemInputYoyPct: 16.8,
    ureaPriceRmb: 1705,
    capacityUtilPct: 70.7,
    cr10SharePct: 67.0,
  };

  it('scores 2026-11 baseline as bearish/downward beta (<= 51)', () => {
    const res = computeMinbaoBetaScore(baseline2026);
    expect(res.total).toBeLessThanOrEqual(51);
    expect(['BETA_DOWN_ALPHA_ONLY', 'AVOID_BETA']).toContain(res.regime);
    expect(res.flags.some((f) => f.includes('高危库存警报'))).toBe(true);
    expect(res.flags.some((f) => f.includes('消费降级信号'))).toBe(true);
  });

  it('upgrades to BETA_RECOVERY when output turns positive and channel destocks', () => {
    const res = computeMinbaoBetaScore({
      ...baseline2026,
      explosiveOutputYoyPct: 4.5,
      unitValueYoyPct: 3.0,
      miningCapexYoyPct: 9.0,
      channelInventoryYoyPct: -8.0,
      eDetonatorYoyPct: 6.0,
      chemInputYoyPct: -2.0,
      ureaPriceRmb: 1600,
      capacityUtilPct: 76.5,
      cr10SharePct: 72.0,
    });
    expect(res.regime).toBe('BETA_RECOVERY');
    expect(res.total).toBeGreaterThanOrEqual(72);
  });
});

describe('minbao-quant 6-rule minefield screener', () => {
  const idealAlpha = {
    receivablesToEquityPct: 24,
    blastingServiceSharePct: 35,
    bulkMixSharePct: 55,
    negativeCashflow: false,
    maMarginDrop: false,
    weakSingleRegion: false,
    subsidyDependent: false,
    safetyFlaw: false,
    westOrOverseasAlpha: true,
    healthyDividend: true,
  };

  it('passes an ideal western bulk-mix cashflow-clean company as PASS_ALPHA', () => {
    const res = evaluateMinbaoStock(idealAlpha);
    expect(res.verdict).toBe('PASS_ALPHA');
    expect(res.vetoes).toHaveLength(0);
    expect(res.score).toBeGreaterThanOrEqual(80);
  });

  it('immediately vetoes companies with receivables/equity > 100%', () => {
    const res = evaluateMinbaoStock({ ...idealAlpha, receivablesToEquityPct: 115 });
    expect(res.verdict).toBe('REJECT_MINEFIELD');
    expect(res.vetoes.some((v) => v.includes('115%'))).toBe(true);
  });

  it('immediately vetoes companies with safety flaws or negative cashflow', () => {
    const res = evaluateMinbaoStock({
      ...idealAlpha,
      safetyFlaw: true,
      negativeCashflow: true,
    });
    expect(res.verdict).toBe('REJECT_MINEFIELD');
    expect(res.vetoes.length).toBeGreaterThanOrEqual(2);
  });
});
