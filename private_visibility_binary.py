"""Lossless coordinate container for private transport, never gameplay geometry."""
from copy import deepcopy
import json
import math
import struct
from validation import validate_json

ENCODING = "sd-private-fog-f64-gzip-v2"
MAGIC = b"SDFOG2\0\0"


def _routes(value):
    memory = value.get("explorationMemory", {})
    if not isinstance(memory, dict) or not isinstance(memory.get("routes", {}), dict):
        raise ValueError("Invalid binary exploration routes.")
    routes = memory.get("routes", {})
    if any(not isinstance(route, dict) or not isinstance(route.get("partial", {}), dict)
           for route in routes.values()):
        raise ValueError("Invalid binary exploration route.")
    return routes


def _nodes(value):
    pending, count = [value], 0
    while pending:
        item = pending.pop()
        count += 1
        if isinstance(item, dict):
            pending.extend(item.values())
        elif isinstance(item, list):
            pending.extend(item)
    return count


def pack_coordinates(value, limit):
    template = deepcopy(value)
    descriptors, coordinates = [], []
    routes = _routes(template)
    for route_id, route in routes.items():
        for cell, shape in route.get("partial", {}).items():
            counts = []
            for polygon in shape:
                rings = []
                for ring in polygon:
                    rings.append(len(ring))
                    for point in ring:
                        if (not isinstance(point, list) or len(point) != 2 or
                                any(type(v) not in (int, float) or not math.isfinite(v) or abs(v) > 2**53-1 for v in point)):
                            raise ValueError("Invalid binary exploration coordinate.")
                        coordinates.extend(point)
                counts.append(rings)
            descriptors.append([route_id, cell, counts])
            route["partial"][cell] = None
    meta = json.dumps({"value": template, "shapes": descriptors, "layout": "float64-byteplanes-le"}, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()
    size = 12 + len(meta) + len(coordinates) * 8
    if size > limit:
        raise ValueError("Player exploration exceeds the supported decoded size.")
    output = bytearray(size)
    output[:8] = MAGIC
    struct.pack_into("<I", output, 8, len(meta))
    output[12:12+len(meta)] = meta
    # Group equal-significance bytes so gzip can exploit shared exponents and
    # nearby coordinates without changing a single floating-point bit.
    for index, number in enumerate(coordinates):
        for plane, byte in enumerate(struct.pack("<d", number)):
            output[12+len(meta)+plane*len(coordinates)+index] = byte
    return bytes(output)


def unpack_coordinates(raw, limit):
    if len(raw) < 12 or len(raw) > limit or raw[:8] != MAGIC:
        raise ValueError("Invalid binary exploration header.")
    length = struct.unpack_from("<I", raw, 8)[0]
    offset = 12 + length
    if offset > len(raw) or (len(raw)-offset) % 16:
        raise ValueError("Invalid binary exploration length.")
    try:
        meta = json.loads(raw[12:offset].decode("utf-8"))
    except (UnicodeError, json.JSONDecodeError) as error:
        raise ValueError("Invalid binary exploration metadata.") from error
    validate_json(meta, max_bytes=limit)
    if not isinstance(meta, dict) or set(meta) != {"value", "shapes", "layout"} or meta.get("layout") != "float64-byteplanes-le" or not isinstance(meta["value"], dict) or not isinstance(meta["shapes"], list):
        raise ValueError("Invalid binary exploration metadata.")
    value, shapes = meta["value"], meta["shapes"]
    routes = _routes(value)
    if not isinstance(routes, dict) or len(shapes) > 65536:
        raise ValueError("Invalid binary exploration shapes.")
    points = 0
    expanded_nodes = _nodes(value)
    seen = set()
    for descriptor in shapes:
        if not isinstance(descriptor, list) or len(descriptor) != 3:
            raise ValueError("Invalid binary exploration descriptor.")
        route_id, cell, polygons = descriptor
        if (not isinstance(route_id, str) or not isinstance(cell, str) or (route_id, cell) in seen or
                route_id not in routes or not isinstance(routes[route_id], dict) or
                not isinstance(routes[route_id].get("partial"), dict) or
                cell not in routes[route_id]["partial"] or routes[route_id]["partial"][cell] is not None or
                not isinstance(polygons, list) or not polygons):
            raise ValueError("Invalid binary exploration descriptor.")
        seen.add((route_id, cell))
        expanded_nodes += len(polygons)
        for rings in polygons:
            if not isinstance(rings, list) or not rings:
                raise ValueError("Invalid binary exploration rings.")
            expanded_nodes += len(rings)
            for count in rings:
                if type(count) is not int or not 4 <= count <= 65536:
                    raise ValueError("Invalid binary exploration ring length.")
                points += count
                expanded_nodes += 3 * count
                if expanded_nodes > 500000:
                    raise ValueError("Binary exploration is too complex.")
                if points * 16 > limit:
                    raise ValueError("Binary exploration is too complex.")
    if points * 16 != len(raw)-offset:
        raise ValueError("Invalid binary exploration coordinate count.")
    if len(seen) != sum(len(route.get("partial", {})) for route in routes.values() if isinstance(route, dict)):
        raise ValueError("Missing binary exploration geometry.")
    count = points * 2
    coordinate_bytes = bytearray(len(raw)-offset)
    for plane in range(8):
        coordinate_bytes[plane::8] = raw[offset+plane*count:offset+(plane+1)*count]
    offset = 0
    for route_id, cell, polygons in shapes:
        shape = []
        for rings in polygons:
            polygon = []
            for count in rings:
                ring = []
                for _ in range(count):
                    x, y = struct.unpack_from("<dd", coordinate_bytes, offset)
                    offset += 16
                    if any(not math.isfinite(v) or abs(v) > 2**53-1 for v in (x, y)):
                        raise ValueError("Invalid binary exploration coordinate.")
                    ring.append([x, y])
                polygon.append(ring)
            shape.append(polygon)
        routes[route_id]["partial"][cell] = shape
    validate_json(value, max_bytes=limit)
    return value
