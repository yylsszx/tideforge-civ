import {readFileSync,writeFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../web/'+name,import.meta.url));
const html=read('index.html').toString();
const source=read('app.js').toString();
const binary=read('core.wasm').toString('base64');
const tag='<script type="module" src="app.js"></script>';
if(!html.includes(tag)||!source.includes('"core.wasm"'))throw Error('Unexpected web entry');
const bundled=source.replace('"core.wasm"',`"data:application/wasm;base64,${binary}"`);
writeFileSync(process.argv[2]||'tideforge.html',html.replace(tag,()=>`<script type="module">${bundled}</script>`));
