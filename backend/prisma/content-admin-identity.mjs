// Offline content administration only. Never grants student email verification.
export async function contentAdmin(tx,email){
 const user=await tx.user.findFirst({where:{email:email.trim().toLowerCase(),status:'active',roles:{some:{revokedAt:null,role:{name:'admin'}}}},select:{id:true,emailVerifiedAt:true}});
 if(!user)return null;
 if(user.emailVerifiedAt)return user;
 const event=await tx.auditEvent.findFirst({where:{targetType:'user',targetId:user.id,action:{in:['admin.identity.attest','admin.identity.revoke']}},orderBy:[{createdAt:'desc'},{id:'desc'}]});
 if(!event||event.action!=='admin.identity.attest'||event.actorId===user.id||!event.evidenceReference)return null;
 const actor=await tx.user.findFirst({where:{id:event.actorId,status:'active',emailVerifiedAt:{not:null},roles:{some:{revokedAt:null,role:{name:'admin'}}}},select:{id:true}});
 return actor?user:null;
}
