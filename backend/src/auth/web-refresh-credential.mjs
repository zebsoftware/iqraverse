// Strict cookie credential parsing; no browser refresh token in a request body.
export const REFRESH_COOKIE='iqraverse_refresh';
export const COOKIE_OPTIONS={httpOnly:true,secure:true,sameSite:'strict',path:'/api/v1/auth'};
export function refreshInput(kind,body,cookie){
 if(!body||typeof body!=='object'||Array.isArray(body))return null;
 if(kind==='native'){
  if(cookie!==undefined||Object.keys(body).length!==1||typeof body.refreshToken!=='string'||!/^[a-f0-9]{64}$/.test(body.refreshToken))return null;
  return body.refreshToken;
 }
 if(kind!=='web'||Object.keys(body).length!==0||typeof cookie!=='string')return null;
 const values=cookie.split(';').map(s=>s.trim()).filter(s=>s.startsWith(REFRESH_COOKIE+'='));
 if(values.length!==1)return null;
 const token=values[0].slice(REFRESH_COOKIE.length+1);
 return /^[a-f0-9]{64}$/.test(token)?token:null;
}
