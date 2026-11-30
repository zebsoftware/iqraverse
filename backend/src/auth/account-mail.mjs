import {createHash} from 'node:crypto';
const sha=v=>createHash('sha256').update(v).digest('hex');
export function mailFailure(status){
 if(status===401)return 'provider_key_invalid';
 if(status===403)return 'provider_sender_or_recipient_denied';
 if(status===429)return 'provider_rate_limit';
 if(status===400||status===422)return 'provider_invalid_request';
 if(status>=500)return 'provider_unavailable';
 return 'provider_rejected';
}
export async function sendAccountMail(email,token,config,purpose,send=fetch){
 if(!['verification','password-reset'].includes(purpose)||!/^[a-f0-9]{64}$/.test(token))throw Error('Invalid mail request');
 const verification=purpose==='verification';
 let response;
 try{
  response=await send('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+config.mailKey,'Content-Type':'application/json','Idempotency-Key':'iqraverse-'+purpose+'-'+sha(token)},body:JSON.stringify({from:config.emailFrom,to:[email],subject:verification?'Verify your IqraVerse email':'Reset your IqraVerse password',text:(verification?'Enter this one-time verification token in IqraVerse within one hour.':'Enter this one-time password reset token in IqraVerse within 30 minutes.')+' Never share this token. If you did not request this, ignore this email.\n\n'+token})});
 }catch{console.warn(JSON.stringify({event:'account_mail_failed',purpose,category:'provider_network_or_timeout'}));throw Error('Account email unavailable');}
 if(!response.ok){console.warn(JSON.stringify({event:'account_mail_failed',purpose,status:response.status,category:mailFailure(response.status)}));throw Error('Account email unavailable');}
 // Accepted is NOT delivered. No provider bodies, tokens, recipients or credentials logged.
 console.info(JSON.stringify({event:'account_mail_accepted',purpose}));
}
