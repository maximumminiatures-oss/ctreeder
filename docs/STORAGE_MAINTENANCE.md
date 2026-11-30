# Live storage and retention

The DigitalOcean Droplet `ctr-portfolio-sd` (157.230.143.58) hosts ctreeder.com,
ShadowSpawner, native nginx, the app/importer containers, PostgreSQL and Redis.
GitHub contains the source; it is not the live server. A source push does not
free server disk space or publish a frozen frontend release.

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
them to private GHCR, pin deployed digests, and keep the running image plus two
verified rollback generations on the Droplet. Retain older generations off-host
only after an image-content audit and a pull/restore check. Use client-encrypted
private R2 or B2 objects for database/configuration backups, verify restoration,
and define retention before removing local copies. These are recommendations;
this change creates no accounts, subscriptions, registry uploads or new cloud
credentials. Preserve all currently tagged rollback images until that migration
is explicitly configured and verified. Avoid moving the live PostgreSQL data
directory to object storage; object storage holds backup files, not live volumes.
