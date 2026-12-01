'use client';
import React from 'react';
import { learningTopics, lessonSummaries, lessonDetail, learningError } from '../lib/learning.js';

export default function LearningHub({variant, subjects, busy, loadLessons, loadLesson, reload, practiceTopic}) {
  const [search,setSearch]=React.useState('');
  const [subject,setSubject]=React.useState('all');
  const [chapter,setChapter]=React.useState('all');
  const [selected,setSelected]=React.useState(null);
  const [lessons,setLessons]=React.useState(null);
  const [detail,setDetail]=React.useState(null);
  const [blocked,setBlocked]=React.useState(false);
  const [loading,setLoading]=React.useState(false);
  const [error,setError]=React.useState('');
  const sequence=React.useRef(0);
  React.useEffect(()=>()=>{sequence.current++;},[]);
  const allTopics=learningTopics(subjects);
  const subjectTopics=allTopics.filter(t=>subject==='all'||t.subjectId===subject);
  const chapters=[...new Set(subjectTopics.map(t=>t.chapterName).filter(Boolean))];
  const topics=learningTopics(subjects,search).filter(t=>(subject==='all'||t.subjectId===subject)&&(chapter==='all'||t.chapterName===chapter));
  const current=allTopics.find(t=>t.id===selected);
  const topicIndex=topics.findIndex(t=>t.id===selected);
  const groups=topics.reduce((map,t)=>{const key=JSON.stringify([t.subjectId,t.chapterName]);if(!map.has(key))map.set(key,{subjectName:t.subjectName,chapterName:t.chapterName,topics:[]});map.get(key).topics.push(t);return map;},new Map());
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
  return <div className="learningStudyWorkspace">
    <section className="panel learningHero">
      <div><span className="tag">{variant.syllabusEdition} · Published syllabus</span><h3>Study. Understand. Practice.</h3><p>Choose a topic, read its published learning material, then test your understanding.</p></div>
      <div className="learningCatalogStats"><div><strong>{subjects.length}</strong><small>Subjects</small></div><div><strong>{allTopics.length}</strong><small>Syllabus topics</small></div></div>
    </section>
    <section className="panel learningFilters" aria-label="Filter syllabus topics">
      <label className="field"><span>Subject</span><select value={subject} onChange={e=>{setSubject(e.target.value);setChapter('all');change();}}><option value="all">All subjects</option>{subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label className="field"><span>Chapter</span><select value={chapter} onChange={e=>{setChapter(e.target.value);change();}}><option value="all">All chapters</option>{chapters.map(c=><option key={c} value={c}>{c}</option>)}</select></label>
      <label className="field"><span>Search topics</span><input value={search} placeholder="Topic, chapter or subject" onChange={e=>{setSearch(e.target.value);change();}}/></label>
      <button type="button" className="button secondary" disabled={busy||loading} onClick={()=>{change();reload();}}>Reload syllabus</button>
    </section>
    <div className="learningStudyGrid">
      <section className="panel learningTopicPanel"><div className="between"><h3>Explore topics</h3><small>{topics.length} of {allTopics.length}</small></div>
        <div className="learningTopics" aria-label="Syllabus topic list">{[...groups].map(([key,g])=><div className="learningTopicGroup" key={key}><small>{g.subjectName}</small><h4>{g.chapterName||'Topics'}</h4>{g.topics.map(t=><button type="button" className={'listButton '+(selected===t.id?'active':'')} key={t.id} aria-pressed={selected===t.id} disabled={busy} onClick={()=>open(t)}><span>{t.name}</span><span aria-hidden="true">›</span></button>)}</div>)}</div>
        {!topics.length&&<p className="note">No matching topics. Try changing the filters.</p>}
      </section>
      <section className="panel learningReader" aria-busy={loading}>
        {current?<><div className="learningReaderHead"><small>{current.subjectName} / {current.chapterName}</small><h2>{current.name}</h2><div className="actions"><button type="button" className="button" disabled={busy||loading||blocked} onClick={()=>practiceTopic(current.subjectId,current.id)}>Practice this topic</button><button type="button" className="button secondary" disabled={busy||loading} onClick={()=>open(current)}>Reload lessons</button></div></div>
          {loading&&<p role="status">Loading approved learning material…</p>}{error&&<p className="note" role="alert">{error}</p>}
          {lessons!==null&&<p className="learningLessonCount">{lessons.length} published {lessons.length===1?'lesson':'lessons'}</p>}
          {lessons?.length===0&&<div className="note">No approved lessons have been published for this topic yet. Topic practice may be available if eligible questions exist.</div>}
          {lessons?.map(l=><article className="learningLesson" key={l.id}><div className="between"><span className="tag">Published lesson</span><small>Revision {l.version}</small></div><h3>{l.title}</h3><p>{l.summary}</p><button type="button" className="button secondary" disabled={busy||loading||blocked} onClick={()=>detail?.id===l.id?setDetail(null):read(l)}>{detail?.id===l.id?'Close lesson':'Read lesson'}</button>{detail?.id===l.id&&<><div className="learningBody">{detail.bodyText}</div><div className="learningAttribution"><strong>Source</strong><small>{detail.sourceTitle}</small></div></>}</article>)}
          <div className="learningTopicNavigation"><button type="button" className="button secondary" disabled={busy||loading||blocked||topicIndex<=0} onClick={()=>open(topics[topicIndex-1])}>← Previous topic</button><button type="button" className="button secondary" disabled={busy||loading||blocked||topicIndex<0||topicIndex>=topics.length-1} onClick={()=>open(topics[topicIndex+1])}>Next topic →</button></div>
        </>:<div className="learningReaderEmpty"><span className="tag">Study workspace</span><h2>Choose a topic to get started</h2><p>Use the subject and chapter filters or search the syllabus. Only published lessons returned by the server are displayed.</p></div>}
      </section>
    </div>
  </div>;
}
