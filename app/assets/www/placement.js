'use strict';
// Geometry and measurements gate every model selection. No answer can write an inventory record.
const Placement=(()=>{
  const day=()=>{const d=new Date();return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10);};
  const key=m=>m.id+'-L'+m.level+m.slot;
  function valid(m,s){
    if(!s||!m||m.id!==s.id||!Number.isInteger(m.level)||m.level<1||m.level>s.levels)return false;
    const bays=s.levelBays[m.level-1];
    return (bays===2?['左','右']:['整']).includes(m.slot)&&
      Number.isInteger(m.width)&&m.width>0&&m.width<=Math.floor((s.width-48-(bays-1)*22)/bays)&&
      Number.isInteger(m.height)&&m.height>0&&m.height<=Math.floor((s.height-120)/s.levels)&&m.date===day();
  }
  function options(shelves,pack,local,thick,tall,rows){
    if(![thick,tall].every(x=>Number.isInteger(x)&&x>0))return [];
    const matches=new Map(),blocked=new Set(rows.filter(r=>r.status==='pending'&&r.kind!=='未上架图书').map(r=>r.location));
    for(const s of shelves){
      const source=pack?.shelves.find(p=>p.id===s.id);
      if(!source||source.rot!==s.rot||Math.hypot(source.x-s.x,source.z-s.z)>.01)continue;
      for(const m of source.spaces){
        const span={...m,id:s.id};
        if(valid(span,s))matches.set(key(span),span);
      }
    }
    for(const m of local){
      if(m&&!m.closed&&valid(m,shelves.find(s=>s.id===m.id)))matches.set(key(m),m);
      else if(m&&m.closed)matches.delete(key(m));
    }
    return [...matches.values()].filter(m=>m.width>=Math.ceil(thick*110/100)&&m.height>tall&&!blocked.has(m.id+'-L'+m.level))
      .sort((a,b)=>a.width-b.width||key(a).localeCompare(key(b))).slice(0,10);
  }
  function prompt(list,thick,tall){
    const intro='请根据本轮书目或画面、系列、核验架位与最少搬动原则选一个目标。不可拆套。身份不清或无依据则追问，末行写【待核】。';
    return intro+(list.length?
      '整套厚'+thick+'，最高'+tall+' mm。仅从今日实测初筛候选（连续宽×净高 mm，最多10格）中选：'+list.map(m=>key(m)+' '+m.width+'×'+m.height).join('；')+'。说明理由，核实卷次、深度和承重后才可放书。末行严格写【建议:'+key(list[0])+'】（替换为所选格）。':
      '没有通过实测初筛的候选，禁止指定可放位置。仅建议优先去哪里量空位，说明理由。末行写【核查:柜号-L层号】，把柜号和层号换成真实编号，层号从上往下数。');
  }
  function parse(answer,list,shelves){
    const lines=String(answer).trim().split(/\r?\n/);
    if(lines.filter(l=>/【(?:建议|核查|待核)/.test(l)).length!==1)return null;
    const a=/^【(建议|核查)[:：]([AB]\d{2})-L([1-6])([左右整]?)】$/.exec(lines[lines.length-1].trim());
    if(!a||!shelves.some(s=>s.id===a[2]&&s.levels>=+a[3]))return null;
    if(a[1]==='核查')return !a[4]?{id:a[2],level:+a[3],survey:true}:null;
    return list.find(m=>key(m)===a[2]+'-L'+a[3]+a[4])||null;
  }
  return {day,key,valid,options,prompt,parse};
})();
if(typeof module!=='undefined')module.exports=Placement;
