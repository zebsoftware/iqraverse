'use client';
import React from 'react';
import { learningTopics, lessonSummaries, lessonDetail, learningError } from '../lib/learning.js';

export default function LearningHub({variant, subjects, busy, loadLessons, loadLesson, reload, practiceTopic}) {
  const [search,setSearch]=React.useState('');
  const [subject,setSubject]=React.useState('all');
  const [selected,setSelected]=React.useState(null);
  const [lessons,setLessons]=React.useState(null);
  const [detail,setDetail]=React.useState(null);
  const [blocked,setBlocked]=React.useState(false);
  const [loading,setLoading]=React.useState(false);
  const [error,setError]=React.useState('');
  const sequence=React.useRef(0);
  React.useEffect(()=>()=>{sequence.current++;},[]);
  const topics=learningTopics(subjects,search).filter(t=>subject==='all'||t.subjectId===subject);
  const current=learningTopics(subjects).find(t=>t.id===selected);
  const change=()=>{sequence.current++;setSelected(null);setLessons(null);setDetail(null);setBlocked(false);setError('');setLoading(false);};
  function failed(e){
    setDetail(null);
    if(e?.status===409&&e.code==='ACTIVE_SECURE_MOCK'){setBlocked(true);setLessons(null);}
    setError(learningError(e));
  }
  async function read(summary){
    const id=++sequence.current;
    setDetail(null);setError('');setLoading(true);
    try{
      const data=lessonDetail(await loadLesson(summary.id),summary);
      if(id===sequence.current)setDetail(data);
    }catch(e){if(id===sequence.current)failed(e);}
    finally{if(id===sequence.current)setLoading(false);}
  }
  async function open(t){
    const id=++sequence.current;
    setSelected(t.id);setLessons(null);setDetail(null);setBlocked(false);setError('');setLoading(true);
    try{
      const data=lessonSummaries(await loadLessons(t.id),t.id);
      if(id===sequence.current)setLessons(data);
    }catch(e){
      if(id===sequence.current)failed(e);
    }finally{if(id===sequence.current)setLoading(false);}
  }
  if(!variant)return <section className="panel stack"><span className="tag">Awaiting publication</span><h3>NSCT Learning Hub</h3><p>The syllabus must be published by the backend before students can browse topics and approved lessons.</p><button className="button secondary" disabled={busy} onClick={reload}>Reload published syllabus</button></section>;
  return <div className="stack">
    <section className="panel stack"><span className="tag">{variant.syllabusEdition} · Published syllabus</span><h3>Prepare one topic at a time</h3><p>Find a subject, read its approved study material, then build a practice quiz for that topic.</p><div className="formGrid">
      <label className="field"><span>Subject</span><select value={subject} onChange={e=>{setSubject(e.target.value);change();}}><option value="all">All subjects</option>{subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label className="field"><span>Search topics</span><input value={search} placeholder="Topic, chapter or subject" onChange={e=>{setSearch(e.target.value);change();}}/></label>
    </div><p className="note">{topics.length} matching topics · No unpublished content is shown.</p><div><button className="button secondary" disabled={busy||loading} onClick={()=>{change();reload();}}>Reload published syllabus</button></div></section>
    <div className="split"><section className="panel"><h3>Topics</h3><div className="learningTopics">{topics.map(t=><button className={'listButton '+(selected===t.id?'active':'')} key={t.id} disabled={busy} onClick={()=>open(t)}><span>{t.name}<small>{t.subjectName} · {t.chapterName}</small></span></button>)}</div>{!topics.length&&<p className="note">No matching topics.</p>}</section>
    <section className="panel stack" aria-busy={loading}><h3>{current?.name||'Choose a topic'}</h3>{current?<><p>{current.subjectName} / {current.chapterName}</p>{loading&&<p role="status">Loading approved lessons…</p>}{error&&<p className="note" role="status">{error}</p>}{lessons?.length===0&&<p className="note">No approved lessons have been published for this topic.</p>}{lessons?.map(l=><article className="learningLesson" key={l.id}><span className="tag">Published lesson</span><h3>{l.title}</h3><p>{l.summary}</p><button className="button secondary" disabled={busy||loading||blocked} onClick={()=>read(l)}>{detail?.id===l.id?'Reload lesson':'Read lesson'}</button>{detail?.id===l.id&&<><div className="learningBody">{detail.bodyText}</div><p className="note">Source: {detail.sourceTitle}</p></>}</article>)}<div className="actions"><button className="button secondary" disabled={busy||loading} onClick={()=>open(current)}>Reload lessons</button><button className="button" disabled={busy||loading||blocked} onClick={()=>practiceTopic(current.subjectId,current.id)}>Practice this topic</button></div></>:<p className="note">Select a topic to view its available study material.</p>}</section></div>
  </div>;
}
