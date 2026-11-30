// Dedicated local demo only. This branch must never be deployed.
export function isDemo(env=process.env){
 if(env.NODE_ENV==='production'||env.IQRAVERSE_DEMO!=='1')return false;
 try{
  const u=new URL(env.DATABASE_URL);
  return ['postgres:','postgresql:'].includes(u.protocol)&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)&&u.pathname==='/iqraverse_demo'&&!u.search&&!u.hash;
 }catch{return false;}
}
export function assertDemo(env=process.env){
 if(!isDemo(env))throw Error('Demo requires IQRAVERSE_DEMO=1 and dedicated local iqraverse_demo database');
}
