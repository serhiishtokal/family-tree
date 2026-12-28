function fileName(s){return String(s).replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').trim().slice(0,130)||'Family'}
function download(blob,name){
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),90000);
}
const codec=familyZip(JSZip);
let dataFileName='';
function archivePayload(){
 const pics=Object.create(null),binaries=Object.create(null);
 for(const entry of db.trees){
   const collect=n=>{
     if(n.t==='FILE'&&Object.hasOwn(db.pics,n.val)){
       const k=db.pics[n.val];pics[n.val]=k;binaries[k]=db.binaries[k];
     }
     n.c.forEach(collect);
   };
   parse(entry.ged).forEach(collect);
 }
 return {active:db.active,trees:db.trees,pics,binaries};
}
function bytesFromBase64(text){
 const raw=atob(text),bytes=new Uint8Array(raw.length);
 for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
 return bytes;
}
async function htmlCopy(bytes){
 const uri=await new Promise((ok,no)=>{
   const reader=new FileReader();
   reader.onload=()=>ok(reader.result);reader.onerror=()=>no(Error('Could not package this file. Try Export archive.'));
   reader.readAsDataURL(new Blob([bytes],{type:'application/zip'}));
 });
 const payload=uri.slice(uri.indexOf(',')+1);
 return template.replace('__FAMILY_LIBRARY__',()=>payload);
}
function busy(title,description){
 modal(title,notice(description));
 return $('form');
}
function stillOpen(form){return $('dialog').open&&$('form')===form}
async function exportArchive(standalone=false){
 if(!tree||$('dialog').open)return;
 const form=busy(standalone?'Preparing standalone HTML':'Preparing family archive','Packaging all trees, photos and attachments…');
 try{
   const bytes=await codec.write(archivePayload());
   const blob=standalone?new Blob([await htmlCopy(bytes)],{type:'text/html;charset=utf-8'}):new Blob([bytes],{type:'application/octet-stream'});
   if(!stillOpen(form))return;
   const name=standalone?fileName(tree.name)+' - Family Tree.html':codec.archiveName(dataFileName||tree.name);
   download(blob,name);closeModal();dirty=false;header();
   notify('Download requested. Check that '+name+' was saved.');
 }catch(err){if(stillOpen(form))showError(err.message||'Could not create this archive.')}
}
async function checkPhoto(photo){
 const url=URL.createObjectURL(photoBlob(photo));
 try{const img=new Image();img.src=url;await img.decode()}
 catch{throw Error('A photograph could not be decoded. Check the original image.')}
 finally{URL.revokeObjectURL(url)}
}
async function inspectArchive(library){
 let people=0,files=0,missing=0;
 for(const t of library.trees){
   const info=index(parse(t.ged));
   people+=info.people.length;missing+=info.missing;
   for(const a of t.attachments){
     if(!info.origin.has(a.person))throw Error('An attachment has no matching person in its tree.');
     files++;
   }
 }
 const images=Object.values(library.binaries);
 for(const photo of images)await checkPhoto(photo);
 return {people,files,photos:images.length,missing};
}
function installArchive(next,baseName){
 const previous=db;
 try{
   db=next;switchTree(next.active);
   if(innerWidth<740)openPanel=false;
 }catch(error){db=previous;throw error}
 for(const url of imageURLs.values())URL.revokeObjectURL(url);
 imageURLs.clear();historyStack=[];dirty=false;dataFileName=baseName;
 closeModal();render();
}
async function loadArchive(file){
 const form=busy('Opening family archive','Checking tree records, photos and attachments…');
 try{
   const input=file?await file.arrayBuffer():bytesFromBase64(embedded);
   const archive=await codec.read(input);
   const info=await inspectArchive(archive);
   if(!stillOpen(form))return;
   const open=()=>{
     installArchive(archive,file?.name||'');
     if(info.missing)notify('Opened with '+info.missing+' unresolved family references.');
   };
   if(!tree){open();return}
   const summary='<div class="archiveSummary">'+[[info.people,'People'],[info.photos,'Photos'],[info.files,'Files']].map(([n,s])=>'<div><b>'+n+'</b><small>'+s+'</small></div>').join('')+'</div>';
   modal('Open another archive?','<b class="archiveName">'+esc(file.name)+'</b>'+summary+
     notice('This will replace the open trees in this tab with '+count(archive.trees.length,'tree','trees')+' from the archive. Files on disk stay unchanged.')+
     (dirty?'<p class="archiveWarning">You have unsaved changes. Cancel and export an archive first to keep them.</p>':''),dirty?'Discard changes and open':'Open archive',open);
 }catch(e){if(stillOpen(form))showError(e.message||'Unable to open the archive.')}
 finally{embedded=''}
}
$('archiveFile').onchange=e=>{
 const file=e.target.files[0];e.target.value='';
 if(file)loadArchive(file);
};
document.addEventListener('dragover',e=>{
 if(!e.dataTransfer.types.includes('Files'))return;
 e.preventDefault();
 if(!tree&&!$('dialog').open)$('welcome').classList.add('dragging');
});
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('welcome').classList.remove('dragging')});
document.addEventListener('drop',e=>{
 if(!e.dataTransfer.types.includes('Files'))return;
 e.preventDefault();$('welcome').classList.remove('dragging');
 if($('dialog').open)return;
 const files=e.dataTransfer.files;
 if(files.length===1&&codec.archiveSuffix.test(files[0].name))loadArchive(files[0]);
 else notify('Drop one .familytree file here. Attach other files from a person’s Records tab.');
});
function exportGED(){
 download(new Blob([tree.ged],{type:'text/plain;charset=utf-8'}),fileName(tree.name)+'.ged');
 notify('GEDCOM includes photo references. Choose Export archive to keep the images too.');
}
function importFile(){
 modal('Import GEDCOM','<label>GEDCOM file<input type="file" id="gedFile" accept=".ged,.gedcom,text/plain" required></label>'+field('name','Tree name','','Name for this copy','required maxlength="100"')+
 notice('Imports a UTF-8 GEDCOM as a separate tree. Current trees stay intact. Photos already embedded here are reused when their file links match. No links are fetched.'),'Import tree',async f=>{
   const file=$('gedFile').files[0];if(!file||!f.name.trim())throw Error('Choose a file and enter a tree name.');
   const bytes=await file.arrayBuffer();let ged;
   try{ged=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)}
   catch{throw Error('This file needs to be saved as UTF-8 before importing.')}
   addTree(f.name.trim(),ged);
 });
 $('gedFile').onchange=()=>{const f=$('gedFile').files[0];if(f)$('f_name').value=f.name.replace(/\.(ged|gedcom)$/i,'').slice(0,100)};
}
function help(){
 modal('Using your family archive',
 '<div class="guide"><h3>Explore</h3><p>Drag the canvas to move. Scroll or pinch to zoom. Select a person for their details, then choose Focus or double-click to see their family. Use the home button to return. In Entire tree, the fit button shows every branch.</p>'+
 '<h3>Find and edit</h3><p>Press / to search names, places, years or IDs. In People, filter for unlinked profiles. Use Add relative for new or existing people. Open Family and choose Manage to change a marriage or remove a link. Use the arrow in the top bar to undo an edit.</p>'+
 '<h3>Save your changes</h3><p>Choose Export archive (Ctrl + S) to download all trees, photos and attachments in one .familytree file. Check that the download finished. Next time, choose Open archive and select your latest copy. Edits stay in this tab until you export a copy.</p>'+
 '<h3>Open an archive</h3><p>File → Open archive loads a .familytree file or an older .family.zip backup in place of the current archive. It leaves files on disk unchanged. File → Save standalone HTML puts the app and all your data together in a single file you can open directly.</p>'+
 '<h3>Attach files</h3><p>Choose a person and open Records → Attach files. Add documents, images or an entire ZIP. Download them individually using the arrow beside each file. The app keeps attached ZIPs intact.</p>'+
 '<h3>Exchange genealogy files</h3><p>File → Export this tree downloads the current tree in GEDCOM format with photo references. Import GEDCOM adds another tree from a UTF-8 file. Switch trees or create one using the name at the top left.</p>'+
 '<h3>Privacy</h3><p>This file works offline. Everyone who has a copy can read the stored records, contact details, photos and attachments. No password is required.</p></div>');
}

$('welcomeLogo').innerHTML=ico('leaf',32);
$('welcome').hidden=false;
if(embedded)loadArchive(null);
