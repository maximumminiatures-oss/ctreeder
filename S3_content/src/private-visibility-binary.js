// Lossless numeric transport only. Never simplify rings or infer visibility here.
export const FLOAT64_VISIBILITY_ENCODING = 'sd-private-fog-f64-gzip-v2';
const MAGIC = new Uint8Array([83,68,70,79,71,50,0,0]);
const encoder = new TextEncoder();
const fail = () => { throw new Error('Invalid binary player exploration.'); };

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function routesOf(value) {
  const memory = Object.hasOwn(value,'explorationMemory') ? value.explorationMemory : {};
  if (!object(memory) || !object(Object.hasOwn(memory,'routes') ? memory.routes : {})) fail();
  const routes = Object.hasOwn(memory,'routes') ? memory.routes : {};
  if (Object.values(routes).some(route => !object(route) || !object(Object.hasOwn(route,'partial') ? route.partial : {}))) fail();
  return routes;
}
function boundedNodes(value) {
  const pending = [[value,0]];let count = 0;
  while (pending.length) {
    const [item,depth] = pending.pop();
    if (++count > 500000 || depth > 32) fail();
    if (Array.isArray(item)) {
      if (item.length > 65536) fail();
      for (const child of item) pending.push([child,depth+1]);
    } else if (object(item)) {
      for (const [key,child] of Object.entries(item)) {
        if (key.length > 200 || ['__proto__','prototype','constructor'].includes(key)) fail();
        pending.push([child,depth+1]);
      }
    } else if (typeof item === 'string' && item.length > 16384) fail();
    else if (typeof item === 'number' && (!Number.isFinite(item) || Math.abs(item) > Number.MAX_SAFE_INTEGER)) fail();
  }
  return count;
}

export function packVisibilityCoordinates(value, limit) {
  const template = structuredClone(value), shapes = [], coordinates = [];
  const routes = routesOf(template);
  for (const [routeId, route] of Object.entries(routes)) for (const [cell, shape] of Object.entries(route.partial || {})) {
    const polygons = [];
    for (const polygon of shape) {
      const rings = [];
      for (const ring of polygon) {
        rings.push(ring.length);
        for (const point of ring) {
          if (!Array.isArray(point) || point.length !== 2 || point.some(n => typeof n !== 'number' || !Number.isFinite(n) || Math.abs(n) > Number.MAX_SAFE_INTEGER)) fail();
          coordinates.push(...point);
        }
      }
      polygons.push(rings);
    }
    shapes.push([routeId, cell, polygons]);route.partial[cell] = null;
  }
  const meta = encoder.encode(JSON.stringify({value:template,shapes,layout:'float64-byteplanes-le'}));
  const size = 12 + meta.length + coordinates.length * 8;
  if (size > limit) throw new Error('Player exploration exceeds the supported decoded size.');
  const output = new Uint8Array(size), view = new DataView(output.buffer);
  output.set(MAGIC);view.setUint32(8,meta.length,true);output.set(meta,12);
  const numberBytes = new DataView(new ArrayBuffer(8));
  coordinates.forEach((number,index) => {
    numberBytes.setFloat64(0,number,true);
    for (let plane=0;plane<8;plane++) output[12+meta.length+plane*coordinates.length+index]=numberBytes.getUint8(plane);
  });
  return output;
}

export function unpackVisibilityCoordinates(bytes, limit) {
  if (bytes.length < 12 || bytes.length > limit || MAGIC.some((value,index) => bytes[index] !== value)) fail();
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const offset = 12 + view.getUint32(8,true);
  if (offset > bytes.length || (bytes.length-offset)%16) fail();
  const meta = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(12,offset)));
  boundedNodes(meta);
  if (!meta || typeof meta !== 'object' || Array.isArray(meta) || Object.keys(meta).sort().join(',') !== 'layout,shapes,value' || meta.layout !== 'float64-byteplanes-le' ||
      !meta.value || typeof meta.value !== 'object' || Array.isArray(meta.value) || !Array.isArray(meta.shapes) || meta.shapes.length > 65536) fail();
  const routes = routesOf(meta.value), seen = new Set();
  let points = 0, expandedNodes = boundedNodes(meta.value);
  for (const descriptor of meta.shapes) {
    if (!Array.isArray(descriptor) || descriptor.length !== 3) fail();
    const [routeId,cell,polygons] = descriptor, key = JSON.stringify([routeId,cell]);
    if (typeof routeId !== 'string' || typeof cell !== 'string' || ['__proto__','prototype','constructor'].includes(routeId) ||
        seen.has(key) || !Object.hasOwn(routes,routeId) || !routes[routeId] || typeof routes[routeId] !== 'object' ||
        !routes[routeId].partial || !Object.hasOwn(routes[routeId].partial,cell) || routes[routeId].partial[cell] !== null ||
        !Array.isArray(polygons) || !polygons.length) fail();
    seen.add(key);
    expandedNodes += polygons.length;
    for (const rings of polygons) {
      if (!Array.isArray(rings) || !rings.length) fail();
      expandedNodes += rings.length;
      for (const count of rings) {
        if (!Number.isSafeInteger(count) || count < 4 || count > 65536) fail();
        points += count;expandedNodes += 3*count;
        if (points*16 > limit || expandedNodes > 500000) fail();
      }
    }
  }
  if (points*16 !== bytes.length-offset || seen.size !== Object.values(routes).reduce((n,r)=>n+Object.keys(r.partial || {}).length,0)) fail();
  const coordinateBytes = new Uint8Array(bytes.length-offset), count = points*2;
  for (let plane=0;plane<8;plane++) for (let index=0;index<count;index++) coordinateBytes[index*8+plane]=bytes[offset+plane*count+index];
  const coordinates = new DataView(coordinateBytes.buffer);
  let position = 0;
  for (const [routeId,cell,polygons] of meta.shapes) {
    routes[routeId].partial[cell] = polygons.map(rings => rings.map(count => Array.from({length:count},()=>{
      const x = coordinates.getFloat64(position,true), y = coordinates.getFloat64(position+8,true);position += 16;
      if (![x,y].every(n=>Number.isFinite(n)&&Math.abs(n)<=Number.MAX_SAFE_INTEGER)) fail();
      return [x,y];
    })));
  }
  if (encoder.encode(JSON.stringify(meta.value)).length > limit) throw new Error('Player exploration exceeds the supported decoded size.');
  return meta.value;
}
