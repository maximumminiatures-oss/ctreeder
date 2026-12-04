// Bounded receipts of already-applied observations, never terrain coverage.
// Compare exact mathematical inputs: browser trig implementations may produce
// slightly different contours for identical rays. Current sight is still redrawn.
import { TILE_SIZE_PX } from './constants.js';
export const REPLAY_BYTE_LIMIT = 512 * 1024;
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const point = value => Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);

export function canonicalValue(value) {
  if (Array.isArray(value)) return value.map(canonicalValue);
  if (plain(value)) return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalValue(value[key])]));
  return value;
}
const equal = (a, b) => JSON.stringify(canonicalValue(a)) === JSON.stringify(canonicalValue(b));

export function observationScope(key) {
  if (key === null) return null;
  try { return { json: JSON.parse(key) }; }
  catch { return { text: String(key) }; }
}

export function observationKey(observation, doors, doorSides = []) {
  const [route, geometry, scope, legacy, unrestricted] = observation;
  // Canonicalize object fields without walking every point on each light pass.
  const inputs = geometry.polygon ? { polygon: geometry.polygon }
    : { origin: geometry.origin, radius: geometry.radius, segments: geometry.segments };
  return JSON.stringify([[route, inputs, canonicalValue(scope), legacy, unrestricted],
    doors.map(door => [door.id, door.doorState, door.secretFound === true, door.revealed === true]), doorSides]);
}

const floor = state => [state.seed, state.level, state.map.width, state.map.height, state.visibility.lightGeometryVersion];
const doorsOf = state => [...new Map((state.entities || []).filter(entity => entity.subtype === 'door')
  .map(door => [`${door.x},${door.y}`, door])).values()];
const definitionOf = tile => { const { x, y, ...definition } = tile; return definition; };

export function doorSideSnapshot(state) {
  const value = state.visibility.closedDoorExploredSides;
  const entries = value instanceof Map ? [...value] : Array.isArray(value) ? value : Object.entries(value || {});
  return entries.map(([id, sides]) => [id, Array.from(sides || []).sort()])
    .sort(([a], [b]) => String(a).localeCompare(String(b)));
}

function geometryBounds(geometry) {
  if (!plain(geometry)) return null;
  if (geometry.polygon) {
    const polygon = geometry.polygon;
    if (!Array.isArray(polygon) || polygon.length < 3 || polygon.length > 65536 || !polygon.every(point)) return null;
    return polygon.reduce(([left, top, right, bottom], [x, y]) =>
      [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)], [Infinity, Infinity, -Infinity, -Infinity]);
  }
  if (!point(geometry.origin) || !Number.isFinite(geometry.radius) || geometry.radius <= 0 ||
      !Array.isArray(geometry.segments) || geometry.segments.length > 65536 ||
      !geometry.segments.every(line => Array.isArray(line) && line.length === 2 && line.every(point))) return null;
  const [x, y] = geometry.origin, radius = geometry.radius;
  return [x - radius, y - radius, x + radius, y + radius];
}

function observedCells(state, observations) {
  const result = new Set(), width = state.map.width, height = state.map.height;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 || width > 256 || height > 256) return null;
  for (const observation of observations) {
    if (!Array.isArray(observation) || observation.length !== 5 || typeof observation[0] !== 'string') return null;
    const bounds = geometryBounds(observation[1]);
    if (!bounds) return null;
    const [left, top, right, bottom] = bounds.map(value => Math.floor(value / TILE_SIZE_PX));
    for (let y = Math.max(0, top); y <= Math.min(height - 1, bottom); y++)
      for (let x = Math.max(0, left); x <= Math.min(width - 1, right); x++) result.add(y * width + x);
  }
  return [...result].sort((a, b) => a - b);
}

export function captureExplorationReplay(state, observations) {
  if (!observations.length || observations.length > 256) return null;
  const indices = observedCells(state, observations);
  if (!indices) return null;
  const definitions = [], ids = new Map(), cells = [];
  for (const index of indices) {
    if (!state.tiles[index]) return null;
    const definition = definitionOf(state.tiles[index]), key = JSON.stringify(canonicalValue(definition));
    if (!ids.has(key)) { ids.set(key, definitions.length); definitions.push(definition); }
    cells.push([index, ids.get(key)]);
  }
  const replay = { version: 1, basis: 'light-inputs-v1', floor: floor(state), cells, definitions,
    underpasses: state.underpasses || [], doors: doorsOf(state), doorSides: doorSideSnapshot(state), observations };
  return new TextEncoder().encode(JSON.stringify(replay)).length <= REPLAY_BYTE_LIMIT ? structuredClone(replay) : null;
}

export function restoreExplorationReplay(replay, state) {
  try {
    if (!plain(replay) || replay.version !== 1 || replay.basis !== 'light-inputs-v1' ||
        new TextEncoder().encode(JSON.stringify(replay)).length > REPLAY_BYTE_LIMIT ||
        !Array.isArray(replay.observations) || replay.observations.length > 256 ||
        !Array.isArray(replay.cells) || !Array.isArray(replay.definitions) ||
        !equal(replay.floor, floor(state)) || !equal(replay.underpasses, state.underpasses || []) ||
        !equal(replay.doors, doorsOf(state)) || !equal(replay.doorSides, doorSideSnapshot(state))) return null;
    const indices = observedCells(state, replay.observations);
    if (!indices || indices.length !== replay.cells.length) return null;
    for (let i = 0; i < indices.length; i++) {
      const entry = replay.cells[i];
      if (!Array.isArray(entry) || entry.length !== 2 || entry[0] !== indices[i] ||
          !Number.isSafeInteger(entry[1]) || entry[1] < 0 || entry[1] >= replay.definitions.length ||
          !state.tiles[indices[i]] || !equal(replay.definitions[entry[1]], definitionOf(state.tiles[indices[i]]))) return null;
    }
    return replay.observations.map(observation => observationKey(observation, replay.doors, replay.doorSides));
  } catch { return null; }
}
