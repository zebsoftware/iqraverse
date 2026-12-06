'use client';
import React from 'react';
import {GoogleOAuthProvider,GoogleLogin} from '@react-oauth/google';
import { initials, roleNames } from '../lib/account.js';
import {Appearance} from './Presentation.js';
import {OtpVerification,PasswordRecovery} from './AccountRecovery.js';

function GoogleMark(){return <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285f4" d="M21.8 12.2c0-.7-.1-1.4-.2-2H12v3.9h5.5a4.7 4.7 0 0 1-2 3.1v2.6h3.3c1.9-1.8 3-4.4 3-7.6z"/><path fill="#34a853" d="M12 22c2.7 0 5-1 6.8-2.5l-3.3-2.6c-.9.6-2.1 1-3.5 1-2.6 0-4.9-1.8-5.7-4.2H2.9v2.7A10 10 0 0 0 12 22z"/><path fill="#fbbc05" d="M6.3 13.7a6 6 0 0 1 0-3.4V7.6H2.9a10 10 0 0 0 0 8.8l3.4-2.7z"/><path fill="#ea4335" d="M12 6.1c1.5 0 2.8.5 3.8 1.5l2.9-2.9A9.7 9.7 0 0 0 12 2a10 10 0 0 0-9.1 5.6l3.4 2.7C7.1 7.9 9.4 6.1 12 6.1z"/></svg>}

function AccountFieldIcon({name}){
 return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  {name==='user'?<><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></>:
   name==='mail'?<><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></>:
   name==='lock'?<><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></>:
   <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>{name==='eyeOff'&&<path d="m3 3 18 18"/>}</>}
 </svg>;
}
function GoogleSignIn({busy,onCredential}){
 const [error,setError]=React.useState('');
 const host=React.useRef(null);
 const [appearance,setAppearance]=React.useState(null);
 const clientId=process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

 React.useEffect(()=>{
  const element=host.current;
  if(!element)return;

  const update=()=>{
   const width=Math.min(400,Math.floor(element.clientWidth));
   const dark=document.documentElement.dataset.iqTheme==='dark';
   if(width>0){
    const theme=dark?'outline_dark':'outline';
    setAppearance(old=>old?.width===width&&old?.theme===theme?old:{width,theme});
   }
  };

  update();

  const resize=new ResizeObserver(update);
  resize.observe(element);

  const observer=new MutationObserver(update);
  observer.observe(document.documentElement,{
   attributes:true,
   attributeFilter:['data-iq-theme']
  });

  return ()=>{
   resize.disconnect();
   observer.disconnect();
  };
 },[]);

 if(!clientId)return <small className="accountGoogleHint">Google sign-in is not configured.</small>;

 return <div ref={host} className="googleSignInHost" aria-busy={busy}>
  {appearance&&
   <GoogleOAuthProvider clientId={clientId} onScriptLoadError={()=>setError('Google sign-in could not load. Please try again.')}>
    <div inert={busy}>
     <GoogleLogin
      theme={appearance.theme}
      size="medium"
      text="continue_with"
      shape="rectangular"
      width={String(appearance.width)}
      logo_alignment="center"
      onSuccess={response=>{
       if(busy)return;
       if(!response.credential){
        setError('Google did not return a credential.');
        return;
       }
       setError('');
       onCredential(response.credential);
      }}
      onError={()=>setError('Google sign-in failed. Please try again.')}
     />
    </div>
   </GoogleOAuthProvider>}
  {busy&&<small role="status">Please wait...</small>}
  {error&&<p className="accountGoogleHint" role="alert">{error}</p>}
 </div>;
}

export function AccountAccess({googleLogin,page,busy,showPassword,togglePassword,submit,navigate,notice}){
 const registering=page==='register', credentials=page==='login'||registering;
 const title={login:'Welcome back',register:'Create your account',verify:'Verify your email',recovery:'Recover your account'}[page];
 return <main className="accountAccess"><section className="accountStory" aria-labelledby="account-study-title">
  <div className="accountStoryIntro"><div className="eyebrow"><i/> Exam preparation workspace</div><h1 id="account-study-title">Your preparation.<br/><em>One clear plan.</em></h1><p>Study your syllabus, create targeted practice tests and review your performance in one place.</p></div>
  <div className="accountStudyPreview"><div className="accountPreviewHeader"><div><small>Explore your study pathway</small><h3>National Skill Competency Test</h3></div><span className="accountExamBadge">NSCT</span></div>
    <div className="accountStudyRow"><span className="accountStudyIcon"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 7c-3-3-6-3-9-2v14c3-1 6-1 9 2 3-3 6-3 9-2V5c-3-1-6-1-9 2zM12 7v14"/></svg></span><div><strong>Learning Hub</strong><small>Find syllabus topics and published study material.</small></div><span className="accountStepNumber">01</span></div>
    <div className="accountStudyRow"><span className="accountStudyIcon"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="m8 9 1 1 2-2m2 1h3m-8 6 1 1 2-2m2 1h3"/></svg></span><div><strong>Build your own test</strong><small>Choose topics, difficulty and question count.</small></div><span className="accountStepNumber">02</span></div>
    <div className="accountStudyRow"><span className="accountStudyIcon"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 2 8 4v6c0 5-5 9-8 10-3-1-8-5-8-10V6z"/><path d="m9 12 2 2 4-4"/></svg></span><div><strong>Timed mock exams</strong><small>Practice under exam conditions when available.</small></div><span className="accountStepNumber">03</span></div>
    <div className="accountStudyRow"><span className="accountStudyIcon"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 4v16h16M8 16v-4m5 4V8m5 8V5"/></svg></span><div><strong>Results &amp; topic performance</strong><small>Review saved answers and identify weak topics.</small></div><span className="accountStepNumber">04</span></div>
    <small className="accountPreviewNote">Study content and exams are available as published.</small>
  </div><div className="accountPathwayFooter"><small>Exam pathways</small><div className="accountPathways"><span>NSCT</span><span>MDCAT</span><span>NAT</span><span>IELTS</span></div></div>
 </section><section className={credentials?"panel accountForm authCredentials":"panel accountForm"}><div className="eyebrow">{registering?'Get started':page==='login'?'Account access':'Account support'}</div><h2>{title}</h2><p>{registering?'Create your student account to start preparing.':page==='login'?'Sign in to access your study workspace.':'Manage access to your IqraVerse account.'}</p>{notice&&<p className="accountNotice note" role="status">{notice}</p>}{credentials?<><GoogleSignIn busy={busy} onCredential={googleLogin}/><div className="accountDivider"><span/>{registering?'or create an account with email':'or continue with email'}<span/></div><form key={page} onSubmit={e=>{e.preventDefault();submit(new FormData(e.currentTarget));}}>{registering&&<label className="field"><span className="registerLabel"><AccountFieldIcon name="user"/>Full name</span><input name="name" placeholder="Your full name" required maxLength={80} autoComplete="name" disabled={busy}/></label>}<label className="field"><span className="registerLabel"><AccountFieldIcon name="mail"/>Email address</span><input name="email" type="email" required maxLength={254} placeholder="you@example.com" autoComplete="email" disabled={busy}/></label><div className="field"><label htmlFor="account-password" className="registerLabel"><AccountFieldIcon name="lock"/>Password</label><div className="accountPassword"><input id="account-password" name="password" type={showPassword?'text':'password'} required minLength={8} maxLength={1024} autoComplete={registering?'new-password':'current-password'} placeholder={registering?'At least 8 characters':'Enter your password'} disabled={busy}/><button type="button" className="accountTextButton" onClick={togglePassword} aria-label={showPassword?'Hide password':'Show password'} aria-pressed={showPassword}><AccountFieldIcon name={showPassword?'eyeOff':'eye'}/></button></div></div>{!registering&&<div className="accountRecovery"><button className="accountTextButton" type="button" disabled={busy} onClick={()=>navigate('/recovery')}>Forgot password?</button> <button className="accountTextButton" type="button" disabled={busy} onClick={()=>navigate('/verify')}>Verify email</button></div>}<button type="submit" className="button full" disabled={busy}>{busy?'Please wait…':registering?'Create student account':'Sign in'}</button></form><div className="accountSwitch">{registering?'Already have an account?':'New to IqraVerse?'} <button type="button" className="accountTextButton" disabled={busy} onClick={()=>navigate(registering?'/login':'/register')}>{registering?'Sign in':'Create an account'}</button></div></>:page==='verify'?<OtpVerification busy={busy} navigate={navigate}/>:<PasswordRecovery busy={busy} navigate={navigate}/>}</section></main>;
}

export function StudentProfile({user,examName,busy,navigate,signOut,changePassword,canEditName,saveName}){
 const roles=roleNames(user.roles),resetEnabled=process.env.NEXT_PUBLIC_IQRAVERSE_OTP_AUTH_ENABLED==='1';
 return <div className="newProfile"><section className="panel newIdentity"><span className="newAvatar large" aria-hidden="true">{initials(user.displayName)}</span><div><h2>{user.displayName}</h2><p>{user.email}</p><span className="tag">{roles.join(', ')||'Account'}</span></div></section><section className="panel newProfileSection"><h3>Personal information</h3><form key={user.displayName} onSubmit={e=>{e.preventDefault();if(canEditName&&!busy)saveName(new FormData(e.currentTarget).get('displayName'));}}><label className="field"><span>Full name</span><input name="displayName" defaultValue={user.displayName} required maxLength={200} autoComplete="name" disabled={busy||!canEditName}/></label><small>Email and account role are managed by the server.</small>{!canEditName&&<p className="note">Name editing requires the updated account service.</p>}<button type="submit" className="button secondary" disabled={busy||!canEditName}>Save name</button></form></section><section className="panel newProfileSection"><h3>Learning preferences</h3><div className="settingRow"><div><strong>Selected examination</strong><small>{examName||'Choose an exam'}</small></div><button type="button" className="button secondary" disabled={busy} onClick={()=>navigate('/student/select')}>Change exam</button></div></section><Appearance/><section className="panel newProfileSection"><h3>Account &amp; security</h3><details className="profilePassword"><summary>Change password</summary><p>Reset your password using the secure token sent to your account email. You will be signed out before starting the reset.</p>{!resetEnabled&&<small>Email password recovery is not enabled on this connection yet.</small>}<button type="button" className="button secondary" disabled={busy||!resetEnabled} onClick={changePassword}>Sign out and change password</button></details><div className="settingRow"><div><strong>Sign out</strong><small>End your current session.</small></div><button type="button" className="button secondary" disabled={busy} onClick={signOut}>Sign out</button></div></section></div>;
}
