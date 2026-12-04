from datetime import timedelta
from copy import deepcopy
import uuid
from sqlmodel import Session
from app import engine
from room_models import GameRoom,utcnow
from test_rooms import clients,create,post,command

def tick(host,room):
    with Session(engine) as db:
        current=db.get(GameRoom,room['id']);current.simulated_at=utcnow()-timedelta(seconds=3);db.add(current);db.commit()
    result=post(host,f"/api/rooms/{room['id']}/presence",{'revision':room['revision']})
    assert result.status_code==200,result.json
    return result.json

def payload(revision,**fields):
    return {'revision':revision,'request_id':str(uuid.uuid4()),'allow_heartbeat_rebase':True,'command':{'type':'move','character_id':'host-char','dx':1,'dy':0},**fields}

def test_heartbeat_only_updates_rebase_intent_once_without_losing_current_tick_state(clients):
    host,_,_=clients;room=create(host);before=deepcopy(room['state_json']['characters'][0]);advanced=tick(host,room)
    assert advanced['revision']>room['revision'] and advanced['action_revision']==room['action_revision']
    data=payload(room['revision']);result=post(host,f"/api/rooms/{room['id']}/commands",data)
    assert result.status_code==200,result.json
    assert result.json['state_json']['characters'][0]['x']==before['x']+1
    assert result.json['action_revision']==result.json['revision']
    replay=post(host,f"/api/rooms/{room['id']}/commands",data)
    assert replay.status_code==200 and replay.json['replayed']
    assert replay.json['state_json']['characters'][0]['x']==before['x']+1

def test_edits_legacy_clients_and_intervening_actions_keep_strict_revision_guards(clients):
    host,_,_=clients;room=create(host);advanced=tick(host,room);path=f"/api/rooms/{room['id']}/commands"
    legacy=payload(room['revision']);legacy.pop('allow_heartbeat_rebase')
    assert post(host,path,legacy).status_code==409
    edit=payload(room['revision'],command={'type':'edit_character','character_id':'host-char','character_json':room['state_json']['characters'][0]})
    assert post(host,path,edit).status_code==409
    moved=command(host,room,'move',character_id='host-char',dx=1,dy=0);assert moved.status_code==200,moved.json
    assert post(host,path,payload(advanced['revision'])).status_code==409

def test_repeated_overlapping_heartbeat_snapshots_do_not_starve_valid_commands(clients):
    host,_,_=clients;room=create(host)
    for i in range(30):
        snapshot=host.get(f"/api/rooms/{room['id']}").json
        tick(host,snapshot)
        data=payload(snapshot['revision']);data['command']['dx']=1 if i%2==0 else -1
        result=post(host,f"/api/rooms/{room['id']}/commands",data)
        assert result.status_code==200,result.json
        assert result.json['state_json']['characters'][0]['x']==(3 if i%2==0 else 2)


def test_action_watermark_migration_backfills_once_and_preserves_later_ticks(monkeypatch):
    import app as app_module
    from sqlalchemy import create_engine,text
    isolated=create_engine('sqlite:///:memory:')
    with isolated.begin() as db:
        db.execute(text('CREATE TABLE game_rooms (id INTEGER PRIMARY KEY, revision INTEGER NOT NULL)'))
        db.execute(text('INSERT INTO game_rooms VALUES (1, 29)'))
    monkeypatch.setattr(app_module,'engine',isolated)
    monkeypatch.setattr(app_module,'DATABASE_URL','sqlite:///:memory:')
    app_module.migrate_existing_database()
    with isolated.begin() as db:
        assert db.execute(text('SELECT last_action_revision FROM game_rooms')).scalar_one()==29
        db.execute(text('UPDATE game_rooms SET revision=32'))
    app_module.migrate_existing_database()
    with isolated.connect() as db:
        assert db.execute(text('SELECT last_action_revision FROM game_rooms')).scalar_one()==29
    isolated.dispose()


def test_concurrent_host_and_guest_heartbeats_do_not_reject_a_valid_host_move(clients):
    import pytest
    if engine.dialect.name!='postgresql':
        pytest.skip('Simultaneous independent transactions require the PostgreSQL CI service; SQLite uses one shared in-memory connection.')
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from app import app
    from test_rooms import join
    host,guest,_=clients;room=create(host);join(guest,room)
    heartbeat_host=app.test_client()
    heartbeat_host.set_cookie('session',host.get_cookie('session').value)
    with ThreadPoolExecutor(max_workers=3) as pool:
        for i in range(20):
            snapshot=host.get(f"/api/rooms/{room['id']}").json
            with Session(engine) as db:
                current=db.get(GameRoom,room['id']);current.simulated_at=utcnow()-timedelta(seconds=3);db.add(current);db.commit()
            gate=Barrier(3)
            def presence(client):
                gate.wait();return post(client,f"/api/rooms/{room['id']}/presence",{'revision':snapshot['revision']})
            def move():
                gate.wait();data=payload(snapshot['revision']);data['command']['dx']=1 if i%2==0 else -1
                return post(host,f"/api/rooms/{room['id']}/commands",data)
            jobs=[pool.submit(presence,heartbeat_host),pool.submit(presence,guest),pool.submit(move)]
            responses=[job.result(timeout=45) for job in jobs]
            assert all(r.status_code==200 for r in responses),[r.json for r in responses]
            assert responses[-1].json['state_json']['characters'][0]['x']==(3 if i%2==0 else 2)


def test_tick_that_changes_inventory_or_turn_references_still_rejects_stale_commands(clients,monkeypatch):
    import rooms
    host,_,_=clients
    original_apply=rooms.game_runtime.apply
    for change in ('gear','turn'):
        monkeypatch.setattr(rooms.game_runtime,'apply',original_apply)
        room=create(host)
        def apply(state,action):
            assert action['type']=='tick'
            state=deepcopy(state)
            if change=='gear':state['characters'][0]['gear']=[{'name':'Dagger','slots':1}]
            else:state['combat']={'active':True,'round':1,'turnIndex':0,'turnOrder':[],'actionUsed':False}
            return {'state_json':state}
        monkeypatch.setattr(rooms.game_runtime,'apply',apply)
        advanced=tick(host,room)
        assert advanced['action_revision']==advanced['revision']
        result=post(host,f"/api/rooms/{room['id']}/commands",payload(room['revision']))
        assert result.status_code==409,result.json
