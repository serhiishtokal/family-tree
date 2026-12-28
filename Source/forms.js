function modal(title,body,ok,action,cls=''){
 dismiss();const d=$('dialog');
 d.className=cls;
 d.innerHTML='<form id="form"><div class="modalHead"><h2>'+esc(title)+'</h2>'+btn('cancel','','x','','','Close dialog')+'</div><div class="modalBody">'+body+'<div id="error" role="alert" hidden></div></div>'+(ok?'<div class="modalFoot">'+btn('cancel','Cancel')+'<button type="submit" class="primary">'+esc(ok)+'</button></div>':'')+'</form>';
 $('form').onsubmit=async e=>{
   e.preventDefault();if(!action)return;
   try{await action(Object.fromEntries(new FormData(e.target)))}
   catch(err){showError(err.message)}
 };
 if(!d.open)d.showModal();
}
function closeModal(){const d=$('dialog');d.close();d.innerHTML=''}
function showError(s){
 if(!$('error')){notify(s);return}
 $('error').textContent=s;$('error').hidden=false;$('error').scrollIntoView({block:'nearest'});
}
const field=(key,title,val='',hint='',extra='')=>'<label>'+esc(title)+'<input autocomplete="off" name="'+key+'" id="f_'+key+'" value="'+esc(val)+'" placeholder="'+esc(hint)+'" '+extra+'></label>';
const memo=(key,title,value)=>'<label>'+esc(title)+'<textarea name="'+key+'" rows="3">'+esc(value)+'</textarea></label>';
const optionsFor=(opts,value)=>opts.map(([k,t])=>'<option value="'+esc(k)+'" '+(k===value?'selected':'')+'>'+esc(t)+'</option>').join('');
const choose=(key,title,opts,value)=>'<label>'+esc(title)+'<select id="f_'+key+'" name="'+key+'">'+optionsFor(opts,value)+'</select></label>';
const grid=s=>'<div class="grid">'+s+'</div>';
const freshKey=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
function addTree(name,ged){
 const entries=parse(ged),data=index(entries);
 const next={key:freshKey(),name,ged,home:data.people[0]?.id||'',attachments:[]};
 const before=currentState();db.trees.push(next);switchTree(next.key);
 if(before.trees.length)historyStack.push(before);
 dirty=true;closeModal();render();
 notify(data.missing?'Imported with '+data.missing+' unresolved family references.':'Opened '+name);
}
function nameTree(rename){
 modal(rename?'Rename tree':'Create a tree',field('title','Tree name',rename?tree.name:'','','required maxlength="100"')+notice(rename?'This name appears in the tree menu.':'Choose Export archive to save all trees, photos and attachments in one .familytree file.'),rename?'Rename':'Create tree',f=>{
   if(!f.title.trim())throw Error('Enter a tree name.');
   if(rename)transact(()=>{tree.name=f.title.trim()},'Tree renamed');
   else addTree(f.title.trim(),newGed());
 });
}
function newRecord(tag,prefix){
 let i=1;while(records.some(n=>n.id===prefix+i))i++;
 const r=node(tag,'',prefix+i);records.splice(records.length-1,0,r);return r;
}
function dateInput(s){
 const m=s.trim().match(/^(\d{4})-(\d\d)-(\d\d)$/),months='JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
 if(m&&months[Number(m[2])-1]&&+m[3]>0&&+m[3]<=31)return +m[3]+' '+months[Number(m[2])-1]+' '+m[1];
 return s.trim();
}
function fieldsPerson(p){
 const died=!!get(p,'DEAT'),bur=get(p,'BURI');
 return grid(field('given','Given names',given(p))+field('surname','Family name',surname(p)))+
 grid(field('married','Married name',nick(p))+choose('sex','Sex',[['U','Unspecified'],['F','Female'],['M','Male']],v(p,'SEX')||'U'))+
 grid(field('born','Birth date',dateOf(p,'BIRT'),'e.g. 3 MAY 1950')+field('birthPlace','Birthplace',v(get(p,'BIRT'),'PLAC')))+
 '<label class="inline"><input name="died" id="died" type="checkbox" '+(died?'checked':'')+'>Deceased</label><div id="deathFields" '+(!died?'hidden':'')+'>'+
 grid(field('death','Death date',dateOf(p,'DEAT'))+field('deathPlace','Place of death',v(get(p,'DEAT'),'PLAC')))+
 grid(field('buried','Burial date',v(bur,'DATE'))+field('burialPlace','Burial place',v(bur,'PLAC')))+'</div>'+
 '<details><summary>Contact and notes</summary>'+grid(field('address','Address',addressOf(p))+field('email','Email',v(contact(p,'EMAIL'),'EMAIL')))+memo('note','Notes',lines(get(p,'NOTE')))+'</details>';
}
function setEvent(p,t,date,place,keep=false){
 const e=get(p,t);
 if(!date&&!place&&!keep&&!e)return;
 if(e&&v(e,'DATE')===date&&v(e,'PLAC')===place)return;
 const x=e||put(p,t,'',true);
 put(x,'DATE',dateInput(date));put(x,'PLAC',place.trim());
 if(keep&&!date&&!place&&!x.val)x.val='Y';
 if(!keep&&!x.c.length&&!x.val)p.c.splice(p.c.indexOf(x),1);
}
function updatePerson(p,f){
 const first=f.given.trim(),last=f.surname.trim();
 if((!first&&!last)&&!get(p,'NAME'))throw Error('Enter a given name or family name.');
 if(first.includes('/')||last.includes('/'))throw Error('Slashes separate family names in GEDCOM. Enter names without slashes.');
 if(first!==given(p)||last!==surname(p)||!get(p,'NAME')){
   const n=put(p,'NAME',(first+' /'+last+'/').trim(),true);put(n,'GIVN',first);put(n,'SURN',last);
 }
 put(get(p,'NAME'),'_MARNM',f.married.trim());put(p,'SEX',f.sex);
 setEvent(p,'BIRT',f.born,f.birthPlace);
 if(f.died){setEvent(p,'DEAT',f.death,f.deathPlace,true);setEvent(p,'BURI',f.buried,f.burialPlace)}
 else if(get(p,'DEAT')){put(p,'DEAT','');put(p,'BURI','')}
 const newResidence=()=>{const r=node('RESI');p.c.push(r);return r};
 if(f.address!==addressOf(p)){
   const r=contact(p,'ADDR')||newResidence(),addr=get(r,'ADDR');
   if(!f.address)put(r,'ADDR','');
   else if(!addr)put(put(r,'ADDR','',true),'ADR1',f.address);
   else if(get(addr,'ADR1'))put(addr,'ADR1',f.address);
   else put(r,'ADDR',f.address);
 }
 if(f.email!==v(contact(p,'EMAIL'),'EMAIL')){
   const emailRecord=contact(p,'EMAIL')||newResidence();
   put(emailRecord,'EMAIL',f.email.trim());
   if(!f.email.trim()){
     const placeholder=all(p,'RESI').find(n=>v(get(n,'ADDR'),'ADR1')==='Email');
     if(placeholder)put(placeholder,'ADDR','');
   }
 }
 for(const r of all(p,'RESI')){
   if(!r.c.length&&!r.val)p.c.splice(p.c.indexOf(r),1);
 }
 if(lines(get(p,'NOTE'))!==f.note)put(p,'NOTE',f.note);
}
function parentCycle(parent,child){
 const seen=new Set(),pending=[child];
 while(pending.length){
   const id=pending.pop();if(id===parent)return true;
   if(seen.has(id))continue;seen.add(id);
   for(const fi of D.unions.get(id)||[])pending.push(...fam(fi).kids);
 }
 return false;
}
function addToFamily(group,p,child){
 const back=child?'FAMC':'FAMS',members=group.c.filter(a=>['CHIL','HUSB','WIFE'].includes(a.t));
 if(members.some(a=>a.val===ptr(p.id)))throw Error('This person is already a member of that family.');
 const kids=members.filter(a=>a.t==='CHIL'),parents=members.filter(a=>a.t!=='CHIL');
 if(child&&all(p,'FAMC').length)throw Error('This person already has parents recorded. Manage their family links first.');
 if(!child&&parents.length>=2)throw Error('Both parent slots are occupied.');
 if((child?parents:kids).some(a=>child?parentCycle(unref(a.val),p.id):parentCycle(p.id,unref(a.val))))throw Error('This would make a person their own ancestor.');
 const preferred=v(p,'SEX')==='F'?'WIFE':'HUSB';
 const tag=child?'CHIL':get(group,preferred)?(preferred==='WIFE'?'HUSB':'WIFE'):preferred;
 const a=node(tag,ptr(p.id));
 const idx=group.c.findIndex(x=>child?!['HUSB','WIFE','CHIL'].includes(x.t):!['HUSB','WIFE'].includes(x.t));
 if(idx<0)group.c.push(a);else group.c.splice(idx,0,a);
 p.c.push(node(back,ptr(group.id)));
}
function linkRelative(p,kind,fid){
 const self=rec(selected);
 if(self.id===p.id)throw Error('Choose a different person.');
 const known=relativesOf(self.id);
 if(Object.values(known).some(a=>a.includes(p.id)))throw Error('These people are already directly related. Check their family records.');
 if(kind==='partner'&&(parentCycle(self.id,p.id)||parentCycle(p.id,self.id)))throw Error('An ancestor and descendant cannot be linked as partners here.');
 const selfIsChild=kind==='parent'||kind==='sibling';
 const group=fid?rec(fid):newRecord('FAM','F');
 if(!fid)addToFamily(group,self,selfIsChild);
 addToFamily(group,p,kind==='child'||kind==='sibling');
}
function familyChoices(kind){
 const isBirth=kind==='parent'||kind==='sibling';
 const fs=(isBirth?D.origin:D.unions).get(selected).map(fam);
 const opts=fs.filter(f=>!['parent','partner'].includes(kind)||f.parents.length<2).map(f=>[f.id,f.id+' · '+(f.parents.map(i=>label(rec(i))).join(' & ')||'Parents not listed')]);
 if(!isBirth||fs.length===0)opts.push(['',fs.length?'New family':'Create family link']);
 return opts;
}
function personForm(kind){
 const edit=kind==='edit',relative=kind==='relative',p=edit?rec(selected):null;
 const choices=[['child','Child'],['parent','Parent'],['partner','Partner'],['sibling','Sibling']].filter(([key])=>!relative||familyChoices(key).length);
 const existing=D.people.filter(p=>p.id!==selected).sort(alpha);
 const rel=relative?'<div class="relatedTo">'+profileImage(rec(selected))+'<span>Relative of <b>'+esc(label(rec(selected)))+'</b></span></div>'+
 grid(choose('kind','Relationship',choices,'child')+choose('which','Person',[['new','New person'],...(existing.length?[['existing','Existing person']]:[])],'new'))+
 '<div id="families"></div><div id="existing" hidden>'+choose('person','Choose a person',existing.map(p=>[p.id,[label(p),lifespan(p),p.id].filter(Boolean).join(' · ')]),'')+'</div>':'';
 modal(edit?'Edit person':relative?'Add relative':'Add person',rel+'<div id="personalFields">'+fieldsPerson(p)+'</div>'+(!edit&&!relative&&D.people.length?notice('This creates a separate person. Use Add relative on a profile to connect people.'):''),edit?'Apply changes':relative?'Add relative':'Add person',f=>{
   const linked=relative&&f.which==='existing';
   if(!linked&&!f.given.trim()&&!f.surname.trim()&&(!p||given(p)||surname(p)))throw Error('Enter a given name or family name.');
   transact(()=>{
     const item=linked?rec(f.person):edit?p:newRecord('INDI','I');
     if(!linked)updatePerson(item,f);
     if(relative)linkRelative(item,f.kind,f.family);
     if(!tree.home)tree.home=item.id;
     if(!edit){
       focus=relative?selected:item.id;selected=item.id;view='tree';query='';mode='family';openPanel=true;pane='Facts';
     }
   },edit?'Changes applied':linked?'Relative linked':'Person added');
 });
 $('died').onchange=()=>$('deathFields').hidden=!$('died').checked;
 if(relative){
   const update=()=>{
     $('families').innerHTML=choose('family','Family',familyChoices($('f_kind').value),'__');
     const useOld=$('f_which').value==='existing';$('existing').hidden=!useOld;$('personalFields').hidden=useOld;
   };
   $('f_kind').onchange=update;$('f_which').onchange=update;update();
 }
}

function removeLink(group,id){
 const member=group.c.find(a=>['CHIL','HUSB','WIFE'].includes(a.t)&&a.val===ptr(id));
 if(!member)throw Error('This link is incomplete. Check the original family record.');
 const back=member.t==='CHIL'?'FAMC':'FAMS',p=rec(id);
 p.c=p.c.filter(a=>!(a.t===back&&a.val===ptr(group.id)));
 group.c=group.c.filter(a=>a!==member);
 const members=group.c.filter(a=>['CHIL','HUSB','WIFE'].includes(a.t));
 if(members.length<=1){
   for(const a of members){const left=rec(unref(a.val));if(left)left.c=left.c.filter(x=>!(['FAMC','FAMS'].includes(x.t)&&x.val===ptr(group.id)))}
   records.splice(records.indexOf(group),1);
 }
}
function familyForm(id){
 const group=fam(id),m=get(group.f,'MARR');
 const members=[...group.parents,...group.kids];
 const list=members.map(i=>'<div class="member">'+profileImage(rec(i))+'<span><b>'+esc(label(rec(i)))+'</b><small>'+(group.kids.includes(i)?'Child':'Parent / partner')+'</small></span><button type="button" class="dangerText unlink" data-member="'+esc(i)+'">Unlink</button></div>').join('');
 modal('Family '+id,list+'<hr>'+grid(field('date','Marriage date',v(m,'DATE'))+field('place','Marriage place',v(m,'PLAC')))+memo('note','Marriage notes',lines(get(m,'NOTE'))),'Apply changes',f=>transact(()=>{
   if(m||f.date||f.place||f.note){
     const x=m||put(group.f,'MARR','',true);
     put(x,'DATE',dateInput(f.date));put(x,'PLAC',f.place.trim());put(x,'NOTE',f.note);
   }
 },'Family updated'));
 for(const b of $('dialog').querySelectorAll('.unlink')){
  b.onclick=()=>{
    const i=b.dataset.member;
    modal('Unlink person',notice('Remove '+label(rec(i))+' from family '+id+'? Their individual profile will stay in the tree.'+(members.length===2?' The family record and its events will also be removed.':'')),'Unlink',()=>transact(()=>{removeLink(group.f,i);focus=selected},'Family link removed'));
  };
 }
}
function deletePerson(){
 const p=rec(selected);
 modal('Delete person',notice('Remove '+label(p)+', their attachments and family links from this copy? Family records with fewer than two members after removal will also be removed. The original file stays unchanged.'),'Delete person',()=>{
   transact(()=>{
     for(const id of unique([...D.origin.get(selected),...D.unions.get(selected)]))removeLink(rec(id),selected);
     tree.attachments=tree.attachments.filter(a=>a.person!==p.id);
     records.splice(records.indexOf(p),1);if(tree.home===p.id)tree.home='';
     selected=focus=tree.home||D.people.find(x=>x.id!==p.id)?.id||'';openPanel=!!selected;pane='Facts';
   },'Person removed');
 });
}
function photoModal(k){
 const p=rec(selected),o=media(p).find(o=>mediaKey(o)===k&&v(o,'TITL'));
 modal(v(o,'TITL')||label(p),'<img class="fullPhoto" src="'+imageURL(k)+'" alt="Family photograph">'+notice('Original image · '+Math.round(db.binaries[k].bytes.length/1024)+' KB'),'Save image',()=>{
   const ext=db.binaries[k].type.split('/')[1];
   download(photoBlob(db.binaries[k]),fileName(label(p))+'.'+ext);closeModal();
 },'lightbox');
}
function addPhoto(){
 modal('Add a portrait','<label>Choose an image<input id="upload" type="file" accept="image/jpeg,image/png,image/webp" required></label>'+notice('The .familytree file and standalone HTML will include the photo. GEDCOM stores its file name.'),'Add portrait',async()=>{
   const file=$('upload').files[0];
   if(!file||!['image/jpeg','image/webp','image/png'].includes(file.type))throw Error('Choose a JPEG, PNG or WebP image.');
   const k=freshKey(),data={bytes:new Uint8Array(await file.arrayBuffer()),type:file.type};
   await checkPhoto(data);
   if(!$('dialog').open||!$('upload')||$('upload').files[0]!==file)return;
   transact(()=>{
     const p=rec(selected),o=node('OBJE'),fileRef=k+'-'+fileName(file.name);
     db.binaries[k]=data;db.pics[fileRef]=k;
     put(o,'FILE',fileRef);put(o,'FORM',file.type.slice(6));put(o,'_PERSONALPHOTO','Y');put(o,'TITL',fileName(file.name));
     for(const old of all(p,'OBJE')){put(old,'_PRIM','');put(old,'_PERSONALPHOTO','')}
     p.c.push(o);
   },'Portrait added');
 });
}
