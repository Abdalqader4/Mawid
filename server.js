const http=require('node:http')
const fs=require('node:fs')
const path=require('node:path')
const {openStore,check}=require('./store')

function createServer(store){
  const files=new Map([['/','text/html'],['/style.css','text/css'],['/app.js','text/javascript']])
  return http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
    function json(code,value){
      res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'})
      res.end(JSON.stringify(value))
    }
    try {
      const host='127.0.0.1:'+req.socket.localPort
      check(req.headers.host===host && (!req.headers.origin || req.headers.origin==='http://'+host),'طلب غير مسموح',403)
      if(req.method==='GET' && files.has(req.url)){
        const body=fs.readFileSync(path.join(__dirname,'static',req.url==='/'?'index.html':req.url.slice(1)))
        res.writeHead(200,{'Content-Type':files.get(req.url)+'; charset=utf-8'})
        return res.end(body)
      }
      if(req.url==='/api' && req.method==='GET') return json(200,store.snapshot())
      const route=/^\/api\/(customers|appointments|services)(?:\/([1-9]\d{0,14}))?$/.exec(req.url)
      check(route,'المسار غير موجود',404)
      const id=route[2]?Number(route[2]):null
      check(id===null?req.method==='POST':['PUT','DELETE'].includes(req.method),'عملية غير متاحة',405)
      check(req.headers['content-type']==='application/json','صيغة غير مدعومة',415)
      let body=null
      if(req.method!=='DELETE'){
        let raw=''
        req.setEncoding('utf8')
        for await(const chunk of req){
          raw+=chunk
          check(raw.length<=8192,'حجم الطلب كبير',413)
        }
        try {body=JSON.parse(raw)} catch {check(false,'تعذر قراءة البيانات')}
        check(body!==null,'بيانات ناقصة')
      }
      store.write(route[1],id,body)
      json(200,store.snapshot())
    }catch(e){
      if(!e.status) console.error(e.code || e.name)
      json(e.status||500,{error:e.status?e.message:'تعذّر الوصول إلى البيانات المحلية. أعد المحاولة.'})
    }
  })
}
if(require.main===module){
  const store=openStore()
  const server=createServer(store)
  server.on('error',e=>{console.error(e.code);store.close();process.exitCode=1})
  server.listen(4317,'127.0.0.1',()=>console.log('Mawid | http://127.0.0.1:4317'))
  process.on('SIGINT',()=>server.close(()=>store.close()))
}
module.exports={createServer}