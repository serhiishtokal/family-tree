const CW=218,CH=100,PAIR=42,GAP=22,ROW=196;
function layout(root,whole=false){
 // Treat partners as one horizontal group. Children remain attached to
 // their own family, including when a parent has more than one partner.
 const show=new Set([root]),shownFamilies=new Set();
 const include=(f,siblings=true)=>{
   if(!f)return;shownFamilies.add(f.id);f.parents.forEach(i=>show.add(i));if(siblings)f.kids.forEach(i=>show.add(i));
 };
 if(whole){D.people.forEach(p=>show.add(p.id));D.family.forEach(f=>include(f))}
 else{
   const peers=[root];
   for(const i of D.unions.get(root)){include(fam(i));peers.push(...fam(i).parents.filter(k=>k!==root))}
   for(const i of peers)for(const j of D.origin.get(i))include(fam(j));
   if(D.unions.get(root).length===0){
     for(const i of D.origin.get(root))for(const parent of fam(i).parents)for(const j of D.origin.get(parent))include(fam(j),false);
   }
 }
 const fs=Array.from(shownFamilies,fam);
 const adj=new Map([...show].map(id=>[id,[]])),mates=new Map([...show].map(id=>[id,[]]));
 function connect(a,b,d){
   if(a===b||!show.has(a)||!show.has(b))return;
   adj.get(a).push([b,d]);adj.get(b).push([a,-d]);
   if(!d){mates.get(a).push(b);mates.get(b).push(a)}
 }
 for(const f of fs){
   const ps=f.parents,cs=f.kids.filter(id=>show.has(id));
   for(const a of ps.slice(1))connect(ps[0],a,0);
   if(!ps.length)for(const b of cs.slice(1)){
     adj.get(cs[0]).push([b,0]);adj.get(b).push([cs[0],0]);
   }
   for(const a of ps)for(const b of cs)connect(a,b,1);
 }
 const gen=new Map(),components=[];
 for(const a of [root,...show]){
   if(gen.has(a))continue;
   const q=[a];gen.set(a,0);
   for(const b of q)for(const [c,d] of adj.get(b))if(!gen.has(c)){gen.set(c,gen.get(b)+d);q.push(c)}
   components.push(q);
 }
 const pos=new Map(),group=new Map(),rows=new Map();
 let edge=-Infinity;
 for(const component of components){
   rows.clear();
   const groups=[];
   for(const a of component){
     if(group.has(a))continue;
     const list=[a];
     for(const b of list)for(const c of mates.get(b))if(!list.includes(c)&&gen.get(c)===gen.get(a))list.push(c);
     let start=list.find(i=>mates.get(i).length<=1)||list[0],order=[];
     while(start){order.push(start);start=mates.get(start).find(i=>list.includes(i)&&!order.includes(i))}
     for(const b of list)if(!order.includes(b))order.push(b);
     if(order.length===2){
       const f=fs.find(x=>x.parents.includes(order[0])&&x.parents.includes(order[1]));
       if(f&&f.parents[0]===order[1])order.reverse();
     }
     const g={ids:order,w:order.length*(CW+PAIR)-PAIR,y:gen.get(a),x:0,links:[]};groups.push(g);
     if(!rows.has(g.y))rows.set(g.y,[]);
     rows.get(g.y).push(g);
     order.forEach((id,i)=>{group.set(id,g);pos.set(id,{x:0,y:g.y*ROW,dx:(i-(order.length-1)/2)*(CW+PAIR)})});
   }
   for(const f of fs){
     if(!f.parents.length||!component.includes(f.parents[0]))continue;
     const p=group.get(f.parents[0]),dx=f.parents.reduce((s,i)=>s+pos.get(i).dx,0)/f.parents.length;
     for(const id of f.kids){
       if(!show.has(id))continue;
       const k=group.get(id);if(!k||k===p)continue;
       const kx=pos.get(id).dx;
       p.links.push({g:k,d:kx-dx});k.links.push({g:p,d:dx-kx});
     }
   }
   const levels=[...rows.keys()].sort((a,b)=>a-b);
   for(const line of rows.values()){
     let cur=-line.reduce((s,g)=>s+g.w+GAP,0)/2+GAP/2;
     for(const g of line){g.x=cur+g.w/2;cur+=g.w+GAP}
   }
   // Monotone spacing keeps wide sibling groups and remarriages from overlapping.
   function settle(line,dir,round){
     for(const g of line){
       const edges=g.links.filter(e=>(e.g.y-g.y)*dir<0);
       const sides=edges.length?edges:g.links;
       g.target=sides.length?sides.reduce((s,e)=>s+e.g.x+e.d,0)/sides.length:g.x;
       if(round>=8)g.target=(g.target+g.x)/2;
     }
     if(round<8)line.sort((a,b)=>a.target-b.target||a.x-b.x);
     let offset=0;const blocks=[];
     for(const g of line){
       g.offset=offset+g.w/2;offset+=g.w+GAP;
       blocks.push({a:[g],sum:g.target-g.offset});
       while(blocks.length>1){
         const x=blocks.at(-2),y=blocks.at(-1);
         if(x.sum/x.a.length<=y.sum/y.a.length)break;
         x.a.push(...y.a);x.sum+=y.sum;blocks.pop();
       }
     }
     for(const b of blocks)for(const g of b.a)g.x=g.offset+b.sum/b.a.length;
   }
   for(let round=0;round<22;round++){
     const dir=round%2===0?1:-1;
     for(const y of dir===1?levels:[...levels].reverse())settle(rows.get(y),dir,round);
   }
   const left=Math.min(...groups.map(g=>g.x-g.w/2)),shift=isFinite(edge)?edge+CW-left:0;
   for(const g of groups)for(const id of g.ids)pos.get(id).x=g.x+pos.get(id).dx+shift;
   edge=Math.max(...groups.map(g=>g.x+g.w/2))+shift;
 }
 let paths='';
 const path=(d,cl='')=>{paths+='<path class="'+cl+'" d="'+d+'"/>'};
 const dot=(x,y,r,cl='')=>{paths+='<circle class="'+cl+'" cx="'+x+'" cy="'+y+'" r="'+r+'"/>'};
 const lanes=new Map();
 for(const f of fs){
   const ps=f.parents.map(i=>pos.get(i)).filter(Boolean).sort((a,b)=>a.x-b.x);
   const kids=f.kids.map(i=>pos.get(i)).filter(Boolean).sort((a,b)=>a.x-b.x);
   if(!ps.length){
     if(kids.length>1){
       const middle=kids[0].y-CH/2-24;
       path('M'+kids[0].x+' '+middle+' H'+kids.at(-1).x);
       for(const k of kids)path('M'+k.x+' '+middle+' V'+(k.y-CH/2));
     }
     continue;
   }
   const y=ps[0].y,x=(ps[0].x+ps.at(-1).x)/2;
   let base=y+CH/2;
   if(ps.length>1){
     base=y;
     if(ps.at(-1).x-ps[0].x>CW+PAIR+1){
       base=y+CH/2+12;
       path('M'+ps[0].x+' '+(y+CH/2)+' V'+base+' H'+ps.at(-1).x+' V'+(y+CH/2),'pair');
     }else path('M'+(ps[0].x+CW/2)+' '+y+' H'+(ps.at(-1).x-CW/2),'pair');
   }
   if(kids.length){
     let lane=0;
     const start=Math.min(x,kids[0].x),end=Math.max(x,kids.at(-1).x);
     if(!lanes.has(y))lanes.set(y,[]);
     const ranges=lanes.get(y);
     while(ranges.some(r=>r.lane===lane&&r.start<=end+4&&r.end>=start-4))lane++;
     ranges.push({start,end,lane});
     const middle=y+ROW/2+(lane%7-((whole)?2:0))*9;
     path('M'+x+' '+base+' V'+middle+' M'+start+' '+middle+' H'+end);
     for(const k of kids)path('M'+k.x+' '+middle+' V'+(k.y-CH/2));
     if(kids.length>1)dot(x,middle,2.7,'joint');
   }
   if(ps.length>1)dot(x,base,5,'knot');
 }
 const xs=[...pos.values()].map(q=>q.x),ys=[...pos.values()].map(q=>q.y);
 const extra=fs.some(f=>!f.parents.length&&f.kids.length>1)?24:0;
 const bounds={l:Math.min(...xs)-CW/2-8,r:Math.max(...xs)+CW/2+8,t:Math.min(...ys)-CH/2-8-extra,b:Math.max(...ys)+CH/2+8};
 return {pos,paths,bounds};
}
