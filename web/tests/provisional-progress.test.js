import test from 'node:test';
import assert from 'node:assert/strict';
import { scopedProgress, topicAttempted } from '../lib/performance.js';
import { syllabusView } from '../lib/syllabus-view.js';
const variant = { id: 'v', activeSyllabusId: 's' };
const subject = { id: 'sub', name: 'Networks', topics: [{id:'a',name:'Wireless'},{id:'b',name:'Other'}] };
const row = {topicId:'a',topicName:'Wireless',status:'unassessed',distinctAnswered:0,accuracy:null};
const data = (a) => ({variantId:'v',syllabusVersionId:'s',mode:'all',topics:[a,{...row,topicId:'b'}]});
test('provisional incorrect answers count towards topic activity, not verified status',()=>{
  const a={...row,provisional:{distinctAnswered:3,accuracy:0}};
  const p=scopedProgress(data(a),variant,'all');
  assert.equal(topicAttempted(a),true);
  assert.equal(p.topics[0].status,'unassessed');
  assert.equal(p.topics[0].distinctAnswered,0);
  assert.equal(syllabusView([subject],'','sub',variant,p).coverage,50);
});
test('legacy verified-only progress remains compatible',()=>{
  const a={...row,status:'insufficient',distinctAnswered:1,accuracy:100};
  assert.equal(syllabusView([subject],'','sub',variant,scopedProgress(data(a),variant,'all')).coverage,50);
  assert.equal(topicAttempted(row),false);
});
test('invalid provisional data fails closed',()=>{
  for(const provisional of [{distinctAnswered:3,accuracy:101},{distinctAnswered:-1,accuracy:0},{distinctAnswered:0,accuracy:0},null]){
    assert.throws(()=>scopedProgress(data({...row,provisional}),variant,'all'));
  }
});
