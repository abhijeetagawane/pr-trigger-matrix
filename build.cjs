const fs=require('node:fs');
const src=fs.readFileSync(__dirname+'/template.html','utf8');
const engine=fs.readFileSync(__dirname+'/engine.js','utf8');
if(engine.includes('</script'))throw Error('Unsafe script tag');
fs.writeFileSync(__dirname+'/index.html',src.replace('/* __ENGINE__ */',()=>engine));
