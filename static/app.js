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
 prev:'M9 5l7 7-7 7',next:'M15 5l-7 7 7 7'
}
const icon=k=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${shapes[k]}"/></svg>`
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const pad=n=>String(n).padStart(2,'0')
const key=d=>[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')
const date=s=>new Date(s+'T12:00:00')
const fmt=(s,opt)=>date(s).toLocaleDateString('ar-EG-u-nu-latn',opt)
const time=n=>pad(Math.floor(n/60))+':'+pad(n%60)
const today=()=>key(new Date())
let data, page='home', selected=today(), month=date(selected), editing, timer
const lookup=(t,id)=>data[t].find(x=>x.id===id)
const nameOf=(t,id)=>lookup(t,id).name
const options=(list,value)=>list.map(([k,v])=>`<option value="${k}" ${String(k)===String(value)?'selected':''}>${esc(v)}</option>`).join('')
const choices=t=>data[t].map(x=>[x.id,x.name+(x.phone?' · '+x.phone:'')])
const button=(action,caption,id='',cls='')=>`<button type="button" data-act="${action}" data-id="${id}" class="${cls}">${caption}</button>`
const tool=(act,label,id='')=>`<button type="button" data-act="${act}" data-id="${id}" aria-label="${label}" title="${label}">${icon(act)}</button>`
const active=a=>a.status!=='cancelled'
function calendar(){
  const y=month.getFullYear(),m=month.getMonth()
  const days=new Set(data.appointments.filter(active).map(a=>a.day))
  let cells='<span></span>'.repeat((new Date(y,m,1).getDay()+1)%7)
  for(let i=1;i<=new Date(y,m+1,0).getDate();i++){
    const day=key(new Date(y,m,i))
    cells+=button('pick',i,day,[day===selected?'chosen':'',days.has(day)?'dot':'',day===today()?'now':''].join(' '))
  }
  return `<section class="calendar"><div class="bar">${tool('prev','الشهر السابق')}<h3>${fmt(key(month),{month:'long',year:'numeric'})}</h3>${tool('next','الشهر التالي')}</div>
    <div class="days">${['س','ح','ن','ث','ر','خ','ج'].map(d=>'<small>'+d+'</small>').join('')}${cells}</div>
    <div class="bar"><small>● يوم فيه مواعيد</small>${button('today','اليوم','','link')}</div></section>`
}
function dashboard(){
  const list=data.appointments.filter(a=>a.day===selected)
  const done=list.filter(a=>a.status==='done')
  const cards=[
    ['appointments','المواعيد غير الملغاة',list.filter(active).length],
    ['pending','بانتظار التأكيد',list.filter(a=>a.status==='pending').length],
    ['done','مواعيد مكتملة',done.length],
    ['cash','قيمة المكتمل',done.reduce((sum,a)=>sum+a.price,0)+' ل.ت']
  ]
  const serviceList=data.services.map(s=>[s.name,list.filter(a=>active(a)&&a.service===s.id).length]).filter(x=>x[1]).sort((a,b)=>b[1]-a[1])
  return `<div class="bar heading"><h2>${selected===today()?'اليوم، ':''}${fmt(selected,{day:'numeric',month:'long',year:'numeric'})}</h2></div>
  <div class="stats">${cards.map(([k,t,v])=>`<section><i class="${k}">${icon(k)}</i><div><small>${t}</small><b>${v}</b></div></section>`).join('')}</div>
  <div class="layout"><section class="schedule"><div class="bar"><h2>جدول اليوم المحدد</h2>${button('appointments','كل المواعيد ←','','link')}</div>
    ${rows('appointments',list)}</section>
  <div>${calendar()}<section class="mix"><h3>حجوزات اليوم حسب الخدمة</h3>
    ${serviceList.map(([n,c])=>`<div class="bar"><span>${esc(n)}</span><b>${c}</b></div>`).join('')||'<small>لا توجد حجوزات</small>'}</section></div></div>`
}
function rows(t,list){
  if(!list.length)return `<div class="empty">${icon(t)}<h3>لا توجد نتائج</h3>${page==='home'?'أضف موعدًا أو اختر يومًا آخر.':'جرّب تغيير البحث أو أضف سجلًا جديدًا.'}</div>`
  return list.map(x=>{
    let info=''
    if(t==='appointments'){
      const name=nameOf('customers',x.customer)
      info=`<div class="when"><b dir="ltr">${time(x.start)}</b><small>${page==='home'?x.duration+' د':x.day}</small></div>
      <i class="avatar tone${x.customer%4}">${esc(name[0])}</i>
      <div class="grow"><strong>${esc(name)}</strong><small>${esc(nameOf('services',x.service))} · ${x.price} ل.ت</small></div>
      <span class="pill ${x.status}">${statuses[x.status]}</span>`
    }else{
      const count=data.appointments.filter(a=>a[t.slice(0,-1)]===x.id).length
      info=`<i class="avatar tone${x.id%4}">${x.phone?esc(x.name[0]):icon(t)}</i><div class="grow"><strong>${esc(x.name)}</strong><small><bdi dir="ltr">${x.phone||''}</bdi>${x.phone?'':x.duration+' دقيقة · '+x.price+' ل.ت'}</small></div><small>${count} مواعيد</small>`
    }
    return `<article>${info}<div class="actions">${tool('edit','تعديل',x.id)}${tool('remove','حذف',x.id)}</div></article>`
  }).join('')
}
function filter(){
  const q=$('#q').value.trim().toLowerCase()
  const list=data[page].filter(x=>{
    if(page!=='appointments')return [x.name,x.phone||''].join(' ').toLowerCase().includes(q)
    const c=lookup('customers',x.customer)
    return [c.name,c.phone,nameOf('services',x.service)].join(' ').toLowerCase().includes(q)
      && (!$('#day').value||x.day===$('#day').value)
      && (!$('#status').value||x.status===$('#status').value)
      && (!$('#service').value||x.service===Number($('#service').value))
  })
  $('#results').innerHTML=rows(page,list)
  $('#count').textContent=list.length+' نتيجة'
}
function render(keep=false){
  const filters=keep?[...document.querySelectorAll('.filters input,.filters select')].map(el=>[el.id,el.value]):[]
  $('nav').innerHTML=Object.entries(labels).map(([k,v])=>button(k,icon(k)+v,'',k===page?'current':'')).join('')
  $('#today').textContent=fmt(today(),{weekday:'long',day:'numeric',month:'long',year:'numeric'})
  $('h1').textContent=labels[page]
  $('#add').innerHTML=icon('plus')+'إضافة '+item[page==='home'?'appointments':page]
  if(page==='home'){
    $('#content').innerHTML=dashboard()
    return
  }
  $('#content').innerHTML=`<section><div class="filters"><input type="search" id="q" aria-label="بحث" placeholder="${page==='services'?'ابحث باسم الخدمة':'ابحث بالاسم أو الرقم'}">
    ${page==='appointments'?`<input type="date" aria-label="التاريخ" id="day">
    <select id="status" aria-label="الحالة"><option value="">كل الحالات</option>${options(Object.entries(statuses))}</select>
    <select id="service" aria-label="الخدمة"><option value="">كل الخدمات</option>${options(choices('services'))}</select>`:''}
    ${button('reset','مسح الفلاتر','','link')}<small id="count"></small></div><div id="results"></div></section>`
  for(const [id,v] of filters)$('#'+id).value=v
  $('.filters').oninput=filter
  filter()
}
function edit(t,id,remove=false){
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
      html='<p>أضف عميلًا وخدمة قبل الحجز.</p>'+missing.map(k=>button('create','إضافة '+item[k],k,'link')).join('')
      $('#save').hidden=true
    }else{
      html=`<label>العميل<select name="customer" required><option value="">اختر العميل</option>${options(choices('customers'),x.customer)}</select></label>
      <label>الخدمة<select name="service" required><option value="">اختر الخدمة</option>${options(choices('services'),x.service)}</select></label>
      <small id="details"></small>
      <div class="pair"><label>التاريخ<input type="date" name="day" value="${x.day||(page==='home'?selected:$('#day')?.value||today())}" required></label>
      <label>الوقت<input type="time" name="time" value="${time(x.start??540)}" required></label></div>
      <label>الحالة<select name="status">${options(Object.entries(statuses),x.status||'pending')}</select></label>`
    }
  }else{
    html=`<label>الاسم<input name="name" maxlength="60" required value="${esc(x.name||'')}"></label>`+
    (t==='customers'?`<label>رقم تجريبي<input name="phone" type="tel" dir="ltr" required maxlength="20" value="${x.phone||''}" placeholder="0000000123"></label>`:
    `<div class="pair"><label>المدة بالدقائق<input type="number" name="duration" min="5" max="480" required value="${x.duration??30}"></label>
    <label>السعر بالليرة التركية<input type="number" name="price" min="0" max="1000000" required value="${x.price??100}"></label></div><small>تسري تغييرات السعر والمدة على الحجوزات الجديدة.</small>`)
  }
  $('#fields').innerHTML=html+'<small class="hint">للتجربة المحلية فقط. لا تدخل بيانات حقيقية.</small>'
  if($('#details')){
    const service=$('[name=service]')
    service.onchange=()=>{
      const s=Number(service.value)===x.service?x:lookup('services',Number(service.value))
      $('#details').textContent=s?s.duration+' دقيقة · '+s.price+' ل.ت':''
    }
    service.onchange()
  }
  $('dialog').showModal()
}
async function api(path='',opts={}){
  const res=await fetch('/api'+path,opts).catch(()=>{throw Error('تعذّر الاتصال. تأكد من تشغيل الخادم المحلي.')})
  const result=await res.json()
  if(!res.ok)throw Error(result.error)
  data=result
}
$('#editor').onsubmit=async e=>{
  e.preventDefault()
  const {t,id,remove}=editing
  if($('#save').hidden||$('#save').disabled)return
  const body=Object.fromEntries(new FormData(e.target))
  for(const k of ['price','duration','customer','service'])if(k in body)body[k]=Number(body[k])
  $('#save').disabled=true
  try{
    await api('/'+t+(id?'/'+id:''),{method:remove?'DELETE':id?'PUT':'POST',headers:{'Content-Type':'application/json'},body:remove?undefined:JSON.stringify(body)})
    $('dialog').close()
    if(body.day){selected=body.day;month=date(selected)}
    render(!!id)
    clearTimeout(timer)
    $('#toast').textContent=remove?'تم الحذف':'تم الحفظ'
    $('#toast').hidden=false
    timer=setTimeout(()=>$('#toast').hidden=true,2300)
  }catch(err){$('#error').textContent=err.message}
  finally{$('#save').disabled=false}
}
$('#add').onclick=()=>edit(page==='home'?'appointments':page)
document.onclick=e=>{
  const b=e.target.closest('[data-act]')
  if(!b)return
  const {act,id}=b.dataset
  if(act==='close')return $('dialog').close()
  if(act==='create'){ $('dialog').close();return edit(id) }
  if(act==='retry')return load()
  if(act in labels){page=act;return render()}
  if(act==='edit'||act==='remove')return edit(page==='home'?'appointments':page,Number(id),act==='remove')
  if(act==='pick'||act==='today'){selected=id||today();month=date(selected)}
  if(act==='prev'||act==='next')month=new Date(month.getFullYear(),month.getMonth()+(act==='prev'?-1:1),1)
  render()
}
async function load(){
  $('#add').disabled=true
  try{await api();render();$('#add').disabled=false}
  catch(e){$('#content').innerHTML='<p>'+esc(e.message)+'</p>'+button('retry','إعادة المحاولة','','primary')}
}
load()