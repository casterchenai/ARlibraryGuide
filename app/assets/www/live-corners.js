'use strict';
// Track only small inter-frame displacements in normalized image space.
const LiveCorners=(()=>{
  function follow(a,b,w,h,p){
    const x=Math.round(p.x*w),y=Math.round(p.y*h),r=6;
    if(x<r||x>=w-r||y<r||y>=h-r)return null;
    let best=Infinity,bx=0,by=0,lo=255,hi=0;
    const offsets=[];
    for(let j=-r;j<=r;j+=2)for(let i=-r;i<=r;i+=2){
      const k=(y+j)*w+x+i;
      offsets.push(k);lo=Math.min(lo,a[k]);hi=Math.max(hi,a[k]);
    }
    if(hi-lo<18)return null;
    for(let dy=-10;dy<=10;dy++)for(let dx=-10;dx<=10;dx++){
      if(x+dx<r||x+dx>=w-r||y+dy<r||y+dy>=h-r)continue;
      const d=dy*w+dx;
      let error=(dx*dx+dy*dy)*1.4;
      for(const k of offsets){error+=Math.abs(a[k]-b[k+d]);if(error>=best)break;}
      if(error<best){best=error;bx=dx;by=dy;}
    }
    if(best>offsets.length*22||Math.max(Math.abs(bx),Math.abs(by))===10)return null;
    return {x:p.x+bx/w,y:p.y+by/h};
  }
  function rotate(p){return {x:1-p.y,y:p.x};}
  return {follow,rotate};
})();
if(typeof module!=='undefined')module.exports=LiveCorners;
