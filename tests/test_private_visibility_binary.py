import base64,gzip,json,random,re,struct
from copy import deepcopy
import pytest
from private_visibility import pack_private_visibility,unpack_private_visibility,ENCODING,HEADER,FLOAT64_ENCODING
from private_visibility_binary import pack_coordinates,unpack_coordinates
from rooms import validate_viewer_visibility
from test_rooms import clients,create,join,post,dungeon

LIMIT=5*1024*1024
def geometry():
    ring=[[1,1],[1.9999999999999998,1.2345678901234567],[2,2],[1,1]]
    return {'floorLevel':1,'explorationMemory':{'version':1,'routes':{'':{'complete':{'2,2':True},'partial':{'1,1':[[ring,[[1.1,1.1],[1.2,1.1],[1.1,1.2],[1.1,1.1]]]]},'rooms':{},'halls':{}},'@legacy':{'complete':{'3,3':True},'partial':{},'rooms':{},'halls':{}}}},'closedDoorExploredSides':{'door':['left']}}

def noisy():
    value=geometry();rng=random.Random(1984)
    ring=[[1+rng.random(),1+rng.random()] for _ in range(45000)];ring.append(ring[0][:])
    value['explorationMemory']['routes']['']['partial']['1,1']=[[ring]]
    return value

def with_dice_like_header(binary):
    extra=base64.b64decode('AAAA/999d6/AAAAA')
    header=bytearray(binary[:10]);header[3]|=4
    return bytes(header)+struct.pack('<H',len(extra))+extra+binary[10:]

def test_float64_container_preserves_every_number_hole_route_and_flag():
    value=geometry();before=deepcopy(value)
    assert unpack_coordinates(pack_coordinates(value,LIMIT),LIMIT)==value
    assert value==before

def test_large_high_entropy_visibility_falls_back_without_raising_existing_limits():
    value=noisy()
    with pytest.raises(ValueError,match='too large'):pack_private_visibility(value)
    packed=pack_private_visibility(value,allow_float64=True)
    assert packed['encoding']==FLOAT64_ENCODING
    assert len(json.dumps(packed).encode())<=1024*1024
    assert unpack_private_visibility(packed)[0]==value

def poison_first_coordinate(binary):
    offset=12+struct.unpack_from('<I',binary,8)[0];count=(len(binary)-offset)//8
    for plane,byte in enumerate(struct.pack('<d',float('nan'))):binary[offset+plane*count]=byte


@pytest.mark.parametrize('change',[
    lambda b:b.__setitem__(0,0),lambda b:struct.pack_into('<I',b,8,len(b)+1),
    lambda b:b.extend(b'\0'),lambda b:b.extend(b'\0'*16),
    poison_first_coordinate,
])
def test_binary_header_length_counts_and_nonfinite_values_rejected(change):
    binary=bytearray(pack_coordinates(geometry(),LIMIT));change(binary)
    with pytest.raises(ValueError):unpack_coordinates(bytes(binary),LIMIT)

def test_invalid_descriptors_and_duplicate_paths_are_rejected():
    binary=pack_coordinates(geometry(),LIMIT);length=struct.unpack_from('<I',binary,8)[0];meta=json.loads(binary[12:12+length]);tail=binary[12+length:]
    for mutate in [lambda m:m['shapes'].append(deepcopy(m['shapes'][0])),lambda m:m['shapes'][0][2][0].__setitem__(0,3),lambda m:m['shapes'][0].__setitem__(0,'missing'),lambda m:m.update(extra=True)]:
        altered=deepcopy(meta);mutate(altered);data=json.dumps(altered).encode()
        with pytest.raises(ValueError):unpack_coordinates(binary[:8]+struct.pack('<I',len(data))+data+tail,LIMIT)

def test_valid_gzip_base64_is_not_dice_but_decoded_text_still_is():
    value=geometry();raw=json.dumps(value,separators=(',',':')).encode();binary=with_dice_like_header(gzip.compress(raw,mtime=0));encoded=base64.b64encode(binary).decode()
    assert re.search(r'(?<!\w)999d6(?=$|[^\w])',encoded)
    packed={'encoding':ENCODING,'bytes':len(raw),'data':[encoded],'floorLevel':1}
    assert unpack_private_visibility(packed)[0]==value
    bad={'encoding':ENCODING,'bytes':len(b'{"note":"999d6"}'),'data':[base64.b64encode(gzip.compress(b'{"note":"999d6"}')).decode()]}
    with pytest.raises(ValueError,match='100 dice'):unpack_private_visibility(bad)

def test_opaque_transport_validation_does_not_disable_normal_request_dice_checks(clients):
    host,guest,_=clients;room=create(host);join(guest,room);value=geometry();raw=json.dumps(value,separators=(',',':')).encode()
    packed={'encoding':ENCODING,'bytes':len(raw),'data':[base64.b64encode(with_dice_like_header(gzip.compress(raw,mtime=0))).decode()],'floorLevel':1}
    saved=post(guest,f"/api/rooms/{room['id']}/presence",{'viewer_visibility':packed})
    assert saved.status_code==200,saved.json
    result=post(guest,f"/api/rooms/{room['id']}/presence",{'viewer_visibility':packed,'expression':'999d6'})
    assert result.status_code==400

def test_new_response_capability_is_explicit_and_old_clients_remain_legacy(clients):
    host,guest,_=clients;room=create(host);join(guest,room);value=geometry();raw=pack_coordinates(value,LIMIT)
    packed={'encoding':FLOAT64_ENCODING,'bytes':len(raw),'data':[base64.b64encode(gzip.compress(raw,mtime=0)).decode()],'floorLevel':1}
    result=post(guest,f"/api/rooms/{room['id']}/presence",{'viewer_visibility':packed});assert result.status_code==200,result.json
    assert result.json['viewer_visibility']['explorationMemory']==value['explorationMemory']
    # Small responses stay ordinary JSON; a bogus token cannot negotiate a new format.
    response=guest.get(f"/api/rooms/{room['id']}",headers={HEADER:FLOAT64_ENCODING+', '+ENCODING})
    assert response.status_code==200 and response.headers['Cache-Control']=='no-store'

def test_binary_points_are_still_checked_against_their_actual_tile():
    value=geometry();value['explorationMemory']['routes']['']['partial']['1,1'][0][0][1][0]=2.1
    raw=pack_coordinates(value,LIMIT);packed={'encoding':FLOAT64_ENCODING,'bytes':len(raw),'data':[base64.b64encode(gzip.compress(raw)).decode()],'floorLevel':1}
    with pytest.raises(ValueError,match='point'):validate_viewer_visibility(packed,dungeon())


@pytest.mark.parametrize('bad',[None,[],True,'bad',{'routes':[]},{'routes':{'':{'partial':[]}}}])
def test_invalid_route_containers_fail_cleanly(bad):
    binary=pack_coordinates(geometry(),LIMIT);length=struct.unpack_from('<I',binary,8)[0]
    meta=json.loads(binary[12:12+length]);meta['value']['explorationMemory']=bad
    data=json.dumps(meta).encode()
    with pytest.raises(ValueError):unpack_coordinates(binary[:8]+struct.pack('<I',len(data))+data+binary[12+length:],LIMIT)


def test_expanded_node_budget_is_checked_before_reconstructing_points():
    value=geometry();ring=[[1.1,1.1]]*45000
    value['explorationMemory']['routes']['']['partial']['1,1']=[[ring,ring,ring,ring]]
    with pytest.raises(ValueError,match='complex'):unpack_coordinates(pack_coordinates(value,LIMIT),LIMIT)


def test_generated_follower_motion_ids_are_not_player_dice_expressions():
    from validation import validate_json
    identifier='123456d6-1234-4123-8123-123456789012'
    for suffix in ['',':f:0',':f:15']:
        assert validate_json({'id':identifier+suffix})
    for expression in ['123456d6','123456d6:f:0','999d6 + 1']:
        with pytest.raises(ValueError,match='100 dice'):validate_json({'expression':expression})
