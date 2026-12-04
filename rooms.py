from private_visibility import validate_private_request, pack_private_visibility, unpack_private_visibility, ENCODING as FOG_ENCODING, HEADER as FOG_HEADER, ENCODINGS as FOG_ENCODINGS, accepts_float64
"""Host-owned dungeons, guest participation and authoritative game commands."""

from copy import deepcopy
from datetime import datetime, timedelta, timezone
from functools import wraps
import hashlib
import hmac
import math
import json
import secrets
import uuid

from flask import current_app, jsonify, request, session, g
from flask_login import current_user, login_required, user_logged_in
from sqlalchemy import delete, update
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from game_runtime import game_runtime, GameRuntimeError
from autosave_models import AccountAutosave
from room_autosaves import capture_room_autosave, restore_room_autosave
from room_models import GameRoom, RoomMember, RoomInvite, RoomCommand, SaveCheckpoint, utcnow
from validation import validate_json, validate_state
from storage_limits import storage_available, STORAGE_FULL
from party_persistence import PartyLimitError, create_party, party_name, party_summary, with_lineage, character_lineage

CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
HOST_LEASE = timedelta(seconds=45)
INVITE_LIFETIME = timedelta(minutes=5)
MAX_ROOMS = 5
MAX_MEMBERS = 16
MAX_SAVES = 10
MAX_CHECKPOINTS = 10
GROUP_ACTION_LIFETIME = timedelta(minutes=2)
CHARACTER_COMMANDS = {
    "luck",
    "mishap_action",
    "pit_action",
    "phase",
    "steal", "steal_target", "steal_take", "steal_cancel", "attack_empty", "attack_door",
    "revive", "stand", "wake", "drop_ceiling",
    "move", "move_batch", "attack", "end_turn", "search", "stealth", "get", "leave", "disarm",
    "interact", "pick_lock", "break_door", "spell", "light", "snuff", "guard",
    "harvest_poison", "apply_poison", "drop_gear", "pickup", "collect", "persuade", "edit_character", "rename_character", "dismiss", "bury",
    "roll", "money", "coin_adjust", "coin_amount", "equip", "buy_gear", "follow_step",
    "resolve_spell", "penance", "rest", "rest_accept", "rest_cancel", "rest_alarm",
    "ancestry_invisibility", "reaction", "attack_treasure", "bury_corpse", "reorder_gear",
    "identify", "drink_potion", "read_scroll", "read_wand", "learn_scroll", "fall_response", "sell_treasure", "advance_choice", "level_up",
}
OPTION_KEYS = ("autonomous_exploration", "players_can_import", "extra_characters_without_host", "bury_others")


def reconcile_companion_ownership(db, room, previous):
    """Only server-created companions inherit a controller; never trust client ownership."""
    ownership = dict(room.ownership_json or {})
    host = db.exec(select(RoomMember).where(RoomMember.room_id == room.id, RoomMember.role == "host")).first()
    for character in room.state_json.get("characters", []):
        identifier = character.get("id")
        if (character.get("summon") or {}).get("kind") in {"floating-disc", "animate-dead"}:
            controller = character["summon"].get("casterId")
            # Linked summons always remain with their caster, never the host by default.
            ownership[identifier] = (ownership.get(controller) or previous.get(controller)
                                     or (previous.get(identifier) if character["summon"].get("kind") == "animate-dead" else None))
        elif identifier not in ownership and character.get("companion"):
            controller = character["companion"].get("controllerCharacterId")
            ownership[identifier] = previous.get(controller) or (host.id if host else None)
    ids = {character.get("id") for character in room.state_json.get("characters", [])}
    for entity in room.state_json.get("entities", []):
        if entity.get("subtype") == "character-corpse" and not entity.get("ownerMemberId"):
            entity["ownerMemberId"] = previous.get((entity.get("characterCorpse") or {}).get("id"))
    room.ownership_json = {key: owner for key, owner in ownership.items() if key in ids and owner}
    room.primary_assignments_json = {member: identifier if identifier in ids else None
                                     for member, identifier in (room.primary_assignments_json or {}).items()}


def aware(value):
    return value.replace(tzinfo=timezone.utc) if value and value.tzinfo is None else value


def digest(value, purpose):
    return hmac.new(current_app.secret_key.encode(), f"{purpose}:{value}".encode(), hashlib.sha256).hexdigest()


def guest_hash(create=False):
    key = session.get("room_guest_key") or request.cookies.get("sd_guest")
    if key and (len(key) != 43 or any(char not in "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_" for char in key)):
        key = None
    if not key and create:
        key = secrets.token_urlsafe(32)
        session["room_guest_key"] = key
        session.permanent = True
        g.room_guest_cookie = key
    return digest(key, "guest") if key else None


def find_member(db, room):
    if current_user.is_authenticated:
        member = db.exec(select(RoomMember).where(RoomMember.room_id == room.id, RoomMember.user_id == current_user.id)).first()
        if member:
            return member
    key = guest_hash()
    if key:
        return db.exec(select(RoomMember).where(RoomMember.room_id == room.id, RoomMember.guest_hash == key, RoomMember.user_id == None)).first()
    return None


def room_presence(db, room):
    members = db.exec(select(RoomMember).where(RoomMember.room_id == room.id, RoomMember.status == "active")).all()
    cutoff = utcnow() - HOST_LEASE
    online = {member.id for member in members if aware(member.last_seen_at) >= cutoff}
    return members, any(member.role == "host" and member.id in online for member in members), online


def primary_assignments(room, members):
    """Return one UI-facing primary character per member without changing ownership."""
    ownership = room.ownership_json or {}
    character_ids = [item.get("id") for item in room.state_json.get("characters", []) if isinstance(item.get("id"), str)
                     and (item.get("summon") or {}).get("kind") not in {"floating-disc", "animate-dead"}]
    stored = room.primary_assignments_json or {}
    result = {}
    for member in members:
        selected = stored.get(member.id) if member.id in stored else None
        if selected is not None and selected in character_ids and ownership.get(selected) == member.id:
            result[member.id] = selected
            continue
        if member.id in stored and stored[member.id] is None:
            result[member.id] = None
            continue
        result[member.id] = next((character_id for character_id in character_ids if ownership.get(character_id) == member.id), None)
    return result



def validate_exploration_memory(memory, state):
    """Validate private tile geometry without mixing another member's exploration."""
    if memory is None:
        return None
    if not isinstance(memory, dict) or memory.get("version") != 1 or not isinstance(memory.get("routes"), dict):
        raise ValueError("Invalid player exploration memory.")
    route_ids = {"", *(route["id"] for route in state.get("underpasses", []))}
    route_ids.add("@legacy")  # Existing terrain memory only; never current vision.
    width, height = state["map"]["width"], state["map"]["height"]
    routes = {}
    for route_id, route in memory["routes"].items():
        if route_id not in route_ids or not isinstance(route, dict):
            raise ValueError("Invalid player exploration route.")
        complete, partial = route.get("complete", {}), route.get("partial", {})
        if not isinstance(complete, dict) or not isinstance(partial, dict) or len(complete) + len(partial) > width * height:
            raise ValueError("Invalid player exploration tiles.")
        for key in [*complete, *partial]:
            try:
                x_text, y_text = key.split(",")
                x, y = int(x_text), int(y_text)
            except (AttributeError, TypeError, ValueError):
                raise ValueError("Invalid player exploration tile.") from None
            if key != f"{x},{y}" or not 0 <= x < width or not 0 <= y < height:
                raise ValueError("Invalid player exploration tile.")
            if key in complete:
                if complete[key] is not True or key in partial:
                    raise ValueError("Invalid completed exploration tile.")
                continue
            shape = partial[key]
            if not isinstance(shape, list) or not shape:
                raise ValueError("Invalid partial exploration geometry.")
            for polygon in shape:
                if not isinstance(polygon, list) or not polygon:
                    raise ValueError("Invalid partial exploration geometry.")
                for ring in polygon:
                    if not isinstance(ring, list) or len(ring) < 4:
                        raise ValueError("Invalid partial exploration geometry.")
                    for point in ring:
                        if (not isinstance(point, list) or len(point) != 2 or
                            any(type(v) not in (int, float) or not math.isfinite(v) for v in point) or
                            not x <= point[0] <= x + 1 or not y <= point[1] <= y + 1):
                            raise ValueError("Invalid partial exploration point.")
                    if ring[0] != ring[-1]:
                        raise ValueError("Invalid partial exploration ring.")
        summaries = {}
        for field in ("rooms", "halls"):
            entries = route.get(field, {})
            ids = {region["id"] for region in state.get(field, [])}
            if not isinstance(entries, dict) or any(key not in ids or flag is not True for key, flag in entries.items()):
                raise ValueError("Invalid completed exploration region.")
            summaries[field] = entries if memory.get("compactRegions") is True else {}
        routes[route_id] = {"complete": complete, "partial": partial, **summaries}
    result={"version": 1,"routes": routes,**({"compactRegions": True} if memory.get("compactRegions") is True else {})}
    replay=memory.get("replay")
    if (isinstance(replay,dict) and replay.get("version")==1 and isinstance(replay.get("observations"),list)
            and len(replay["observations"])<=256 and len(json.dumps(replay,ensure_ascii=False,separators=(",", ":")).encode())<=512*1024):
        result["replay"]=deepcopy(replay)
    return result


def validate_viewer_visibility(value, state):
    if value in (None, {}):
        return {}
    value, _ = unpack_private_visibility(value)
    width = int(state.get("map", {}).get("width", 0))
    height = int(state.get("map", {}).get("height", 0))

    def coordinates(key, items=None):
        items = value.get(key, []) if items is None else items
        if not isinstance(items, list) or len(items) > width * height:
            raise ValueError("Invalid player visibility data.")
        normalized = []
        for item in items:
            if not isinstance(item, str) or len(item) > 16:
                raise ValueError("Invalid player visibility data.")
            try:
                x_text, y_text = item.split(",", 1)
                x, y = int(x_text), int(y_text)
            except (TypeError, ValueError):
                raise ValueError("Invalid player visibility data.") from None
            if not 0 <= x < width or not 0 <= y < height:
                raise ValueError("Invalid player visibility data.")
            normalized.append(f"{x},{y}")
        return list(dict.fromkeys(normalized))

    visited = value.get("visitedRoomIds", [])
    if not isinstance(visited, list) or len(visited) > 512 or any(not isinstance(item, str) or len(item) > 120 for item in visited):
        raise ValueError("Invalid player visibility data.")
    doors = value.get("closedDoorExploredSides", {})
    if not isinstance(doors, dict) or len(doors) > 4096:
        raise ValueError("Invalid player visibility data.")
    normalized_doors = {}
    for door_id, sides in doors.items():
        if not isinstance(door_id, str) or len(door_id) > 120 or not isinstance(sides, list) or any(
                side not in {"left", "right", "top", "bottom"} for side in sides):
            raise ValueError("Invalid player visibility data.")
        normalized_doors[door_id] = list(dict.fromkeys(sides))
    route_ids = {"", *(route["id"] for route in state.get("underpasses", []))}
    route_visibility = {}
    for field in ("routeExplored", "routeDarkvisionExplored"):
        routes = value.get(field, {})
        if not isinstance(routes, dict) or any(route_id not in route_ids for route_id in routes):
            raise ValueError("Invalid player visibility route.")
        route_visibility[field] = {route_id: coordinates(field, cells) for route_id, cells in routes.items()}
    memory = validate_exploration_memory(value.get("explorationMemory"), state)
    return {
        **({"explorationMemory": memory} if memory is not None else {}),
        "exploredEver": coordinates("exploredEver"),
        **route_visibility,
        "visitedRoomIds": list(dict.fromkeys(visited)),
        "exploredInnerWallInteriors": coordinates("exploredInnerWallInteriors"),
        "closedDoorExploredSides": normalized_doors,
    }


def update_viewer_visibility(member, value, state):
    # Client visibility only updates the active floor. Inactive memories are
    # server-owned so a stale heartbeat cannot replace another floor's fog.
    if isinstance(value, dict) and "floorLevel" in value:
        if type(value["floorLevel"]) is not int or value["floorLevel"] != state["level"]:
            return
    memories = (member.visibility_json or {}).get("_floors", {})
    current = validate_viewer_visibility(value, state)
    # Older tabs cannot report precise fog; their coarse heartbeat must not erase it.
    if "explorationMemory" not in current and "explorationMemory" in (member.visibility_json or {}):
        current["explorationMemory"] = member.visibility_json["explorationMemory"]
    member.visibility_json = {**current, **({"_floors": memories} if memories else {})}


def player_feedback_state(state, owned_ids):
    """Private spell feedback is not part of another player's displayed history."""
    view = dict(state)
    for field in ("rollHistory", "activity"):
        if isinstance(state.get(field), list):
            view[field] = [entry for entry in state[field]
                           if not isinstance(entry, dict) or not entry.get("privateCharacterId") or
                           isinstance(entry["privateCharacterId"], str) and entry["privateCharacterId"] in owned_ids]
    return view


def room_view(db, room, member, *, include_state=True):
    members, host_present, online = room_presence(db, room)
    ownership = room.ownership_json or {}
    view = {
        "id": room.id, "name": room.name, "revision": room.revision, "action_revision": room.last_action_revision,
        "role": member.role, "current_player_id": member.id,
        "authenticated": bool(current_user.is_authenticated),
        "host_present": host_present, "closed": room.closed_at is not None,
        "saved_run_id": room.saved_run_id,
        "options": {key: getattr(room, key) for key in OPTION_KEYS},
        "joins_locked": room.joins_locked,
        "can_explore": room.closed_at is None and (member.role == "host" or host_present or room.autonomous_exploration),
        "players": [{"id": item.id, "display_name": item.display_name, "role": item.role, "online": item.id in online} for item in members],
        "ownership": ownership,
        "assignments": primary_assignments(room, members),
        "owned_character_ids": [key for key, owner in ownership.items() if owner == member.id],
        "error": None,
        "group_action": group_action_view(room, online),
    }
    if include_state:
        active_state = {key: value for key, value in room.state_json.items() if key != "dungeonFloors"}
        view["state_json"] = {**player_feedback_state(active_state, set(view["owned_character_ids"])),
                              "groupAction": view["group_action"]}
        if isinstance(view["state_json"].get("visibility"), dict):
            view["state_json"]["visibility"] = {key: value for key, value in view["state_json"]["visibility"].items()
                if key not in {"explorationMemory", "exploredLightPolygons", "exploredLightPolygonKeys"}}
        private = {key: value for key, value in (member.visibility_json or {}).items() if key != "_floors"}
        view["viewer_visibility"] = pack_private_visibility(private, allow_float64=accepts_float64(request.headers.get(FOG_HEADER))) if any(token.strip() in FOG_ENCODINGS for token in request.headers.get(FOG_HEADER, "").split(",")) else private
    return view


def group_action_view(room, online):
    proposal = deepcopy(room.state_json.get("groupAction"))
    if not isinstance(proposal, dict):
        return None
    if proposal.get("status") == "pending":
        try:
            expired = aware(datetime.fromisoformat(proposal["expiresAt"])) <= utcnow()
        except (KeyError, TypeError, ValueError):
            expired = True
        if expired or set(proposal.get("requiredMemberIds", [])) != set(online) or room.closed_at:
            proposal.update(status="cancelled", reason="expired" if expired else "membership_changed")
    return proposal


def cancel_group_action(room, reason):
    proposal = room.state_json.get("groupAction")
    if isinstance(proposal, dict) and proposal.get("status") == "pending":
        room.state_json = {**room.state_json, "groupAction": {**proposal, "status": "cancelled", "reason": reason}}


def body():
    if not request.is_json:
        raise ValueError("Content-Type must be application/json.")
    data = request.get_json(silent=True)
    return validate_private_request(data)


def conflict():
    return {"error": "revision_conflict", "message": "The dungeon changed. Refresh and retry your action."}, 409


def check_revision(data, room, *, heartbeat_rebase=False):
    revision=data.get("revision")
    if type(revision) is not int:return False
    if revision==room.revision:return True
    # This is the same retryable intent applied to the locked current world.
    # A later action/assignment/vote still requires a fresh client snapshot.
    return heartbeat_rebase and room.last_action_revision<=revision<room.revision



def heartbeat_command_references(room):
    """Clock ticks may also end turns, expire companions or remove carried gear.

    Those changes invalidate positional item/attack references just like actions.
    Ordinary clock advancement keeps retryable intents eligible for rebasing.
    """
    world=room.state_json
    combat=world.get('combat') or {}
    actors=[(actor.get('id'), actor.get('attacks'), [
        [item.get(key) for key in ('instanceId','gearId','name','totalUnits','quantity')]
        for item in actor.get('gear') or []]) for actor in world.get('characters') or []]
    return deepcopy((room.ownership_json, actors, [combat.get(key) for key in
        ('active','round','turnIndex','turnOrder','actionUsed')]))

def lock_room(db, room_id):
    # SQLite also acquires its write lock before reading state; PostgreSQL locks the row.
    if db.bind.dialect.name == "sqlite":
        db.exec(update(GameRoom).where(GameRoom.id == room_id).values(revision=GameRoom.revision))
    return db.exec(select(GameRoom).where(GameRoom.id == room_id).with_for_update()).first()


def create_invite(db, room, *, revoke_existing=False):
    if revoke_existing:
        db.exec(delete(RoomInvite).where(RoomInvite.room_id == room.id))
    now = utcnow()
    db.exec(delete(RoomInvite).where(RoomInvite.expires_at < now))
    for _ in range(32):
        code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(4))
        code_digest = digest(code, "invite")
        try:
            with db.begin_nested():
                db.add(RoomInvite(code_digest=code_digest, room_id=room.id, expires_at=now + INVITE_LIFETIME))
                db.flush()
            origin = current_app.config.get("PUBLIC_BASE_URL") or request.host_url.rstrip("/")
            return {"invite_code": code, "invite_url": f"{origin}/site/?join={code}", "invite_expires_at": (now + INVITE_LIFETIME).isoformat()}
        except IntegrityError:
            continue
    raise ValueError("Unable to create an invitation. Please retry.")


def register_room_routes(app, engine, User, SavedRun, SavedCharacter, rate_limit):
    @app.after_request
    def guest_cookie(response):
        if getattr(g, "clear_guest_cookie", False):
            response.delete_cookie("sd_guest", path="/", secure=app.config["SESSION_COOKIE_SECURE"], httponly=True, samesite="Lax")
        elif getattr(g, "room_guest_cookie", None):
            response.set_cookie("sd_guest", g.room_guest_cookie, max_age=30 * 86400, path="/",
                secure=app.config["SESSION_COOKIE_SECURE"], httponly=True, samesite="Lax")
        return response

    @user_logged_in.connect_via(app)
    def attach_guest_characters(sender, user):
        key = guest_hash()
        if not key:
            return
        with Session(engine) as db:
            guests = db.exec(select(RoomMember).where(RoomMember.guest_hash == key, RoomMember.user_id == None)).all()
            for guest in guests:
                room = lock_room(db, guest.room_id)
                existing = db.exec(select(RoomMember).where(RoomMember.room_id == guest.room_id, RoomMember.user_id == user.id)).first()
                if not existing:
                    guest.user_id = user.id
                    guest.guest_hash = None
                    db.add(guest)
                elif guest.status == "active" and existing.status == "active":
                    room.ownership_json = {char: existing.id if owner == guest.id else owner for char, owner in room.ownership_json.items()}
                    assignments = dict(room.primary_assignments_json or {})
                    if existing.id not in assignments and guest.id in assignments:
                        assignments[existing.id] = assignments[guest.id]
                    assignments.pop(guest.id, None)
                    room.primary_assignments_json = assignments
                    room.revision += 1
                    room.last_action_revision = room.revision
                    guest.status = "left"
                    guest.guest_hash = None
                    db.add(guest)
                    db.add(room)
            db.commit()
        session.pop("room_guest_key", None)
        g.clear_guest_cookie = True

    def checked(view):
        @wraps(view)
        def handle(*args, **kwargs):
            try:
                return view(*args, **kwargs)
            except PartyLimitError as exc:
                return {"error": "save_limit", "message": str(exc)}, 409
            except ValueError as exc:
                return {"error": "invalid_request", "message": str(exc)}, 400
            except GameRuntimeError as exc:
                return {"error": "game_unavailable", "message": str(exc)}, 503
            except IntegrityError:
                return {"error": "conflict", "message": "The room changed. Please retry."}, 409
        return handle

    def member_room(db, room_id, *, host=False):
        if request.method != "GET":
            host_id = db.exec(select(GameRoom.host_user_id).where(GameRoom.id == room_id)).first()
            account_ids = {host_id, current_user.id if current_user.is_authenticated else None} - {None}
            pending_room = db.get(GameRoom, room_id)
            proposal = (pending_room.state_json.get("groupAction") or {}) if pending_room else {}
            if proposal.get("status") == "pending" and proposal.get("action") == "save_party":
                initiator = db.get(RoomMember, proposal.get("initiatorMemberId"))
                if initiator and initiator.user_id:
                    account_ids.add(initiator.user_id)
            # Lock storage owners in a stable order before locking the room.
            for account_id in sorted(account_ids):
                db.exec(update(User).where(User.id == account_id).values(session_version=User.session_version))
            db.expire_all()
        room = db.get(GameRoom, room_id) if request.method == "GET" else lock_room(db, room_id)
        member = find_member(db, room) if room else None
        if not member or member.status != "active" or (host and member.role != "host"):
            return None, None
        if request.method != "GET":
            _, _, online = room_presence(db, room)
            proposal = group_action_view(room, online)
            if proposal != room.state_json.get("groupAction"):
                room.state_json = {**room.state_json, "groupAction": proposal}
                room.revision += 1
                room.last_action_revision = room.revision
                db.add(room)
            if proposal and proposal.get("status") == "pending" and proposal.get("action") == "save_party":
                initiator = db.get(RoomMember, proposal.get("initiatorMemberId"))
                if initiator and initiator.user_id not in account_ids:
                    raise ValueError("The room changed. Please retry your confirmation.")
        return room, member

    not_found = ({"error": "not_found", "message": "Dungeon not found."}, 404)

    @app.post("/api/rooms")
    @login_required
    @rate_limit("5 per minute")
    @checked
    def create_room():
        data = body()
        state = deepcopy(validate_state(data.get("state_json"), require_map=True))
        state.pop("groupAction", None)
        name = data.get("name", "Dungeon")
        if not isinstance(name, str) or not 1 <= len(name.strip()) <= 80:
            raise ValueError("Dungeon names must contain 1 to 80 characters.")
        options = data.get("options", {})
        if not isinstance(options, dict) or any(key in options and type(options[key]) is not bool for key in OPTION_KEYS):
            raise ValueError("Room options must be yes or no.")
        normalized_options = {key: options.get(key, False) for key in OPTION_KEYS}
        if not normalized_options["players_can_import"]:
            normalized_options["extra_characters_without_host"] = False
        with Session(engine) as db:
            db.exec(update(User).where(User.id == current_user.id).values(session_version=User.session_version))
            rooms = db.exec(select(GameRoom).where(GameRoom.host_user_id == current_user.id, GameRoom.closed_at == None)).all()
            if len(db.exec(select(GameRoom.id).where(GameRoom.host_user_id == current_user.id)).all()) >= 50:
                return {"error": "room_limit", "message": "The retained-dungeon limit has been reached."}, 409
            now = utcnow()
            for old_room in rooms:
                if aware(old_room.updated_at) < now - timedelta(hours=24):
                    old_room.closed_at = now
                    db.add(old_room)
            if sum(room.closed_at is None for room in rooms) >= MAX_ROOMS:
                return {"error": "room_limit", "message": "Close an open dungeon before hosting another."}, 409
            normalized = game_runtime.apply(state, {"type": "normalize"})["state_json"]
            room = GameRoom(host_user_id=current_user.id, name=name.strip(), state_json=normalized, **normalized_options)
            db.add(room)
            db.flush()
            initial_visibility = dict(normalized.get("visibility", {}))
            if "explorationMemory" in state.get("visibility", {}):
                initial_visibility["explorationMemory"] = state["visibility"]["explorationMemory"]
            host = RoomMember(room_id=room.id, user_id=current_user.id, display_name=(current_user.display_name or current_user.username)[:80], role="host",
                visibility_json=validate_viewer_visibility(pack_private_visibility(initial_visibility, allow_float64=accepts_float64(request.headers.get(FOG_HEADER))), normalized))
            db.add(host)
            db.flush()
            room.ownership_json = {character["id"]: host.id for character in normalized["characters"]}
            room.primary_assignments_json = {host.id: normalized["characters"][0]["id"] if normalized["characters"] else None}
            invitation = create_invite(db, room)
            db.add(room)
            if not storage_available(db, current_user.id, SavedRun, SavedCharacter):
                return STORAGE_FULL
            db.commit()
            return {**room_view(db, room, host), **invitation}, 201

    @app.post("/api/autosave/restore-room")
    @login_required
    @rate_limit("5 per minute")
    @checked
    def restore_shared_autosave():
        body()
        with Session(engine) as db:
            db.exec(update(User).where(User.id == current_user.id).values(session_version=User.session_version))
            saved = db.get(AccountAutosave, current_user.id)
            if saved is None or not saved.room_json:
                return {"error": "not_found", "message": "No multiplayer autosave is available."}, 404
            retained = db.exec(select(GameRoom).where(GameRoom.host_user_id == current_user.id)).all()
            if len(retained) >= 50 or sum(room.closed_at is None for room in retained) >= MAX_ROOMS:
                return {"error": "room_limit", "message": "Close an open dungeon before restoring another."}, 409
            room, host = restore_room_autosave(db, saved, current_user, User, OPTION_KEYS)
            invitation = create_invite(db, room)
            if not storage_available(db, current_user.id, SavedRun, SavedCharacter):
                return STORAGE_FULL
            db.commit()
            return {**room_view(db, room, host), **invitation}, 201

    @app.post("/api/rooms/join")
    @rate_limit("6 per minute; 30 per hour")
    @checked
    def join_room():
        data = body()
        code = str(data.get("code", "")).strip().upper()
        if len(code) != 4 or any(letter not in CODE_ALPHABET for letter in code):
            return {"error": "invalid_invite", "message": "The invitation is invalid or expired."}, 404
        with Session(engine) as db:
            invite = db.get(RoomInvite, digest(code, "invite"))
            if not invite or aware(invite.expires_at) <= utcnow():
                return {"error": "invalid_invite", "message": "The invitation is invalid or expired."}, 404
            room = lock_room(db, invite.room_id)
            if not room or room.closed_at or room.joins_locked:
                return {"error": "invalid_invite", "message": "The invitation is invalid or expired."}, 404
            member = find_member(db, room)
            _, _, online = room_presence(db, room)
            if not member or member.id not in online:
                cancel_group_action(room, "membership_changed")
                db.add(room)
            if member and member.status == "kicked":
                return not_found
            if not member:
                count = len(db.exec(select(RoomMember).where(RoomMember.room_id == room.id, RoomMember.status == "active")).all())
                if count >= MAX_MEMBERS:
                    return {"error": "room_full", "message": "This dungeon has reached its player limit."}, 409
                name = data.get("display_name")
                if not isinstance(name, str) or not name.strip():
                    name = (current_user.display_name or current_user.username) if current_user.is_authenticated else "Guest"
                member = RoomMember(room_id=room.id, user_id=current_user.id if current_user.is_authenticated else None,
                    guest_hash=None if current_user.is_authenticated else guest_hash(create=True), display_name=name.strip()[:80])
            member.status = "active"
            member.last_seen_at = utcnow()
            db.add(member)
            db.commit()
            return room_view(db, room, member)

    @app.post("/api/rooms/<room_id>/group-action")
    @rate_limit("60 per minute")
    @checked
    def room_group_action(room_id):
        data = body()
        action = data.get("action")
        if action not in {"save_party", "descend", "ascend"}:
            raise ValueError("Unknown group action.")
        with Session(engine) as db:
            room, member = member_room(db, room_id)
            if not room or room.closed_at:
                return not_found
            # Capture presence before renewing this requester's lease: a departed
            # required voter cannot revive an old vote by returning after expiry.
            _, _, before_online = room_presence(db, room)
            prior = group_action_view(room, before_online)
            member.last_seen_at = utcnow()
            db.add(member)
            db.flush()
            _, host_present, online = room_presence(db, room)
            if action in {"ascend", "descend"} and member.role != "host" and not (host_present or room.autonomous_exploration):
                return {"error": "host_absent", "message": "The host is away. Character loading, saving and viewing remain available."}, 403
            vote_id = data.get("vote_id")
            if vote_id is not None:
                if not isinstance(vote_id, str) or type(data.get("accept")) is not bool:
                    raise ValueError("A vote ID and yes/no response are required.")
                if not prior or prior.get("id") != vote_id or prior.get("action") != action:
                    return {"error": "vote_not_found", "message": "This confirmation is no longer available."}, 409
                if prior.get("status") != "pending":
                    room.state_json = {**room.state_json, "groupAction": prior}
                    db.add(room)
                    db.commit()
                    return room_view(db, room, member)
                proposal = prior
                if member.id not in proposal["requiredMemberIds"]:
                    return {"error": "vote_not_allowed"}, 403
                if not data["accept"]:
                    proposal.update(status="cancelled", reason="declined")
                else:
                    proposal["acceptedMemberIds"] = sorted(set(proposal["acceptedMemberIds"]) | {member.id})
            else:
                if prior and prior.get("status") == "pending":
                    return {"error": "group_action_pending", "message": "Answer the current group confirmation first."}, 409
                if action == "save_party" and not current_user.is_authenticated:
                    return {"error": "login_required", "message": "Sign in to save a party."}, 401
                if not room.state_json.get("characters"):
                    raise ValueError("Add at least one character first.")
                if action == "descend" and room.state_json.get("level", 1) >= 10:
                    raise ValueError("This is the deepest dungeon level.")
                if action == "ascend" and room.state_json.get("level", 1) <= 1:
                    raise ValueError("These stairs lead out of the dungeon.")
                now = utcnow()
                proposal = {"id": uuid.uuid4().hex, "action": action, "status": "pending",
                            "initiatorMemberId": member.id, "requiredMemberIds": sorted(online),
                            "acceptedMemberIds": [member.id], "createdAt": now.isoformat(),
                            "expiresAt": (now + GROUP_ACTION_LIFETIME).isoformat()}
                if action == "save_party":
                    proposal["name"] = party_name(data.get("name", "The Party"))
            if proposal["status"] == "pending" and set(proposal["acceptedMemberIds"]) == set(proposal["requiredMemberIds"]):
                if action == "save_party":
                    initiator = db.get(RoomMember, proposal["initiatorMemberId"])
                    if not initiator or not initiator.user_id or not db.get(User, initiator.user_id):
                        proposal.update(status="cancelled", reason="initiator_unavailable")
                    else:
                        saved = create_party(db, initiator.user_id, proposal["name"], room.state_json)
                        if not storage_available(db, initiator.user_id, SavedRun, SavedCharacter):
                            return STORAGE_FULL
                        proposal.update(status="completed", result={"party_id": saved.id, **party_summary(saved)})
                        room.state_json = {**room.state_json, "partyName": saved.name}
                else:
                    previous_ownership = dict(room.ownership_json or {})
                    old_ids = {char["id"] for char in room.state_json.get("characters", [])}
                    old_level = room.state_json["level"]
                    result = game_runtime.apply(room.state_json, {"type": action, "confirmed": True})
                    descended = validate_state(result["state_json"], require_map=True)
                    expected_level = old_level + (-1 if action == "ascend" else 1)
                    if descended["level"] != expected_level or {char["id"] for char in descended.get("characters", [])} != old_ids:
                        raise ValueError(result.get("message") or "Gather your party before using the stairs.")
                    room.state_json = descended
                    room.ownership_json = previous_ownership
                    reconcile_companion_ownership(db, room, previous_ownership)
                    for viewer in db.exec(select(RoomMember).where(RoomMember.room_id == room.id)).all():
                        old_visibility = viewer.visibility_json or {}
                        memories = dict(old_visibility.get("_floors", {}))
                        memories[str(old_level)] = {key: value for key, value in old_visibility.items() if key != "_floors"}
                        restored = memories.pop(str(expected_level), {})
                        viewer.visibility_json = {**restored, "_floors": memories}
                        db.add(viewer)
                    room.simulated_at = utcnow()
                    proposal.update(status="completed", result={"level": descended["level"], "message": result.get("message", "")[:2000]})
            room.state_json = {**room.state_json, "groupAction": proposal}
            room.updated_at = utcnow()
            room.revision += 1
            room.last_action_revision = room.revision
            db.add(room)
            automatic = capture_room_autosave(db, room, User, SavedRun, SavedCharacter, OPTION_KEYS, result.get("autosave_state_json")) if action in {"ascend", "descend"} and proposal["status"] == "completed" else None
            if not storage_available(db, room.host_user_id, SavedRun, SavedCharacter):
                return STORAGE_FULL
            db.commit()
            return {**room_view(db, room, member), "autosave": automatic}

    @app.get("/api/rooms/saved")
    @login_required
    @checked
    def saved_rooms():
        with Session(engine) as db:
            records = db.exec(select(GameRoom, RoomMember).join(RoomMember, RoomMember.room_id == GameRoom.id).join(SavedRun, SavedRun.id == GameRoom.saved_run_id).where(
                RoomMember.user_id == current_user.id, RoomMember.status == "active", SavedRun.deleted_at == None
            ).order_by(GameRoom.updated_at.desc()).limit(100)).all()
            return {"results": [{"id": room.id, "name": room.name, "role": member.role, "updated_at": room.updated_at.isoformat(), "saved_run_id": room.saved_run_id}
                for room, member in records if member.role == "host" or any(row.get("id") == member.id for row in room.saved_roster_json)]}

    @app.get("/api/rooms/<room_id>")
    @rate_limit("3000 per minute")
    @checked
    def get_room(room_id):
        with Session(engine) as db:
            room, member = member_room(db, room_id)
            if not room:
                return not_found
            include_state = request.args.get("revision", type=int) != room.revision
            return room_view(db, room, member, include_state=include_state)

    @app.post("/api/rooms/<room_id>/presence")
    @rate_limit("90 per minute")
    @checked
    def room_heartbeat(room_id):
        data = body()
        with Session(engine) as db:
            room, member = member_room(db, room_id)
            if not room:
                return not_found
            automatic = None
            now = utcnow()
            member.last_seen_at = now
            if "viewer_visibility" in data:
                update_viewer_visibility(member, data["viewer_visibility"], room.state_json)
            db.add(member)
            db.flush()
            _, host_present, online = room_presence(db, room)
            elapsed = (now - aware(room.simulated_at)).total_seconds()
            rest_state = room.state_json.get("rest")
            simulation_interval = 1 if isinstance(rest_state, dict) and rest_state.get("phase") == "sleeping" else 2
            if elapsed >= simulation_interval:
                if not room.closed_at and (host_present or room.autonomous_exploration) and room.state_json.get("characters"):
                    references = heartbeat_command_references(room)
                    result = game_runtime.apply(room.state_json, {"type": "tick", "elapsed_ms": min(15000, int(elapsed * 1000)),
                        "online_character_ids": [char for char, owner in room.ownership_json.items() if owner in online]})
                    room.state_json = validate_state(result["state_json"], require_map=True)
                    reconcile_companion_ownership(db, room, dict(room.ownership_json or {}))
                    room.revision += 1
                    if heartbeat_command_references(room) != references:
                        room.last_action_revision = room.revision
                    db.add(room)
                    if result.get("autosave_reasons"):
                        automatic = capture_room_autosave(db, room, User, SavedRun, SavedCharacter, OPTION_KEYS, result.get("autosave_state_json"))
                room.simulated_at = now
                db.add(room)
            db.commit()
            return {**room_view(db, room, member, include_state=data.get("revision") != room.revision), "autosave": automatic}

    @app.post("/api/rooms/<room_id>/commands")
    @rate_limit("1200 per minute")
    @checked
    def room_command(room_id):
        data = body()
        command = data.get("command")
        if not isinstance(command, dict) or command.get("type") not in CHARACTER_COMMANDS | {"import"}:
            raise ValueError("Unknown game action.")
        request_id = data.get("request_id")
        if not isinstance(request_id, str) or not 16 <= len(request_id) <= 64:
            raise ValueError("A unique request ID is required.")
        with Session(engine) as db:
            room, member = member_room(db, room_id)
            if not room or room.closed_at:
                return not_found
            receipt = db.exec(select(RoomCommand).where(RoomCommand.room_id == room.id, RoomCommand.member_id == member.id, RoomCommand.request_id == request_id)).first()
            if receipt:
                return {**room_view(db, room, member), "message": receipt.message, "replayed": True}
            if not check_revision(data, room, heartbeat_rebase=data.get("allow_heartbeat_rebase") is True and command.get("type") != "edit_character"):
                return conflict()
            members, host_present, online = room_presence(db, room)
            action = command["type"]
            if action != "import" and member.role != "host" and not (host_present or room.autonomous_exploration):
                return {"error": "host_absent", "message": "The host is away. Character loading, saving and viewing remain available."}, 403
            ownership = dict(room.ownership_json)
            previous_ownership = dict(ownership)
            assignments = dict(room.primary_assignments_json or {})
            own_ids = {key for key, owner in ownership.items() if owner == member.id}
            trusted = deepcopy(command)
            trusted["autosave_count_steps"] = member.role == "host"
            trusted["rest_member_id"] = member.id
            trusted["rest_member_ids"] = sorted(online | {member.id})
            if action == "rest":
                watch_order = command.get("watch_order_ids", [])
                character_ids = {item.get("id") for item in room.state_json.get("characters", [])}
                if (not isinstance(watch_order, list) or len(watch_order) > 16 or
                        any(not isinstance(identifier, str) or identifier not in character_ids for identifier in watch_order) or
                        len(set(watch_order)) != len(watch_order)):
                    raise ValueError("Invalid rest watch order.")
                trusted["watch_order_ids"] = watch_order
                trusted["rest_ownership"] = ownership
                trusted["rest_member_order"] = [item.id for item in sorted(members, key=lambda item: (aware(item.joined_at), item.id))]
            if action in {"rest_accept", "rest_cancel"}:
                trusted.pop("character_id", None)
            trusted["online_character_ids"] = [char for char, owner in ownership.items() if owner in online or owner == member.id]
            trusted["motion_id"] = request_id
            trusted["motion_actor_id"] = member.id
            trusted["follow_group_id"] = member.id
            for key in ("marching_order", "following_ids"):
                ids = command.get(key, [])
                if not isinstance(ids, list) or len(ids) > 16 or any(not isinstance(identifier, str) for identifier in ids):
                    raise ValueError("Invalid marching order.")
                if any(identifier not in own_ids for identifier in ids):
                    return {"error": "character_not_owned", "message": "Marching order can contain only your own characters."}, 403
                trusted[key] = list(dict.fromkeys(ids))
            if action == "move_batch":
                moves = command.get("moves")
                if not isinstance(moves, list) or not 1 <= len(moves) <= 8:
                    raise ValueError("Movement batches must contain 1 to 8 steps.")
                if any(not isinstance(move, dict) or type(move.get("dx")) is not int or type(move.get("dy")) is not int or
                        abs(move["dx"]) > 1 or abs(move["dy"]) > 1 or (not move["dx"] and not move["dy"])
                        for move in moves):
                    raise ValueError("Each movement step must choose an adjacent tile.")
                trusted["moves"] = [{"dx": move["dx"], "dy": move["dy"]} for move in moves]
            if action == "import":
                characters = room.state_json.get("characters", [])
                reserved = sum((item.get("pendingSpell") or {}).get("spell") == "floating disc"
                               and (item.get("pendingSpell") or {}).get("phase") == "critical" for item in characters)
                if len(characters) + reserved >= 16:
                    return {"error": "character_limit", "message": "This dungeon already contains 16 characters."}, 409
                if member.role != "host" and not room.players_can_import:
                    return {"error": "player_import_disabled", "message": "The host is assigning characters for this dungeon."}, 403
                owns_creature = any(item.get("id") in own_ids and (item.get("summon") or {}).get("kind") != "floating-disc"
                                    for item in characters)
                if member.role != "host" and owns_creature and not room.extra_characters_without_host:
                    return {"error": "import_limit", "message": "You already control a character in this dungeon."}, 403
                if "saved_character_id" in command:
                    if type(command["saved_character_id"]) is not int:
                        raise ValueError("Invalid saved character ID.")
                    if not current_user.is_authenticated:
                        return {"error": "login_required", "message": "Sign in to load a saved character."}, 401
                    saved = db.get(SavedCharacter, command["saved_character_id"])
                    if not saved or saved.user_id != current_user.id or saved.deleted_at:
                        return not_found
                    trusted["character_json"] = saved.character_json
                validate_json(trusted.get("character_json"), max_bytes=128 * 1024)
                trusted["character_json"] = with_lineage(trusted["character_json"], fallback=f"saved-character-{saved.id}" if "saved_character_id" in command else None)
                lineage = character_lineage(trusted["character_json"])
                if any(character_lineage(item) == lineage for item in characters):
                    return {"error": "duplicate_character", "message": "Only one version of this character can be loaded in the dungeon."}, 409
                trusted["new_character_id"] = uuid.uuid4().hex
                ownership[trusted["new_character_id"]] = member.id
                assignments[member.id] = trusted["new_character_id"]
            elif action == "bury_corpse":
                corpse = next((entity for entity in room.state_json.get("entities", [])
                               if entity.get("id") == command.get("entity_id") and entity.get("subtype") == "character-corpse"), None)
                if not corpse:
                    return not_found
                if member.role != "host" and not room.bury_others and corpse.get("ownerMemberId") != member.id:
                    return {"error": "character_not_owned", "message": "You can bury only your own characters."}, 403
                trusted.pop("character_id", None)
            elif action == "reaction":
                speaker_id = (room.state_json.get("encounterPrompt") or {}).get("speakerId")
                if not speaker_id or (member.role != "host" and ownership.get(speaker_id) != member.id):
                    return {"error": "reaction_not_owned", "message": "The speaker or host must answer this reaction."}, 403
                trusted["character_id"] = speaker_id
            elif action not in {"rest_accept", "rest_cancel"}:
                character_id = command.get("character_id")
                if not isinstance(character_id, str) or character_id not in ownership:
                    return not_found
                if character_id not in own_ids and not (action == "bury" and (member.role == "host" or room.bury_others)):
                    return {"error": "character_not_owned", "message": "You can control only your own characters."}, 403
                if action == "edit_character":
                    validate_json(command.get("character_json"), max_bytes=128 * 1024)
                    original = next(item for item in room.state_json["characters"] if item["id"] == character_id)
                    trusted["character_json"]["lineageId"] = character_lineage(original)
                if action in {"bury", "dismiss"}:
                    removed_owner = ownership.get(character_id)
                    ownership.pop(character_id, None)
                    if removed_owner and assignments.get(removed_owner) == character_id:
                        assignments[removed_owner] = next((item.get("id") for item in room.state_json.get("characters", [])
                            if item.get("id") != character_id and ownership.get(item.get("id")) == removed_owner), None)
            proposal = group_action_view(room, online | {member.id})
            result = game_runtime.apply(room.state_json, trusted)
            room.state_json = validate_state(result["state_json"], require_map=True)
            room.state_json = {**room.state_json, "groupAction": proposal}
            if action == "import":
                for imported in room.state_json["characters"]:
                    if imported["id"] == trusted["new_character_id"]:
                        imported["lineageId"] = lineage
            room.ownership_json = ownership
            room.primary_assignments_json = assignments
            reconcile_companion_ownership(db, room, previous_ownership)
            room.revision += 1
            room.last_action_revision = room.revision
            room.updated_at = utcnow()
            member.last_seen_at = utcnow()
            private_character = result.get("privateCharacterId")
            can_read_result = not private_character or ownership.get(private_character) == member.id
            message = result.get("message", "")[:2000] if can_read_result else ""
            db.add(room)
            db.add(member)
            db.add(RoomCommand(room_id=room.id, member_id=member.id, request_id=request_id, revision=room.revision, message=message))
            db.exec(delete(RoomCommand).where(RoomCommand.room_id == room.id, RoomCommand.created_at < utcnow() - timedelta(days=1)))
            automatic = capture_room_autosave(db, room, User, SavedRun, SavedCharacter, OPTION_KEYS, result.get("autosave_state_json")) if result.get("autosave_reasons") else None
            if not storage_available(db, room.host_user_id, SavedRun, SavedCharacter):
                return STORAGE_FULL
            db.commit()
            return {**room_view(db, room, member), "message": message,
                    "dice": result.get("dice") if can_read_result else None, "autosave": automatic}

    @app.post("/api/rooms/<room_id>/invite")
    @rate_limit("6 per minute")
    @checked
    def rotate_invite(room_id):
        body()
        with Session(engine) as db:
            room, member = member_room(db, room_id, host=True)
            if not room or room.closed_at:
                return not_found
            invite = create_invite(db, room)
            db.commit()
            return invite

    @app.patch("/api/rooms/<room_id>/options")
    @rate_limit("20 per minute")
    @checked
    def room_options(room_id):
        data = body()
        with Session(engine) as db:
            room, member = member_room(db, room_id, host=True)
            if not room:
                return not_found
            if not check_revision(data, room):
                return conflict()
            for key in (*OPTION_KEYS, "joins_locked"):
                if key in data:
                    if type(data[key]) is not bool:
                        raise ValueError("Room options must be yes or no.")
                    setattr(room, key, data[key])
            if not room.players_can_import:
                room.extra_characters_without_host = False
            room.revision += 1
            room.last_action_revision = room.revision
            db.add(room)
            db.commit()
            return room_view(db, room, member)

    @app.patch("/api/rooms/<room_id>/assignments")
    @rate_limit("30 per minute")
    @checked
    def room_assign_character(room_id):
        data = body()
        player_id = data.get("player_id")
        character_id = data.get("character_id")
        if not isinstance(player_id, str) or (character_id is not None and not isinstance(character_id, str)):
            raise ValueError("Choose a player and character.")
        with Session(engine) as db:
            room, host = member_room(db, room_id, host=True)
            if not room or room.closed_at:
                return not_found
            if not check_revision(data, room):
                return conflict()
            target = db.get(RoomMember, player_id)
            if not target or target.room_id != room.id or target.status != "active":
                return not_found
            character_ids = [item.get("id") for item in room.state_json.get("characters", [])
                             if (item.get("summon") or {}).get("kind") not in {"floating-disc", "animate-dead"}]
            if character_id is not None and character_id not in character_ids:
                return not_found

            ownership = dict(room.ownership_json or {})
            assignments = dict(room.primary_assignments_json or {})
            previous_owner = ownership.get(character_id) if character_id else None

            if character_id is None:
                if target.role != "host":
                    for owned_id, owner_id in list(ownership.items()):
                        if owner_id == target.id:
                            ownership[owned_id] = host.id
                assignments[target.id] = None
            else:
                if target.role != "host" and not room.extra_characters_without_host:
                    for owned_id, owner_id in list(ownership.items()):
                        if owner_id == target.id and owned_id != character_id:
                            ownership[owned_id] = host.id
                ownership[character_id] = target.id
                assignments[target.id] = character_id
                if previous_owner and previous_owner != target.id and assignments.get(previous_owner) == character_id:
                    assignments[previous_owner] = next((candidate_id for candidate_id in character_ids
                        if ownership.get(candidate_id) == previous_owner), None)

            room.ownership_json = ownership
            room.primary_assignments_json = assignments
            reconcile_companion_ownership(db, room, ownership)
            room.revision += 1
            room.last_action_revision = room.revision
            room.updated_at = utcnow()
            db.add(room)
            db.commit()
            return {**room_view(db, room, host), "message": "Character assignment updated."}

    @app.post("/api/rooms/<room_id>/leave")
    @checked
    def leave_room(room_id):
        data = body()
        with Session(engine) as db:
            room, member = member_room(db, room_id)
            if not room:
                return not_found
            if "viewer_visibility" in data:
                update_viewer_visibility(member, data["viewer_visibility"], room.state_json)
            member.last_seen_at = utcnow() - HOST_LEASE * 2
            cancel_group_action(room, "membership_changed")
            room.revision += 1
            room.last_action_revision = room.revision
            db.add(room)
            db.add(member)
            db.commit()
            return {"ok": True}

    @app.post("/api/rooms/<room_id>/close")
    @checked
    def close_room(room_id):
        data = body()
        with Session(engine) as db:
            room, member = member_room(db, room_id, host=True)
            if not room:
                return not_found
            if not check_revision(data, room):
                return conflict()
            room.closed_at = utcnow()
            cancel_group_action(room, "room_closed")
            room.revision += 1
            room.last_action_revision = room.revision
            db.exec(delete(RoomInvite).where(RoomInvite.room_id == room.id))
            db.add(room)
            db.commit()
            return room_view(db, room, member)

    @app.post("/api/rooms/<room_id>/resume")
    @checked
    def resume_room(room_id):
        body()
        with Session(engine) as db:
            room, member = member_room(db, room_id)
            if not room:
                return not_found
            if room.closed_at and member.role != "host":
                return {"error": "room_closed", "message": "The host has closed this dungeon."}, 403
            if room.closed_at and len(db.exec(select(GameRoom.id).where(GameRoom.host_user_id == room.host_user_id, GameRoom.closed_at == None)).all()) >= MAX_ROOMS:
                return {"error": "room_limit", "message": "Close an open dungeon before reopening this one."}, 409
            if room.saved_run_id:
                saved = db.get(SavedRun, room.saved_run_id)
                if not saved or saved.deleted_at:
                    return not_found
            room.closed_at = None
            member.last_seen_at = utcnow()
            db.add(room)
            db.add(member)
            db.commit()
            return room_view(db, room, member)

    @app.post("/api/rooms/<room_id>/players/<player_id>/kick")
    @checked
    def kick_room_player(room_id, player_id):
        body()
        with Session(engine) as db:
            room, host = member_room(db, room_id, host=True)
            target = db.get(RoomMember, player_id)
            if not room or not target or target.room_id != room.id or target.role == "host":
                return not_found
            target.status = "kicked"
            cancel_group_action(room, "membership_changed")
            room.ownership_json = {character_id: host.id if owner_id == target.id else owner_id
                for character_id, owner_id in (room.ownership_json or {}).items()}
            assignments = dict(room.primary_assignments_json or {})
            assignments.pop(target.id, None)
            room.primary_assignments_json = assignments
            room.revision += 1
            room.last_action_revision = room.revision
            db.add(target)
            db.add(room)
            invite = create_invite(db, room, revoke_existing=True)
            db.commit()
            return {**room_view(db, room, host), **invite}

    @app.post("/api/rooms/<room_id>/save")
    @login_required
    @checked
    def save_room(room_id):
        data = body()
        name = data.get("name")
        if not isinstance(name, str) or not 1 <= len(name.strip()) <= 80:
            raise ValueError("Choose a dungeon save name of 1 to 80 characters.")
        with Session(engine) as db:
            room, host = member_room(db, room_id, host=True)
            if not room:
                return not_found
            if not check_revision(data, room):
                return conflict()
            run = db.get(SavedRun, room.saved_run_id) if room.saved_run_id else None
            if run and run.deleted_at:
                return not_found
            snapshot = deepcopy(room.state_json)
            snapshot["schema_version"] = 1
            snapshot["run"] = {**snapshot.get("run", {}), "name": name.strip()}
            if run is None:
                db.exec(update(User).where(User.id == current_user.id).values(session_version=User.session_version))
                if len(db.exec(select(SavedRun.id).where(SavedRun.user_id == current_user.id, SavedRun.deleted_at == None)).all()) >= MAX_SAVES:
                    raise ValueError("Your saved-game limit has been reached.")
                run = SavedRun(user_id=current_user.id, seed=int(snapshot["seed"]), level=int(snapshot["level"]), state_json=snapshot)
                db.add(run)
                db.flush()
                room.saved_run_id = run.id
            else:
                run.revision += 1
            snapshot["run"].update(id=run.id, revision=run.revision)
            members = db.exec(select(RoomMember).where(RoomMember.room_id == room.id, RoomMember.status == "active")).all()
            roster = [{"id": item.id, "user_id": item.user_id, "display_name": item.display_name, "role": item.role} for item in members]
            run.state_json = snapshot
            run.updated_at = utcnow()
            room.name = name.strip()
            room.state_json = {**room.state_json, "run": {**room.state_json.get("run", {}), "name": name.strip(), "id": run.id, "revision": run.revision}}
            room.revision += 1
            room.last_action_revision = room.revision
            room.saved_roster_json = roster
            room.updated_at = utcnow()
            db.add(SaveCheckpoint(saved_run_id=run.id, revision=run.revision, state_json=snapshot, roster_json=roster, ownership_json=room.ownership_json))
            db.add(run)
            db.add(room)
            db.flush()
            old = db.exec(select(SaveCheckpoint.id).where(SaveCheckpoint.saved_run_id == run.id).order_by(SaveCheckpoint.id.desc()).offset(MAX_CHECKPOINTS)).all()
            if old:
                db.exec(delete(SaveCheckpoint).where(SaveCheckpoint.id.in_(old)))
            if not storage_available(db, current_user.id, SavedRun, SavedCharacter):
                return STORAGE_FULL
            db.commit()
            return {**room_view(db, room, host), "message": f"Saved {room.name}."}

    @app.post("/api/rooms/<room_id>/characters/<character_id>/save")
    @login_required
    @checked
    def save_room_character(room_id, character_id):
        data = body()
        with Session(engine) as db:
            room, member = member_room(db, room_id)
            if not room or room.ownership_json.get(character_id) != member.id:
                return not_found
            character = next((item for item in room.state_json.get("characters", []) if item["id"] == character_id), None)
            if not character:
                return not_found
            if (character.get("summon") or {}).get("kind") in {"floating-disc", "animate-dead"}:
                raise ValueError("This summon is temporary; save the party or dungeon run instead.")
            db.exec(update(User).where(User.id == current_user.id).values(session_version=User.session_version))
            if len(db.exec(select(SavedCharacter.id).where(SavedCharacter.user_id == current_user.id, SavedCharacter.deleted_at == None)).all()) >= 50:
                raise ValueError("Your saved-character limit has been reached.")
            saved = SavedCharacter(user_id=current_user.id, name=str(data.get("name") or character.get("name") or "Character")[:200], character_json=with_lineage(character))
            db.add(saved)
            if not storage_available(db, current_user.id, SavedRun, SavedCharacter):
                return STORAGE_FULL
            db.commit()
            return {"id": saved.id, "name": saved.name}, 201
