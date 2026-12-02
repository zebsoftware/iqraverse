
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {eligibleQuality,provisionalEligible} from './provisional-bank.mjs';
test('drafts require explicit scope and validated provisional marker',()=>{
 const q={status:'draft',isCurrent:false,provisional:true,rightsStatus:'authorized',rightsReviewed:true};
 assert.equal(eligibleQuality(q,{}),false);
 assert.equal(eligibleQuality(q,{allowProvisional:true}),true);
 assert.equal(eligibleQuality({...q,rightsStatus:'pending'},{allowProvisional:true}),false);
 assert.equal(eligibleQuality({...q,provisional:false},{allowProvisional:true}),false);
 assert.equal(provisionalEligible(q),false);
});
