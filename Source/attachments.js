function sizeLabel(bytes){
 if(bytes<1024)return bytes+' B';
 if(bytes<1048576)return (bytes/1024).toFixed(1)+' KB';
 return (bytes/1048576).toFixed(1)+' MB';
}
function attachmentPanel(p){
 const files=tree.attachments.filter(a=>a.person===p.id);
 return sectionHead('Files',btn('attach','Attach files','plus','subtle'))+
 (files.length?files.map(a=>'<div class="attached"><span><b>'+esc(a.name)+'</b><small>'+sizeLabel(a.bytes.length)+'</small></span>'+
 btn('getAttachment','','save','',a.key,'Download '+a.name)+btn('removeAttachment','','x','dangerText',a.key,'Remove '+a.name)+'</div>').join(''):notice('Attach documents, photo albums or ZIP files to this person.'));
}
function addAttachments(){
 const person=selected;
 modal('Attach files','<div class="relatedTo">'+profileImage(rec(person))+'<b>'+esc(label(rec(person)))+'</b></div>'+
 '<label>Select one or more files<input id="attachmentInput" type="file" multiple required></label>'+
 notice('Each file is kept intact. ZIP files stay closed. Save a new .familytree file or standalone HTML copy to keep these attachments.'),'Attach files',async()=>{
   const control=$('attachmentInput');
   const files=Array.from(control.files);
   if(!files.length)throw Error('Choose at least one file.');
   const incoming=[];
   for(const file of files)incoming.push({key:freshKey(),person,name:file.name,bytes:new Uint8Array(await file.arrayBuffer())});
   if(!$('dialog').open||control!==$('attachmentInput'))return;
   transact(()=>{tree.attachments=[...tree.attachments,...incoming];pane='Records'},count(files.length,'file','files')+' attached');
 });
}
function personFile(key){return tree.attachments.find(a=>a.key===key&&a.person===selected)}
function getAttachment(key){
 const item=personFile(key);
 if(item)download(new Blob([item.bytes],{type:'application/octet-stream'}),item.name.replace(/[\\/\x00-\x1f]/g,'-'));
}
function removeAttachment(key){
 const item=personFile(key);if(!item)return;
 modal('Remove attachment',notice('Remove “'+item.name+'” from this person? Previously saved copies stay unchanged.'),'Remove',()=>{
   transact(()=>{tree.attachments=tree.attachments.filter(a=>a.key!==key)},'Attachment removed');
 });
}
