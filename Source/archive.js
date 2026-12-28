// The same ZIP reader and writer run in the offline app and the build tests.
function familyZip(JSZip){
 const format='family-archive',version=1;
 const archiveSuffix=/\.(?:familytree|(?:family\.)?zip)$/i;
 const archiveName=name=>part(name.replace(archiveSuffix,''))+'.familytree';
 const types={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
 const nonempty=s=>typeof s==='string'&&s.trim().length>0;
 const validKey=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(s);
 const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
 function check(b,msg){if(!b)throw Error(msg)}
 function part(s){
   return String(s).replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').replace(/^\.+|[ .]+$/g,'').slice(0,120)||'file';
 }
 function attachmentPath(tree,a){
   return 'attachments/'+tree.key+'/'+part(a.person)+'/'+a.key+'-'+part(a.name);
 }
 function write(db){
   const zip=new JSZip();
   const photos=Object.create(null),trees=[];
   for(const [key,pic] of Object.entries(db.binaries)){
     const path='photos/'+key+'.'+types[pic.type];
     photos[key]=path;
     zip.file(path,pic.bytes,{compression:'STORE'});
   }
   for(const tree of db.trees){
     const {key,name,home,ged}=tree;
     const file='trees/'+key+'.ged';
     zip.file(file,ged,{compression:'DEFLATE'});
     const attachments=(tree.attachments||[]).map(a=>{
       const path=attachmentPath(tree,a);
       zip.file(path,a.bytes,{compression:'STORE'});
       return {key:a.key,person:a.person,name:a.name,file:path};
     });
     trees.push({key,name,home,file,attachments});
   }
   const index={format,version,active:db.active,trees,photos,photoLinks:db.pics};
   zip.file('manifest.json',JSON.stringify(index,null,2)+'\n',{compression:'DEFLATE'});
   return zip.generateAsync({type:'uint8array',platform:'DOS'});
 }
 async function read(input){
   let zip;
   try{zip=await JSZip.loadAsync(input,{checkCRC32:true})}
   catch{throw Error('Unable to read this archive. Choose an intact .familytree file or an older .family.zip backup.')}
   const claimed=new Set();
   function entry(path){
     const item=zip.file(path);
     check(item&&item.unsafeOriginalName===path&&!claimed.has(path),'Missing or invalid archive entry: '+path);
     claimed.add(path);
     return item;
   }
   async function textFile(path){
     const bytes=await entry(path).async('uint8array');
     return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
   }
   check(zip.file('manifest.json'),'Choose a .familytree archive exported by this app. To attach a regular ZIP, use Records on a person’s profile.');
   let m;
   try{m=JSON.parse(await textFile('manifest.json'))}
   catch{throw Error('The archive index is unreadable.')}
   check(m?.format===format&&m.version===version,'Unsupported family archive version.');
   check(Array.isArray(m.trees)&&m.trees.length>0&&object(m.photos)&&object(m.photoLinks),'The family archive index is incomplete.');
   const pics=Object.create(null),binaries=Object.create(null),trees=[];
   for(const [k,path] of Object.entries(m.photos)){
     const type=Object.keys(types).find(t=>path==='photos/'+k+'.'+types[t]);
     check(validKey(k)&&type,'Invalid photo entry.');
     const bytes=await entry(path).async('uint8array');
     check(bytes.length>0,'An archived photograph is empty.');
     binaries[k]={bytes,type};
   }
   for(const [ref,key] of Object.entries(m.photoLinks)){
     check(nonempty(ref)&&validKey(key)&&Object.hasOwn(binaries,key),'A photo reference is missing its original image.');
     pics[ref]=key;
   }
   for(const t of m.trees){
     check(object(t)&&validKey(t.key)&&nonempty(t.name)&&typeof t.home==='string'&&t.file==='trees/'+t.key+'.ged'&&Array.isArray(t.attachments),'Invalid tree entry.');
     const tree={key:t.key,name:t.name,home:t.home,ged:await textFile(t.file),attachments:[]};
     const ids=new Set();
     for(const a of t.attachments){
       check(object(a)&&validKey(a.key)&&!ids.has(a.key)&&nonempty(a.name)&&nonempty(a.person)&&a.file===attachmentPath(tree,a),'Invalid attachment entry.');
       ids.add(a.key);
       tree.attachments.push({key:a.key,person:a.person,name:a.name,bytes:await entry(a.file).async('uint8array')});
     }
     trees.push(tree);
   }
   check(trees.some(t=>t.key===m.active),'The active tree is missing from this archive.');
   return {active:m.active,trees,pics,binaries};
 }
 return {read,write,archiveName,archiveSuffix};
}
if(typeof module!=='undefined'&&module.exports)module.exports=familyZip;
