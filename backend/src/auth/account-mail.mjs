import {createHash,randomUUID} from 'node:crypto';
const sha=v=>createHash('sha256').update(v).digest('hex');
export function mailFailure(status){
 if(status===401)return 'provider_key_invalid';
 if(status===403)return 'provider_sender_or_recipient_denied';
 if(status===429)return 'provider_rate_limit';
 if(status===400||status===422)return 'provider_invalid_request';
 if(status>=500)return 'provider_unavailable';
 return 'provider_rejected';
}
export async function sendAccountMail(email,token,config,purpose,send=fetch,requestId=randomUUID()){
 if(!['verification','password-reset'].includes(purpose)||!(purpose==='verification'?/^\d{6}$/:/^[a-f0-9]{64}$/).test(token))throw Error('Invalid mail request');
 if(config.mailTestRecipient&&email.toLowerCase()!==config.mailTestRecipient)throw Error('Test sender recipient restricted');
 const verification=purpose==='verification';
 const subject=verification?'Verify your IqraVerse email':'Reset your IqraVerse password';
 const instructions=verification?'Enter this six-digit code in IqraVerse within 10 minutes.':'Enter this one-time reset token in IqraVerse within 30 minutes.';
 const html='<div style="background:#f1f5f9;padding:32px;font-family:Arial,sans-serif;color:#172033"><div style="max-width:520px;margin:auto;background:white;border-radius:14px;padding:32px"><div style="font-size:22px;font-weight:bold;color:#155e75">IqraVerse</div><h1 style="font-size:24px">'+subject+'</h1><p>'+instructions+'</p><div style="background:#e8f3f4;padding:20px;border-radius:8px;font-family:monospace;font-size:'+(verification?'32':'14')+'px;letter-spacing:'+(verification?'6':'0')+'px;overflow-wrap:anywhere">'+token+'</div><p style="font-size:14px;color:#475569">Never share this code or token. If you did not request this, ignore this email.</p><hr style="border:0;border-top:1px solid #e2e8f0"><p style="font-size:12px;color:#64748b">IqraVerse · Secure student access</p></div></div>';
 let response;
 try{
  response=await send('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+config.mailKey,'Content-Type':'application/json','Idempotency-Key':'iqraverse-'+purpose+'-'+sha(requestId)},body:JSON.stringify({from:config.emailFrom,to:[email],subject,text:instructions+' Never share it. If you did not request this, ignore this email.\n\n'+token,html})});
 }catch{console.warn(JSON.stringify({event:'account_mail_failed',purpose,category:'provider_network_or_timeout'}));throw Error('Account email unavailable');}
 if(!response.ok){console.warn(JSON.stringify({event:'account_mail_failed',purpose,status:response.status,category:mailFailure(response.status)}));throw Error('Account email unavailable');}
 // Accepted is NOT delivered. No provider bodies, tokens, recipients or credentials logged.
 console.info(JSON.stringify({event:'account_mail_accepted',purpose}));
}
