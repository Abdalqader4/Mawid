const { DatabaseSync } = require('node:sqlite')
const { join } = require('node:path')
const { mkdirSync } = require('node:fs')

function check(ok, message, status=400) {
  if (!ok) throw Object.assign(new Error(message), {status})
}
function dateKey(d=new Date()) {
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
}
function openStore(file=join(__dirname,'data','mawid.db')) {
  mkdirSync(join(__dirname,'data'),{recursive:true})
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA temp_store=MEMORY;
    CREATE TABLE IF NOT EXISTS customers(
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL UNIQUE);
    CREATE TABLE IF NOT EXISTS services(
      id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, duration INTEGER NOT NULL, price INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS appointments(
      id INTEGER PRIMARY KEY, customer INTEGER NOT NULL REFERENCES customers(id),
      service INTEGER NOT NULL REFERENCES services(id), day TEXT NOT NULL, start INTEGER NOT NULL,
      duration INTEGER NOT NULL, price INTEGER NOT NULL, status TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS schedule ON appointments(day,start);
    CREATE TABLE IF NOT EXISTS meta(seed INTEGER);
  `)
  const all = sql => db.prepare(sql).all()
  const get = (sql,...args) => db.prepare(sql).get(...args)
  const run = (sql,...args) => db.prepare(sql).run(...args)
  function snapshot(){
    return {
      customers:all('SELECT * FROM customers ORDER BY name'),
      services:all('SELECT * FROM services ORDER BY name'),
      appointments:all('SELECT * FROM appointments ORDER BY day,start,id')
    }
  }
  function mutate(table,id,b) {
    check(['customers','services','appointments'].includes(table),'قسم غير معروف',404)
    const old = id===null ? null : get('SELECT * FROM '+table+' WHERE id=?',id)
    check(id===null || old,'لم يعد السجل موجودًا. حدّث الصفحة.',404)
    if(b===null){
      check(old,'اختر سجلًا للحذف')
      if(table!=='appointments'){
        const field = table==='customers'?'customer':'service'
        check(!get('SELECT 1 FROM appointments WHERE '+field+'=?',id),
          'هذا السجل مرتبط بمواعيد. عدّل ارتباطها أو احذفها أولًا.',409)
      }
      run('DELETE FROM '+table+' WHERE id=?',id)
      return
    }
    check(b && typeof b==='object' && !Array.isArray(b),'بيانات غير صالحة')
    let fields
    if(table==='appointments'){
      const {customer,service,day,time,status}=b
      check(Number.isSafeInteger(customer) && get('SELECT 1 FROM customers WHERE id=?',customer),'اختر عميلًا موجودًا')
      const item=Number.isSafeInteger(service) && get('SELECT * FROM services WHERE id=?',service)
      check(item,'اختر خدمة موجودة')
      check(typeof day==='string' && /^[1-9]\d{3}-\d\d-\d\d$/.test(day) &&
        dateKey(new Date(day+'T12:00:00'))===day,'أدخل تاريخًا صحيحًا')
      check(typeof time==='string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time),'أدخل وقتًا صحيحًا')
      const start=Number(time.slice(0,2))*60+Number(time.slice(3))
      const {duration,price}=old?.service===service ? old : item
      check(start+duration<=1440,'يجب أن ينتهي الموعد قبل منتصف الليل أو عنده')
      check(['pending','confirmed','done','cancelled'].includes(status),'حالة غير صالحة')
      if(status!=='cancelled'){
        check(!get(`SELECT 1 FROM appointments WHERE day=? AND status!='cancelled'
          AND id!=? AND start<? AND start+duration>?`, day,id??-1,start+duration,start),
          'يتداخل الوقت مع موعد آخر. اختر وقتًا مختلفًا.',409)
      }
      fields={customer,service,day,start,duration,price,status}
    } else {
      const name=typeof b.name==='string' && b.name.trim()
      check(name && name.length<=60,'أدخل اسمًا من ١ إلى ٦٠ حرفًا')
      if(table==='services'){
        const {duration,price}=b
        check(Number.isInteger(duration)&&duration>=5&&duration<=480,'المدة من ٥ إلى ٤٨٠ دقيقة كاملة')
        check(Number.isInteger(price)&&price>=0&&price<=1000000,'السعر عدد صحيح بين صفر ومليون')
        check(!get('SELECT 1 FROM services WHERE name=? AND id!=?',name,id??-1),'اسم الخدمة مستخدم',409)
        fields={name,duration,price}
      }else{
        const phone=typeof b.phone==='string' && b.phone.replace(/[ -]/g,'')
        check(phone && /^\+?[0-9]{7,15}$/.test(phone),'أدخل رقمًا تجريبيًا من ٧ إلى ١٥ رقمًا')
        check(!get('SELECT 1 FROM customers WHERE phone=? AND id!=?',phone,id??-1),'الرقم مسجّل لعميل آخر',409)
        fields={name,phone}
      }
    }
    const keys=Object.keys(fields)
    if(old) run('UPDATE '+table+' SET '+keys.map(k=>k+'=?').join(',')+' WHERE id=?',...Object.values(fields),id)
    else return run('INSERT INTO '+table+' ('+keys.join(',')+') VALUES ('+keys.map(()=>'?').join(',')+')',...Object.values(fields)).lastInsertRowid
  }
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE')
    try { const result=fn(); db.exec('COMMIT'); return result }
    catch(e){ db.exec('ROLLBACK'); throw e }
  }
  transaction(()=>{
    if(get('SELECT * FROM meta')) return
    const people=['ليان سالم','نور علي','هالة ناصر','ريم عمر','سارة عادل','مها حسن','جنى سمير','لينا خالد']
      .map((name,i)=>mutate('customers',null,{name,phone:'000000000'+i}))
    const menu=[['قص وتصفيف',45,180],['عناية بالبشرة',60,250],['تسريح شعر',30,120],['عناية بالأظافر',40,150]]
      .map(([name,duration,price])=>mutate('services',null,{name,duration,price}))
    for(const offset of [-2,-1,0,1,2,4,6,9]){
      const date=new Date()
      date.setDate(date.getDate()+offset)
      const times=['09:00','10:15','11:30','13:00','15:30','17:00']
      times.slice(0,offset===0?6:2+Math.abs(offset)%3).forEach((time,i)=>{
        const status=offset<0?'done':offset===0?['done','done','confirmed','pending','confirmed','cancelled'][i]:i?'confirmed':'pending'
        mutate('appointments',null,{customer:people[(i+offset+8)%8],service:menu[i%4],day:dateKey(date),time,status})
      })
    }
    run('INSERT INTO meta VALUES(1)')
  })
  return {snapshot,write:(...args)=>transaction(()=>mutate(...args)),close:()=>db.close()}
}
module.exports={openStore,dateKey,check}