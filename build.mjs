import * as esbuild from 'esbuild';
import fs from 'fs';
import * as yaml from 'js-yaml';
await esbuild.build({ entryPoints: ['src/huis3d-card.js'], bundle: true, minify: true, format: 'esm', outfile: 'dist/huis3d-card.js', target: 'es2020', legalComments: 'none' });
// zelfstandige preview (alles inline)
const js = fs.readFileSync('dist/huis3d-card.js', 'utf8');
const yml = fs.readFileSync(process.argv[2] || 'examples/voorbeeld.yaml', 'utf8');
const model = yaml.load(yml);
const tpl = fs.readFileSync('preview/template.html', 'utf8');
fs.writeFileSync('preview/huis3d-preview.html', tpl.replace('/*__CARD__*/', () => js.replace(/<\/script/g, '<\\/script')).replace('__YAML__', () => JSON.stringify(yml)).replace('__ENTS__', () => JSON.stringify((model.entiteiten || []).map(e => e.entity))).replace('__WEER__', () => JSON.stringify(model.instellingen?.weer || 'weather.home')));
console.log('ok', (js.length/1024).toFixed(0)+' KB');
