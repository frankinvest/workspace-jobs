import {it,expect} from 'vitest'
import {pool,match,priceLabel} from '../../src/utils/innovative-drugs'
it('keeps eight unique securities with evidence and dated updates',()=>{
  expect(pool).toHaveLength(8)
  expect(new Set(pool.map(x=>x.code)).size).toBe(8)
  for(const x of pool){
    expect(x.source).toMatch(/^https:/)
    expect(x.code).toMatch(/^\d{6}$/)
    expect(x.date).toContain('2026')
  }
})
it('filters by group, company, product and code',()=>{
  const count=(q:string,g='全部')=>pool.filter(x=>match(x,q,g)).length
  expect(count('  ')).toBe(8)
  expect(count('','创新药')).toBe(4)
  expect(count('','研发服务')).toBe(2)
  expect(count('159','ETF')).toBe(2)
  expect(count(' 9mw2821 ')).toBe(1)
  expect(count('恒瑞','创新药')).toBe(1)
  expect(count('688062','ETF')).toBe(0)
  expect(count('药'.repeat(100))).toBe(0)
})
it('preserves ETF precision and handles missing or invalid values',()=>{
  expect(priceLabel(null,true)).toBe('—')
  expect(priceLabel({currentPrice:0,prevClose:8},false)).toBe('—')
  expect(priceLabel({currentPrice:1.023,prevClose:1},true)).toBe('1.023  +2.30%')
  expect(priceLabel({currentPrice:9,prevClose:10},false)).toBe('9.00  -10.00%')
  expect(priceLabel({currentPrice:9,prevClose:0},false)).toBe('9.00')
})
