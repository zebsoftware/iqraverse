import {test} from 'node:test';
import assert from 'node:assert/strict';
import {learningTopics,approvedLessons} from '../lib/learning.js';
import {api} from '../lib/api.js';
const subjects=[{id:'s',name:'Programming',topics:[{id:'t',name:'Loops',chapterName:'Control flow'}]}];
const lesson={id:'l',topicId:'t',syllabusVersionId:'v',status:'published',title:'Loops',body:'Repeat operations.',sourceTitle:'Original reviewed lesson'};
test('search matches subject, chapter or topic',()=>{for(const q of ['programming','flow','LOOPS',''])assert.equal(learningTopics(subjects,q)[0].subjectId,'s');assert.deepEqual(learningTopics(subjects,'database'),[]);});
test('only scoped published lesson records are accepted',()=>{assert.deepEqual(approvedLessons([lesson],'t','v'),[lesson]);assert.deepEqual(approvedLessons([],'t','v'),[]);for(const x of [{...lesson,status:'draft'},{...lesson,topicId:'other'},{...lesson,syllabusVersionId:'other'},{...lesson,body:''}])assert.throws(()=>approvedLessons([x],'t','v'));assert.throws(()=>approvedLessons([lesson,lesson],'t','v'));assert.throws(()=>approvedLessons({},'t','v'));});
test('learning request uses shared auth transport and scope',async()=>{globalThis.fetch=async(url,opts)=>{assert.equal(url,'/api/v1/exams/variants/a/topics/b/lessons?syllabusVersionId=v');assert.equal(opts.headers.Authorization,'Bearer test');return new Response('[]');};assert.deepEqual(await api.lessons('test','a','b','v'),[]);});
