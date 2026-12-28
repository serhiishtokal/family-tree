const $=id=>document.getElementById(id);
let embedded=$('data').textContent.trim();
let db={active:'',trees:[],pics:Object.create(null),binaries:Object.create(null)};
$('data').textContent='__FAMILY_LIBRARY__';
const template='<!doctype html>\n'+document.documentElement.outerHTML;
$('data').textContent='';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clean=s=>String(s||'').replace(/<br\s*\/?>|<\/p>/ig,'\n').replace(/<\/?[a-zA-Z][^>]*>/g,'').replace(/&nbsp;/g,' ').replace(/&quot;/g,'"').replace(/&amp;/g,'&').trim();
const node=(t,val='',id='')=>({t,val,id,c:[]});
const all=(n,t)=>n?.c.filter(x=>x.t===t)||[];
const get=(n,t)=>n?.c.find(x=>x.t===t);
const v=(n,t)=>get(n,t)?.val||'';
const ptr=id=>'@'+id+'@';
const unref=s=>s?.match(/^@([^@]+)@$/)?.[1]||'';
const ref=(n,t)=>unref(v(n,t));
const lines=n=>!n?'':n.val+n.c.filter(x=>x.t==='CONT'||x.t==='CONC').map(x=>(x.t==='CONT'?'\n':'')+x.val).join('');
const put=(n,t,s='',keep=false)=>{
 let x=get(n,t);
 if(!s&&!keep){if(x)n.c.splice(n.c.indexOf(x),1);return}
 if(!x)n.c.push(x=node(t));
 if(lines(x)!==s){
   const parts=String(s).replace(/\r/g,'').split('\n');
   x.val=parts.shift();
   x.c=x.c.filter(c=>!['CONT','CONC'].includes(c.t));
   x.c.push(...parts.map(p=>node('CONT',p)));
 }
 return x;
};
function parse(ged){
 const roots=[],stack=[],seen=new Set();
 for(const line of ged.replace(/^\uFEFF/,'').split(/\r\n?|\n/)){
   if(!line.trim())continue;
   const m=line.match(/^(\d+) +(?:(@[^@]+@) +)?([A-Za-z0-9_]+)(?: (.*))?$/);
   if(!m||+m[1]>stack.length||+m[1]>99)throw Error('The GEDCOM structure is invalid. No changes were made.');
   const [,level,id,t,val='']=m;
   const n=node(t,val,unref(id));
   if(n.id){if(seen.has(n.id))throw Error('Duplicate record ID '+n.id);seen.add(n.id)}
   stack.length=+level;
   if(stack.length)stack.at(-1).c.push(n);else roots.push(n);
   stack.push(n);
 }
 if(roots[0]?.t!=='HEAD'||roots.at(-1)?.t!=='TRLR')throw Error('Choose a complete GEDCOM file with a header and trailer.');
 return roots;
}
function serialize(records){
 const rows=[];
 function write(n,k){
   rows.push(k+' '+(n.id?ptr(n.id)+' ':'')+n.t+(n.val?' '+n.val:''));
   n.c.forEach(x=>write(x,k+1));
 }
 records.forEach(n=>write(n,0));
 return '\uFEFF'+rows.join('\r\n');
}
function newGed(){
 return '\uFEFF0 HEAD\r\n1 SOUR FamilyArchive\r\n1 GEDC\r\n2 VERS 5.5.1\r\n2 FORM LINEAGE-LINKED\r\n1 CHAR UTF-8\r\n0 TRLR';
}
function index(records){
 const byId=new Map(records.filter(n=>n.id).map(n=>[n.id,n]));
 const people=records.filter(n=>n.t==='INDI'),families=records.filter(n=>n.t==='FAM'),sources=records.filter(n=>n.t==='SOUR');
 const origin=new Map(),unions=new Map(),family=new Map(),citations=new Map();
 let missing=0;
 for(const p of people){
   if(!p.id)throw Error('A person is missing a record ID.');
   origin.set(p.id,[]);unions.set(p.id,[]);
 }
 for(const f of families){
   if(!f.id)throw Error('A family is missing a record ID.');
   const parents=[],kids=[];
   for(const a of f.c){
     const isChild=a.t==='CHIL';
     if(!isChild&&!['HUSB','WIFE'].includes(a.t))continue;
     const id=unref(a.val),links=(isChild?origin:unions).get(id);
     if(!links){missing++;continue}
     if(!links.includes(f.id)){links.push(f.id);(isChild?kids:parents).push(id)}
   }
   family.set(f.id,{id:f.id,parents,kids,f});
 }
 for(const p of people){
   for(const a of p.c.filter(a=>['FAMC','FAMS'].includes(a.t))){
     const f=family.get(unref(a.val)),child=a.t==='FAMC';
     if(!f){missing++;continue}
     const links=(child?origin:unions).get(p.id);
     if(!links.includes(f.id)){links.push(f.id);(child?f.kids:f.parents).push(p.id)}
   }
   const scan=(n)=>{for(const a of n.c){if(a.t==='SOUR'&&unref(a.val)){const id=unref(a.val);if(!citations.has(id))citations.set(id,[]);citations.get(id).push({p,a})}scan(a)}};
   scan(p);
 }
 return {byId,people,families,sources,origin,unions,family,citations,missing};
}
let tree,records,D,focus,selected,mode='family',view='tree',pane='Facts',openPanel=true,dirty=false,historyStack=[],sortMode='Name',filterMode='All',query='',sourceId='';
const rec=id=>D.byId.get(id);
const fam=id=>D.family.get(id);
const given=p=>v(get(p,'NAME'),'GIVN')||v(p,'NAME').split('/')[0].trim();
const surname=p=>v(get(p,'NAME'),'SURN')||v(p,'NAME').split('/')[1]||'';
const label=p=>v(p,'NAME').replaceAll('/','').trim().replace(/\s+/g,' ')||[given(p),surname(p)].filter(Boolean).join(' ')||('Unnamed · '+(p?.id||''));
const nick=p=>v(get(p,'NAME'),'_MARNM');
const year=s=>s?.match(/\b\d{4}\b/g)?.at(-1)||'';
const shortDate=s=>{
 const y=year(s);if(!y)return s||'';
 const start=s.startsWith('FROM ')?year(s.split(' TO ')[0]):'';
 return (s.match(/^ABT /i)?'c. ':'')+(start&&start!==y?start+'–':'')+y;
};
const contact=(p,t)=>all(p,'RESI').find(r=>get(r,t));
const addressOf=p=>{
 const addr=get(contact(p,'ADDR'),'ADDR');
 const value=v(addr,'ADR1')||addr?.val||'';
 return value==='Email'&&contact(p,'EMAIL')?'':value;
};
const dateOf=(p,tag)=>v(get(p,tag),'DATE');
const lifespan=p=>{
 const b=shortDate(dateOf(p,'BIRT')),d=shortDate(dateOf(p,'DEAT'));
 if(get(p,'DEAT'))return b||d?(b||'?')+' – '+(d||'?'):'Deceased';
 return b?'b. '+b:'';
};
const sexLabel=p=>({F:'Female',M:'Male'}[v(p,'SEX')]||'Unspecified');
const initials=p=>[given(p).trim()[0],surname(p).trim()[0]].filter(Boolean).join('').toUpperCase()||'?';
const keyText=p=>[label(p),nick(p),p.id,dateOf(p,'BIRT'),dateOf(p,'DEAT'),...p.c.map(e=>v(e,'PLAC'))].join(' ').toLocaleLowerCase();
const alpha=(a,b)=>label(a).localeCompare(label(b),'uk',{numeric:true});
const match=(p,q)=>q.toLocaleLowerCase().trim().split(/\s+/).every(word=>keyText(p).includes(word));
const unique=a=>[...new Set(a)];
const isSolo=p=>!D.origin.get(p.id).length&&!D.unions.get(p.id).length;
const relativesOf=id=>{
 const parents=[],siblings=[],partners=[],children=[];
 for(const i of D.origin.get(id)||[]){const f=fam(i);parents.push(...f.parents);siblings.push(...f.kids.filter(k=>k!==id))}
 for(const i of D.unions.get(id)||[]){const f=fam(i);partners.push(...f.parents.filter(k=>k!==id));children.push(...f.kids)}
 return {Parents:unique(parents),Siblings:unique(siblings),Partners:unique(partners),Children:unique(children)};
};
const media=p=>all(p,'OBJE').map(o=>rec(unref(o.val))||o);
const fileOf=o=>v(o,'FILE');
const mediaKey=o=>Object.hasOwn(db.pics,fileOf(o))?db.pics[fileOf(o)]:null;
const portrait=p=>media(p).find(o=>mediaKey(o)&&(v(o,'_PERSONALPHOTO')==='Y'||v(o,'_PRIM')==='Y'))||media(p).find(mediaKey);
const imageURLs=new Map();
function photoBlob(photo){return new Blob([photo.bytes],{type:photo.type})}
function imageURL(key){
 if(!Object.hasOwn(db.binaries,key))return '';
 if(!imageURLs.has(key))imageURLs.set(key,URL.createObjectURL(photoBlob(db.binaries[key])));
 return imageURLs.get(key);
}
function profileImage(p,large=false){
 const photo=portrait(p),mediaId=mediaKey(photo);
 const region=mediaId&&media(p).find(o=>mediaKey(o)===mediaId&&v(o,'_POSITION'));
 const position=region?v(region,'_POSITION'):'';
 return '<span class="avatar sex'+esc(v(p,'SEX'))+(large?' large':'')+'">'+(mediaId?'<img draggable="false" alt="" data-crop="'+esc(position)+'" src="'+imageURL(mediaId)+'">':esc(initials(p)))+'</span>';
}
function switchTree(key){
 const choice=db.trees.find(t=>t.key===key)||db.trees[0];
 const next=parse(choice.ged),data=index(next);
 tree=choice;records=next;D=data;db.active=choice.key;
 focus=selected=D.origin.has(tree.home)?tree.home:(D.people[0]?.id||'');
 sourceId=D.sources[0]?.id||'';pane='Facts';openPanel=!!selected;view='tree';mode='family';query='';filterMode='All';
}
function currentState(){return {trees:db.trees.map(t=>({...t})),active:db.active,focus,selected,mode,pane,view,openPanel,sourceId}}
function transact(fn,message){
 const before=currentState();
 try{
   fn();
   const updated=index(records);
   tree.ged=serialize(records);D=updated;
   if(!D.origin.has(tree.home))tree.home=selected||D.people[0]?.id||'';
   historyStack.push(before);if(historyStack.length>40)historyStack.shift();
   dirty=true;closeModal();render();notify(message);
 }catch(e){restore(before);showError(e.message)}
}
function restore(s){
 db.trees=s.trees;switchTree(s.active);focus=s.focus;selected=s.selected;mode=s.mode;pane=s.pane;view=s.view;openPanel=s.openPanel;sourceId=s.sourceId;
}
function undo(){
 if(!historyStack.length)return;
 restore(historyStack.pop());dirty=true;render();notify('Last change undone');
}
