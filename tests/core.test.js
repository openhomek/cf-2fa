import test from 'node:test';
import assert from 'node:assert/strict';
import {totp,normalizeEntry,parseUri,toUri,base32,rand,unhex,aesKey,seal,open,passwordProof,digest,normalizeVault} from '../src/core.js';
test('RFC 6238 SHA1 vector and leading digits',async()=>{
 const e=normalizeEntry({issuer:'Test',secret:'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',digits:8});
 assert.equal(await totp(e,59000),'94287082');
 assert.equal(await totp(e,1111111109000),'07081804');
});
test('URI roundtrip, invalid secret, duplicate IDs',()=>{
 const e=parseUri('otpauth://totp/Example%3Auser?secret=JBSWY3DPEHPK3PXP&issuer=Example');
 const r=parseUri(toUri(e));assert.equal(r.secret,e.secret);assert.equal(r.account,e.account);
 assert.throws(()=>base32('BAD0'));assert.throws(()=>normalizeVault([e,e]));
});
test('AES-GCM integrity and context binding',async()=>{
 const k=await aesKey(unhex(rand(32))), blob=await seal(k,{ok:true},'test');
 assert.deepEqual(await open(k,blob,'test'),{ok:true});
 await assert.rejects(open(k,blob,'other'));
 const other=await aesKey(unhex(rand(32)));await assert.rejects(open(other,blob,'test'));
});
test('password derivation matches Node reference',async()=>{
 const {pbkdf2Sync,createHash}=await import('node:crypto');
 const salt=rand(16),password='synthetic-only-password';
 const proof=await passwordProof(password,salt);
 assert.equal(proof,pbkdf2Sync(password,Buffer.from(salt,'hex'),600000,32,'sha256').toString('hex'));
 assert.equal(await digest(unhex(proof)),createHash('sha256').update(Buffer.from(proof,'hex')).digest('hex'));
});
