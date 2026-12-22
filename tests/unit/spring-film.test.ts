import {it, expect} from 'vitest';
import {films, stocks, countdown, matches, quote} from '../../src/utils/spring-film';
it('uses Beijing calendar days',()=>{
  expect(countdown(Date.parse('2027-02-05T15:59Z'))).toBe('1 天')
  expect(countdown(Date.parse('2027-02-05T16:00Z'))).toBe('今日上映')
  expect(countdown(Date.parse('2027-02-06T16:00Z'))).toBe('已开映')
})
it('distinguishes scheduled films from candidates',()=>{
  expect(films.length).toBe(7)
  expect(films.filter(f=>f.fixed)).toHaveLength(3)
  expect(stocks).toHaveLength(4)
  expect(films.filter(f=>matches(f,'002739','all'))).toHaveLength(5)
  expect(films.filter(f=>matches(f,'儒意','yes'))).toHaveLength(2)
  expect(films.filter(f=>matches(f,'熊出没','no'))).toHaveLength(0)
  expect(films.filter(f=>matches(f,'金牌司仪','all'))).toHaveLength(1)
  expect(films.filter(f=>matches(f,'  ','all'))).toHaveLength(7)
  expect(films.filter(f=>matches(f,'唐'.repeat(100),'all'))).toHaveLength(0)
})
it('handles missing and partial quotes',()=>{
  expect(quote(null)).toBe('—')
  expect(quote({currentPrice:9,prevClose:0})).toBe('¥9.00')
  expect(quote({currentPrice:9,prevClose:10})).toBe('¥9.00  -10.00%')
})
