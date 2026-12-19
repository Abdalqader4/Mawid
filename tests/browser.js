// Optional smoke test. Uses only Node and an installed Chromium browser on D.
const fs=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const {setTimeout:pause}=require('node:timers/promises')
const {openStore}=require('../store')
const {createServer}=require('../server')

const exe=process.env.MAWID_CHROME||'D:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const tmp=path.resolve(__dirname,'../tmp')
assert.match(tmp,/^D:\\/i)
assert.match(exe,/^D:\\/i)
assert.ok(fs.existsSync(exe),'Set MAWID_CHROME to an installed Chrome executable on D')
fs.mkdirSync(tmp,{recursive:true})
const dir=fs.mkdtempSync(path.join(tmp,'browser-'))
console.log(dir)
const env={...process.env}
for(const k of ['TEMP','TMP','TMPDIR','HOME','USERPROFILE','LOCALAPPDATA','APPDATA','XDG_CACHE_HOME','CHROME_LOG_FILE']){
  env[k]=k==='CHROME_LOG_FILE'?path.join(dir,'chrome.log'):dir
}
Object.assign(env,{HOMEDRIVE:'D:',HOMEPATH:dir.slice(2)})
const profile=path.join(dir,'profile')
const args=['--headless=new','--no-first-run','--no-default-browser-check','--disable-default-apps',
  '--disable-background-networking','--disable-sync','--disable-component-update','--disable-extensions',
  '--disable-breakpad','--disable-crash-reporter','--disable-gpu','--disable-gpu-shader-disk-cache',
  '--disable-features=MediaRouter,OptimizationHints','--disable-client-side-phishing-detection',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--remote-debugging-address=127.0.0.1',
  '--remote-debugging-port=0','--user-data-dir='+profile,'--disk-cache-dir='+path.join(dir,'cache'),
  '--crash-dumps-dir='+path.join(dir,'crash'),'about:blank']
async function main(){
  const store=openStore(path.join(dir,'synthetic.db'))
  const code=require('node:crypto').randomBytes(12).toString('base64url')
  const auth={Authorization:'Bearer '+code}
  const server=createServer(store,code)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const url='http://127.0.0.1:'+server.address().port
  const chrome=spawn(exe,args,{cwd:dir,env,windowsHide:true,stdio:['ignore','ignore','pipe']})
  let errors='',socket,send
  chrome.stderr.on('data',buf=>errors+=buf)
  try{
    const portFile=path.join(profile,'DevToolsActivePort')
    for(let i=0;i<200&&!fs.existsSync(portFile)&&chrome.exitCode===null;i++)await pause(100)
    assert.ok(fs.existsSync(portFile),errors.slice(0,600)||'Browser did not start')
    const port=Number(fs.readFileSync(portFile,'utf8').split('\n')[0])
    const target=await (await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json()
    assert.equal(target.type,'page')
    socket=new WebSocket(target.webSocketDebuggerUrl)
    await once(socket,'open')
    let seq=0
    const pending=new Map(), exceptions=[]
    socket.onmessage=({data})=>{
      const {id,result,error,method,params}=JSON.parse(data)
      if(method==='Runtime.exceptionThrown')exceptions.push(params.exceptionDetails.exception?.description)
      if(pending.has(id)){pending.get(id)(result,error);pending.delete(id)}
    }
    send=(method,params={})=>new Promise((resolve,reject)=>{
      const id=++seq
      const timeout=setTimeout(()=>reject(Error('Timeout: '+method)),7000)
      pending.set(id,(result,error)=>{clearTimeout(timeout);error?reject(Error(error.message)):resolve(result)})
      socket.send(JSON.stringify({id,method,params}))
    })
    const js=async expression=>{
      const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})
      if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||expression)
      return r.result.value
    }
    const wait=async expr=>{
      for(let i=0;i<70;i++){if(await js(expr))return;await pause(60)}
      throw Error(expr+' failed: '+await js('document.body.innerText.slice(-400)')+' '+exceptions)
    }
    const resize=(width,height)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600})
    const shot=async name=>{
      await pause(140)
      const {data}=await send('Page.captureScreenshot',{format:'png'})
      fs.writeFileSync(path.join(dir,name+'.png'),Buffer.from(data,'base64'))
    }
    await send('Runtime.enable')
    await resize(1366,900)
    async function unlock(userCode=code){
      await wait("document.querySelector('#gate')?.hidden===false")
      await js("document.querySelector('#code').value="+JSON.stringify(userCode)+";document.querySelector('#unlock').requestSubmit()")
      await wait("document.querySelector('#gate').hidden && document.querySelector('.schedule')")
    }
    await send('Page.navigate',{url})
    await wait("document.querySelector('#gate')?.hidden===false")
    await shot('locked')
    await js("document.querySelector('#code').value='wrong-code-example';document.querySelector('#unlock').requestSubmit()")
    await wait("document.querySelector('#loginError').textContent.length>0")
    await unlock()
    await wait("document.querySelectorAll('.schedule article').length===6")
    await shot('desktop')
    await resize(375,812)
    await shot('mobile')
    const click=async selector=>{
      const point=await js(`(()=>{
        const el=document.querySelector(${JSON.stringify(selector)})
        if(!el) return null
        el.scrollIntoView({block:'center',behavior:'instant'})
        const r=el.getBoundingClientRect()
        const x=r.left+r.width/2,y=r.top+r.height/2
        return el.contains(document.elementFromPoint(x,y))?{x,y}:null
      })()`)
      assert.ok(point,'Unreachable control: '+selector)
      for(const type of ['mousePressed','mouseReleased']){
        await send('Input.dispatchMouseEvent',{type,...point,button:'left',clickCount:1})
      }
    }
    const fill=async (selector,value)=>js(`(()=>{
      const el=document.querySelector(${JSON.stringify(selector)})
      el.value=${JSON.stringify(value)}
      el.dispatchEvent(new Event('input',{bubbles:true}))
      el.dispatchEvent(new Event('change',{bubbles:true}))
    })()`)
    const form=async fields=>{
      for(const [name,value] of Object.entries(fields))await fill('[name='+name+']',value)
    }
    const save=async()=>{
      await click('#save')
      await wait("!document.querySelector('dialog').open")
    }
    const nav=section=>click('nav [data-act='+section+']')
    async function checkLayout(){
      for(const width of [320,375,570,600,781,1024,1280]){
        await resize(width,812)
        if(await js("!!document.querySelector('#day')")){
          assert.ok(await js("document.querySelector('#day').offsetWidth>=145 && document.querySelector('#status').offsetWidth>=130 && document.querySelector('#service').offsetWidth>=130"),'Clipped filter at '+width)
        }
        const overflow=await js('document.documentElement.scrollWidth-document.documentElement.clientWidth')
        assert.ok(overflow<=1,'Overflow at width '+width+' by '+overflow)
      }
      await resize(375,812)
    }
    await checkLayout()
    await click('[data-act=forwardDay]')
    await wait("document.querySelector('.heading [data-act=today]')")
    await click('.heading [data-act=today]')
    await nav('customers')
    await click('#add')
    await form({name:'عميل الاختبار',phone:'٠٠٠٠٠٠٠١٢٣'})
    await save()
    await fill('#q','٠١٢٣')
    await wait("document.querySelectorAll('article').length===1")
    await click('[data-act=edit]')
    await form({name:'عميل معدل'})
    await save()
    const customer=store.snapshot().customers.find(c=>c.name==='عميل معدل').id
    await nav('services')
    await click('#add')
    await form({name:'جلسة اختبار',duration:30,price:105})
    await save()
    const service=store.snapshot().services.find(s=>s.name==='جلسة اختبار').id
    await nav('customers')
    await fill('#q','٠٠٠ ٠١٢٣')
    await click('[data-act=book]')
    assert.equal(await js("document.querySelector('[name=customer]').value"),String(customer))
    await click('footer [data-act=close]')
    await nav('appointments')
    await checkLayout()
    await click('#add')
    await form({customer,service,time:'09:15',status:'confirmed'})
    await wait("document.querySelector('#slots .busy')")
    await shot('booking')
    await click('#save')
    await wait("document.querySelector('#error').textContent.includes('يتداخل')")
    await shot('conflict')
    await click('[data-act=slot]')
    assert.equal(await js("document.querySelector('[name=time]').value"),'09:45')
    await save()
    const booking=store.snapshot().appointments.find(a=>a.customer===customer)
    assert.equal(booking.start,585)
    await fill('#day',booking.day)
    await fill('#service',service)
    await fill('#status','confirmed')
    await fill('#q','معدل')
    await wait("document.querySelectorAll('article').length===1")
    await js('window.scrollTo(0,0)')
    await pause(2400)
    await shot('filters')
    await click('[data-act=edit]')
    await form({status:'done'})
    await save()
    await wait("document.querySelector('.empty')")
    await nav('home')
    assert.ok(await js("document.querySelector('.stats section:last-child b').innerText.includes('535')"))
    await send('Page.reload')
    await pause(350)
    await unlock()
    await wait("document.querySelectorAll('.schedule article').length===7")
    await nav('customers')
    await fill('#q','معدل')
    await click('[data-act=history]')
    await wait("document.querySelectorAll('article').length===1 && document.querySelector('#count').textContent.includes('105')")
    await nav('customers')
    await fill('#q','معدل')
    await click('[data-act=remove]')
    await click('#save')
    await wait("document.querySelector('#error').textContent.includes('مرتبط')")
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27})
    await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27})
    await wait("!document.querySelector('dialog').open")
    await resize(1366,900)
    for(const [page,q] of [['appointments','معدل'],['customers','معدل'],['services','جلسة اختبار']]){
      await nav(page)
      await fill('#q',q)
      await wait("document.querySelectorAll('article').length===1")
      await click('[data-act=remove]')
      await save()
      await wait("document.querySelector('.empty')")
    }
    const final=store.snapshot()
    assert.deepEqual([final.customers.length,final.services.length,final.appointments.length],[8,4,27])
    // Simulate a second tab writing while a form is open.
    await nav('services')
    await click('#add')
    await form({name:'مسودة',duration:25,price:10})
    const initial=await fetch(url+'/api',{headers:auth})
    const changed=await fetch(url+'/api/services',{method:'POST',headers:{
      ...auth,'Content-Type':'application/json','If-Match':initial.headers.get('etag')
    },body:JSON.stringify({name:'تحديث منفصل',duration:25,price:10})})
    assert.equal(changed.status,200)
    await click('#save')
    await wait("!document.querySelector('#reload').hidden")
    assert.ok(!store.snapshot().services.some(s=>s.name==='مسودة'))
    await click('#reload')
    await pause(350)
    await unlock()
    await wait("document.querySelectorAll('.schedule article').length===6")
    await nav('services')
    await fill('#q','منفصل')
    await wait("document.querySelectorAll('article').length===1")
    await resize(375,812)
    await click('[data-act=hours]')
    await click('.workday input[type=checkbox]')
    await shot('hours')
    await save()
    assert.equal(store.snapshot().hours[0],null)
    await nav('home')
    await click('#add')
    await form({customer:1,service:1,day:'2040-01-01',time:'09:00'})
    await wait("document.querySelector('[data-act=opening]')")
    await shot('closed')
    await click('[data-act=opening]')
    assert.equal(await js("document.querySelector('[name=day]').value"),'2040-01-02')
    await wait("document.querySelector('#slots .free')")
    await click('footer [data-act=close]')
    await click('#lock')
    await wait("!document.querySelector('#gate').hidden && !document.querySelector('#content').textContent")
    await unlock()
    await js('lastActivity=Date.now()-910000;window.dispatchEvent(new Event("focus"))')
    await wait("document.querySelector('#loginError').textContent.includes('15')")
    assert.equal(await js("document.querySelector('#code').value"),'')
    await unlock()
    await click('#report')
    await wait("document.querySelector('#reportBox').open")
    const prefix=await js("document.querySelector('#month').value")
    const sum=store.snapshot().appointments.filter(a=>a.status==='done'&&a.day.startsWith(prefix)).reduce((n,a)=>n+a.price,0)
    assert.equal(await js("document.querySelector('#monthValue').textContent"),sum+' ل.ت')
    await shot('month')
    await fill('#month','2099-10')
    await wait("document.querySelector('#totals').textContent.includes('لا توجد مواعيد')")
    await click('#closeReport')
    await click('#manage')
    await wait("document.querySelectorAll('[data-act=issue]').length===2")
    await shot('permissions')
    async function issue(target){
      await click('[data-act=issue][data-id='+target+']')
      await wait("document.querySelector('#issued code')")
      return js("document.querySelector('#issued code').textContent")
    }
    const viewer=await issue('viewer')
    const desk=await issue('desk')
    await click('#dismiss')
    await click('#lock')
    await unlock(viewer)
    assert.ok(await js("document.querySelector('#add').hidden && !document.querySelector('[data-act=edit]') && document.querySelector('#manage').hidden"))
    await nav('customers')
    assert.ok(await js("!document.body.innerText.includes('ليان') && !document.body.innerText.includes('0000')"))
    await click('#lock')
    await unlock(desk)
    assert.equal(await js("document.querySelector('#report').hidden"),true)
    await nav('customers')
    assert.ok(await js("document.body.innerText.includes('••••') && !document.querySelector('[data-act=remove]')"))
    await nav('services')
    assert.ok(await js("!document.body.innerText.includes('ل.ت') && document.querySelector('#add').hidden"))
    await nav('home')
    await shot('desk')
    const revoke=await fetch(url+'/api/grants/desk',{method:'DELETE',headers:{...auth,'Content-Type':'application/json'}})
    assert.equal(revoke.status,200)
    await js('window.dispatchEvent(new Event("focus"))')
    await wait("!document.querySelector('#gate').hidden && !document.querySelector('#content').textContent")
    console.log('PASS issue, hidden prices and phone masking, read-only rendering and revocation')
    console.log('PASS startup code, manual lock, idle lock, work week, customer history and direct booking')
    console.log('PASS stale form rejection and reload')
    console.log('PASS CRUD, filtering, overlap, suggested time, completion, reload, Escape, protected deletion, responsive layout')
    assert.deepEqual(exceptions,[])
    console.log('PASS browser')
  }finally{
    if(send && socket.readyState===1)await send('Browser.close').catch(()=>{})
    socket?.close()
    if(chrome.exitCode===null)await Promise.race([once(chrome,'exit'),pause(1800)])
    if(chrome.exitCode===null)chrome.kill()
    server.close()
    store.close()
  }
}
main().catch(error=>{console.error(error);process.exitCode=1})