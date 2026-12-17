import {chromium} from "playwright"
import {readFileSync} from "node:fs"
import assert from "node:assert/strict"
const browser=await chromium.launch({executablePath:"/usr/bin/chromium",args:["--no-sandbox"]})
try{
const p=await browser.newPage({viewport:{width:375,height:790}})
const cd=await p.context().newCDPSession(p)
await cd.send("WebAuthn.enable")
await cd.send("WebAuthn.addVirtualAuthenticator",{options:{protocol:"ctap2",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}})
const host="mulberryhouseholdmanager.vercel.app"
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url')
const user={id:"test",email:"test@example.invalid"}
const exp=Math.floor(Date.now()/1000)+3600
const session={user,access_token:enc({alg:"HS256"})+'.'+enc({sub:'test',session_id:"test",aal:'aal1',exp})+'.AAAA',refresh_token:'test',expires_at:exp,expires_in:3600,token_type:'bearer'}
let keys=[],signed=false
p.setDefaultTimeout(4500)
p.on("pageerror",console.error)
await p.route("**/*",route=>{
 const req=route.request(),u=new URL(req.url()),path=u.pathname
 if(u.hostname===host)return route.fulfill({path:"dist"+(path==="/" ? "/index.html":path)})
 let json=[]
 if(path.endsWith('/user'))json=user
 if(path.endsWith('/passkeys'))json=keys
 if(path.endsWith('/registration/options'))json={challenge_id:'a',options:{rp:{name:"Test",id:host},challenge:enc("12345678901234567890"),user:{id:enc("abc"),name:user.email,displayName:"Test"},pubKeyCredParams:[{alg:-7,type:"public-key"}],authenticatorSelection:{residentKey:"required",userVerification:"required"}}}
 if(path.endsWith('/registration/verify')){assert(req.postDataJSON().credential.response.attestationObject);json={id:"key",created_at:new Date().toISOString()};keys=[json]}
 if(path.endsWith('/authentication/options'))json={challenge_id:"b",options:{rpId:host,challenge:enc("09876543210987654321"),userVerification:"required"}}
 if(path.endsWith('/authentication/verify')){assert(req.postDataJSON().credential.response.signature);signed=true;json=session}
 if(req.method()==="DELETE")keys=[]
 return route.fulfill({json})
})
await p.goto("https://"+host)
await p.evaluate(s=>localStorage.setItem("sb-njoktedmhbhhjdrxdiwr-auth-token",JSON.stringify(s)),session)
await p.reload()
const click=name=>p.getByRole('button',{name,exact:true}).click()
await click("Security")
await click("Add passkey")
await p.getByText("Passkey 1").waitFor()
await click("Close")
await click("Sign out")
await click("Sign in with a passkey")
await click("Security")
assert(signed)
p.once("dialog",d=>d.accept())
await click("Remove")
await p.getByText("Passkey removed.").waitFor()
await click("Close")
await p.evaluate(()=>localStorage.setItem("hearth-activity-test","1"))
await p.reload()
await p.getByText('Welcome home').waitFor()
console.log("Virtual registration, sign-in, removal, idle logout passed")
}finally{await browser.close()}
