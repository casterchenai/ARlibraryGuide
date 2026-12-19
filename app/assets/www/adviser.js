'use strict';
// All imported evidence is local and untrusted. No URLs or executable scene code.
const Adviser=(()=>{
  function check(ok){if(!ok)throw Error('资料包格式不符，请重新导出。');}
  const shelf=/^(?:A(?:0[1-9]|[123]\d|40)|B(?:0[1-9]|1\d|2[0-7]))$/;
  const str=(s,n)=>typeof s==='string'&&s.length<=n;
  const pos=s=>[s.x,s.z].every(n=>Number.isFinite(n)&&Math.abs(n)<=100);
  const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s);
  function validate(d){
    check(d?.schema==='library.field.v1'&&date(d.date)&&Array.isArray(d.books)&&d.books.length>0&&d.books.length<=50000);
    const unique=new Set();
    for(const b of d.books){
      check(str(b.i,40)&&/^\d{4,40}$/.test(b.i)&&!unique.has(b.i)&&str(b.n,70)&&str(b.t,320)&&str(b.c,120));
      unique.add(b.i);
    }
    check(Array.isArray(d.shelves)&&d.shelves.length===67&&new Set(d.shelves.map(s=>s.id)).size===67);
    for(const s of d.shelves){
      check(str(s.id,3)&&shelf.test(s.id)&&pos(s)&&Number.isInteger(s.rot)&&s.rot>=0&&s.rot<360&&s.levels===(s.id[0]==='A'?6:5)
        &&str(s.content,500)&&Number.isFinite(s.freeM)&&s.freeM>=0&&s.freeM<20&&Array.isArray(s.spaces)&&s.spaces.length<=18);
      for(const m of s.spaces)check(Number.isInteger(m.level)&&m.level>0&&m.level<=s.levels&&['左','右','整'].includes(m.slot)
        &&[m.width,m.height].every(x=>Number.isFinite(x)&&x>0&&x<=1500)&&date(m.date));
    }
    check(Array.isArray(d.desks)&&d.desks.length===2&&d.desks.every((a,i)=>a.id==='T0'+(i+1)&&pos(a)));
    check(Array.isArray(d.observations)&&d.observations.length<=200&&d.observations.every(o=>
      str(o.place,3)&&(shelf.test(o.place)||['全馆','T01','T02','F01'].includes(o.place))&&str(o.text,240)));
    return d;
  }
  function fit(width,height,thickness,tall){
    const values=[width,height,thickness,tall];
    if(!values.every(x=>Number.isInteger(x)&&x>0&&x<10000))return '';
    const need=Math.ceil(thickness*110/100);
    return '整套厚'+thickness+'、最高'+tall+'，单格连续净宽'+width+'、净高'+height+' mm。预留10%需宽'+need+' mm；'+
      (width>=need&&height>tall?'宽高初筛通过，另查深度、载重、取放间隙和卷序。':'该格不足，另找连续位置，不拆套。');
  }
  function evidence(d,query,scope,localBooks){
    const rows=d?.books||localBooks;
    const result=[],places=new Set([scope,...(query.toUpperCase().match(/[ABTF]\d{2}/g)||[])]);
    const codes=[...query.matchAll(/(?:条码|馆藏码)\s*[:：]?\s*(\d{4,40})(?!\d)/g)].map(m=>m[1]);
    if(/^\d{4,40}$/.test(query.trim()))codes.push(query.trim());
    const titles=[...query.matchAll(/《([^》\n]{2,80})》/g)].map(m=>m[1]);
    const describe=b=>[b.t||'题名空缺','条码：'+b.i,b.c?'索引 '+b.c:'未填索引',b.n?'ISBN字段 '+b.n:''].filter(Boolean).join(' · ');
    for(const code of [...new Set(codes)].slice(0,4)){
      const b=rows.find(x=>x.i===code);
      result.push(b?describe(b):'条码 '+code+' 未收录，请现场核实。');
      if(b?.n&&b.t){
        const peers=rows.filter(x=>x.n===b.n&&x.i!==code);
        if(peers.length)result.push('同 ISBN 另有 '+peers.length+' 条，仅为复本或分卷线索：'+peers.slice(0,3).map(x=>x.t+' / '+x.i).join('；'));
      }
    }
    for(const t of [...new Set(titles)].slice(0,3)){
      const matches=rows.filter(b=>b.t.includes(t));
      result.push('题名含《'+t+'》共 '+matches.length+' 条，非现场册数'+(matches.length>4?'，仅列前4条':'')+'。');
      for(const b of matches.slice(0,4))result.push(describe(b));
    }
    if(d){
      const details=[];
      for(const p of [...places].slice(0,4)){
        const s=d.shelves.find(s=>s.id===p);
        if(s){
          const neighbors=d.shelves.filter(n=>n.id!==p&&s.rot===n.rot&&Math.hypot(n.x-s.x,n.z-s.z)<1.21&&
            Math.abs((n.x-s.x)*Math.sin(s.rot*Math.PI/180)+(n.z-s.z)*Math.cos(s.rot*Math.PI/180))<.06);
          details.push(p+' 整柜旧估余 '+s.freeM+'m（非连续空位），旧摘要：'+s.content.slice(0,65)+'。同向近邻：'+(neighbors.map(n=>n.id).join('、')||'无')+'。'+
            (s.spaces.length?s.spaces.map(m=>'L'+m.level+m.slot+' '+m.width+'×'+m.height+'mm '+m.date).join('；'):'暂无分格测量。'));
        }
        for(const o of d.observations.filter(o=>o.place===p))details.push(p+' 线索：'+o.text);
      }
      result.unshift(...details);
    }
    const header=d?'馆内资料包 '+d.date+' · 书目快照及空间线索，桌位为估计':'APP 内置书目 · 非实时 SQL';
    const body=[header,...result].join('\n');
    return body.length>1500?body.slice(0,1450).split('\n').slice(0,-1).join('\n')+'\n内容较多，部分未附，请分批询问。':body;
  }
  return {validate,fit,evidence};
})();
if(typeof module!=='undefined')module.exports=Adviser;
