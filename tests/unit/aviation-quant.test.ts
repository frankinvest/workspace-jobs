import { describe, it, expect } from 'vitest';
import { computeCycleScore, simulateSoeElasticity } from '../../src/utils/aviation-quant';

describe('aviation-quant scoring engine', () => {
  const baseInput = {
    fleetGrowthPct: 1.4,
    supplyDemandSpreadPp: 2.0,
    loadFactorPct: 86.4,
    bareFareYoyPct: 3.5,
    brentUsd: 90,
    usdcnh: 7.22,
    intlRecoveryPct: 91.5,
    us10yPct: 4.25,
    windowPhase: 'window' as const,
  };

  it('scores baseline 2026Q4 environment as ACCUMULATE or higher', () => {
    const res = computeCycleScore(baseInput);
    expect(res.total).toBeGreaterThanOrEqual(62);
    expect(res.total).toBeLessThanOrEqual(85);
    expect(res.breakdown.supply).toBe(25);
  });

  it('upgrades to STRONG_LONG when Brent breaks below $82 with healthy demand', () => {
    const res = computeCycleScore({ ...baseInput, brentUsd: 80, usdcnh: 7.05 });
    expect(res.regime).toBe('STRONG_LONG');
    expect(res.total).toBeGreaterThanOrEqual(78);
    expect(res.flags.some((f) => f.includes('$85'))).toBe(true);
  });

  it('downgrades to DEFENSIVE when oil spikes and demand/supply spread turns negative', () => {
    const res = computeCycleScore({
      ...baseInput,
      brentUsd: 122,
      supplyDemandSpreadPp: -1.5,
      loadFactorPct: 83.5,
      bareFareYoyPct: -5,
      usdcnh: 7.45,
      windowPhase: 'exit',
    });
    expect(res.regime).toBe('DEFENSIVE');
    expect(res.total).toBeLessThan(45);
    expect(res.flags.some((f) => f.includes('供需差转负'))).toBe(true);
  });
});

describe('aviation-quant SOE elasticity simulator', () => {
  const baseParams = {
    baseProfitB: -8.4,
    soeFuelCostAnnualB: 195.0,
    brentBaselineUsd: 97.0,
    fare1PctProfitImpactB: 3.9,
    loadFactor1PpProfitImpactB: 4.5,
    fx1PctProfitImpactB: -2.8,
    fuelSurchargePassThroughRatio: 0.35,
    brentUsd: 84,
    fareChangePct: 1,
    loadFactorDeltaPp: 1,
    fxChangePct: 0,
    applyFuelPassThrough: true,
  };

  it('reduces net profit swing when fuel surcharge pass-through is enabled', () => {
    const realistic = simulateSoeElasticity({ ...baseParams, applyFuelPassThrough: true });
    const staticLinear = simulateSoeElasticity({ ...baseParams, applyFuelPassThrough: false });

    expect(realistic.surchargeGivebackB).toBeLessThan(0);
    expect(staticLinear.surchargeGivebackB).toBe(0);
    expect(realistic.projectedProfitB).toBeLessThan(staticLinear.projectedProfitB);
  });

  it('penalizes profit when RMB depreciates (positive fxChangePct)', () => {
    const flatFx = simulateSoeElasticity({ ...baseParams, fxChangePct: 0 });
    const weakRmb = simulateSoeElasticity({ ...baseParams, fxChangePct: 3 });

    expect(weakRmb.fxImpactB).toBeLessThan(0);
    expect(weakRmb.projectedProfitB).toBeLessThan(flatFx.projectedProfitB);
  });

  it('keeps allocation weights summing to 100%', () => {
    for (const brentUsd of [70, 85, 100, 125]) {
      const res = simulateSoeElasticity({ ...baseParams, brentUsd });
      const sum =
        res.allocation.leasing + res.allocation.lcc + res.allocation.soe + res.allocation.cash;
      expect(sum).toBe(100);
    }
  });
});
