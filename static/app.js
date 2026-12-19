'use strict'
const $=s=>document.querySelector(s)
const labels={home:'لوحة التحكم',appointments:'المواعيد',customers:'العملاء',services:'الخدمات'}
const item={appointments:'موعد',customers:'عميل',services:'خدمة'}
const statuses={confirmed:'مؤكد',pending:'بانتظار التأكيد',done:'مكتمل',cancelled:'ملغى'}
const shapes={
 home:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 appointments:'M3 5h18v16H3z M3 10h18 M8 3v4 M16 3v4 M8 15h2 M14 15h2',
 customers:'M15 21v-2a6 5 0 0 0-12 0v2 M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M17 4q6 3 0 7 M18 15q4 1 3 6',
 services:'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5',
 plus:'M5 12h14 M12 5v14',done:'M4 12l5 5L20 6',
 pending:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 6v6l4 2',
 cash:'M2 5h20v14H2z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M6 12h.1 M18 12h.1',
 edit:'M4 16L17 3l4 4L8 20l-5 1z M14 6l4 4',
 remove:'M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7',
 backDay:'M9 5l7 7-7 7',forwardDay:'M15 5l-7 7 7 7',prev:'M9 5l7 7-7 7',next:'M15 5l-7 7 7 7'
}
shapes.book=shapes.plus
const icon=k=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${shapes[k]}"/></svg>`
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const pad=n=>String(n).padStart(2,'0')
const key=d=>[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')
const date=s=>new Date(s+'T12:00:00')
const fmt=(s,opt)=>date(s).toLocaleDateString('ar-EG-u-nu-latn',opt)
const time=n=>pad(Math.floor(n/60))+':'+pad(n%60)
const today=()=>key(new Date())
let revision='', data, page='home', selected=today(), month=date(selected), editing, timer
const lookup=(t,id)=>data[t].find(x=>x.id===id)
const nameOf=(t,id)=>lookup(t,id).name
const options=(list,value)=>list.map(([k,v])=>`<option value="${k}" ${String(k)===String(value)?'selected':''}>${esc(v)}</option>`).join('')
const choices=t=>data[t].map(x=>[x.id,x.name+(x.phone?' · '+x.phone:'')])
const button=(action,caption,id='',cls='')=>`<button type="button" data-act="${action}" data-id="${id}" class="${cls}">${caption}</button>`
const tool=(act,label,id='')=>`<button type="button" data-act="${act}" data-id="${id}" aria-label="${label}" title="${label}">${icon(act)}</button>`
let role='demo'
const fullAccess=()=>role==='demo'||role==='owner'
const priceLabel=value=>fullAccess()?' · '+value+' ل.ت':''
const active=a=>a.status!=='cancelled'
const displayDay=s=>fmt(s,{weekday:'long',day:'numeric',month:'long',year:'numeric'})
function calendar(){
  const y=month.getFullYear(),m=month.getMonth()
  const days=new Set(data.appointments.filter(active).map(a=>a.day))
  let cells='<span></span>'.repeat((new Date(y,m,1).getDay()+1)%7)
  for(let i=1;i<=new Date(y,m+1,0).getDate();i++){
    const day=key(new Date(y,m,i))
    const label=displayDay(day)+(days.has(day)?'، فيه مواعيد':'')
    const cls=[day===selected?'chosen':'',days.has(day)?'dot':'',day===today()?'now':''].join(' ')
    cells+=`<button type="button" data-act="pick" data-id="${day}" class="${cls}" aria-label="${label}" aria-pressed="${day===selected}">${i}</button>`
  }
  return `<section class="calendar"><div class="bar">${tool('prev','الشهر السابق')}<h3>${fmt(key(month),{month:'long',year:'numeric'})}</h3>${tool('next','الشهر التالي')}</div>
    <div class="days">${['س','ح','ن','ث','ر','خ','ج'].map(d=>'<small>'+d+'</small>').join('')}${cells}</div>
    <div class="bar"><small>أيام الحجز</small>${button('today','اليوم','','link')}</div></section>`
}
function dashboard(){
  const list=data.appointments.filter(a=>a.day===selected)
  const range=data.hours[date(selected).getDay()]
  const summary=!range?'مغلق في هذا اليوم':range[0]===0&&range[1]===1440?'متاح طوال اليوم':'الدوام '+time(range[0])+' – '+time(range[1])
  const done=list.filter(a=>a.status==='done')
  const cards=[
    ['appointments','المواعيد غير الملغاة',list.filter(active).length],
    ['pending','بانتظار التأكيد',list.filter(a=>a.status==='pending').length],
    ['done','مواعيد مكتملة',done.length],
    fullAccess()?['cash','قيمة المكتمل',done.reduce((sum,a)=>sum+a.price,0)+' ل.ت']:['done','مواعيد مؤكدة',list.filter(a=>a.status==='confirmed').length]
  ]
  const serviceList=data.services.map(s=>[s.name,list.filter(a=>active(a)&&a.service===s.id).length]).filter(x=>x[1]).sort((a,b)=>b[1]-a[1])
  return `<div class="bar heading"><div class="dateTools">
    ${tool('backDay','اليوم السابق')}<h2>${displayDay(selected)}</h2>${tool('forwardDay','اليوم التالي')}
    </div>${selected!==today()?button('today','اليوم','','link'):''}</div>
  <div class="stats">${cards.map(([k,t,v])=>`<section><i class="${k}">${icon(k)}</i><div><small>${t}</small><b>${v}</b></div></section>`).join('')}</div>
  <div class="layout"><section class="schedule"><div class="bar"><div><h2>${selected===today()?'جدول اليوم':'جدول المواعيد'}</h2><small>${summary}</small></div>${button('appointments','كل المواعيد ←','','link')}</div>
    ${rows('appointments',list)}</section>
  <div>${calendar()}<section class="mix"><h3>الحجوزات حسب الخدمة</h3>
    ${serviceList.map(([n,c])=>`<div class="bar"><span>${esc(n)}</span><b>${c}</b></div>`).join('')||'<small>لا توجد حجوزات</small>'}</section></div></div>`
}
function rows(t,list){
  if(!list.length)return `<div class="empty">${icon(t)}<h3>${page==='home'?'لا توجد مواعيد في هذا اليوم':'لا توجد نتائج'}</h3>${page==='home'?'أضف موعدًا أو اختر يومًا آخر.':'جرّب تغيير البحث أو أضف سجلًا جديدًا.'}</div>`
  return list.map(x=>{
    let info=''
    if(t==='appointments'){
      const name=nameOf('customers',x.customer)
      info=`<div class="when" aria-label="موعد ${x.day} من ${time(x.start)} إلى ${time(x.start+x.duration)}"><b dir="ltr">${time(x.start)}</b><small dir="ltr">${page==='home'?time(x.start+x.duration):x.day}</small></div>
      <i class="avatar tone${x.customer%4}">${esc(Array.from(name)[0])}</i>
      <div class="grow"><strong>${esc(name)}</strong><small>${esc(nameOf('services',x.service))} · ${x.duration} د${priceLabel(x.price)}</small></div>
      <span class="pill ${x.status}">${statuses[x.status]}</span>`
    }else{
      const count=data.appointments.filter(a=>a[t.slice(0,-1)]===x.id).length
      info=`<i class="avatar tone${x.id%4}">${t==='customers'?esc(Array.from(x.name)[0]):icon(t)}</i><div class="grow"><strong>${esc(x.name)}</strong><small><bdi dir="ltr">${esc(x.phone||'')}</bdi>${t==='customers'?'':x.duration+' دقيقة'+priceLabel(x.price)}</small></div>${button('history','المواعيد ('+count+')',x.id,'link history')}`
    }
    const title=esc(x.name||nameOf('customers',x.customer)+' · '+x.day+' · '+time(x.start))
    return `<article>${info}<div class="actions">${t==='appointments'||role==='viewer'?'':tool('book','حجز موعد · '+title,x.id)}${fullAccess()||(role==='desk'&&t==='appointments')?tool('edit','تعديل '+title,x.id):''}${fullAccess()?tool('remove','حذف '+title,x.id):''}</div></article>`
  }).join('')
}
function filter(){
  const q=$('#q').value.trim().toLowerCase().replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)%16))
  const number=q.replace(/[ -]/g,'')
  const matches=(name,phone='')=>name.toLowerCase().includes(q) || (!!number && phone.includes(number))
  const list=data[page].filter(x=>{
    if(page!=='appointments')return matches(x.name,x.phone)
    const c=lookup('customers',x.customer)
    return matches(c.name+' '+nameOf('services',x.service),c.phone)
      && (!$('#customer').value||x.customer===Number($('#customer').value))
      && (!$('#day').value||x.day===$('#day').value)
      && (!$('#status').value||x.status===$('#status').value)
      && (!$('#service').value||x.service===Number($('#service').value))
  })
  $('#results').innerHTML=rows(page,list)
  $('#count').textContent=list.length+' نتيجة'
  if(page==='appointments' && $('#customer').value){
    const done=list.filter(a=>a.status==='done')
    $('#count').textContent+=' · المكتمل '+done.length+priceLabel(done.reduce((n,a)=>n+(a.price||0),0))
  }
}
function render(keep=false){
  const filters=keep?[...document.querySelectorAll('.filters input,.filters select')].map(el=>[el.id,el.value]):[]
  $('nav').innerHTML=Object.entries(labels).map(([k,v])=>button(k,icon(k)+v,'',k===page?'current':'')).join('')
  $('#today').textContent=page==='home'?'':fmt(today(),{weekday:'long',day:'numeric',month:'long',year:'numeric'})
  $('h1').textContent=labels[page]
  $('#add').hidden=role==='viewer'||(role==='desk'&&page==='services')
  $('[data-act=hours]').hidden=!fullAccess()
  $('#manage').hidden=role!=='owner'
  $('#report').hidden=!fullAccess()
  $('#add').innerHTML=icon('plus')+'إضافة '+item[page==='home'?'appointments':page]
  if(page==='home'){
    $('#content').innerHTML=dashboard()
    return
  }
  $('#content').innerHTML=`<section><div class="filters"><input autocomplete="off" type="search" id="q" aria-label="بحث" placeholder="${page==='services'?'ابحث باسم الخدمة':'ابحث بالاسم أو الرقم'}">
    ${page==='appointments'?`<input type="date" aria-label="التاريخ" id="day">
    <select id="status" aria-label="الحالة"><option value="">كل الحالات</option>${options(Object.entries(statuses))}</select>
    <select id="customer" aria-label="العميل"><option value="">كل العملاء</option>${options(data.customers.map(x=>[x.id,x.name+(x.phone?' · '+x.phone.slice(-4):'')]))}</select>
    <select id="service" aria-label="الخدمة"><option value="">كل الخدمات</option>${options(choices('services'))}</select>`:''}
    ${button('reset','مسح الفلاتر','','link')}<small id="count"></small></div><div id="results"></div></section>`
  for(const [id,v] of filters)$('#'+id).value=v
  $('.filters').oninput=filter
  filter()
}
// Offer nearby quarter-hour starts without restricting manual entries to a grid.
function availability(day,start,duration,id){
  const busy=data.appointments.filter(a=>a.day===day && active(a) && a.id!==id)
  const range=data.hours[date(day).getDay()]
  const allowed=n=>range && n>=range[0] && n+duration<=range[1]
  const free=n=>allowed(n) &&
    !busy.some(a=>a.start<n+duration && n<a.start+a.duration)
  const slots=[]
  for(let n=Math.ceil(start/15)*15;n<1440 && slots.length<4;n+=15){
    if(n!==start && free(n))slots.push(time(n))
  }
  return {ok:!!free(start),slots,range,within:!!allowed(start)}
}
// Find an actual gap even when a business opens between quarter-hours.
function nextOpening(day,duration,id){
  const d=date(day)
  for(let delta=1;delta<=14;delta++){
    d.setDate(d.getDate()+1)
    if(d.getFullYear()>9999)return null
    const range=data.hours[d.getDay()]
    if(!range)continue
    const target=key(d)
    const appointments=data.appointments.filter(a=>a.id!==id && a.day===target && active(a))
    const start=range[0]===0 && range[1]===1440?540:range[0]
    for(const from of new Set([start,range[0]])){
      let n=from
      for(const a of appointments){
        if(n+duration<=a.start)break
        n=Math.max(n,a.start+a.duration)
      }
      if(n+duration<=range[1])return {day:target,clock:time(n)}
    }
  }
  return null
}
function wireBooking(x){
  const service=$('[name=service]'),day=$('[name=day]'),clock=$('[name=time]'),status=$('[name=status]')
  function refresh(){
    if($('#reload').hidden)$('#error').textContent=''
    const s=Number(service.value)===x.service?x:lookup('services',Number(service.value))
    const panel=$('#slots')
    panel.innerHTML=''
    $('#details').textContent=s?s.duration+' دقيقة'+priceLabel(s.price):''
    if(!s||!day.value||!clock.value||status.value==='cancelled')return
    const [h,m]=clock.value.split(':').map(Number)
    const start=h*60+m
    const {ok,slots,range,within}=availability(day.value,start,s.duration,x.id)
    const retained=x.id && x.status!=='cancelled' && x.day===day.value && x.start===start && x.service===Number(service.value)
    const hint=retained&&!within?'موعد سابق خارج الدوام، يمكن تحديث حالته':!range?'مغلق في هذا اليوم':
      !within?'خارج الدوام · '+time(range[0])+' – '+time(range[1]):
      ok?'ينتهي عند '+time(start+s.duration):
      start+s.duration>1440?'يتجاوز الموعد منتصف الليل':'يتداخل مع موعد آخر'
    panel.innerHTML='<strong class="'+(ok?'free':'busy')+'">'+hint+'</strong>'+
      (slots.length?'<small>أوقات متاحة بعد الوقت المختار</small><div class="times">'+
        slots.map(v=>button('slot',v,v)).join('')+'</div>':'<small>لا توجد اقتراحات لاحقة لهذا اليوم.</small>')
    if(!slots.length&&!ok&&!retained&&day.validity.valid){
      const suggestion=nextOpening(day.value,s.duration,x.id)
      if(suggestion){
        panel.insertAdjacentHTML('beforeend',button('opening',displayDay(suggestion.day)+' · '+suggestion.clock,suggestion.day+'T'+suggestion.clock,'link opening'))
      }else{
        panel.insertAdjacentHTML('beforeend','<small>لم نجد فترة مناسبة خلال الأسبوعين التاليين.</small>')
      }
    }
  }
  for(const el of [service,day,clock,status])el.oninput=refresh
  refresh()
}
function edit(t,id,remove=false,preset={}){
  const x=lookup(t,id)||{}
  editing={t,id,remove}
  $('#error').textContent=''
  $('#dialogTitle').textContent=(remove?'حذف ':id?'تعديل ':'إضافة ')+item[t]
  $('#save').textContent=remove?'تأكيد الحذف':'حفظ'
  $('#save').className=remove?'danger':'primary'
  $('#save').hidden=false
  let html=''
  if(remove){
    html='<p>هل تريد حذف '+esc(x.name||nameOf('customers',x.customer)+' · '+x.day+' · '+time(x.start))+'؟ لا يمكن التراجع عن الحذف.</p>'
  }else if(t==='appointments'){
    const missing=['customers','services'].filter(k=>!data[k].length)
    if(missing.length){
      html='<p>أضف عميلًا وخدمة قبل الحجز.</p>'+missing.filter(k=>fullAccess()||k==='customers').map(k=>button('create','إضافة '+item[k],k,'link')).join('')
      $('#save').hidden=true
    }else{
      html=`<label>العميل<select name="customer" required><option value="">اختر العميل</option>${options(choices('customers'),x.customer??preset.customer)}</select></label>
      <label>الخدمة<select name="service" required><option value="">اختر الخدمة</option>${options(choices('services'),x.service??preset.service)}</select></label>
      <small id="details"></small>
      <div class="pair"><label>التاريخ<input type="date" min="1000-01-01" max="9999-12-31" name="day" value="${x.day||(page==='home'?selected:$('#day')?.value||today())}" required></label>
      <label>الوقت<input type="time" name="time" value="${time(x.start??540)}" required></label></div>
      <div id="slots" aria-live="polite"></div><label>الحالة<select name="status">${options(Object.entries(statuses),x.status||'pending')}</select></label>`
    }
  }else{
    html=`<label>الاسم<input name="name" maxlength="60" required value="${esc(x.name||'')}"></label>`+
    (t==='customers'?`<label>رقم تجريبي<input name="phone" type="tel" dir="ltr" required maxlength="20" value="${esc(x.phone||'')}" placeholder="0000000123"></label>`:
    `<div class="pair"><label>المدة بالدقائق<input type="number" name="duration" min="5" max="480" required value="${x.duration??30}"></label>
    <label>السعر بالليرة التركية<input type="number" name="price" min="0" max="1000000" required value="${x.price??100}"></label></div><small>تسري تغييرات السعر والمدة على الحجوزات الجديدة.</small>`)
  }
  $('#fields').oninput=()=>{
    if($('#reload').hidden)$('#error').textContent=''
  }
  $('#fields').innerHTML=html+'<small class="hint">للتجربة المحلية فقط. لا تدخل بيانات حقيقية.</small>'
  $('#reload').hidden=true
  if(t==='appointments'&&!remove&&$('#details'))wireBooking(x)
  $('dialog').showModal()
  if(remove)$('footer [data-act=close]').focus()
}
const weekDays=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت']
function minutes(value){
  const [h,m]=value.split(':').map(Number)
  return h*60+m
}
function editHours(){
  editing={t:'hours'}
  $('#dialogTitle').textContent='ساعات العمل الأسبوعية'
  $('#save').textContent='حفظ الدوام'
  $('#save').className='primary'
  $('#save').hidden=false
  $('#error').textContent=''
  $('#reload').hidden=true
  $('#fields').innerHTML=`<p>حدّد أيام العمل ووقتي الفتح والإغلاق. الإغلاق عند 00:00 يعني نهاية اليوم. تبقى المواعيد السابقة محفوظة.</p>
    <div class="weekHead"><span>يوم عمل</span><span>من</span><span>إلى</span></div>`+
    data.hours.map((range,i)=>`<div class="workday">
      <label><input type="checkbox" ${range?'checked':''}>${weekDays[i]}</label>
      <input type="time" aria-label="فتح ${weekDays[i]}" required value="${time(range?.[0]??540)}">
      <input type="time" aria-label="إغلاق ${weekDays[i]}" required value="${time((range?.[1]??1020)%1440)}">
    </div>`).join('')
  for(const row of document.querySelectorAll('.workday')){
    const [on,start,end]=row.querySelectorAll('input')
    on.onchange=()=>{start.disabled=end.disabled=!on.checked}
    on.onchange()
  }
  $('dialog').showModal()
}
function readHours(){
  return [...document.querySelectorAll('.workday')].map(row=>{
    const [on,start,end]=row.querySelectorAll('input')
    return on.checked?[minutes(start.value),minutes(end.value)||1440]:null
  })
}
// The startup code lives only in this page's memory. Never put it into URLs or browser storage.
let access='', lastActivity=0, generation=0
const idleLimit=15*60*1000
function lock(message=''){
  generation++
  if($('#grants').open)$('#grants').close()
  if($('#reportBox').open)$('#reportBox').close()
  $('#totals').textContent=''
  clearGrants()
  role='demo'
  access=''
  revision=''
  data=null
  editing=null
  page='home'
  selected=today()
  month=date(selected)
  if($('dialog').open)$('dialog').close()
  for(const selector of ['#fields','#content','#error','#mode','nav'])$(selector).replaceChildren()
  $('#toast').hidden=true
  $('#gate').hidden=false
  $('aside').hidden=$('main').hidden=true
  $('#loginError').textContent=message
  $('#code').value=''
  $('#code').focus()
}
function expire(){
  if(access && Date.now()-lastActivity>=idleLimit){
    lock('قُفل الجدول بعد 15 دقيقة من الخمول.')
    return true
  }
  return false
}
if(typeof window!=='undefined'){
  for(const event of ['pointerdown','keydown','wheel','touchstart']){
    window.addEventListener(event,()=>{if(access&&!expire())lastActivity=Date.now()},{passive:true,capture:true})
  }
  window.addEventListener('pagehide',()=>{if(access)lock()})
  window.addEventListener('focus',checkSession)
  setInterval(checkSession,15000)
}
$('#lock').onclick=()=>lock()
$('#unlock').onsubmit=async e=>{
  e.preventDefault()
  const value=$('#code').value.trim()
  if(!/^[A-Za-z0-9_-]{16,64}$/.test(value)){
    $('#loginError').textContent='تحقق من نسخ الرمز كاملًا.'
    return
  }
  access=value
  lastActivity=Date.now()
  $('#code').value=''
  $('#unlock button').disabled=true
  try{await load()}finally{$('#unlock button').disabled=false}
}
async function api(path='',opts={}){
  if(expire())return false
  const started=generation
  const headers={...opts.headers}
  if(access)headers.Authorization='Bearer '+access
  let res,result
  try{
    res=await fetch('/api'+path,{...opts,headers,credentials:'omit',redirect:'error',signal:AbortSignal.timeout(10000)})
    result=await res.json()
  }catch{
    if(started!==generation)return false
    throw Error(path?'تعذّر تأكيد الحفظ. حدّث الصفحة وتحقق من السجل قبل المحاولة مجددًا.':'تعذّر الاتصال. تأكد من تشغيل الخادم المحلي.')
  }
  if(started!==generation)return false
  if(res.status===401){
    lock(access?'الرمز غير صحيح أو انتهت صلاحيته.':'')
    return false
  }
  if(!res.ok){
    if(res.status===412){
      $('#reload').hidden=false
      $('#save').hidden=true
    }
    throw Error(result.error)
  }
  role=res.headers?.get('x-mawid-role')||'demo'
  revision=res.headers?.get('etag')||''
  data=result
  return true
}
$('dialog').oncancel=e=>{if($('#save').disabled)e.preventDefault()}
$('#editor').onsubmit=async e=>{
  e.preventDefault()
  const {t,id,remove}=editing
  if($('#save').hidden||$('#save').disabled||!$('#reload').hidden)return
  const body=t==='hours'?{hours:readHours()}:Object.fromEntries(new FormData(e.target))
  for(const k of ['price','duration','customer','service'])if(k in body)body[k]=Number(body[k])
  $('#save').disabled=true
  $('#error').textContent=''
  try{
    const saved=await api('/'+t+(id?'/'+id:''),{method:remove?'DELETE':id?'PUT':'POST',headers:{'Content-Type':'application/json','If-Match':revision},body:remove?undefined:JSON.stringify(body)})
    if(!saved)return
    $('dialog').close()
    if(body.day){selected=body.day;month=date(selected)}
    if(t==='appointments'&&!id&&page!=='home')page='appointments'
    render(!!id||t==='hours')
    if(!id&&t==='appointments'&&page==='appointments'){
      $('#day').value=body.day
      filter()
    }
    clearTimeout(timer)
    $('#toast').textContent=remove?'تم الحذف':'تم الحفظ'
    $('#toast').hidden=false
    timer=setTimeout(()=>$('#toast').hidden=true,2300)
  }catch(err){
    $('#error').textContent=err.message
    $('#error').scrollIntoView({block:'center'})
  }finally{
    $('#save').disabled=false
  }
}
$('#add').onclick=()=>{
  const preset=page==='appointments'?{customer:$('#customer').value,service:$('#service').value}:{}
  edit(page==='home'?'appointments':page,null,false,preset)
}
document.onclick=e=>{
  const b=e.target.closest('[data-act]')
  if(!b)return
  const {act,id}=b.dataset
  if(act==='reload')return location.reload()
  if(act==='issue'||act==='revoke')return grants(act==='issue'?'POST':'DELETE',id)
  if(act==='hours')return editHours()
  if(act==='book')return edit('appointments',null,false,{[page.slice(0,-1)]:Number(id)})
  if(act==='history'){
    const field=page.slice(0,-1)
    page='appointments'
    render()
    $('#'+field).value=id
    filter()
    window.scrollTo(0,0)
    return
  }
  if(act==='close'){
    if(!$('#save').disabled)$('dialog').close()
    return
  }
  if(act==='opening'){
    if(!$('#reload').hidden)return
    const [day,clock]=id.split('T')
    $('[name=day]').value=day
    $('[name=time]').value=clock
    $('[name=time]').oninput()
    return
  }
  if(act==='slot'){
    if(!$('#reload').hidden)return
    $('[name=time]').value=id
    $('[name=time]').oninput()
    $('#error').textContent=''
    return
  }
  if(act==='backDay'||act==='forwardDay'){
    const d=date(selected)
    d.setDate(d.getDate()+(act==='backDay'?-1:1))
    if(d.getFullYear()<1000||d.getFullYear()>9999)return
    selected=key(d)
    month=d
  }
  if(act==='create'){ $('dialog').close();return edit(id) }
  if(act==='retry')return load()
  if(act in labels){page=act;window.scrollTo(0,0);return render()}
  if(act==='edit'||act==='remove')return edit(page==='home'?'appointments':page,Number(id),act==='remove')
  if(act==='pick'||act==='today'){
    selected=id||today();month=date(selected)
    if(window.innerWidth<=780)window.scrollTo(0,0)
  }
  if(act==='prev'||act==='next'){
    const d=new Date(month.getFullYear(),month.getMonth()+(act==='prev'?-1:1),1)
    if(d.getFullYear()<1000||d.getFullYear()>9999)return
    month=d
  }
  render()
}
function summarize(list,prefix){
  const counts={confirmed:0,pending:0,done:0,cancelled:0}
  const amounts=new Map()
  let value=0,total=0
  for(const a of list){
    if(!a.day.startsWith(prefix+'-'))continue
    total++
    counts[a.status]++
    if(a.status!=='done')continue
    value+=a.price
    const group=amounts.get(a.service)||{count:0,value:0}
    group.count++
    group.value+=a.price
    amounts.set(a.service,group)
  }
  return {counts,value,total,services:[...amounts].sort((a,b)=>b[1].value-a[1].value)}
}
function showTotals(){
  const prefix=$('#month').value
  if(!fullAccess()||!data)return
  if(!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(prefix)){
    $('#totals').textContent='اختر شهرًا صالحًا.'
    return
  }
  const stats=summarize(data.appointments,prefix)
  if(!stats.total){
    $('#totals').textContent='لا توجد مواعيد في هذا الشهر.'
    return
  }
  const row=(label,value)=>'<div class="bar"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong></div>'
  $('#totals').innerHTML=`<div class="amount"><span>قيمة المكتمل</span><b id="monthValue">${stats.value} ل.ت</b></div>
    ${row('جميع المواعيد',stats.total)}
    ${Object.entries(stats.counts).map(([status,count])=>row(statuses[status],count)).join('')}
    <h3>الخدمات المكتملة</h3>
    ${stats.services.map(([id,group])=>row(nameOf('services',id)+' × '+group.count,group.value+' ل.ت')).join('')||'<small>لا توجد خدمات مكتملة.</small>'}`
}
$('#report').onclick=async()=>{
  if(!fullAccess()||!data)return
  $('#report').disabled=true
  try{
    if(!await api())return
    render(true)
    $('#month').value=selected.slice(0,7)
    showTotals()
    $('#reportBox').showModal()
  }catch(error){
    $('#toast').textContent=error.message
    $('#toast').hidden=false
    clearTimeout(timer)
    timer=setTimeout(()=>$('#toast').hidden=true,4000)
  }finally{$('#report').disabled=false}
}
$('#month').oninput=showTotals
$('#closeReport').onclick=()=>$('#reportBox').close()
$('#reportBox').onclose=()=>{$('#totals').textContent=''}
const roleNames={owner:'المالك',desk:'الاستقبال',viewer:'قراءة فقط',demo:'عرض مؤقت'}
const eventNames={POST:'إضافة',PUT:'تعديل',DELETE:'حذف',issue:'إصدار رمز',revoke:'إلغاء رمز',expired:'انتهاء رمز'}
const descriptions={
  desk:'إضافة عميل وإنشاء المواعيد وتعديلها وإلغاؤها. تظهر آخر أربع خانات من الهاتف فقط، وتُحجب الأسعار.',
  viewer:'عرض الجدول والخدمات دون تعديل، بأسماء عملاء بديلة ودون أرقام هواتف أو أسعار.'
}
function clearGrants(){
  for(const id of ['#issued','#roles','#events'])$(id).innerHTML=''
}
$('#grants').onclose=clearGrants
$('#dismiss').onclick=()=>$('#grants').close()
$('#manage').onclick=()=>{
  clearGrants()
  $('#grants').showModal()
  grants()
}
let grantPending=false
async function grants(method='GET',target=''){
  if(role!=='owner'||grantPending||expire())return
  grantPending=true
  const started=generation
  $('#issued').textContent='جارٍ التحقق…'
  try{
    const r=await fetch('/api/grants'+(target?'/'+target:''),{method,redirect:'error',credentials:'omit',
      headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},signal:AbortSignal.timeout(8000)})
    const result=await r.json()
    if(started!==generation||!$('#grants').open)return
    if(r.status===401)return lock('انتهت صلاحية رمز المالك.')
    if(!r.ok)throw Error()
    $('#issued').innerHTML=result.issued?
      '<strong>رمز '+roleNames[target]+' · يظهر مرة واحدة</strong><code dir="ltr">'+esc(result.issued)+'</code>':
      method==='DELETE'?'أُلغي الرمز.':''
    const localTime=at=>new Date(at).toLocaleTimeString('ar-EG-u-nu-latn',{hour:'2-digit',minute:'2-digit'})
    $('#roles').innerHTML=Object.keys(descriptions).map(k=>{
      const until=result.active[k]
      return `<section><div class="bar"><strong>${roleNames[k]}</strong><small>${until?'حتى '+localTime(until):'لا يوجد رمز نشط'}</small></div>
        <p>${descriptions[k]}</p><div class="bar">${button('issue',until?'استبدال الرمز':'إصدار رمز',k,'primary')}
        ${until?button('revoke','إلغاء الرمز',k,'revoke'):''}</div></section>`
    }).join('')
    $('#events').innerHTML=result.events.map(e=>{
      const action=e.resource==='hours'?'تحديث':eventNames[e.action]
      const resource=labels[e.resource]||roleNames[e.resource]||'ساعات العمل'
      return `<div class="bar"><span>${roleNames[e.role]} · ${action} ${resource}</span><small>${localTime(e.at)}</small></div>`
    }).join('')||'<small>لا توجد عمليات بعد.</small>'
    $('#grants').scrollTop=0
  }catch{
    if(started===generation)$('#issued').textContent='تعذّر تأكيد العملية. أعد فتح اللوحة وراجع الرموز النشطة.'
  }finally{grantPending=false}
}
async function checkSession(){
  if(expire()||!access||fullAccess())return
  const started=generation
  try{
    const result=await fetch('/api/session',{headers:{Authorization:'Bearer '+access},credentials:'omit',
      redirect:'error',signal:AbortSignal.timeout(5000)})
    if(!result.ok)throw Error()
  }catch{
    if(started===generation)lock('تعذّر تأكيد صلاحية الرمز المؤقت. افتح الجدول برمز صالح.')
  }
}
async function load(){
  $('#add').disabled=true
  try{
    if(!await api())return
    $('#gate').hidden=true
    $('aside').hidden=$('main').hidden=false
    $('#lock').hidden=!access
    $('#mode').hidden=false
    $('#mode').textContent=access?roleNames[role]+' · قفل بعد 15 دقيقة خمول':'عرض مؤقت · تُحذف التغييرات عند إيقاف خادم العرض'
    render()
    $('#add').disabled=false
  }catch(e){
    if(!$('#gate').hidden)lock(e.message)
    else $('#content').innerHTML='<p>'+esc(e.message)+'</p>'+button('retry','إعادة المحاولة','','primary')
  }
}
load()