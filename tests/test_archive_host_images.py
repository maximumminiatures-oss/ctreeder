"""Archive verification must reject incomplete or corrupt rollback copies."""
import hashlib
import io
import json
import tarfile
import pytest
from scripts.archive_host_images import verify


def bundle(tmp_path, *, corrupt=False, missing=False):
    layer=b'preserved rollback layer'
    layer_id=hashlib.sha256(layer).hexdigest()
    config=json.dumps({'rootfs':{'type':'layers','diff_ids':['sha256:'+layer_id]}}).encode()
    config_id=hashlib.sha256(config).hexdigest()
    layer_path='blobs/sha256/'+layer_id
    config_path='blobs/sha256/'+config_id
    saved=[{'Config':config_path,'RepoTags':['ctreeder:fixture'],'Layers':[layer_path]}]
    index={'manifests':[{'mediaType':'application/vnd.oci.image.layer.v1.tar','digest':'sha256:'+layer_id}]}
    files={'manifest.json':json.dumps(saved).encode(),'index.json':json.dumps(index).encode(),config_path:config}
    if not missing:files[layer_path]=b'corrupt' if corrupt else layer
    path=tmp_path/'fixture.docker.tar.gz'
    with tarfile.open(path,'w:gz') as archive:
        for name,value in files.items():
            info=tarfile.TarInfo(name);info.size=len(value);archive.addfile(info,io.BytesIO(value))
    return path,{'images':[{'Id':'sha256:'+config_id,'RepoTags':['ctreeder:fixture']}]}


def test_verified_archive_records_hash_and_exact_image_and_tag_counts(tmp_path):
    path,manifest=bundle(tmp_path)
    result=verify(path,manifest)
    assert result['content_verified'] and result['images']==1 and result['tags']==1
    assert result['sha256']==hashlib.sha256(path.read_bytes()).hexdigest()


def test_changed_layer_bytes_are_rejected(tmp_path):
    path,manifest=bundle(tmp_path,corrupt=True)
    with pytest.raises(ValueError,match='SHA-256'):verify(path,manifest)


def test_missing_referenced_layer_is_rejected(tmp_path):
    path,manifest=bundle(tmp_path,missing=True)
    with pytest.raises(ValueError,match='missing layer'):verify(path,manifest)


def test_wrong_image_identity_is_rejected(tmp_path):
    path,manifest=bundle(tmp_path);manifest['images'][0]['Id']='sha256:'+'0'*64
    with pytest.raises(ValueError,match='identities'):verify(path,manifest)


def test_missing_tag_is_rejected(tmp_path):
    path,manifest=bundle(tmp_path);manifest['images'][0]['RepoTags']=['ctreeder:other']
    with pytest.raises(ValueError,match='tags'):verify(path,manifest)
