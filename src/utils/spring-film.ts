export const stocks = [
  {code:'002739',name:'儒意电影'}, {code:'600977',name:'中国电影'},
  {code:'603103',name:'横店影视'}, {code:'000802',name:'北京文化'}
]
export const article='/docs/jjc-20261222-001-原文'
const report='https://vip.stock.finance.sina.com.cn/corp/view/vCB_AllBulletinDetail.php?id=12538336&stockid=002739'
type Film = {
  title:string; fixed:boolean; note:string; outlook:string; watch:string;
  roles:[string,string,string][]; source:[string,string]
}
export const films:Film[]=[
  {title:'流浪地球3（上）',fixed:true,note:'12 月 22 日猫眼想看 84.5 万人',
    outlook:'乐观情形冲击 50 亿，留意上部叙事是否完整。',watch:'新预告 · 想看日增 · 预售',
    roles:[['600977','主出品','https://stock.stockstar.com/RB2026082100022719.shtml'],['002739','参与出品','https://finance.sina.com.cn/stock/bxjj/2026-09-23/doc-inisvcpx6068375.shtml']],
    source:['早报截图',article]},
  {title:'人逢喜事',fixed:true,note:'备案名《金牌司仪》 · 大鹏主演',
    outlook:'潜在黑马，作者估计 5 至 15 亿，取决于喜剧口碑。',watch:'出品名单 · 点映口碑 · 排片',
    roles:[['002739','主出品',report],['603103','子公司备案',article]],
    source:['定档确认','https://www.stcn.com/article/detail/4389352.html']},
  {title:'熊出没·我们',fixed:true,note:'华强方特出品 · 系列第 13 部',
    outlook:'亲子受众稳定，系列通常在 10 亿量级。',watch:'联合出品名单 · 亲子场预售',
    roles:[],source:['定档报道','https://www.ithome.com/1/041/628.htm']},
  {title:'狠家伙',fixed:false,note:'王宝强自导自演 · 梁家辉参演',
    outlook:'潜在黑马，能否赶上春节档仍是变数。',watch:'官宣档期 · 新预告',
    roles:[['002739','主出品',report]],source:['发行计划','https://static.cninfo.com.cn/finalpage/2026-04-27/1225188328.PDF#page=31']},
  {title:'唐探番外·王者归来',fixed:false,note:'唐探系列番外篇，与《唐探4》分开跟踪',
    outlook:'有竞争力，尚未确定春节上映。',watch:'官宣档期 · 首支预告',
    roles:[['002739','主出品',report],['002739','发行','https://stock.stockstar.com/RB2026121800019946.shtml']],
    source:['备案信息','https://www.gamersky.com/news/202606/2164706.shtml']},
  {title:'封神第三部',fixed:false,note:'《封神3》 · 公司披露处于后期制作阶段',
    outlook:'作者预期谨慎，关注系列口碑。',watch:'后期进度 · 官宣档期',
    roles:[['000802','主投主控','https://finance.sina.com.cn/wm/2026-08-18/doc-ininswmu8650667.shtml']],
    source:['公司回复','https://yuanchuang.10jqka.com.cn/20260831/c679439265.shtml']},
  {title:'转念花开',fixed:false,note:'贾玲作品 · 儒意电影计划主控发行',
    outlook:'作者对复制前作热度持谨慎态度。',watch:'官宣档期 · 预告反馈',
    roles:[['002739','主要出品','https://stock.stockstar.com/RB2026072800015932.shtml']],
    source:['发行计划','https://static.cninfo.com.cn/finalpage/2026-04-27/1225188328.PDF#page=31']}
]
export const scheduled=films.filter(f=>f.fixed).length
export function countdown(now=Date.now()){
  const days=Math.ceil((Date.parse('2027-02-06T00:00:00+08:00')-now)/86400000)
  return days>0?days+' 天':days===0?'今日上映':'已开映'
}
export function matches(f:Film,query:string,status:string){
  const q=query.trim()
  return (status==='all'||f.fixed===(status==='yes')) &&
    (f.title.includes(q)||f.note.includes(q)||f.roles.some(([code])=>
      code.includes(q)||stocks.find(s=>s.code===code)?.name.includes(q)))
}
export function quote(item?:{currentPrice:number,prevClose:number}|null){
  if(!item||!Number.isFinite(item.currentPrice)||item.currentPrice<=0)return '—'
  const {currentPrice:p,prevClose:c}=item
  const price='¥'+p.toFixed(2)
  if(!Number.isFinite(c)||c<=0)return price
  return price+'  '+(p>c?'+':'')+((p-c)/c*100).toFixed(2)+'%'
}
