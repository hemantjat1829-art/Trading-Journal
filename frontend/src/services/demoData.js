export const demoSummary = { trades: 186, wins: 112, losses: 68, draws: 6, accuracy_pct: 62.2, net_pnl: 18450, staked: 74200 };
export const demoDaily = [
  ['2026-11-03',420],['2026-11-04',-260],['2026-11-05',780],['2026-11-06',310],['2026-11-07',-440],
  ['2026-11-09',960],['2026-11-10',540],['2026-11-11',-320],['2026-11-12',1120],['2026-11-13',680],
  ['2026-11-16',-510],['2026-11-17',1340],['2026-11-18',720],['2026-11-19',-390],['2026-11-20',1580],
  ['2026-11-23',940],['2026-11-24',620],['2026-11-25',-280],['2026-11-26',1760],['2026-11-27',840]
].map(([day,pnl])=>({day,pnl,trades:9,wins:pnl>0?6:3,losses:pnl>0?3:6,staked:3600,accuracy_pct:pnl>0?66.7:33.3}));
export const demoPairs = [
  {pair:'EUR/USD',trades:58,wins:39,losses:17,accuracy_pct:69.6,pnl:8240,avg_pnl:142.07},
  {pair:'GBP/USD',trades:42,wins:26,losses:15,accuracy_pct:63.4,pnl:5120,avg_pnl:121.90},
  {pair:'USD/JPY',trades:37,wins:21,losses:14,accuracy_pct:60,pnl:3480,avg_pnl:94.05},
  {pair:'NZD/JPY',trades:29,wins:16,losses:12,accuracy_pct:57.1,pnl:1260,avg_pnl:43.45},
  {pair:'AUD/USD',trades:20,wins:10,losses:10,accuracy_pct:50,pnl:350,avg_pnl:17.5}
];
export const demoTrades = Array.from({length:18},(_,i)=>{
  const assets=['EUR/USD','GBP/USD','USD/JPY','NZD/JPY','AUD/USD'];
  const wins=[true,true,false,true,false,true,true,false,true,true,false,true];
  const win=wins[i%wins.length]; const stake=[200,300,250,500][i%4];
  const date=new Date(2026,10,27-Math.floor(i/2),10+(i%8),12+(i*7)%48);
  return {id:`DEMO-${String(1000+i)}`,asset:assets[i%assets.length],is_otc:i%3!==0,direction:i%2?'down':'up',amount:stake,profit:win?Math.round(stake*(.78+(i%3)*.04)):-stake,result:win?'win':'loss',opened_at:date.toISOString(),closed_at:new Date(date.getTime()+60000).toISOString(),account_type:'live',currency:'INR',payout_pct:85};
});
