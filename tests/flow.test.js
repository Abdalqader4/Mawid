const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const {openStore,dateKey}=require('../store')
const {createServer}=require('../server')
const sample={customer:1,service:1,day:'2039-05-02',time:'09:00',status:'confirmed'}

function fixture(t){
  const db=openStore(':memory:')
  t.after(()=>db.close())
  return db
}
test('calendar and clock validation, missing references, invalid status',t=>{
  const db=fixture(t)
  for(const fields of [{day:'2039-02-29'},{day:'invalid'},{day:'2039-13-01'},{time:'09:60'},{time:'24:00'},
    {time:'9:00'},{time:'23:16'},{customer:999},{service:999},{status:'other'}]){
    assert.throws(()=>db.write('appointments',null,{...sample,...fields}),{status:400})
  }
  db.write('appointments',null,{...sample,time:'23:15'})
})
test('single schedule, adjacent slots, cancellation and conflicting restoration',t=>{
  const db=fixture(t)
  const add=x=>db.write('appointments',null,{...sample,...x})
  const id=add({})
  db.write('appointments',id,sample)
  for(const time of ['08:30','09:00','09:15','09:44']){
    assert.throws(()=>add({time,customer:2,service:2}),{status:409})
  }
  add({time:'09:45'})
  db.write('appointments',id,{...sample,status:'cancelled'})
  add({status:'done'})
  assert.throws(()=>db.write('appointments',id,sample),{status:409})
  assert.equal(db.snapshot().appointments.find(x=>x.id===id).status,'cancelled')
})
test('validation, service snapshot and protected customer/service deletion',t=>{
  const db=fixture(t)
  for(const duration of [0,-5,481,3.5]){
    assert.throws(()=>db.write('services',null,{name:'a',duration,price:1}),{status:400})
  }
  assert.throws(()=>db.write('customers',null,{name:' ',phone:'1234567'}),{status:400})
  assert.throws(()=>db.write('customers',null,{name:'x',phone:'0000000000'}),{status:409})
  const id=db.write('appointments',null,sample)
  db.write('services',1,{name:'new',duration:5,price:1})
  db.write('appointments',id,{...sample,status:'done'})
  const saved=db.snapshot().appointments.find(a=>a.id===id)
  assert.deepEqual([saved.price,saved.duration],[180,45])
  for(const table of ['customers','services']) assert.throws(()=>db.write(table,1,null),{status:409})
})
test('durable storage and no reseed after reopening',t=>{
  const tmp=path.join(__dirname,'..','tmp')
  fs.mkdirSync(tmp,{recursive:true})
  const file=path.join(tmp,'test-'+process.pid+'-'+Date.now()+'.db')
  const db=openStore(file)
  const initial=db.snapshot().appointments.length
  db.write('appointments',null,sample)
  db.close()
  const copy=openStore(file)
  try{assert.equal(copy.snapshot().appointments.length,initial+1)}
  finally{copy.close();fs.unlinkSync(file)}
})
test('HTTP create, edit, book, reject overlap, complete and delete, invalid requests',async t=>{
  const db=fixture(t)
  const server=createServer(db)
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const base='http://127.0.0.1:'+server.address().port
  let rev=''
  async function call(route,method='GET',body,status=200,headers={}){
    const r=await fetch(base+'/api'+route,{method,headers:{'Content-Type':'application/json','If-Match':rev,...headers},body:JSON.stringify(body)})
    assert.equal(r.status,status,method+' '+route)
    if(r.ok)rev=r.headers.get('etag')
    return r.json()
  }
  try{
    const initial=await call('')
    await call('/customers','POST',{},403,{Origin:'http://example.invalid'})
    await call('/customers/1','PUT',null,400)
    await call('/customers/999','DELETE',undefined,404)
    const c={name:'تجربة',phone:'00001111'}
    const s={name:'اختبار',price:20,duration:30}
    const customer=(await call('/customers','POST',c)).customers.find(x=>x.phone===c.phone).id
    const service=(await call('/services','POST',s)).services.find(x=>x.name===s.name).id
    await call('/customers/'+customer,'PUT',{...c,name:'تعديل'})
    await call('/services/'+service,'PUT',{...s,price:33})
    const body={...sample,customer,service}
    const a=(await call('/appointments','POST',body)).appointments.find(x=>x.customer===customer)
    assert.equal(a.price,33)
    await call('/appointments','POST',body,409)
    await call('/customers/'+customer,'DELETE',undefined,409)
    const route='/appointments/'+a.id
    const updated=await call(route,'PUT',{...body,time:'11:00',status:'done'})
    assert.equal(updated.appointments.find(x=>x.id===a.id).status,'done')
    await call(route,'DELETE')
    await call('/customers/'+customer,'DELETE')
    assert.deepEqual(await call('/services/'+service,'DELETE'),initial)
  }finally{server.close()}
})
test('client rendering, search, filters, escaping and empty state with a minimal DOM stub',async t=>{
  const db=fixture(t)
  const data=db.snapshot()
  data.customers.find(c=>c.id===1).name='<test>'
  const nodes={}
  const el=k=>nodes[k]??={value:'',showModal(){}}
  const ctx=vm.createContext({AbortSignal,document:{querySelector:el,querySelectorAll:()=>[]},fetch:async()=>({ok:true,json:async()=>data})})
  const run=code=>vm.runInContext(code,ctx)
  run(fs.readFileSync(path.join(__dirname,'../static/app.js'),'utf8'))
  await new Promise(resolve=>setImmediate(resolve))
  assert.match(el('#content').innerHTML,/&lt;test&gt;/)
  run("page='appointments';render()")
  el('#day').value=dateKey()
  el('#q').value='test'
  el('#service').value='1'
  el('#status').value='done'
  run('filter()')
  assert.equal(el('#count').textContent,'1 نتيجة')
  el('#status').value='pending'
  run('filter()')
  assert.equal(el('#count').textContent,'0 نتيجة')
  assert.equal(run("availability(today(),540,45,data.appointments.find(a=>a.day===today()&&a.start===540).id).ok"),true)
  assert.equal(run("availability(today(),540,45,0).ok"),false)
  assert.equal(run("availability(today(),540,30,0).slots[0]"),'09:45')
  assert.equal(run("availability(today(),1430,30,0).slots.length"),0)
  const originalHours=data.hours
  data.hours=Array(7).fill(null)
  assert.equal(run("nextOpening('2040-12-31',30)"),null)
  data.hours[new Date('2041-01-01T12:00:00').getDay()]=[542,572]
  assert.equal(run("nextOpening('2040-12-31',30).clock"),'09:02')
  assert.equal(run("nextOpening('2040-12-31',31)"),null)
  data.hours=originalHours
  run("edit('appointments',1)")
  assert.match(el('#fields').innerHTML,/name="time"/)
  for(const table of ['customers','services']){
    run("page='"+table+"';render();edit(page,1)")
    assert.match(el('#fields').innerHTML,/name="name"/)
  }
})

test('Arabic and Persian phone digits normalize before uniqueness checks',t=>{
  const db=fixture(t)
  const id=db.write('customers',null,{name:'فحص',phone:'٠٠٠ ۱٢۳-٤۵'})
  assert.equal(db.snapshot().customers.find(c=>c.id===id).phone,'00012345')
  assert.throws(()=>db.write('customers',null,{name:'تكرار',phone:'00012345'}),{status:409})
  assert.throws(()=>db.write('customers',null,{name:'a\u202eb',phone:'01234567'}),{status:400})
})
test('stale writes, oversized input and non-local browser origins cannot modify data',async t=>{
  const db=fixture(t)
  const server=createServer(db)
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const base='http://127.0.0.1:'+server.address().port+'/api'
  try{
    const initial=await fetch(base)
    const etag=initial.headers.get('etag')
    assert.ok(etag)
    const body={name:'اختبار',phone:'000012345'}
    const post=(payload,headers={})=>fetch(base+'/customers',{method:'POST',
      headers:{'Content-Type':'application/json','If-Match':etag,...headers},body:JSON.stringify(payload)})
    assert.equal((await post(body,{'Content-Type':'text/plain'})).status,415)
    assert.equal((await post(body,{Origin:'null'})).status,403)
    assert.equal((await post({name:'ه'.repeat(5000)})).status,413)
    assert.equal((await post(body,{'If-Match':''})).status,412)
    assert.equal((await fetch(base+'/../data/mawid.db')).status,404)
    const results=await Promise.all([post(body),post({...body,phone:'000012344'})])
    assert.deepEqual(results.map(r=>r.status).sort(),[200,412])
    const latest=await fetch(base)
    assert.notEqual(latest.headers.get('etag'),etag)
    assert.equal((await latest.json()).customers.length,(await initial.json()).customers.length+1)
    assert.equal((await fetch(base+'/customers/1',{method:'DELETE',
      headers:{'Content-Type':'application/json','If-Match':etag}})).status,412)
  }finally{server.close()}
})
test('rebooking on another day, change of service and rollback on conflict',t=>{
  const db=fixture(t)
  const id=db.write('appointments',null,sample)
  db.write('appointments',null,{...sample,time:'09:45'})
  assert.throws(()=>db.write('appointments',id,{...sample,service:2}),{status:409})
  const read=()=>db.snapshot().appointments.find(a=>a.id===id)
  assert.equal(read().duration,45)
  db.write('appointments',id,{...sample,service:2,day:'2039-05-03'})
  assert.deepEqual([read().duration,read().price],[60,250])
})

test('backup restores independently, does not overwrite prior copies or create a missing source',()=>{
  const {backup,unseal}=require('../backup')
  const phrase=require('node:crypto').randomBytes(24).toString('hex')
  const root=path.join(__dirname,'..','tmp')
  fs.mkdirSync(root,{recursive:true})
  const temp=fs.mkdtempSync(path.join(root,'backup-test-'))
  const source=path.join(temp,'original.db')
  const folder=path.join(temp,'copies')
  assert.throws(()=>backup(source,folder,phrase))
  assert.equal(fs.existsSync(source),false)
  const db=openStore(source)
  assert.throws(()=>createServer(db),/startup code/)
  const saved=[]
  try{
    const id=db.write('appointments',null,sample)
    db.write('hours',null,{hours:[null,...Array(6).fill([0,1440])]})
    const expected=db.snapshot()
    saved.push(backup(source,folder,phrase))
    db.write('appointments',id,null)
    saved.push(backup(source,folder,phrase))
    assert.notEqual(saved[0],saved[1])
    assert.ok(saved[0].endsWith('.enc'))
    assert.ok(!fs.readFileSync(saved[0]).includes('SQLite format 3'))
    const restoredPath=path.join(temp,'restored.db')
    fs.writeFileSync(restoredPath,unseal(saved[0],phrase),{flag:'wx'})
    const restored=openStore(restoredPath)
    try{
      assert.deepEqual(restored.snapshot(),expected)
      restored.write('appointments',id,{...sample,status:'cancelled'})
      assert.equal(db.snapshot().appointments.length,expected.appointments.length-1)
    }finally{restored.close();fs.unlinkSync(restoredPath)}
  }finally{
    db.close()
    for(const file of saved){
      fs.unlinkSync(file)
      fs.rmdirSync(path.dirname(file))
    }
    fs.unlinkSync(source)
    if(fs.existsSync(folder))fs.rmdirSync(folder)
    fs.rmdirSync(temp)
  }
})

test('local access code protects reads and writes, never appears in the response',async t=>{
  const db=fixture(t)
  const code=require('node:crypto').randomBytes(12).toString('base64url')
  const server=createServer(db,code)
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const url='http://127.0.0.1:'+server.address().port+'/api'
  try{
    for(const headers of [{},{Authorization:'Bearer incorrect'}]){
      const res=await fetch(url,{headers})
      assert.equal(res.status,401)
      assert.equal(res.headers.get('etag'),null)
      assert.equal((await res.text()).includes('customers'),false)
    }
    const headers={Authorization:'Bearer '+code}
    const r=await fetch(url,{headers})
    assert.equal(r.status,200)
    assert.equal(r.headers.get('cache-control'),'no-store')
    assert.ok(!(await r.text()).includes(code))
    const body=JSON.stringify({hours:Array(7).fill(null)})
    const write={'If-Match':r.headers.get('etag'),'Content-Type':'application/json'}
    assert.equal((await fetch(url+'/hours',{method:'POST',headers:write,body})).status,401)
    assert.equal((await fetch(url+'/hours',{method:'POST',headers:{...headers,...write},body})).status,200)
    assert.deepEqual(db.snapshot().hours,Array(7).fill(null))
  }finally{server.close()}
})
test('working hours reject closed days, overruns, invalid times and reactivation but retain bookings',t=>{
  const db=fixture(t)
  const add=time=>db.write('appointments',null,{...sample,time})
  const original=add('09:00')
  for(const hours of [[],Array(7).fill([1,1]),Array(7).fill([-5,1440]),Array(7).fill([0,1441])]){
    assert.throws(()=>db.write('hours',null,{hours}),{status:400})
  }
  db.write('hours',null,{hours:Array(7).fill([600,720])})
  assert.throws(()=>add('09:59'),{status:409})
  add('10:00')
  add('11:15')
  assert.throws(()=>add('12:00'),{status:409})
  db.write('hours',null,{hours:Array(7).fill(null)})
  assert.throws(()=>add('16:00'),{status:409})
  db.write('appointments',original,{...sample,status:'done'})
  db.write('appointments',original,{...sample,status:'cancelled'})
  assert.throws(()=>db.write('appointments',original,sample),{status:409})
})
test('startup refuses a foreign database without creating Mawid tables',()=>{
  const {DatabaseSync}=require('node:sqlite')
  const dir=fs.mkdtempSync(path.join(__dirname,'../tmp/probe-'))
  const file=path.join(dir,'sample.db')
  const other=new DatabaseSync(file)
  other.exec('CREATE TABLE other(id INTEGER PRIMARY KEY)')
  other.close()
  const before=fs.readFileSync(file)
  assert.throws(()=>openStore(file),/incomplete/)
  assert.deepEqual(fs.readFileSync(file),before)
  fs.unlinkSync(file)
  fs.rmdirSync(dir)
})

test('restore creates a separate runnable project, checks the selected folder and preserves the source',()=>{
  const {restore,available}=require('../restore')
  const {backup,unseal}=require('../backup')
  const phrase=require('node:crypto').randomBytes(24).toString('hex')
  const dir=fs.mkdtempSync(path.join(__dirname,'../tmp/restore-test-'))
  const file=path.join(dir,'main.db')
  const db=openStore(file)
  try{
    assert.deepEqual(available(dir),[])
    const saved=backup(file,path.join(dir,'backups'),phrase)
    const name=path.basename(path.dirname(saved))
    assert.deepEqual(available(dir),[name])
    const bytes=fs.readFileSync(saved)
    assert.throws(()=>restore(dir,'../'),/Select/)
    assert.throws(()=>restore(dir,name,phrase+'x'),/Wrong passphrase/)
    assert.ok(!fs.readdirSync(dir).some(n=>n.startsWith('recovered-')))
    const altered=Buffer.from(bytes)
    altered[altered.length-1]^=1
    const broken=path.join(dir,'damaged.enc')
    fs.writeFileSync(broken,altered)
    assert.throws(()=>unseal(broken,phrase),/damaged/)
    const folder=restore(dir,name,phrase)
    assert.equal(path.dirname(folder),dir)
    assert.ok(fs.existsSync(path.join(folder,'mawid.cmd')))
    const copy=require(path.join(folder,'store.js')).openStore()
    try{
      assert.deepEqual(copy.snapshot(),db.snapshot())
      copy.write('appointments',null,sample)
      assert.equal(copy.snapshot().appointments.length,db.snapshot().appointments.length+1)
    }finally{copy.close()}
    assert.deepEqual(bytes,fs.readFileSync(saved))
    const legacy=path.join(dir,'backups','2025-09-18T12-12-02-002Z-123aBC')
    fs.mkdirSync(legacy)
    fs.writeFileSync(path.join(legacy,'mawid.db'),unseal(saved,phrase))
    const previous=restore(dir,path.basename(legacy))
    const old=openStore(path.join(previous,'data','mawid.db'))
    try{assert.deepEqual(old.snapshot(),db.snapshot())}finally{old.close()}
  }finally{db.close()}
})

test('delegated access: redaction, server permissions, renewal, revocation and expiry',async t=>{
  const db=fixture(t)
  const owner=require('node:crypto').randomBytes(16).toString('hex')
  let now=Date.now()
  const server=createServer(db,owner,()=>now)
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const base='http://127.0.0.1:'+server.address().port+'/api'
  let rev=''
  async function call(key,route='',method='GET',status=200,body){
    const r=await fetch(base+route,{method,headers:{Authorization:'Bearer '+key,
      'Content-Type':'application/json','If-Match':rev},body:JSON.stringify(body)})
    assert.equal(r.status,status,method+' '+route)
    if(r.ok&&!route.startsWith('/grants'))rev=r.headers.get('etag')
    return r.json()
  }
  try{
    const raw=await call(owner)
    const desk=(await call(owner,'/grants/desk','POST')).issued
    const viewer=(await call(owner,'/grants/viewer','POST')).issued
    const view=await call(viewer)
    assert.ok(!JSON.stringify(view).includes(raw.customers[0].name))
    assert.ok(!JSON.stringify(view).includes(raw.customers[0].phone))
    assert.ok(!view.services.some(x=>'price' in x))
    await call(viewer,'/appointments','POST',403,sample)
    await call(viewer,'/grants/desk','POST',403)
    await call(desk,'/grants','GET',403)
    await call(desk,'/services','POST',403,{name:'x',duration:15,price:1})
    await call(desk,'/hours','POST',403,{hours:Array(7).fill(null)})
    await call(desk,'/customers/1','PUT',403,{})
    await call(desk,'/appointments/1','DELETE',403)
    const result=await call(desk,'/appointments','POST',200,sample)
    assert.equal(result.customers[0].phone,'••••'+raw.customers[0].phone.slice(-4))
    assert.ok(!result.appointments.some(a=>'price' in a))
    await call(desk,'/customers','POST',200,{name:'اختبار مؤقت',phone:'000008111'})
    const log=await call(owner,'/grants')
    assert.ok(!JSON.stringify(log).includes(desk))
    assert.ok(!JSON.stringify(log).includes('000008111'))
    assert.equal(log.events[0].role,'desk')
    const fresh=(await call(owner,'/grants/desk','POST')).issued
    await call(desk,'','GET',401)
    await call(fresh)
    await call(owner,'/grants/desk','DELETE')
    await call(fresh,'','GET',401)
    now+=3600001
    await call(viewer,'/session','GET',401)
    assert.equal((await call(owner)).customers.length,raw.customers.length+1)
  }finally{server.close()}
})