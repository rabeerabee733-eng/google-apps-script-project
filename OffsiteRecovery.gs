/* Only called through the authenticated, sheet-bound WhatsApp bridge.
 * Encrypted chunks remain private. Recovery key is a Script Property, not a Drive file.
 */
function offsiteRecovery_(d){
 var lock=LockService.getScriptLock();if(!lock.tryLock(1000))return waFail_('BACKUP_BUSY');
 try{
  var p=PropertiesService.getScriptProperties(),rootId=p.getProperty('KARAM_RECOVERY_FOLDER_ID'),root;
  if(d.action==='setup'){
   var key=p.getProperty('KARAM_RECOVERY_KEY');
   if(!key){if(!/^[a-f0-9]{64}$/.test(d.key||''))return waFail_('INVALID_BACKUP_KEY');key=d.key;p.setProperty('KARAM_RECOVERY_KEY',key);}
   if(!rootId){root=DriveApp.createFolder('Karam encrypted recovery');rootId=root.getId();p.setProperty('KARAM_RECOVERY_FOLDER_ID',rootId);}
   return {ok:true,key:key,folderId:rootId};
  }
  if(!rootId)return waFail_('BACKUP_NOT_CONFIGURED');root=DriveApp.getFolderById(rootId);
  if(!/^recovery-\d{4}-\d{2}-\d{2}-[a-f0-9-]{36}\.karam$/.test(d.name||''))return waFail_('INVALID_BACKUP_NAME');
  var folders=root.getFoldersByName(d.name),folder=folders.hasNext()?folders.next():null;
  if(d.action==='begin'){
   if(!Number.isSafeInteger(d.bytes)||d.bytes<37||d.bytes>1073741824||!Number.isSafeInteger(d.chunks)||d.chunks!==Math.ceil(d.bytes/524288)||!/^\w{64}$/.test(d.sha256||''))return waFail_('INVALID_BACKUP_METADATA');
   if(!folder)folder=root.createFolder(d.name);
   var metadata={name:d.name,bytes:d.bytes,chunks:d.chunks,sha256:d.sha256},files=folder.getFilesByName('manifest.json');
   if(files.hasNext()){if(files.next().getBlob().getDataAsString()!==JSON.stringify(metadata))return waFail_('BACKUP_CONFLICT');}
   else folder.createFile('manifest.json',JSON.stringify(metadata),'application/json');
   return {ok:true,folderId:folder.getId()};
  }
  if(!folder)return waFail_('BACKUP_NOT_FOUND');
  var manifests=folder.getFilesByName('manifest.json');if(!manifests.hasNext())return waFail_('BACKUP_INCOMPLETE');
  var meta=JSON.parse(manifests.next().getBlob().getDataAsString());
  if(d.action==='put'||d.action==='get'){
   if(!Number.isSafeInteger(d.index)||d.index<0||d.index>=meta.chunks)return waFail_('INVALID_BACKUP_CHUNK');
   var name=('0000'+d.index).slice(-4)+'.part',parts=folder.getFilesByName(name),file=parts.hasNext()?parts.next():null;
   if(d.action==='get'){if(!file)return waFail_('BACKUP_INCOMPLETE');return {ok:true,data:Utilities.base64Encode(file.getBlob().getBytes())};}
   if(typeof d.data!=='string'||d.data.length>699052||!/^[A-Za-z0-9+/]*={0,2}$/.test(d.data))return waFail_('INVALID_BACKUP_CHUNK');
   var bytes=Utilities.base64Decode(d.data),expected=Math.min(524288,meta.bytes-d.index*524288);
   if(bytes.length!==expected)return waFail_('INVALID_BACKUP_CHUNK');
   var hash=function(b){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,b).map(function(x){return ('0'+((x+256)%256).toString(16)).slice(-2);}).join('');};
   if(file){if(hash(file.getBlob().getBytes())!==hash(bytes))return waFail_('BACKUP_CONFLICT');}
   else folder.createFile(Utilities.newBlob(bytes,'application/octet-stream',name));
   return {ok:true};
  }
  if(d.action==='verified'){
   if(d.sha256!==meta.sha256)return waFail_('BACKUP_CHECKSUM');
   for(var i=0;i<meta.chunks;i++)if(!folder.getFilesByName(('0000'+i).slice(-4)+'.part').hasNext())return waFail_('BACKUP_INCOMPLETE');
   if(!folder.getFilesByName('verified.json').hasNext())folder.createFile('verified.json',JSON.stringify({verifiedAt:Date.now(),sha256:meta.sha256}),'application/json');
   var all=root.getFolders(),verified=[];
   while(all.hasNext()){var f=all.next();if(/^recovery-\d{4}-\d{2}-\d{2}-[a-f0-9-]{36}\.karam$/.test(f.getName())&&f.getFilesByName('verified.json').hasNext())verified.push(f);}
   verified.sort(function(a,b){return b.getName().localeCompare(a.getName());});
   verified.slice(30).forEach(function(f){if(f.getId()!==folder.getId())f.setTrashed(true);});
   return {ok:true,folderId:folder.getId()};
  }
  return waFail_('INVALID_BACKUP_ACTION');
 }finally{lock.releaseLock();}
}
