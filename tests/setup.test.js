import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {webcrypto} from 'node:crypto';
import vm from 'node:vm';
import {passwordProof,digest,unhex} from '../src/core.js';
test('offline setup matches Worker authentication for a nonempty password',async()=>{
 const html=await readFile(new URL('../tools/setup.html',import.meta.url),'utf8');
 const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 const generate=vm.runInNewContext(script.slice(0,script.indexOf('const $='))+'\ngenerateConfig',{crypto:webcrypto,TextEncoder,Uint8Array});
 const a=await generate('7'),b=await generate('7'),cfg=JSON.parse(a.AUTH_CONFIG);
 assert.match(a.VAULT_KEY,/^[a-f0-9]{64}$/);assert.notEqual(a.VAULT_KEY,b.VAULT_KEY);
 assert.match(cfg.salt,/^[a-f0-9]{32}$/);assert.match(cfg.verifier,/^[a-f0-9]{64}$/);
 assert.notEqual(cfg.salt,JSON.parse(b.AUTH_CONFIG).salt);
 assert.equal(cfg.verifier,await digest(unhex(await passwordProof('7',cfg.salt))));
 await assert.rejects(generate(''));assert.match(html,/connect-src 'none'/);
});
test('deploy script migrates the D1 binding before publishing',async()=>{
 const pkg=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
 assert.equal(pkg.scripts['db:migrate'],'wrangler d1 migrations apply DB --remote');
 assert.equal(pkg.scripts.deploy,'npm run build && npm run db:migrate && wrangler deploy');
 const vars=await readFile(new URL('../.dev.vars.example',import.meta.url),'utf8');
 assert.match(vars,/^VAULT_KEY=REPLACE_WITH_GENERATED_VAULT_KEY$/m);assert.match(vars,/^AUTH_CONFIG=REPLACE_WITH_GENERATED_AUTH_CONFIG$/m);
});
