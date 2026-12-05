"""Stream private compressed image history off a host; verify it; never delete images."""
import argparse
from datetime import datetime, timezone
import gzip
import hashlib
import json
from pathlib import Path
import shlex
import subprocess
import tarfile
import time


def remote(host, command):
    return subprocess.check_output(['ssh', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', host, command], text=True)


def inventory(host, keep):
    # Inspect in memory; never persist Config.Env, credentials or container configuration.
    images = json.loads(remote(host, 'docker image inspect $(docker image ls -aq --no-trunc | sort -u)'))
    refs = []
    command = "docker container inspect --format '{{.Name}}|{{.Image}}|{{.State.Status}}|{{.Id}}' $(docker ps -aq)"
    for line in remote(host, command).splitlines():
        name, image, status, identifier = line.split('|')
        refs.append(dict(name=name.lstrip('/'), image=image, status=status, id=identifier))
    active = {ref['image'] for ref in refs if ref['status'] not in ('exited', 'dead', 'created')}
    selected = []
    for image in images:
        tags = image.get('RepoTags') or []
        historical = not tags or any(tag.startswith(('ctreeder:', 'shadowspawner:')) for tag in tags)
        if historical and image['Id'] not in active:
            selected.append({key: image[key] for key in ('Id', 'RepoTags', 'Created', 'Size', 'RootFS')})
    matches = [image for image in selected if image['Id'].removeprefix('sha256:').startswith(keep.removeprefix('sha256:'))]
    if len(matches) != 1:
        raise ValueError('The retained rollback must match exactly one inactive historical image.')
    return dict(host=host, created=datetime.now(timezone.utc).isoformat(), keep=matches[0]['Id'], images=selected, containers=refs)


def verify(archive, manifest):
    digest = hashlib.sha256()
    with archive.open('rb') as source:
        for chunk in iter(lambda: source.read(4 * 1024 * 1024), b''):
            digest.update(chunk)
    blobs = set()
    documents = {}
    total = 0
    content_bytes = 0
    files = set()
    with gzip.open(archive, 'rb') as uncompressed:
        with tarfile.open(fileobj=uncompressed, mode='r|') as bundle:
            for member in bundle:
                if not member.isfile():
                    continue
                stream = bundle.extractfile(member)
                checksum = hashlib.sha256()
                small = bytearray() if member.size < 2 * 1024 * 1024 else None
                for chunk in iter(lambda: stream.read(4 * 1024 * 1024), b''):
                    checksum.update(chunk)
                    if small is not None:
                        small.extend(chunk)
                name = member.name.removeprefix('./')
                files.add(name)
                value = checksum.hexdigest()
                if name.startswith('blobs/sha256/'):
                    if name.split('/')[-1] != value:
                        raise ValueError('Archive blob failed its SHA-256 check: ' + name)
                    blobs.add('sha256:' + value)
                elif name.endswith('.json') and Path(name).stem == value:
                    blobs.add('sha256:' + value)
                if small is not None:
                    try:
                        documents[name] = json.loads(small)
                    except (ValueError, UnicodeDecodeError):
                        pass
                total += 1
                content_bytes += member.size
        # Read the gzip trailer too, validating its checksum and stream completion.
        while uncompressed.read(4 * 1024 * 1024):
            pass
    expected = {image['Id'] for image in manifest['images']}
    missing = expected - blobs
    if missing:
        raise ValueError('Archive does not contain the expected image identities: ' + ', '.join(sorted(missing)))
    def check_descriptors(value):
        if isinstance(value, dict):
            if value.get('mediaType') and value.get('digest', '').startswith('sha256:') and value['digest'] not in blobs:
                raise ValueError('Archive references a missing layer or manifest.')
            for child in value.values():
                check_descriptors(child)
        elif isinstance(value, list):
            for child in value:
                check_descriptors(child)
    for value in documents.values():
        check_descriptors(value)
    entries = documents.get('manifest.json', [])
    for entry in entries:
        if any(name.removeprefix('./') not in files for name in [entry['Config'], *entry['Layers']]):
            raise ValueError('Archive references missing saved-image content.')
    tags = {tag for entry in entries for tag in entry.get('RepoTags') or []}
    expected_tags = {tag for image in manifest['images'] for tag in image.get('RepoTags') or []}
    if not expected_tags <= tags:
        raise ValueError('Archive is missing selected image tags.')
    return dict(archive=str(archive.resolve()), sha256=digest.hexdigest(), bytes=archive.stat().st_size,
                images=len(expected), tags=len(expected_tags), checked_files=total, content_bytes=content_bytes, content_verified=True,
                verified_at=datetime.now(timezone.utc).isoformat())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--host')
    parser.add_argument('--output', type=Path)
    parser.add_argument('--keep')
    parser.add_argument('--verify', type=Path)
    parser.add_argument('--only-keep', action='store_true', help='Archive only the retained rollback; inventory still records the prior generations.')
    args = parser.parse_args()
    if args.verify:
        manifest = json.loads(args.verify.with_suffix('.inventory.json').read_text())
        receipt = verify(args.verify, manifest)
        args.verify.with_suffix('.verified.json').write_text(json.dumps(receipt, indent=2), encoding='utf-8')
        print(json.dumps(receipt), flush=True)
        return
    if not all((args.host, args.output, args.keep)):
        parser.error('--host, --output and --keep are required for archival.')
    args.output.mkdir(parents=True, exist_ok=True)
    manifest = inventory(args.host, args.keep)
    if args.only_keep:
        manifest['prior_inventory'] = manifest['images']
        manifest['images'] = [image for image in manifest['images'] if image['Id'] == manifest['keep']]
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    archive = args.output / ('images-' + stamp + '.docker.tar.gz')
    archive.with_suffix('.inventory.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')
    names = sorted({tag for image in manifest['images'] for tag in (image.get('RepoTags') or [image['Id']])})
    command = 'docker image save ' + ' '.join(map(shlex.quote, names)) + ' | nice -n 15 gzip -1'
    process = subprocess.Popen(['ssh', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', args.host,
                                'bash -o pipefail -c ' + shlex.quote(command)], stdout=subprocess.PIPE)
    size = 0
    last = time.monotonic()
    print(json.dumps(dict(archiving=len(manifest['images']), destination=str(archive))), flush=True)
    try:
        with archive.open('xb') as destination:
            for chunk in iter(lambda: process.stdout.read(1024 * 1024), b''):
                destination.write(chunk)
                size += len(chunk)
                if time.monotonic() - last > 25:
                    print(json.dumps(dict(received_mib=round(size / 1048576))), flush=True)
                    last = time.monotonic()
        if process.wait() != 0:
            raise RuntimeError('Remote image-save/compression failed; do not delete anything.')
    except BaseException:
        process.kill()
        process.wait()
        raise
    print('Archive transferred; verifying all content hashes and image identities.', flush=True)
    receipt = verify(archive, manifest)
    archive.with_suffix('.verified.json').write_text(json.dumps(receipt, indent=2), encoding='utf-8')
    print(json.dumps(receipt), flush=True)


if __name__ == '__main__':
    main()
