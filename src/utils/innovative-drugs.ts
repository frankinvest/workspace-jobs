export const groups=['全部','创新药','研发服务','ETF'] as const
type Entry={
  code:string; name:string; group:Exclude<typeof groups[number],'全部'>
  focus:string; date:string; progress:string; next:string; risk:string; source:string
}
export const pool:Entry[]=[
  {code:'600276',name:'恒瑞医药',group:'创新药',focus:'HRS-9231 · 磁共振对比剂',date:'2026-12-01',
    progress:'1 类创新药上市许可申请获受理，申报依据包括两项随机双盲、阳性对照的Ⅲ期研究。',
    next:'关注审评结果。若获批，再查首发挂网公示。',risk:'申请获受理尚不代表获批或达到高分档。',
    source:'https://www.hengrui.com/media/detail-1080.html'},
  {code:'688062',name:'迈威生物',group:'创新药',focus:'9MW2821 · Nectin-4 ADC',date:'2026-12-07',
    progress:'尿路上皮癌和宫颈癌两项Ⅲ期研究在期中分析时均达到主要终点，正在推进上市申请前会议。',
    next:'核实正式递交与受理公告，区分两个适应症。',risk:'申报前沟通仍可能改变申报节奏。',
    source:'https://static.cninfo.com.cn/finalpage/2026-12-07/1225710435.PDF'},
  {code:'688382',name:'益方生物',group:'创新药',focus:'D-2570 · TYK2 抑制剂',date:'2026-11-02',
    progress:'银屑病注册性Ⅲ期研究达到主要终点。与氘可来昔替尼直接比较的另一项Ⅲ期研究仍在推进。',
    next:'关注头对头结果和上市申请进展。',risk:'现有结果不足以证明优于同类上市药。',
    source:'https://money.finance.sina.com.cn/corp/view/vCB_AllBulletinDetail.php?id=12686336&stockid=688382'},
  {code:'688235',name:'百济神州',group:'创新药',focus:'BGB-16673 · BTK 蛋白降解剂',date:'2026 三季报',
    progress:'公司披露该药针对复发或难治性慢性淋巴细胞白血病的关键性Ⅱ期研究达到总缓解率主要终点。',
    next:'跟踪中国注册研究和国内上市申报。',risk:'全球临床进度与国内首发定价时间可能不同。',
    source:'https://sseir.beonemedicines.com/news/2026/7a495cab-c28e-4e39-8c3e-ec35cd291493'},
  {code:'300347',name:'泰格医药',group:'研发服务',focus:'临床 CRO · 真实世界研究',date:'2026 半年报',
    progress:'截至 6 月末，公司有 403 个药物临床研究项目在境内开展。高质量临床证据需求可能带来新增服务订单。',
    next:'比较境内新增订单、项目数量和回款。',risk:'证据需求增加未必带来合同价格上涨。',
    source:'https://vip.stock.finance.sina.com.cn/corp/view/vCB_AllBulletinDetail.php?id=12567283&stockid=300347'},
  {code:'603259',name:'药明康德',group:'研发服务',focus:'CXO · 研发与生产外包',date:'2026 三季报',
    progress:'截至 9 月末，持续经营业务在手订单 767.4 亿元，同比增长 36.4%。该数据包含海外业务。',
    next:'观察订单转收入、产能利用率和新增项目。',risk:'全球研发预算及海外政策都会影响业绩。',
    source:'https://money.finance.sina.com.cn/corp/view/vCB_AllBulletinDetail.php?id=12661544&stockid=603259'},
  {code:'159992',name:'创新药ETF银华',group:'ETF',focus:'中证创新药产业 · A 股',date:'2026-12-21',
    progress:'近期披露的重仓股包括药明康德、恒瑞医药、康龙化成等，同时覆盖药企和研发服务商。',
    next:'查看最新成分权重、成交额和折溢价。',risk:'与自选个股可能重复持仓，注意集中度。',
    source:'https://finance.sina.com.cn/money/fund/aiassistant/etfsp/2026-12-21/doc-inkewqsy1232284.shtml'},
  {code:'159567',name:'港股创新药ETF银华',group:'ETF',focus:'国证港股通创新药 · 港股',date:'2026-12-21',
    progress:'近期披露的重仓股包括康方生物、百济神州、信达生物等。场内代码对应人民币交易的基金份额。',
    next:'对照净值、场内溢价与港股交易日。',risk:'汇率、两地休市差异及折溢价可能放大波动。',
    source:'https://finance.sina.com.cn/money/fund/aiassistant/etfshzj/2026-12-21/doc-inkewece1270643.shtml'}
]
export function match(x:Entry,q:string,group:string){
  return (group==='全部'||x.group===group) &&
    [x.name,x.code,x.focus,x.progress].some(v=>v.toLowerCase().includes(q.trim().toLowerCase()))
}
export function priceLabel(item:{currentPrice:number;prevClose:number}|null|undefined,etf:boolean){
  if(!item||!Number.isFinite(item.currentPrice)||item.currentPrice<=0)return '—'
  const {currentPrice:p,prevClose:c}=item
  const price=p.toFixed(etf?3:2)
  if(!Number.isFinite(c)||c<=0)return price
  return price+'  '+(p>c?'+':'')+((p-c)/c*100).toFixed(2)+'%'
}
