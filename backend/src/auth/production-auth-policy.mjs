// Shared production session presentation policy. Route ingress is in student-release-policy.mjs.
// trustedTls must be established by a reviewed ingress boundary, never a client header.
// A native client header is a transport convention, not device attestation.
// Persist transport on session families before using this policy; reject unbound legacy sessions.
// Caller provides remaining lifetime of the stored session family, never client input.
function deny(){throw Object.assign(new Error('Authentication transport denied'),{code:'TRANSPORT_DENIED',status:403});}
export function productionTransport(headers, policy, trustedTls){
  if(trustedTls!==true||!headers||!policy)deny();
  const contentType=headers['content-type'];
  if(typeof contentType!=='string'||!/^application\/json(?:\s*;|$)/i.test(contentType))deny();
  const kind=headers['x-iqraverse-client'];
  if(kind==='web'){
    // Canonical HTTPS DNS origin only, no port/path/query/userinfo.
    if(typeof policy.webOrigin!=='string'||!/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(policy.webOrigin)||headers.origin!==policy.webOrigin||
       headers['x-iqraverse-csrf']!=='1'||headers['sec-fetch-site']==='cross-site')deny();
    return 'web';
  }
  if(kind==='native'&&policy.nativeEnabled===true&&headers.origin===undefined&&headers.cookie===undefined&&
     !Object.keys(headers).some(k=>k.toLowerCase().startsWith('sec-fetch-')))return 'native';
  deny();
}
export function assertSessionTransport(stored,requested){
  if(!['web','native'].includes(stored)||stored!==requested)deny();
}
export function sessionPresentation(session,stored,requested,remainingFamilyMs){
  assertSessionTransport(stored,requested);
  if(!session||typeof session.accessToken!=='string'||!session.accessToken||
     typeof session.refreshToken!=='string'||!/^[a-f0-9]{64}$/.test(session.refreshToken)||
     !Number.isInteger(session.expiresIn)||session.expiresIn<=0||!session.user||
     !Number.isInteger(remainingFamilyMs)||remainingFamilyMs<=0||remainingFamilyMs>7*24*60*60*1000)deny();
  const {accessToken,expiresIn,user,refreshToken}=session;
  const body={accessToken,expiresIn,user};
  if(requested==='native')return {body:{...body,refreshToken},cookie:null};
  return {body,cookie:{name:'iqraverse_refresh',value:refreshToken,options:{httpOnly:true,secure:true,sameSite:'strict',path:'/api/v1/auth',maxAge:remainingFamilyMs}}};
}
function selfTest(){
  let n=0;
  const equal=(a,b)=>{if(a!==b)throw new Error('Policy test failed');n++;};
  const rejects=(fn)=>{try{fn();}catch(e){equal(e.code,'TRANSPORT_DENIED');return;}throw new Error('Expected denial');};
  const policy={webOrigin:'https://web.example.com',nativeEnabled:true};
  const web={'content-type':'application/json','x-iqraverse-client':'web',origin:policy.webOrigin,'x-iqraverse-csrf':'1'};
  const native={'content-type':'application/json','x-iqraverse-client':'native'};
  equal(productionTransport(web,policy,true),'web');
  equal(productionTransport(native,policy,true),'native');
  rejects(()=>productionTransport({...native,origin:'https://web.example.com'},policy,true));
  rejects(()=>productionTransport({...native,cookie:''},policy,true));
  rejects(()=>productionTransport({...native,'sec-fetch-site':'same-origin'},policy,true));
  rejects(()=>productionTransport(native,policy,false));
  rejects(()=>productionTransport(native,{...policy,nativeEnabled:false},true));
  rejects(()=>productionTransport({...web,origin:'https://evil.example.com'},policy,true));
  rejects(()=>productionTransport({...web,'x-iqraverse-csrf':'0'},policy,true));
  rejects(()=>productionTransport({...web,'sec-fetch-site':'cross-site'},policy,true));
  rejects(()=>assertSessionTransport('web','native'));
  rejects(()=>assertSessionTransport(null,'native'));
  const session={accessToken:'access',refreshToken:'a'.repeat(64),expiresIn:900,user:{id:'test'}};
  const w=sessionPresentation(session,'web','web',1000);
  equal(Object.hasOwn(w.body,'refreshToken'),false);
  equal(w.cookie.options.httpOnly,true);
  equal(w.cookie.options.secure,true);
  equal(w.cookie.options.sameSite,'strict');
  equal(w.cookie.options.maxAge,1000);
  const m=sessionPresentation(session,'native','native',1000);
  equal(m.body.refreshToken,session.refreshToken);
  equal(m.cookie,null);
  rejects(()=>sessionPresentation(session,'web','native',1000));
  rejects(()=>sessionPresentation(session,'web','web',0));
  return n;
}
if(process.argv.includes('--self-test')) console.log('Production auth policy assertions passed:',selfTest());
