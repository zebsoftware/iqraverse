import {fail,uuid,withStudyAccess} from '../security/study-access.mjs';
const syllabus={status:'published',variant:{isActive:true,exam:{isActive:true}}};
const permitted={status:'published',topic:{chapter:{subject:{syllabusVersion:syllabus}}},resourceVersion:{reviewStatus:'approved',reviewedAt:{not:null},reviewedById:{not:null},reviewNotes:{not:null},source:{rightsStatus:'authorized',reviewedAt:{not:null},reviewedById:{not:null},rightsEvidence:{not:null}}}};
const select={id:true,topicId:true,code:true,version:true,sortOrder:true,resourceVersion:{select:{title:true,summary:true,reviewedById:true,reviewNotes:true,resource:{select:{ownerId:true}},source:{select:{title:true,rightsEvidence:true}}}}};
function eligible(row){const v=row.resourceVersion;return v.reviewedById!==v.resource.ownerId&&Boolean(v.reviewNotes?.trim()&&v.source.rightsEvidence?.trim());}
function summary(row){return {id:row.id,topicId:row.topicId,code:row.code,version:row.version,sortOrder:row.sortOrder,title:row.resourceVersion.title,summary:row.resourceVersion.summary};}
export function listLessons(db,auth,topicId){
 if(!uuid(topicId))fail('VALIDATION_ERROR','Invalid topic ID');
 return withStudyAccess(db,auth,async tx=>{
  const topic=await tx.topic.findFirst({where:{id:topicId,chapter:{subject:{syllabusVersion:syllabus}}},select:{id:true}});
  if(!topic)fail('NOT_FOUND','Topic not found');
  const rows=await tx.curriculumLesson.findMany({where:{...permitted,topicId},select,orderBy:[{sortOrder:'asc'},{id:'asc'}]});
  return rows.filter(eligible).map(summary);
 });
}
export function getLesson(db,auth,id){
 if(!uuid(id))fail('VALIDATION_ERROR','Invalid lesson ID');
 return withStudyAccess(db,auth,async tx=>{
  const row=await tx.curriculumLesson.findFirst({where:{...permitted,id},select:{...select,resourceVersion:{select:{...select.resourceVersion.select,bodyText:true}}}});
  if(!row||!eligible(row))fail('NOT_FOUND','Lesson not found');
  return {...summary(row),bodyText:row.resourceVersion.bodyText,sourceTitle:row.resourceVersion.source.title};
 });
}
