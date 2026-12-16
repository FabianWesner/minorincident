import { readFileSync } from 'node:fs';
import { sections } from '../../../src/levels/L10/views/roadPrint';
import { roadRibbon } from '../../../src/levels/L10/views/roadJoins';
const l = JSON.parse(readFileSync('public/assets/layouts/D-CURE.layout.json','utf8'));
const s = sections(l);
for (const w of [0,1.65]) {
const r = roadRibbon(s, 0, w, 36);
const T:number[][][]=[]; for(let i=0;i<r.tris.length;i+=3) T.push([0,1,2].map(k=>{const v=r.tris[i+k];return [r.pos[v*3],r.pos[v*3+2]]}));
const inT=(p:number[],t:number[][])=>{const [a,b,c]=t;const d=(q:number[],u:number[],v:number[])=>(q[0]-v[0])*(u[1]-v[1])-(u[0]-v[0])*(q[1]-v[1]);const d1=d(p,a,b),d2=d(p,b,c),d3=d(p,c,a);return (d1>-1e-6&&d2>-1e-6&&d3>-1e-6)||(d1<1e-6&&d2<1e-6&&d3<1e-6)};
const inS=(p:number[],t:number[][])=>{const [a,b,c]=t;const d=(q:number[],u:number[],v:number[])=>(q[0]-v[0])*(u[1]-v[1])-(u[0]-v[0])*(q[1]-v[1]);const d1=d(p,a,b),d2=d(p,b,c),d3=d(p,c,a);return (d1>1e-6&&d2>1e-6&&d3>1e-6)||(d1<-1e-6&&d2<-1e-6&&d3<-1e-6)};
let holes=0,overl=0,n=0; const ex:string[]=[];
for (const sp of s) { const dx=sp.b[0]-sp.a[0],dz=sp.b[1]-sp.a[1],L=Math.hypot(dx,dz),ux=dx/L,uz=dz/L; for(let t=0.3;t<L;t+=0.7) for(const lat of [-2.5,-1,0,1,2.5]) { const p=[sp.a[0]+ux*t-uz*lat, sp.a[1]+uz*t+ux*lat]; const c=T.filter(tt=>inT(p,tt)).length; const c2=T.filter(tt=>inS(p,tt)).length; n++; if(c===0){holes++;if(ex.length<14)ex.push('hole '+p.map(v=>v.toFixed(2)))} if(c2>1){overl++;if(ex.length<8)ex.push('overlap '+c+' '+p.map(v=>v.toFixed(2)))} } }
console.log('widen',w,'samples',n,'holes',holes,'overlap',overl,ex.join(' | '));
}
