const fs=require('node:fs')
const path=require('node:path')
const {DatabaseSync}=require('node:sqlite')
const {createInterface}=require('node:readline/promises')
const {openStore}=require('./store')
const {inspect,unseal,secret}=require('./backup')

function encrypted(root,name){
  return fs.existsSync(path.join(root,'backups',name,'mawid.enc'))
}
function available(root){
  const base=path.join(root,'backups')
  if(!fs.existsSync(base))return []
  if(!fs.lstatSync(base).isDirectory())throw Error('Expected a local backup directory')
  return fs.readdirSync(base,{withFileTypes:true}).filter(entry=>{
    if(!entry.isDirectory()||!/^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z-[a-zA-Z0-9]{6}$/.test(entry.name))return false
    const file=path.join(base,entry.name,encrypted(root,entry.name)?'mawid.enc':'mawid.db')
    return fs.existsSync(file)&&fs.lstatSync(file).isFile()
  }).map(entry=>entry.name).sort().reverse()
}
const files=['.gitignore','.gitattributes','README.md','mawid.cmd','backup.js','restore.js','store.js','server.js','permissions.js',
  'static/app.js','static/index.html','static/style.css','tests/browser.js','tests/flow.test.js']
function restore(root,name,phrase){
  if(!available(root).includes(name))throw Error('Select an existing local backup')
  const protectedFile=encrypted(root,name)
  const source=path.join(root,'backups',name,protectedFile?'mawid.enc':'mawid.db')
  // Verify authentication before making a new directory or writing any plaintext.
  const plain=protectedFile?unseal(source,phrase):fs.readFileSync(source)
  let created=false,database
  try{
    const target=fs.mkdtempSync(path.join(root,'recovered-'))
    fs.mkdirSync(path.join(target,'data'))
    database=path.join(target,'data','mawid.db')
    fs.writeFileSync(database,plain,{flag:'wx',flush:true})
    created=true
    const db=new DatabaseSync(database,{readOnly:true})
    try{inspect(db)}finally{db.close()}
    const copy=openStore(database)
    try{copy.snapshot()}finally{copy.close()}
    for(const file of files){
      const out=path.join(target,file)
      fs.mkdirSync(path.dirname(out),{recursive:true})
      fs.copyFileSync(path.join(__dirname,file),out,fs.constants.COPYFILE_EXCL)
    }
    return target
  }catch(error){
    if(created)fs.unlinkSync(database)
    throw error
  }finally{plain.fill(0)}
}
async function choose(){
  const names=available(__dirname)
  if(!names.length)throw Error('No local backups were found')
  console.log('Local snapshots (UTC), newest first:')
  names.forEach((name,i)=>console.log(i+1,name,encrypted(__dirname,name)?'encrypted':'legacy plaintext'))
  const rl=createInterface({input:process.stdin,output:process.stdout})
  let input
  try{input=(await rl.question('Snapshot number (Enter to cancel): ')).trim()}
  finally{rl.close()}
  if(!input)return
  const name=names[Number(input)-1]
  if(!/^[1-9]\d*$/.test(input)||!name)throw Error('Invalid selection')
  const phrase=encrypted(__dirname,name)?await secret('Backup passphrase (hidden): '):undefined
  const target=restore(__dirname,name,phrase)
  console.log('Restored to an independent copy with an unencrypted working database:',target)
  console.log('Stop the original server before running mawid.cmd from the new folder.')
}
if(require.main===module)choose().catch(error=>{
  console.error('Restore failed. The original data is unchanged.',error.code||error.message)
  process.exitCode=1
})
module.exports={restore,available}