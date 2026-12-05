# Live storage and retention

The DigitalOcean Droplet `ctr-portfolio-sd` (157.230.143.58) hosts ctreeder.com,
ShadowSpawner, native nginx, the app/importer containers, PostgreSQL and Redis.
GitHub contains the source; it is not the live server. A source push does not
free server disk space or publish a frozen frontend release.

## Current retention policy - December 4, 2026

This user-approved policy supersedes the older keep-all/two-rollback recommendations
below. Keep running service images plus ONE latest verified relevant application
rollback on the server. Portfolio-only releases do not need an app rebuild and do
not advance the application rollback generation. Current retained predecessor:
`07c1a20974d6886e0c22948f137ba7b7fc5ac90f8dfa4c9e78a75797d0281ff9`
(the November 30 app, tagged pre-publish-20261204T220823Z).

On every publication, compress rollback images and save them OFF the Droplet before
removing obsolete local copies. Default private local destination:
`C:/SD_game/ShadowSpawner/rollback-archives`, outside the Git checkout/build context.
Restrict its permissions to the owner and SYSTEM. Use a private GHCR package only
after checking historical image contents; never put archives in public Git/Releases.

`python scripts/archive_host_images.py --host root@157.230.143.58 --output <private-local-directory> --keep <full-retained-image-id>`

The helper inventories tagged inactive historical application images,
streams a gzip Docker-save archive directly to the destination, and checks content
hashes, tags and image identities. It performs NO deletion. Keep its JSON inventory
and verification receipt beside the archive. Check that a Docker load restores the
expected identity; use an independent engine when available. Do not create large
intermediate archives on the nearly full Droplet. If direct streams are interrupted,
use a size-capped temporary archive with a measured free-space reserve, resumable
chunk downloads, and an exact remote/local hash comparison; delete that temporary
file after verifying the local copy. Untagged platform manifests may be components
of running images: never treat all hidden/untagged images as independent rollbacks. Compression ratios vary; verify
actual output rather than assuming the listed logical sizes are reclaimable bytes.

After the new site passes live checks and archives are verified, remove only the
explicit inventoried obsolete images, checking current container references again.
An obsolete stopped migration container may be removed only after confirming its
successful exit, archiving its image, and preserving all volumes. Keep the current
app/importer/Postgres/Redis images and latest relevant app rollback. Record exact
archive paths, SHA-256 checksums, restore results, removed/retained IDs and free space.
Keep database/config backups separately: Docker images do not contain live volumes.

The user authorized a ONE-TIME December 4 deletion of all older rollback generations.
For that cleanup, save/verify the retained November 30 image locally and remove the
older 20 generations after publishing. The abandoned full-history transfer is not a
backup. This exception is limited to that recorded inventory, not future deletions.
On future publications, `--only-keep` archives the newly retained rollback; verify
that the older generation already has a valid off-host receipt before removing it.

## Every deployment

1. Record `df -h /`, `docker system df`, running container IDs, image tags and
   volume names before making changes. Verify the protected backup and rollback
   image required by DIGITALOCEAN_DEPLOYMENT.md.
2. Allow enough free space for the proposed update. Cache cleanup can run before
   a build when needed. After successful deployment, run
   `bash scripts/maintain_host_storage.sh --clean-build-cache`.
3. The script removes only unused Docker build cache, retaining a 1 GB cache
   target. It checks that running containers, tagged images and volume names
   remain unchanged. Cache may need to be rebuilt later; this is expected.
4. If usage remains at least 85% or free space is below 4 GiB, identify the
   remaining consumers. Archive and verify off-host copies before removing an
   explicitly selected historical image or backup. Do not apply broad image,
   system or volume prune commands. Do not delete real saves, secrets, database
   volumes or immutable frontend releases/art groups to meet a disk target.
5. Recheck public pages, `/healthz`, API/session cache policy and service health.
   Record before/after free space and any unresolved storage pressure.

November 30 observation: root filesystem usage fell from 92% (2.8 GB free) to
79% (7.0 GB free) after two bounded unused-build-cache cleanups. All running
containers, tagged rollback images and volume names were verified unchanged.
Docker reports shared layers in several totals; its reclaimed-cache figures
must not be added to image totals as if all were separate filesystem bytes.
The retained frontend releases used only 21 MB. The main long-term consumers
are historical application/importer images and build cache, not the live game
database or artwork. Nothing was uploaded to a new storage provider.

## Off-host options reviewed November 30, 2026

- **GitHub Container Registry (GHCR):** appropriate for reviewed deployable
  Docker images, including private images. GitHub currently makes container
  storage and bandwidth free and promises at least one month's notice of a
  pricing change. This differs from general private Packages/Actions quotas.
  [Official billing policy](https://docs.github.com/en/billing/concepts/product-billing/github-packages).
- **Cloudflare R2 Standard:** first 10 GB-month, 1 million Class A operations
  and 10 million Class B operations per month are free. Standard storage above
  the allowance is $0.015/GB-month; Internet egress is free. A good candidate for
  client-encrypted private backup objects and public immutable art archives.
  [Official pricing](https://developers.cloudflare.com/r2/pricing/).
- **Backblaze B2:** first 10 GB free, pay-as-you-go pricing starts at $6.95/TB
  per month, with free egress up to three times average stored data. A candidate
  for encrypted backups with infrequent restores.
  [Official pricing](https://www.backblaze.com/cloud-storage/pricing).
- **DigitalOcean Spaces:** $5/month includes 250 GiB storage; its current
  product plan includes 1 TiB outbound transfer. More predictable and convenient
  on the existing provider, though likely more than this site's backups need.
  [Official pricing](https://docs.digitalocean.com/products/spaces/details/pricing/).
- **Existing local/external storage:** an encrypted, verified backup on the
  owner's existing disk has no additional cloud-storage subscription. Keep a
  second off-site copy; a powered-off local machine is not a continuously
  available restore service.

Keep source in Git and deployable images in a registry. Do not put databases,
account data, saved games, credentials or backup dumps into the public repository.
Ordinary Git rejects files over 100 MiB and is not designed for large SQL files.
[GitHub's repository guidance](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github).

Recommended next storage architecture: build reviewed new images in CI, publish
them to private GHCR and pin deployed digests. The December 4 policy above now
requires the running service images plus ONE verified application rollback on the Droplet. Retain older generations off-host
only after an image-content audit and a pull/restore check. Use client-encrypted
private R2 or B2 objects for database/configuration backups, verify restoration,
and define retention before removing local copies. These are recommendations;
this change creates no accounts, subscriptions, registry uploads or new cloud
credentials. Preserve an obsolete rollback until its compressed off-host archive is verified
and its removal is recorded under the December 4 retention policy. Avoid moving the live PostgreSQL data
directory to object storage; object storage holds backup files, not live volumes.
