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
  async function call(route,method='GET',body,status=200,headers={}){
    const r=await fetch(base+'/api'+route,{method,headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)})
    assert.equal(r.status,status,method+' '+route)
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
  const ctx=vm.createContext({document:{querySelector:el,querySelectorAll:()=>[]},fetch:async()=>({ok:true,json:async()=>data})})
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
  run("edit('appointments',1)")
  assert.match(el('#fields').innerHTML,/name="time"/)
  for(const table of ['customers','services']){
    run("page='"+table+"';render();edit(page,1)")
    assert.match(el('#fields').innerHTML,/name="name"/)
  }
})