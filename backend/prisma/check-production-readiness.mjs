// Read-only NSCT production readiness check. Does not approve or publish data.
import assert from 'node:assert/strict';
const quotas = Object.freeze({NETWORKS_CLOUD:10,PROGRAMMING:10,DSA:10,OS:5,SE:10,WEB:10,AI_DATA:10,CYBER:5,DATABASES:10,PROBLEM_SOLVING:20});
function eligible(row) {
  const o=row.options_json;
  return row.status==='approved' && row.is_current===true &&
    row.format==='single_select' && row.scope==='platform' &&
    row.rights_status==='authorized' && Boolean(row.reviewed_at && row.reviewed_by_id && row.rights_evidence?.trim()) &&
    row.has_approval===true && row.private_release===true && ['easy','medium','hard'].includes(row.difficulty) &&
    typeof row.prompt==='string' && Boolean(row.prompt.trim()) &&
    typeof row.explanation==='string' && Boolean(row.explanation.trim()) &&
    Number(row.marks)===1 && Array.isArray(o) && o.length===4 &&
    o.every(x=>typeof x?.id==='string' && x.id.trim() && typeof x.label==='string' && x.label.trim()) &&
    new Set(o.map(x=>x.id)).size===4 && new Set(o.map(x=>x.label.trim().toLowerCase())).size===4 &&
    o.some(x=>x.id===row.answer_key_json?.optionId);
}
function coverage(rows) {
  const unique=new Map(Object.keys(quotas).map(k=>[k,new Set()]));
  for(const row of rows) if(unique.has(row.subject_code) && eligible(row)) unique.get(row.subject_code).add(row.question_id);
  return Object.entries(quotas).map(([subject,required])=>{
    const count=unique.get(subject).size;
    return {subject,required,eligible:count,shortage:Math.max(0,required-count)};
  });
}
function selfTest(){
  const row={subject_code:'OS',question_id:'q1',status:'approved',is_current:true,format:'single_select',scope:'platform',rights_status:'authorized',reviewed_at:1,reviewed_by_id:'r',rights_evidence:'record',has_approval:true,private_release:true,difficulty:'easy',prompt:'Question',explanation:'Explanation',marks:1,options_json:[{id:'a',label:'1'},{id:'b',label:'2'},{id:'c',label:'3'},{id:'d',label:'4'}],answer_key_json:{optionId:'a'}};
  assert.equal(Object.values(quotas).reduce((a,b)=>a+b,0),100);
  assert.equal(eligible(row),true);
  assert.equal(eligible({...row,has_approval:false}),false);
  assert.equal(eligible({...row,private_release:false}),false);
  assert.equal(eligible({...row,rights_status:'pending'}),false);
  assert.equal(eligible({...row,answer_key_json:{optionId:'x'}}),false);
  assert.equal(coverage([row,row,{...row,question_id:'q2',is_current:false}]).find(x=>x.subject==='OS').eligible,1);
  assert.equal(coverage([]).reduce((n,x)=>n+x.shortage,0),100);
}
async function run(){
  await import('dotenv/config');
  const {Client}=await import('pg');
  if(!process.env.DATABASE_URL) throw Error('DATABASE_URL is required');
  const client=new Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:10000,statement_timeout:30000});
  await client.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const roles=(await client.query("SELECT name::text FROM roles WHERE name IN ('student','instructor','admin') ORDER BY name")).rows.map(x=>x.name);
    const syllabi=(await client.query("SELECT s.id,s.edition,s.status::text,e.is_active AS exam_active,v.is_active AS variant_active FROM syllabus_versions s JOIN exam_variants v ON v.id=s.variant_id JOIN exams e ON e.id=v.exam_id WHERE e.code='NSCT' AND v.code='IT_GRADUATES' ORDER BY s.edition")).rows;
    const selected=syllabi.find(x=>x.status==='published'&&x.exam_active&&x.variant_active) ?? syllabi.find(x=>x.edition==='annexure-a-v1');
    const tables=(await client.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename IN ('blueprints','blueprint_sections','attempt_integrity_events','assessments','attempts','attempt_items','attempt_answers')")).rows.map(x=>x.tablename);
    const migrationFailures=Number((await client.query('SELECT COUNT(*) AS count FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL')).rows[0].count);
    let subjects=[],rows=[];
    if(selected){
      subjects=(await client.query("SELECT s.code,s.weightage,COUNT(t.id)::int AS topics FROM subjects s LEFT JOIN chapters c ON c.subject_id=s.id LEFT JOIN topics t ON t.chapter_id=c.id WHERE s.syllabus_version_id=$1 GROUP BY s.id,s.code,s.weightage ORDER BY s.code",[selected.id])).rows;
      rows=(await client.query("SELECT q.id AS question_id,s.code AS subject_code,q.scope::text,qv.status::text,qv.is_current,qv.format::text,qv.difficulty::text,qv.prompt,qv.options_json,qv.answer_key_json,qv.explanation,qv.marks,src.rights_status::text,src.reviewed_at,src.reviewed_by_id,src.rights_evidence,(SELECT m.decision::text FROM moderation_reviews m WHERE m.question_version_id=qv.id ORDER BY m.created_at DESC,m.id DESC LIMIT 1)='approve' AS has_approval, (src.code NOT LIKE 'NSCT_ORIGINAL_FIXTURE%' AND EXISTS(SELECT 1 FROM import_staging_records st JOIN import_batches b ON b.id=st.batch_id WHERE st.question_version_id=qv.id AND st.review_status='approved' AND st.parser_outcome='valid' AND st.topic_id=q.topic_id AND st.fingerprint=qv.fingerprint AND b.status='completed' AND b.source_id=src.id AND b.parser_version='private-reviewed-v1' AND b.input_checksum=src.checksum)) AS private_release FROM question_versions qv JOIN questions q ON q.id=qv.question_id JOIN topics t ON t.id=q.topic_id JOIN chapters c ON c.id=t.chapter_id JOIN subjects s ON s.id=c.subject_id JOIN sources src ON src.id=qv.source_id WHERE s.syllabus_version_id=$1 AND qv.is_current=true AND qv.status='approved'",[selected.id])).rows;
    }
    const bySubject=coverage(rows);
    const topicCount=subjects.reduce((n,s)=>n+s.topics,0);
    const weightsMatch=subjects.length===10 && subjects.every(s=>Number(s.weightage)===quotas[s.code]);
    const published=Boolean(selected?.status==='published' && selected.exam_active && selected.variant_active);
    const result={mode:'read-only',rolesReady:roles.length===3,migrationFailures,syllabus:selected?{edition:selected.edition,status:selected.status,publishedAndActive:published}:null,subjectCount:subjects.length,topicCount,weightsMatch,coverage:bySubject,totalEligible:bySubject.reduce((n,x)=>n+x.eligible,0),mockQuotaCoverage:bySubject.every(x=>x.shortage===0),presentAssessmentTables:tables.sort(),note:'Coverage counts only private-reviewed-v1 releases, not public development fixtures; structural checks cannot independently establish human approval or rights; human content/rights review, approved blueprint, security and live API tests remain mandatory.'};
    console.log(JSON.stringify(result,null,2));
    await client.query('COMMIT');
  } finally {await client.end();}
}
selfTest();
if(process.argv.includes('--self-test')) console.log('NSCT readiness self-tests passed.');
else run().catch(()=>{console.error('Readiness check failed. Check database connectivity and applied migrations. No changes made.');process.exitCode=1;});
