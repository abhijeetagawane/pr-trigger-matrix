#!/usr/bin/env node
'use strict';
const {readFileSync}=require('node:fs'), {evaluate,demo}=require('./engine.js');
try {
  const args=process.argv.slice(2);
  if(args.length!==1)throw Error('Usage: node cli.cjs <config.json|--demo>');
  const raw=args[0]==='--demo'?JSON.stringify(demo):readFileSync(args[0],'utf8');
  if(raw.length>200000)throw Error('Input exceeds 200 KB');
  const results=evaluate(JSON.parse(raw));
  console.log(JSON.stringify({notice:'Trigger estimate only; not a merge decision',results},null,2));
} catch(e){console.error(e.message);process.exitCode=2}
