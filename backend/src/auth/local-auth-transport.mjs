// Local development transport. Not a production client authentication mechanism.
export const COOKIE='iqraverse_refresh';
export const COOKIE_OPTIONS={httpOnly:true,secure:true,sameSite:'strict',path:'/api/v1/auth'};
export class TransportError extends Error { constructor(status,code,message){super(message);this.status=status;this.code=code;} }
const deny=()=>{throw new TransportError(403,'TRANSPORT_DENIED','Local authentication transport denied');};
const invalid=()=>{throw new TransportError(400,'VALIDATION_ERROR','Invalid authentication request');};
export function transport(req,env=process.env){
  if(env.NODE_ENV==='production'||env.AUTH_LOCAL_HTTP!=='1') deny();
  if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket?.remoteAddress)) deny();
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||'')) invalid();
  const h=req.headers, origin=h.origin;
  if(h['x-iqraverse-client']==='web'){
    const allowed=env.AUTH_WEB_ORIGIN||'http://localhost:3000';
    let u;try{u=new URL(allowed);}catch{deny();}
    if(!['localhost','127.0.0.1','[::1]'].includes(u.hostname)||!['http:','https:'].includes(u.protocol)||u.origin!==allowed||origin!==allowed||h['x-iqraverse-csrf']!=='1') deny();
    if(h['sec-fetch-site']==='cross-site') deny();
    return 'web';
  }
  // This is a local transport convention, NOT native app attestation.
  if(h['x-iqraverse-client']==='native'&&env.AUTH_LOCAL_NATIVE==='1'&&origin===undefined&&h.cookie===undefined&&!Object.keys(h).some(k=>k.startsWith('sec-fetch-')))return 'native';
  deny();
}
export function refreshCredential(req,kind){
  const body=req.body;if(!body||typeof body!=='object'||Array.isArray(body))invalid();
  let token;
  if(kind==='web'){
    if(Object.keys(body).length)invalid();
    const values=(req.headers.cookie||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(COOKIE+'='));
    if(values.length===1)token=values[0].slice(COOKIE.length+1);
  }else{
    if(Object.keys(body).length!==1||!Object.hasOwn(body,'refreshToken'))invalid();
    token=body.refreshToken;
  }
  if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw new TransportError(401,'UNAUTHENTICATED','Invalid refresh credential');
  return token;
}
export function sessionResponse(session,kind,res){
  const {accessToken,expiresIn,user,refreshToken}=session;
  if(kind==='web')res.cookie(COOKIE,refreshToken,{...COOKIE_OPTIONS,maxAge:7*24*60*60*1000});
  return kind==='native'?{accessToken,expiresIn,user,refreshToken}:{accessToken,expiresIn,user};
}
