import {readFileSync,writeFileSync} from 'node:fs';
const data=JSON.parse(readFileSync(new URL('../S3_content/data/creature-taxonomy.json',import.meta.url)));
writeFileSync(new URL('../S3_content/src/creature-taxonomy-data.js',import.meta.url),'// Generated from data/creature-taxonomy.json by scripts/build-creature-taxonomy.mjs.\nexport default '+JSON.stringify(data)+';\n');
