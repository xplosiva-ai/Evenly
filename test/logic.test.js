import test from 'node:test'; import assert from 'node:assert/strict';
import * as L from '../logic.js';
const eq=assert.deepEqual;
const base=(o={})=>({v:1,startDay:1,budgets:[{from:'2026-12-01',amount:3100000}],entries:[],bills:[],cats:L.DEFAULT_CATS,...o});
const E=(id,date,amt,x={})=>({id,date,amt,t:'out',cat:'food',...x});
test('months',()=>{
 eq(L.monthOf('2026-12-22',1),{start:'2026-12-01',end:'2026-12-31',days:31});
 eq(L.monthOf('2026-12-19',20),{start:'2026-11-20',end:'2026-12-19',days:30});
 eq(L.monthOf('2027-01-05',20),{start:'2026-12-20',end:'2027-01-19',days:31});
 eq(L.monthOf('2028-02-29',1).days,29);
 // every day belongs to exactly one month, for every start day
 for(let s=1;s<=28;s++){let d='2026-01-01';for(let i=0;i<800;i++){const m=L.monthOf(d,s);assert(d>=m.start&&d<=m.end);assert(m.days>=28&&m.days<=31);d=L.addDays(d,1)}}
});
test('weeks',()=>{eq(L.weekOf('2026-12-22'),{start:'2026-12-21',end:'2026-12-27',days:7});eq(L.weekOf('2026-12-27').start,'2026-12-21')});
test('fresh month',()=>{const s=L.summary(base(),'2026-12-22');eq(s.daysLeft,10);eq(s.share,310000);eq(s.left,3100000)});
test('allowance holds through today',()=>{const s=L.summary(base({entries:[E('a','2026-12-22',100000)]}),'2026-12-22');
 eq(s.share,310000);eq(s.todayLeft,210000);eq(s.tomorrow,Math.floor(3000000/9))});
test('bills reserved then paid leave the allowance unchanged',()=>{
 const b=[{id:'r',name:'Rent',amt:600000,day:25,cat:'rent',since:'2026-12-01',skips:[]}];
 const x=L.summary(base({bills:b}),'2026-12-22');eq(x.reserved,600000);eq(x.share,250000);eq(x.due[0].due,'2026-12-25');
 const y=L.summary(base({bills:b,entries:[E('p','2026-12-22',600000,{billId:'r'})]}),'2026-12-22');
 eq(y.reserved,0);eq(y.share,250000);eq(y.todayLeft,250000);eq(y.left,2500000);assert(Math.abs(x.pace-y.pace)<1);
 const z=L.summary(base({bills:[{...b[0],skips:['2026-12-01']}]}),'2026-12-22');eq(z.reserved,0)});
test('credits',()=>{const s=L.summary(base({entries:[E('a','2026-12-20',500000,{t:'in',cat:'salary',toBudget:false}),E('b','2026-12-20',100000,{t:'in',cat:'refund',toBudget:true})]}),'2026-12-22');eq(s.left,3200000)});
test('over budget',()=>{const s=L.summary(base({entries:[E('a','2026-12-20',3200000)]}),'2026-12-22');eq(s.left,-100000);eq(s.share,0);eq(s.tomorrow,0)});
test('last day',()=>{const s=L.summary(base(),'2026-12-31');eq(s.daysLeft,1);eq(s.share,3100000);eq(s.expectedAfter(31),0)});
test('budget history',()=>{const m=d=>L.monthOf(d,1);let b=[{from:'2026-11-01',amount:1}];b=L.setBudget(b,m('2026-12-22'),2);
 eq(L.budgetFor(b,m('2026-11-05')),1);eq(L.budgetFor(b,m('2027-03-05')),2);eq(L.budgetFor(b,m('2026-01-05')),1)});
test('bill on the 31st',()=>{eq(L.billDate(31,L.monthOf('2027-02-10',1)),'2027-02-28');eq(L.billDate(31,L.monthOf('2027-02-10',20)),'2027-01-31');eq(L.billDate(5,L.monthOf('2026-12-22',20)),'2027-01-05')});
test('money',()=>{eq(L.money(12345600),'₹1,23,456');eq(L.money(1050),'₹10.50');eq(L.money(-5000),'−₹50');eq(L.rupees(12399),'₹123')});
test('keypad',()=>{const t=k=>k.split('').reduce(L.pressKey,'');eq(t('0.505'),'0.50');eq(t('05'),'5');eq(t('.5'),'0.5');eq(t('123456789'),'12345678');eq(L.typedToPaise('19.99'),1999);eq(L.typedLabel('1234.'),'₹1,234.');eq(L.pressKey('12','back'),'1')});
test('clean',()=>{const s=base({entries:[E('a','2026-12-01',100),E('<x>','2026-12-01',5),E('c','2026-13-01',5),E('d','2026-12-01',-5),E('e','2026-12-01',5,{cat:'nope'})]});
 const c=L.clean(JSON.parse(JSON.stringify(s)));eq(c.entries.map(e=>e.id),['a','e']);eq(c.entries[1].cat,'other');eq(L.clean(c),c);eq(L.clean({}),null);eq(L.clean(null),null)});
test('csv',()=>{const c=L.toCSV(base({entries:[E('a','2026-12-01',100,{note:'=1+1 "x"'})]}));assert(c.includes(`"'=1+1 ""x"""`))});
test('old ledger',()=>{const r=L.fromOldLedger({profile:{},transactions:[{id:'q',date:'2026-05-01',type:'Income',description:'Salary',amount:100},{id:'z',date:'2026-05-01',type:'Wants',description:'Outside Food',amount:80}]});eq(r.map(x=>[x.t,x.cat,x.amt]),[['in','salary',10000],['out','food',8000]])});
test('bars',()=>{eq(L.barScale([1,2,100]).cut,true);eq(L.barScale([50,60]).cut,false);eq(L.barScale([0,0]).max,1)});
test('month history',()=>{
 const s=base({budgets:[{from:'2026-10-01',amount:1000},{from:'2026-12-01',amount:3000}],entries:[E('a','2026-10-31',1200),E('b','2026-12-01',500),E('c','2026-12-02',100,{t:'in',toBudget:true})]});
 eq(L.monthHistory(s,'2026-12-22').map(m=>[m.start,m.total,m.spent,m.left,m.count,m.current]),[['2026-12-01',3100,500,2600,2,true],['2026-11-01',1000,0,1000,0,false],['2026-10-01',1000,1200,-200,1,false]]);
 eq(L.monthHistory({...s,entries:[]},'2026-12-22').length,1);
 eq(L.monthHistory({...s,startDay:20},'2026-12-22').map(m=>m.start),['2026-12-20','2026-11-20','2026-10-20']);
});
