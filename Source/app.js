const icons={
 tree:'M12 9v5M5 16v-3h14v3M9 3h6v6H9zM2 16h6v5H2zM16 16h6v5h-6z',
 people:'M16 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M14 4a4 4 0 0 1 0 7.5M18 14a5 5 0 0 1 4 5v2M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
 book:'M12 6C9 4 6 4 2 4v15c4 0 7 0 10 2 3-2 6-2 10-2V4c-4 0-7 0-10 2v15',
 down:'m6 9 6 6 6-6',right:'m9 6 6 6-6 6',search:'M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0M16 16l6 6',
 plus:'M5 12h14M12 5v14',minus:'M5 12h14',x:'M6 6l12 12M6 18 18 6',
 save:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',upload:'M12 16V4m-5 5 5-5 5 5M4 15v5h16v-5',
 undo:'M9 4 3 10l6 6M3 10h10c5 0 7 3 7 8v1',expand:'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',
 home:'M3 11 12 3l9 8v10h-6v-7H9v7H3z',center:'M12 2v4m0 12v4M2 12h4m12 0h4M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0M12 12h.1',
 edit:'m4 16 12-12a2.8 2.8 0 0 1 4 4L8 20l-5 1zM14 6l4 4',
 dots:'M4 12h.2M12 12h.2M20 12h.2',check:'m4 12 5 5L20 6',
 image:'M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M17 8h.1',
 delete:'M4 6h16M9 6V3h6v3m-9 0 1 15h10l1-15M10 10v7m4-7v7',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 5 2.2Q12 12 12 14M12 17h.1',
 file:'M6 3h8l5 5v13H6zM14 3v6h5M9 13h7m-7 4h5',link:'M9 15l6-6M11 6l1-1a5 5 0 1 1 7 7l-2 2M7 10l-2 2a5 5 0 0 0 7 7l2-2',
 leaf:'M12 21V10m0 7C5 17 2 13 2 8q9 0 10 9m0 0q1-9 10-9c0 5-3 9-10 9M12 11Q6 7 12 2q6 5 0 9'
};
const ico=(k,n=18)=>'<svg aria-hidden="true" width="'+n+'" height="'+n+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(k==='dots'?3.5:1.75)+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[k]+'"/></svg>';
function btn(act,text='',icon='',cls='',id='',title=''){
 return '<button type="button" class="'+cls+'" data-act="'+act+'" data-id="'+esc(id)+'"'+(title?' title="'+esc(title)+'" aria-label="'+esc(title)+'"':'')+'>'+(icon?ico(icon):'')+(text?'<span>'+esc(text)+'</span>':'')+'</button>';
}
const count=(n,one,many)=>n+' '+(n===1?one:many);
const sectionHead=(s,r='')=>'<div class="sectionHead"><h3>'+esc(s)+'</h3>'+r+'</div>';
const notice=s=>'<p class="muted note">'+esc(s)+'</p>';
let toastTimer;
function notify(s){
 $('toast').textContent=s;$('toast').hidden=false;clearTimeout(toastTimer);
 toastTimer=setTimeout(()=>$('toast').hidden=true,3500);
}
function header(){
 $('brand').innerHTML='<span class="logo">'+ico('leaf',26)+'</span><span class="identity"><b>'+esc(tree.name)+'</b><small>'+count(D.people.length,'person','people')+' · '+count(D.families.length,'family','families')+'</small></span>'+ico('down',15);
 $('nav').innerHTML=[['tree','Tree','tree'],['people','People','people'],['sources','Sources','book']].map(([id,t,i])=>btn('view',t,i,view===id?'active':'',id,t)).join('');
 $('tools').innerHTML='<button data-act="undo" aria-label="Undo last change" title="Undo last change (Ctrl + Z)" '+(!historyStack.length?'disabled':'')+'>'+ico('undo')+'</button>'+btn('files','File','file','fileBtn','','File options')+btn('exportArchive','Export archive','save','primary'+(dirty?' dirty':''),'','Export archive');
 $('searchIcon').innerHTML=ico('search',17);$('search').value=query;
 document.title=(dirty?'• ':'')+tree.name+' · Family archive';
}
function dismiss(){ $('menu').hidden=true;$('results').hidden=true }
function pop(anchor,html){
 const m=$('menu');m.innerHTML=html;m.hidden=false;
 const r=anchor.getBoundingClientRect();
 m.style.left=Math.max(8,Math.min(innerWidth-m.offsetWidth-8,r.left))+'px';
 m.style.top=Math.max(8,Math.min(innerHeight-m.offsetHeight-8,r.bottom+7))+'px';
}
function treeMenu(anchor){
 pop(anchor,'<h3>My trees</h3>'+db.trees.map(t=>btn('switch',t.name,t===tree?'check':'tree',t===tree?'chosen':'',t.key)).join('')+'<hr>'+btn('newTree','Create a tree','plus')+btn('rename','Rename this tree','edit')+btn('import','Import GEDCOM','upload'));
}
function filesMenu(anchor){
 pop(anchor,'<h3>Trees, photos and files</h3>'+btn('openArchive','Open archive','upload')+btn('exportArchive','Export archive','save')+btn('save','Save standalone HTML','file')+'<hr><h3>Genealogy files</h3>'+btn('import','Import GEDCOM','upload')+btn('export','Export this tree (.ged)','save')+'<hr>'+btn('help','How to use this file','help'));
}
function rowPerson(p,description='',act='goto',right=''){
 return '<button class="personRow" data-act="'+act+'" data-id="'+esc(p.id)+'">'+profileImage(p)+'<span><b>'+esc(label(p))+'</b><small>'+esc(description||lifespan(p)||p.id)+'</small></span>'+right+'</button>';
}
function searchResults(){
 const q=$('search').value.trim(),popup=$('results');
 if(view==='people'){query=q;register();popup.hidden=true;return}
 popup.hidden=!q;if(!q)return;
 const results=D.people.filter(p=>match(p,q)).sort(alpha);
 popup.innerHTML='<h3>'+count(results.length,'match','matches')+'</h3>'+results.slice(0,40).map(p=>rowPerson(p,[lifespan(p),p.id].filter(Boolean).join(' · '))).join('')+(results.length>40?notice('Type more to narrow the results.'):'');
}
function selectedCard(p){
 const name=label(p),dates=lifespan(p),q=graph.pos.get(p.id);
 return '<button class="card'+(p.id===selected?' selected':'')+'" data-act="select" data-id="'+esc(p.id)+'" style="left:'+(q.x-CW/2)+'px;top:'+(q.y-CH/2)+'px" title="'+esc(name+' · '+p.id+' · Double-click to focus')+'">'+profileImage(p)+'<span class="cardText"><b>'+esc(name)+'</b><small>'+esc(dates||p.id)+'</small></span></button>';
}
let graph=null,z=1,tx=0,ty=0;
function transform(){
 $('paper').style.transform='translate('+tx+'px,'+ty+'px) scale('+z+')';
 const percent=$('percent');if(percent)percent.textContent=Math.round(100*z)+'%';
}
const dims=()=>({w:$('canvas').clientWidth,h:$('canvas').clientHeight});
function fit(){
 if(!graph)return;
 const {l,r,b,t}=graph.bounds,{w,h}=dims();
 z=Math.max(.012,Math.min(1.13,(w-54)/(r-l),(h-151)/(b-t)));
 tx=w/2-(l+r)*z/2;ty=h/2-(t+b)*z/2; transform();
}
function moveTo(id,scale){
 const q=graph?.pos.get(id);if(!q)return;
 const {w,h}=dims();z=scale||z;tx=w/2-q.x*z;ty=h/2-q.y*z;transform();
}
function zoom(factor,x,y){
 const {w,h}=dims();x??=w/2;y??=h/2;
 const next=Math.max(.012,Math.min(2.5,z*factor));
 tx=x-(x-tx)*next/z;ty=y-(y-ty)*next/z;z=next;transform();
}
function draw(reframe=true){
 const paper=$('paper');
 if(!focus){
   graph=null;paper.innerHTML='';$('mapTools').innerHTML='';
   $('viewTools').innerHTML='<div class="start">'+ico('leaf',44)+'<h2>Start your tree</h2>'+notice('Add the first person, then connect their relatives.')+btn('add','Add first person','plus','primary')+'</div>';return;
 }
 graph=layout(focus,mode==='all');
 const {l,r,t,b}=graph.bounds;
 paper.innerHTML='<svg class="paths" aria-hidden="true" width="'+(r-l)+'" height="'+(b-t)+'" style="left:'+l+'px;top:'+t+'px" viewBox="'+[l,t,r-l,b-t].join(' ')+'">'+graph.paths+'</svg>'+[...graph.pos.keys()].map(id=>selectedCard(rec(id))).join('');
 $('viewTools').innerHTML='<div class="switcher float">'+btn('mode','Family','',mode==='family'?'chosen':'','family')+btn('mode','Entire tree','',mode==='all'?'chosen':'','all')+'</div>'+btn('add','Add person','plus','float addPerson');
 $('mapTools').innerHTML='<div class="float compact">'+btn('home','','home','','','Return to the home person')+btn('fit','','expand','','','Fit everyone in view')+'</div><div class="counter">'+graph.pos.size+' of '+D.people.length+' people</div><div class="float compact">'+btn('zoomOut','','minus','','','Zoom out')+'<button id="percent" data-act="resetZoom" title="Reset zoom">100%</button>'+btn('zoomIn','','plus','','','Zoom in')+'</div>';
 if(reframe){fit();if(z<.55)moveTo(focus,innerWidth<660?.76:.84)}else transform();
}
function gotoPerson(id,target='tree'){
 if(!D.origin.has(id))return;
 selected=id;openPanel=true;pane='Facts';
 if(target==='tree'){focus=id;view='tree';query=''}
 render();
}
function pick(id){
 if(!D.origin.has(id))return;
 const oldWidth=dims().w;
 selected=id;openPanel=true;pane='Facts';panel();
 if(view==='tree'){
   tx+=(dims().w-oldWidth)/2;transform();
   document.querySelectorAll('.card').forEach(el=>el.classList.toggle('selected',el.dataset.id===id));
   if(z<.3)moveTo(id,.86);
 }else register();
}
function register(){
 const box=$('register'),scroll=box.scrollTop;
 if(view==='sources'){
   const src=rec(sourceId);
   box.innerHTML='<div class="pageHead"><div><h1>Sources</h1>'+notice(count(D.sources.length,'source','sources')+' · '+count([...D.citations.values()].flat().length,'citation','citations'))+'</div></div>'+
     (D.sources.length?'<div class="sources">'+D.sources.map(s=>'<button data-act="source" data-id="'+esc(s.id)+'" class="source '+(s===src?'chosen':'')+'">'+ico('book',22)+'<span><b>'+esc(v(s,'TITL')||s.id)+'</b><small>'+esc([v(s,'AUTH'),count(D.citations.get(s.id)?.length||0,'citation','citations')].filter(Boolean).join(' · '))+'</small></span>'+ico('right')+'</button>').join('')+'</div>':notice('No separate source records in this tree.'));
   if(src){
     box.innerHTML+='<div class="sheet"><h2>'+esc(v(src,'TITL')||src.id)+'</h2>'+notice([v(src,'AUTH'),v(src,'_TYPE'),v(src,'_MEDI')].filter(Boolean).join(' · '))+'<p class="prose">'+esc(clean(lines(get(src,'TEXT'))))+'</p>'+sectionHead('Citations')+(D.citations.get(src.id)||[]).map(({p,a})=>rowPerson(p,[v(a,'PAGE'),v(get(a,'DATA'),'DATE')].filter(Boolean).join(' · '),'goto',ico('right',16))).join('')+rawBlock(src)+'</div>';
   }
 }else{
   const arr=D.people.filter(p=>match(p,query)&&(filterMode==='All'||(filterMode==='Unlinked'?isSolo(p):filterMode==='With photos'?!!portrait(p):!!get(p,'DEAT'))));
   arr.sort(sortMode==='Birth year'?(a,b)=>(year(dateOf(a,'BIRT'))||9999)-(year(dateOf(b,'BIRT'))||9999)||alpha(a,b):sortMode==='Record ID'?(a,b)=>a.id.localeCompare(b.id,'en',{numeric:true}):alpha);
   const options=(items,active)=>items.map(o=>'<option '+(o===active?'selected':'')+'>'+o+'</option>').join('');
   box.innerHTML='<div class="pageHead"><div><h1>People</h1>'+notice(arr.length+' of '+D.people.length+' people')+'</div>'+btn('add','Add person','plus','primary')+'</div><div class="filters"><select id="filter" aria-label="Filter people">'+options(['All','Unlinked','With photos','Deceased'],filterMode)+'</select><select id="sort" aria-label="Sort people">'+options(['Name','Birth year','Record ID'],sortMode)+'</select></div><div class="sheet directory">'+
   arr.map(p=>'<button class="personRow '+(selected===p.id&&openPanel?'chosen':'')+'" data-act="select" data-id="'+esc(p.id)+'">'+profileImage(p)+'<span><b>'+esc(label(p))+'</b><small>'+esc([p.id,sexLabel(p),isSolo(p)?'Unlinked':''].filter(Boolean).join(' · '))+'</small></span><span class="rowFact">'+esc(lifespan(p))+'<small>'+esc(v(get(p,'BIRT'),'PLAC'))+'</small></span>'+ico('right',15)+'</button>').join('')+(arr.length?'':notice('No people match the current filters.'))+'</div>';
 }
 box.scrollTop=scroll;
}
const tagNames={BIRT:'Birth',DEAT:'Death',BURI:'Burial',BAPM:'Baptism',RESI:'Residence',MARR:'Marriage',DIV:'Divorce',OCCU:'Occupation',EDUC:'Education',CHR:'Christening',EMIG:'Emigration',IMMI:'Immigration',CENS:'Census',RELI:'Religion',EVEN:'Event',FACT:'Fact'};
function rawBlock(n){
 return '<details><summary>GEDCOM record · '+esc(n.id)+'</summary><pre>'+esc(serialize([n]).trim())+'</pre></details>';
}
function noteText(n){return all(n,'NOTE').map(o=>clean(lines(rec(unref(o.val))||o))).filter(Boolean).join('\n')}
function fact(a,extra=''){
 const addr=get(a,'ADDR');
 const parts=unique([extra,a.val==='Y'?'':a.val,v(a,'DATE'),v(a,'PLAC'),lines(addr),...(addr?.c.map(x=>lines(x))||[]),v(a,'EMAIL'),v(a,'PHON'),noteText(a)].filter(Boolean));
 return '<div class="fact"><b>'+esc(v(a,'TYPE')||tagNames[a.t]||a.t)+'</b>'+parts.map(s=>'<div>'+esc(s)+'</div>').join('')+'</div>';
}
function facts(p){
 const list=p.c.filter(a=>Object.hasOwn(tagNames,a.t)).filter(a=>!(a.t==='RESI'&&v(get(a,'ADDR'),'ADR1')==='Email'&&contact(p,'EMAIL')&&a.c.length===1)).map(a=>a.t==='RESI'&&v(a,'EMAIL')&&a.c.length===1?'<div class="fact"><b>Email</b><div>'+esc(v(a,'EMAIL'))+'</div></div>':fact(a));
 for(const i of D.unions.get(p.id)){
   const f=fam(i);
   for(const a of f.f.c.filter(a=>Object.hasOwn(tagNames,a.t)))list.push(fact(a,f.parents.filter(id=>id!==p.id).map(id=>label(rec(id))).join(', ')));
 }
 const notes=noteText(p);
 return (nick(p)?sectionHead('Married name')+esc(nick(p)):'')+'<div class="timeline">'+(list.join('')||notice('No events recorded yet.'))+'</div>'+(notes?sectionHead('Notes')+'<p class="prose">'+esc(notes)+'</p>':'')+rawBlock(p);
}
function familyPanel(p){
 let html='';
 for(const [name,ids] of Object.entries(relativesOf(p.id))){
   if(ids.length)html+=sectionHead(name)+ids.map(id=>rowPerson(rec(id),'','goto',ico('right',14))).join('');
 }
 if(!html)html+=notice('No family links recorded.');
 for(const id of unique([...D.origin.get(p.id),...D.unions.get(p.id)])){
   const f=fam(id);
   html+=sectionHead('Family '+id,btn('editFamily','Manage','edit','subtle',id))+'<p class="muted">'+esc(f.parents.map(i=>label(rec(i))).join(' & ')||'Parents not listed')+'</p>'+f.f.c.filter(a=>Object.hasOwn(tagNames,a.t)).map(a=>fact(a)).join('')+rawBlock(f.f);
 }
 return html;
}
function recordsPanel(p){
 const photos=unique(media(p).map(mediaKey).filter(Boolean));
 const cites=all(p,'SOUR');
 return attachmentPanel(p)+(photos.length?sectionHead('Photographs')+'<div class="photos">'+photos.map(k=>'<button data-act="photo" data-id="'+esc(k)+'"><img alt="Open photograph" src="'+imageURL(k)+'"></button>').join('')+'</div>':'')+
 (media(p).length>photos.length?notice(count(media(p).length,'photo reference','photo references')+' · '+photos.length+' embedded'):'')+
 sectionHead('Sources')+(cites.map(a=>{
    const s=rec(unref(a.val)),data=get(a,'DATA');
    return '<div class="cite">'+(s?btn('source',v(s,'TITL')||s.id,'book','subtle',s.id):esc(a.val))+'<div>'+esc(v(a,'PAGE'))+'</div>'+notice([v(a,'EVEN'),v(data,'DATE'),clean(lines(get(data,'TEXT')))].filter(Boolean).join(' · '))+'</div>';
 }).join('')||notice('No source citations.'))+rawBlock(p);
}
function panel(){
 const aside=$('inspector'),p=rec(selected);
 aside.hidden=!openPanel||!p||view==='sources';
 if(aside.hidden){aside.innerHTML='';return}
 aside.innerHTML='<div class="profileTop"><span class="identifier">'+esc(p.id)+'</span><div>'+btn('edit','Edit','edit','subtle')+btn('more','','dots','','','More person options')+btn('closePanel','','x','','','Close details')+'</div></div>'+
 '<div class="detailsScroll"><div class="profile">'+(portrait(p)?'<button class="portrait" data-act="photo" data-id="'+esc(mediaKey(portrait(p)))+'" title="Open photograph">'+profileImage(p,true)+'</button>':profileImage(p,true))+
 '<h2>'+esc(label(p))+'</h2><p class="lifespan">'+esc([sexLabel(p),lifespan(p)].filter(Boolean).join(' · '))+'</p>'+
 '<div class="personTools">'+btn('relative','Add relative','plus','primary')+btn('focus',view==='tree'?'Focus':'Show tree','center','outline')+'</div></div>'+
 '<div class="tabs">'+['Facts','Family','Records'].map(t=>btn('pane',t,'',pane===t?'current':'',t)).join('')+'</div><div class="tabBody">'+(pane==='Facts'?facts(p):pane==='Family'?familyPanel(p):recordsPanel(p))+'</div></div>';
}
function render(){
 $('welcome').hidden=true;$('app').hidden=false;
 dismiss();header();panel();
 $('register').hidden=view==='tree';
 for(const id of ['viewTools','mapTools','canvas'])$(id).hidden=view!=='tree';
 if(view==='tree')draw();else register();
}

let drag=null,moved=false,points=new Map(),pinch=0;
const canvas=$('canvas');
canvas.onwheel=e=>{
 e.preventDefault();const r=canvas.getBoundingClientRect();
 zoom(Math.exp(-Math.max(-200,Math.min(200,e.deltaY))*.002),e.clientX-r.left,e.clientY-r.top)
};
canvas.onpointerdown=e=>{
 if(e.button!==0)return;
 points.set(e.pointerId,[e.clientX,e.clientY]);moved=false;
 if(points.size===1){drag={x:e.clientX,y:e.clientY,tx,ty};pinch=0}
 else drag=null;
};
canvas.onpointermove=e=>{
 if(!points.has(e.pointerId))return;
 points.set(e.pointerId,[e.clientX,e.clientY]);
 if(points.size===2){
   const [a,b]=[...points.values()],dist=Math.hypot(a[0]-b[0],a[1]-b[1]);
   const r=canvas.getBoundingClientRect();
   if(pinch&&dist)zoom(dist/pinch,(a[0]+b[0])/2-r.left,(a[1]+b[1])/2-r.top);
   pinch=dist;moved=true;
 }else if(drag){
   const x=e.clientX-drag.x,y=e.clientY-drag.y;
   if(!moved&&Math.hypot(x,y)<5)return;
   moved=true;canvas.setPointerCapture(e.pointerId);tx=drag.tx+x;ty=drag.ty+y;transform();
 }
};
function endPointer(e){points.delete(e.pointerId);drag=null;pinch=0}
window.addEventListener('pointerup',endPointer);
window.addEventListener('pointercancel',endPointer);
canvas.addEventListener('dblclick',e=>{const el=e.target.closest('.card');if(el&&!moved)gotoPerson(el.dataset.id)});
document.addEventListener('load',e=>{
 const img=e.target;if(!img.dataset?.crop)return;
 const [x,y,r,b]=img.dataset.crop.split(' ').map(Number);
 const w=img.naturalWidth,h=img.naturalHeight;
 if(!(r>x&&b>y&&r<=w&&b<=h))return;
 const size=Math.min(Math.max(r-x,b-y)*1.12,w,h);
 const l=Math.max(0,Math.min(w-size,(x+r-size)/2)),t=Math.max(0,Math.min(h-size,(y+b-size)/2));
 Object.assign(img.style,{position:'absolute',width:w/size*100+'%',height:h/size*100+'%',left:-l/size*100+'%',top:-t/size*100+'%'});
},true);
$('search').oninput=searchResults;
$('search').onfocus=searchResults;
$('search').onkeydown=e=>{
 if(e.key==='Enter'){const el=$('results').querySelector('[data-id]');if(!$('results').hidden&&el)gotoPerson(el.dataset.id)}
 if(e.key==='Escape'){query='';$('search').value='';dismiss();if(view==='people')register();$('search').blur()}
};
document.addEventListener('keydown',e=>{
 if($('dialog').open||!tree){
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s')e.preventDefault();
   return;
 }
 if(e.key==='Escape')dismiss();
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();exportArchive();return}
 if(/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;
 if(e.key==='/'){e.preventDefault();$('search').focus()}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undo()}
 if(view==='tree'&&e.key.startsWith('Arrow')){
   e.preventDefault();tx+=e.key==='ArrowRight'?-75:e.key==='ArrowLeft'?75:0;ty+=e.key==='ArrowDown'?-75:e.key==='ArrowUp'?75:0;transform();
 }
 if(view==='tree'&&['+','=','-'].includes(e.key)&&!e.ctrlKey&&!e.metaKey)zoom(e.key==='-'?.8:1.25);
});
document.addEventListener('change',e=>{
 if(e.target.id==='filter'||e.target.id==='sort'){if(e.target.id==='filter')filterMode=e.target.value;else sortMode=e.target.value;register();$('register').scrollTop=0}
});
document.addEventListener('click',e=>{
 const b=e.target.closest('button[data-act]');
 if(!e.target.closest('#searchBox')||b)$('results').hidden=true;
 $('menu').hidden=true;
 if(!b||b.disabled)return;
 const {act,id}=b.dataset;
 switch(act){
 case 'trees':return treeMenu(b);
 case 'files':return filesMenu(b);
 case 'switch':switchTree(id);render();break;
 case 'newTree':return nameTree(false);
 case 'rename':return nameTree(true);
 case 'undo':return undo();
 case 'view':
   query='';view=id;filterMode='All';if(view==='tree'&&selected)focus=selected;
   render();$('register').scrollTop=0;break;
 case 'select':if(!moved||!b.classList.contains('card')||e.detail===0)pick(id);break;
 case 'mode':mode=id;focus=selected||focus;draw();break;
 case 'pane':pane=id;panel();break;
 case 'goto':return gotoPerson(id);
 case 'focus':mode='family';return gotoPerson(selected);
 case 'home':mode='family';return gotoPerson(tree.home||D.people[0]?.id);
 case 'fit':return fit();
 case 'zoomIn':return zoom(1.25);
 case 'zoomOut':return zoom(.8);
 case 'resetZoom':return zoom(1/z);
 case 'source':sourceId=id;view='sources';render();$('register').scrollTop=0;break;
 case 'closePanel':openPanel=false;panel();if(view==='tree')draw();else register();break;
 case 'add':return personForm('add');
 case 'edit':return personForm('edit');
 case 'relative':return personForm('relative');
 case 'editFamily':return familyForm(id);
 case 'more':return pop(b,btn('setHome','Make home person','home')+btn('addPhoto','Add a portrait','image')+btn('delete','Delete person','delete','dangerText'));
 case 'setHome':transact(()=>{tree.home=selected},'Home person changed');break;
 case 'delete':return deletePerson();
 case 'addPhoto':return addPhoto();
 case 'attach':return addAttachments();
 case 'getAttachment':return getAttachment(id);
 case 'removeAttachment':return removeAttachment(id);
 case 'photo':return photoModal(id);
 case 'openArchive':return $('archiveFile').click();
 case 'exportArchive':return exportArchive();
 case 'save':return exportArchive(true);
 case 'import':return importFile();
 case 'export':return exportGED();
 case 'help':return help();
 case 'cancel':return closeModal();
 }
});
window.addEventListener('resize',()=>{dismiss();if(view==='tree'&&!$('dialog').open)fit()});
window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue=''}});
