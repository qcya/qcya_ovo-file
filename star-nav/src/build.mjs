import {build} from 'esbuild';
import {mkdir,copyFile,writeFile,readFile} from 'node:fs/promises';
await mkdir('dist',{recursive:true});
await build({entryPoints:{'app-v07':'app.js','planet-worker-v07':'planet-worker.js'},outdir:'dist',bundle:true,format:'esm',target:'es2020',minify:true,loader:{'.jpg':'file'},assetNames:'assets/[name]-[hash]',legalComments:'linked'});
await Promise.all([copyFile('index.html','dist/index.html'),copyFile('style.css','dist/style-v07.css')]);
const license=await readFile('node_modules/three/LICENSE','utf8');
await writeFile('dist/THIRD_PARTY_NOTICES.txt','Xinghai Navigation V0.7\n\nThree.js r170: MIT license\n'+license+'\nEarth texture: Three.js r170 example asset, examples/textures/planets/earth_atmos_2048.jpg\nhttps://github.com/mrdoob/three.js/tree/r170/examples/textures/planets\n\nCelestial catalogue: approximate retained V0.6 sample; NASA Solar System and Exoplanet Archive are reference sources. Surface terrain, ports, future phases, wormholes and warp rules are fictional or simulated.\n');
console.log('Built V0.7 static distribution.');
