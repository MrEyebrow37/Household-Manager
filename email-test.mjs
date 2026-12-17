import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']})
try{
for(const status of [429,200]){
const p=await b.newPage()
let requests=0
await p.route('**/*',route=>{
const url=new URL(route.request().url())
if(url.hostname==='mulberryhouseholdmanager.vercel.app')return route.fulfill({path:'dist'+(url.pathname==='/'?'/index.html':url.pathname)})
if(url.pathname.endsWith('/otp')){requests++;return route.fulfill({status,json:status===429?{code:429,error_code:'over_email_send_rate_limit',msg:'email rate limit exceeded'}:{}})}
return route.abort()
})
await p.goto('https://mulberryhouseholdmanager.vercel.app/')
await p.fill('[name=email]','test@example.invalid')
await p.locator('form button').click()
await p.getByText(status===429?/email limit/:/Check your inbox/).waitFor({timeout:2500})
assert(await p.locator('form button').isDisabled())
await p.reload()
await p.getByText(/Please wait/).waitFor({timeout:2500})
assert.equal(requests,1)
console.log(status,'passed')
}
}finally{await b.close()}
