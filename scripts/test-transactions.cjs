// Run from server root with a dedicated test database and local API server.
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Listing = require('../models/Listing.model');
const Claim = require('../models/Claim.model');
const { runTransaction } = require('../utils/transaction.utils');
const base = 'http://localhost:5005/api';
const tag = `tx-${Date.now()}-${Math.random().toString(36).slice(2,8)}`;
const password = 'TestOnly123!';
let passed = 0;
async function api(method, path, token, body, expected) {
  const res = await fetch(base + path, { method, headers: { ...(token ? {Authorization:`Bearer ${token}`} : {}), ...(body ? {'Content-Type':'application/json'} : {}) }, ...(body ? {body:JSON.stringify(body)} : {}), signal: AbortSignal.timeout(30000) });
  const raw = await res.text(); let data; try { data = JSON.parse(raw); } catch { data = raw; }
  if (expected != null) assert.equal(res.status, expected, `${method} ${path}: ${raw}`);
  return { status:res.status, data };
}
async function user(label) {
  const email = `${tag}-${label}@example.com`;
  await api('POST','/auth/signup',null,{fullName:`Test ${label}`,displayName:`Test ${label}`,email,password},201);
  const {data} = await api('POST','/auth/login',null,{email,password},200);
  const token = data.authToken; assert.equal(typeof token,'string','Expected authToken in login response');
  const verified = await api('GET','/auth/verify',token,null,200);
  return {token,id:verified.data._id};
}
async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  assert.match(mongoose.connection.name, /(?:^|[_-])test$/i, 'Refusing to run: database name must end in _test or -test');
  const giver = await user('giver'), a = await user('a'), b = await user('b');
  // Verify the API and this process are using the same database before writing fixtures.
  const User = require('../models/User.model');
  assert.equal(await User.countDocuments({_id:{$in:[giver.id,a.id,b.id]}}),3,'API and test process must use the same test database');
  async function fixture() {
    const listing = await Listing.create({giver:giver.id,title:`${tag} fixture`,description:'Disposable automated test',category:'Furniture',quantity:1,imageUrl:'https://example.com/test.png',imagePublicId:`test/${tag}`,neighbourhood:'Arroios',collectionLocation:{type:'Point',coordinates:[-9.14,38.72]},requestDeadline:new Date(Date.now()+3600000),collectionDeadline:new Date(Date.now()+7200000)});
    const claims = [];
    for (const u of [a,b]) { const r = await api('POST',`/listings/${listing.id}/claims`,u.token,{collectionAcknowledged:true},201); claims.push(r.data.claimId); }
    return {id:listing.id,c:claims[0],d:claims[1]};
  }
  async function check(name, fn) { await fn(); passed++; console.log(`PASS ${name}`); }
  const select = (id,token=giver.token,expected=200) => api('PATCH',`/claims/${id}/select`,token,null,expected);
  const f = await fixture();
  await check('invalid and nonexistent claim',async()=>{await select('bad',giver.token,400);await select(new mongoose.Types.ObjectId(),giver.token,404);});
  await check('unauthorized selection',()=>select(f.c,a.token,403));
  await check('select and deadline cap',async()=>{await select(f.c);const l=await Listing.findById(f.id), c=await Claim.findById(f.c);assert.equal(String(l.selectedClaim),f.c);assert.equal(l.requestsOpen,false);assert.equal(c.status,'selected');assert.ok(c.confirmationDeadline<=l.collectionDeadline);assert.ok(c.confirmationDeadline.getTime()<=Date.now()+10800000);});
  await check('duplicate and competing selection',async()=>{await select(f.c,giver.token,409);await select(f.d,giver.token,409);});
  await check('confirm and complete',async()=>{await api('PATCH',`/claims/${f.c}/confirm`,a.token,null,200);assert.equal((await Listing.findById(f.id)).status,'reserved');await api('PATCH',`/listings/${f.id}/complete`,giver.token,null,200);assert.equal((await Listing.findById(f.id)).status,'completed');assert.equal((await Claim.findById(f.c)).status,'completed');assert.equal((await Claim.findById(f.d)).status,'not_selected');});
  const g=await fixture();
  await check('transaction utility rollback',async()=>{await assert.rejects(runTransaction(async session=>{await Listing.updateOne({_id:g.id},{$set:{requestsOpen:false}},{session});await Claim.updateOne({_id:g.c},{$set:{status:'selected'}},{session});throw new Error('forced rollback');}),/forced rollback/);assert.equal((await Listing.findById(g.id)).requestsOpen,true);assert.equal((await Claim.findById(g.c)).status,'pending');});
  await check('concurrent selection',async()=>{const r=await Promise.all([select(g.c,giver.token,null),select(g.d,giver.token,null)]);assert.deepEqual(r.map(x=>x.status).sort(),[200,409]);assert.equal(await Claim.countDocuments({listing:g.id,status:'selected'}),1);});
  const i=await fixture();
  await check('decline and cancel',async()=>{await select(i.c);await api('PATCH',`/claims/${i.c}/decline`,a.token,null,200);assert.equal((await Listing.findById(i.id)).selectedClaim,null);await select(i.d);await api('PATCH',`/claims/${i.d}/confirm`,b.token,null,200);await api('PATCH',`/claims/${i.d}/cancel`,b.token,null,200);assert.equal((await Listing.findById(i.id)).status,'available');assert.equal((await Listing.findById(i.id)).selectedClaim,null);});
  console.log(`${passed} checks passed. Fixtures retained with prefix ${tag}.`);
}
main().catch(e=>{console.error(`FAIL after ${passed} checks:`,e);process.exitCode=1;}).finally(()=>mongoose.disconnect());
