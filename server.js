const http=require('node:http')
const fs=require('node:fs')
const path=require('node:path')
const {openStore,check}=require('./store')

const {permissions,authorize,visible}=require('./permissions')
function createServer(store,access='',now=Date.now){
  if(!store.transient && !/^[A-Za-z0-9_-]{16,64}$/.test(access)){
    throw new Error('A startup code is required for persistent storage')
  }
  // Each server process owns one schedule. Invalidate stale tabs, including after a restart.
  const instance=require('node:crypto').randomUUID()
  const policy=permissions(access,now)
  let revision=0
  const etag=()=>'"'+instance+'-'+revision+'"'
  const files=new Map([['/','text/html'],['/style.css','text/css'],['/app.js','text/javascript']])
  return http.createServer({requestTimeout:15000,headersTimeout:10000,maxHeaderSize:8192},async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
    function json(code,value){
      if(code===200)res.setHeader('ETag',etag())
      res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'})
      res.end(JSON.stringify(value))
    }
    try {
      const host='127.0.0.1:'+req.socket.localPort
      check(req.headers.host===host && (!req.headers.origin || req.headers.origin==='http://'+host),'طلب غير مسموح',403)
      check(!req.url.startsWith('/api') || !req.headers['sec-fetch-site'] || ['none','same-origin'].includes(req.headers['sec-fetch-site']),'طلب خارجي غير مسموح',403)
      if(req.method==='GET' && req.url==='/favicon.ico'){
        res.writeHead(204)
        return res.end()
      }
      if(req.method==='GET' && files.has(req.url)){
        const body=fs.readFileSync(path.join(__dirname,'static',req.url==='/'?'index.html':req.url.slice(1)))
        res.writeHead(200,{'Content-Type':files.get(req.url)+'; charset=utf-8'})
        return res.end(body)
      }
      let role
      if(req.url.startsWith('/api')){
        role=policy.identify(req.headers.authorization)
        res.setHeader('X-Mawid-Role',role)
        res.setHeader('X-Mawid-Mode',access?'locked':'temporary')
      }
      if(req.url==='/api/session' && req.method==='GET')return json(200,{role})
      const grants=/^\/api\/grants(?:\/(desk|viewer))?$/.exec(req.url)
      if(grants){
        check(!req.headers['transfer-encoding']&&!Number(req.headers['content-length']),'الطلب لا يقبل بيانات')
        if(req.method!=='GET')check(req.headers['content-type']==='application/json','صيغة غير مدعومة',415)
        return json(200,policy.manage(role,req.method,grants[1]))
      }
      if(req.url==='/api' && req.method==='GET')return json(200,visible(store.snapshot(),role))
      const route=/^\/api\/(customers|appointments|services|hours)(?:\/([1-9]\d{0,14}))?$/.exec(req.url)
      check(route,'المسار غير موجود',404)
      authorize(role,req.method,route[1])
      const id=route[2]?Number(route[2]):null
      if(route[1]==='hours')check(id===null,'المسار غير موجود',404)
      check(id===null?req.method==='POST':['PUT','DELETE'].includes(req.method),'عملية غير متاحة',405)
      check(req.headers['content-type']==='application/json','صيغة غير مدعومة',415)
      check(Number(req.headers['content-length']||0)<=8192,'حجم الطلب كبير',413)
      check(req.method!=='DELETE'||(!req.headers['transfer-encoding']&&!Number(req.headers['content-length'])),'طلب حذف غير صالح')
      let body=null
      if(req.method!=='DELETE'){
        let raw=''
        req.setEncoding('utf8')
        for await(const chunk of req){
          raw+=chunk
          check(Buffer.byteLength(raw)<=8192,'حجم الطلب كبير',413)
        }
        try {body=JSON.parse(raw)} catch {check(false,'تعذر قراءة البيانات')}
        check(body!==null,'بيانات ناقصة')
      }
      // Check after awaiting the request body so concurrent requests cannot both pass.
      // Re-check after the asynchronous read in case the owner revoked the code.
      policy.identify(req.headers.authorization)
      check(req.headers['if-match']===etag(),'تغيّرت البيانات. حدّث الصفحة وراجع آخر التعديلات قبل الحفظ.',412)
      store.write(route[1],id,body)
      revision++
      policy.record(role,req.method,route[1])
      json(200,visible(store.snapshot(),role))
    }catch(e){
      if(!e.status) console.error(e.code || e.name)
      json(e.status||500,{error:e.status?e.message:'تعذّر الوصول إلى البيانات المحلية. أعد المحاولة.'})
    }
  })
}
if(require.main===module){
  // Finish binding before opening the database so a second launch cannot seed it.
  const temporary=process.argv[2]==='--demo'
  const port=temporary?4318:4317
  const access=temporary?'':require('node:crypto').randomBytes(12).toString('base64url')
  let store
  const server=createServer({
    transient:temporary,
    snapshot:()=>store.snapshot(),
    write:(...args)=>store.write(...args)
  },access)
  server.on('error',e=>{console.error(e.code);process.exitCode=1})
  server.listen(port,'127.0.0.1',()=>{
    try{
      store=openStore(temporary?':memory:':undefined)
      console.log('Mawid | http://127.0.0.1:'+port)
      if(temporary)console.log('Temporary synthetic demo. All changes disappear on exit.')
      else console.log('Local unlock code (keep private):',access)
    }catch(e){
      console.error('Cannot open local database. Check data folder and permissions.', e.code)
      process.exitCode=1
      server.close()
    }
  })
  process.once('SIGINT',()=>server.close(()=>store?.close()))
}
module.exports={createServer}