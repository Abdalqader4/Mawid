const {randomBytes}=require('node:crypto')
const {check}=require('./store')

function permissions(owner,now=Date.now){
  // Only the latest code for each role is valid. Restarting drops all grants.
  const grants=new Map()
  const events=[]
  function record(role,action,resource){
    events.unshift({at:now(),role,action,resource})
    if(events.length>40)events.pop()
  }
  function cleanup(){
    for(const [role,item] of grants){
      if(item.until<=now()){
        grants.delete(role)
        record('owner','expired',role)
      }
    }
  }
  function identify(header){
    if(!owner)return 'demo'
    cleanup()
    if(header==='Bearer '+owner)return 'owner'
    for(const [role,item] of grants){
      if(header==='Bearer '+item.code)return role
    }
    check(false,'أدخل رمزًا صالحًا أو اطلب رمزًا جديدًا من المالك.',401)
  }
  function manage(actor,method,target){
    check(actor==='owner','هذه العملية للمالك فقط.',403)
    cleanup()
    let issued
    if(method==='GET')check(!target,'مسار غير صالح',404)
    else{
      check(['POST','DELETE'].includes(method) && ['desk','viewer'].includes(target),'طلب غير صالح',400)
      if(method==='POST'){
        issued=randomBytes(18).toString('base64url')
        grants.set(target,{code:issued,until:now()+3600000})
        record(actor,'issue',target)
      }else{
        grants.delete(target)
        record(actor,'revoke',target)
      }
    }
    const active=Object.fromEntries([...grants].map(([role,grant])=>[role,grant.until]))
    return {active,events:events.slice(),issued}
  }
  return {identify,manage,record}
}
function authorize(role,method,table){
  if(role==='owner'||role==='demo')return
  const ok=role==='desk' && (table==='customers' && method==='POST' ||
    table==='appointments' && ['POST','PUT'].includes(method))
  check(ok,'لا تسمح صلاحيتك بهذه العملية.',403)
}
function visible(snapshot,role){
  if(role==='owner'||role==='demo')return snapshot
  const {customers,appointments,services,hours}=snapshot
  return {
    hours,
    customers:customers.map(({id,name,phone})=>role==='desk'?
      {id,name,phone:'••••'+phone.slice(-4)}:{id,name:'عميل '+id,phone:''}),
    services:services.map(({id,name,duration})=>({id,name,duration})),
    appointments:appointments.map(({id,customer,service,day,start,duration,status})=>
      ({id,customer,service,day,start,duration,status}))
  }
}
module.exports={permissions,authorize,visible}