import fs from 'node:fs';
const source=new URL('../S3_content/data/camp-meals.json',import.meta.url),target=new URL('../S3_content/src/camp-cooking-data.js',import.meta.url);
const data=JSON.parse(fs.readFileSync(source,'utf8'));
for(const key of ['mealTypes','halflingMealTypes','poor','plain','rustic','rich','failures'])if(!Array.isArray(data[key])||!data[key].length||data[key].some(value=>typeof value!=='string'||!value.trim())||new Set(data[key]).size!==data[key].length)throw Error('Invalid camp table: '+key);
fs.writeFileSync(target,'// Generated from data/camp-meals.json by scripts/build-camp-cooking.mjs.\nexport default '+JSON.stringify(data)+';\n');
