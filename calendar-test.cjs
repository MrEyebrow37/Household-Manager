const assert=require('node:assert/strict')
const handler=require('./api/google/calendar'),callback=require('./api/google/callback')
const origin='https://mulberryhouseholdmanager.vercel.app'
const home='a'.repeat(36),cookie='__Host-meal-oauth'
Object.assign(process.env,{GOOGLE_CLIENT_ID:'client',GOOGLE_CLIENT_SECRET:'test-only',VITE_SUPABASE_PUBLISHABLE_KEY:'test'})
let owner=true,sealed=null,created=0,events=[],expired=false
const meals=[{id:'b'.repeat(32),slot:'Dinner',meal_date:'2026-12-31',batches:2,recipes:{title:'Soup',instructions:'Mix',recipe_ingredients:[{quantity:3,unit:'cups',item_name:'Rice'}]}}]
global.fetch=async (url,opts)=>{
 const body=opts.body instanceof URLSearchParams?null:JSON.parse(opts.body||'null')
 if(url.includes('/rpc/calendar_link')){
 assert.equal(opts.headers['X-Client-Info'],'hearth/'+home)
 if(body.replacement!=null)sealed=body.replacement||null
 return Response.json({home,owner,sealed})
 }
 if(url.includes('/meal_plans?'))return Response.json(meals)
 if(url.includes('oauth2.googleapis.com')){
 if(expired)return Response.json({error:'invalid_grant'},{status:400})
 return Response.json({scope:'https://www.googleapis.com/auth/calendar.app.created',refresh_token:'refreshsecret',access_token:'temp'})
 }
 assert.equal(opts.headers.Authorization,'Bearer temp')
 if(url.endsWith('/calendars')){created++;return Response.json({id:'meal'})}
 if(url.endsWith('/meal'))return Response.json({id:'meal'})
 if(opts.method==='GET')return Response.json({items:events})
 if(opts.method==='POST')events.push(body)
 if(opts.method==='PATCH')Object.assign(events[0],body)
 if(opts.method==='DELETE'){events=[];return new Response(null,{status:204})}
 return Response.json({})
}
function mock(){return {setHeader(k,v){this[k]=v},status(n){this.n=n;return this},json(j){this.data=j},redirect(n,url){this.url=url},end(){}}}
async function post(action){
 const r=mock();await handler({body:{action,home},method:'POST',headers:{authorization:'Bearer test',origin}},r);return r.data
}
async function connect(invalid=false){
 const r=mock()
 await handler({body:{action:'connect',home},method:'POST',headers:{authorization:'Bearer test',origin}},r)
 const url=new URL(r.data.url)
 assert.equal(url.searchParams.get('code_challenge_method'),'S256')
 const c=mock()
 await callback({cookies:{[cookie]:r['Set-Cookie'].split(';')[0].split('=')[1]},query:{code:'mock',state:invalid?'wrong':url.searchParams.get('state')}},c)
 assert(c.url.endsWith(invalid?'failed':'connected'))
}
;(async()=>{
 await connect(true);assert.equal(created,0)
 await connect();assert(!sealed.includes('refreshsecret'))
 await connect();assert.equal(created,1)
 owner=false;assert.equal((await post('disconnect')).error,'access')
 assert.equal((await post('connect')).error,'access')
 assert.equal((await post('sync')).count,1)
 await post('sync');assert.equal(events.length,1)
 assert.match(events[0].description,/6 cups Rice/);assert.equal(events[0].end.date,'2027-01-01')
 meals[0].meal_date='2027-01-04';await post('sync');assert.equal(events[0].start.date,'2027-01-04')
 meals.pop();await post('sync');assert.equal(events.length,0)
 expired=true;assert.equal((await post('sync')).error,'reconnect')
 owner=true;await post('disconnect');assert.equal(sealed,null)
 console.log('Calendar tests passed')
})()
