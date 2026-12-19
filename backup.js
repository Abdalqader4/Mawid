const fs=require('node:fs')
const path=require('node:path')
const crypto=require('node:crypto')
const {DatabaseSync}=require('node:sqlite')
const {createInterface}=require('node:readline/promises')
const {Writable}=require('node:stream')

const magic=Buffer.from('MAWID004')
const limit=64*1024*1024
function derive(phrase,salt){
  if(typeof phrase!=='string'||phrase.trim().length<14||phrase.length>512){
    throw Error('Use a passphrase of 14 to 512 characters')
  }
  return crypto.scryptSync(phrase.normalize('NFC'),salt,32,{N:131072,r:8,p:1,maxmem:192*1024*1024})
}
function seal(plain,phrase){
  const salt=crypto.randomBytes(16)
  const nonce=crypto.randomBytes(12)
  const header=Buffer.concat([magic,salt,nonce])
  const key=derive(phrase,salt)
  try{
    const cipher=crypto.createCipheriv('aes-256-gcm',key,nonce,{authTagLength:16})
    cipher.setAAD(header)
    return Buffer.concat([header,cipher.update(plain),cipher.final(),cipher.getAuthTag()])
  }finally{key.fill(0)}
}
function unseal(file,phrase){
  if(!fs.lstatSync(file).isFile()||fs.statSync(file).size>limit+52)throw Error('Invalid file size')
  const bytes=fs.readFileSync(file)
  if(bytes.length<=52||!bytes.subarray(0,8).equals(magic))throw Error('Invalid backup format')
  const key=derive(phrase,bytes.subarray(8,24))
  try{
    const decipher=crypto.createDecipheriv('aes-256-gcm',key,bytes.subarray(24,36),{authTagLength:16})
    decipher.setAAD(bytes.subarray(0,36))
    decipher.setAuthTag(bytes.subarray(-16))
    return Buffer.concat([decipher.update(bytes.subarray(36,-16)),decipher.final()])
  }catch{throw Error('Wrong passphrase or damaged backup')}
  finally{key.fill(0)}
}
function inspect(db){
  db.exec('PRAGMA temp_store=MEMORY; PRAGMA trusted_schema=OFF')
  if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||
     db.prepare('PRAGMA foreign_key_check').get()||
     !db.prepare('SELECT 1 FROM meta WHERE seed=1').get())throw Error('Invalid database')
  for(const table of ['customers','services','appointments','meta']){
    if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table))throw Error('Missing table')
  }
}
function readSnapshot(file){
  if(!fs.lstatSync(file).isFile())throw Error('Expected a database file')
  const db=new DatabaseSync(file,{readOnly:true})
  try{
    db.exec('PRAGMA busy_timeout=1500; BEGIN')
    // Pin a shared read lock for the entire file read. Only the app's rollback
    // journal layout is supported. WAL would require capturing additional files.
    db.prepare('SELECT count(*) FROM sqlite_master').get()
    if(db.prepare('PRAGMA journal_mode').get().journal_mode!=='delete'){
      throw Error('Unsupported SQLite journal mode')
    }
    if(fs.statSync(file).size>limit)throw Error('Snapshot exceeds 64 MiB')
    inspect(db)
    return fs.readFileSync(file)
  }finally{db.close()}
}
function backup(source,destination,phrase){
  const plain=readSnapshot(source)
  try{
    const encrypted=seal(plain,phrase)
    fs.mkdirSync(destination,{recursive:true})
    if(!fs.lstatSync(destination).isDirectory())throw Error('Expected a directory')
    const stamp=new Date().toISOString().replace(/[:.]/g,'-')
    const dir=fs.mkdtempSync(path.join(destination,stamp+'-'))
    const file=path.join(dir,'mawid.enc')
    const partial=file+'.partial'
    fs.writeFileSync(partial,encrypted,{flag:'wx',flush:true})
    const check=unseal(partial,phrase)
    try{
      if(!check.equals(plain))throw Error('Backup verification failed')
    }finally{check.fill(0)}
    fs.renameSync(partial,file)
    return file
  }finally{plain.fill(0)}
}
async function secret(prompt){
  if(!process.stdin.isTTY)throw Error('Open an interactive terminal for passphrase entry')
  const output=new Writable({write(chunk,encoding,done){done()}})
  const rl=createInterface({input:process.stdin,output,terminal:true,historySize:0})
  process.stdout.write(prompt)
  const abort=new AbortController()
  rl.once('SIGINT',()=>abort.abort())
  try{return await rl.question('',{signal:abort.signal})}
  finally{rl.close();process.stdout.write('\n')}
}
async function main(){
  const source=path.join(__dirname,'data','mawid.db')
  if(!fs.existsSync(source))throw Error('Run the persistent app once before backing up')
  const phrase=await secret('New backup passphrase (14+ characters, hidden): ')
  if(phrase!==await secret('Repeat passphrase: '))throw Error('Passphrases do not match')
  const file=backup(source,path.join(__dirname,'backups'),phrase)
  console.log('Verified encrypted backup:',file)
}
if(require.main===module)main().catch(e=>{
  console.error('Backup failed.',e.code||e.message)
  process.exitCode=1
})
module.exports={backup,unseal,inspect,secret}