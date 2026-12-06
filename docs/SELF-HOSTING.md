# Self-hosting

Cue is a single Node process with a SQLite database and a recordings directory. A 1 vCPU / 1 GB server is enough for a small research programme; storage is dominated by video.

## Requirements

- Docker Engine 24+ with the Compose plugin (recommended), or Node.js 22.13+.
- A hostname and TLS termination if participants are remote (screen capture requires a secure context: HTTPS or localhost).
- Outbound internet is **not** required. Inbound access on 8080 (or your proxy) is.

## Docker Compose

```bash
git clone https://github.com/chandanritvik/cue.git
cd cue
docker compose up -d --build
```

Open `http://localhost:8080` and create the first administrator. The first account becomes the workspace admin; additional accounts follow `SIGNUP_ENABLED`.

Set `BASE_URL` to the address participants will use. It is used for share links and (with `COOKIE_SECURE=true`) secure cookies:

```yaml
environment:
  BASE_URL: https://research.example.com
  COOKIE_SECURE: "true"
  SIGNUP_ENABLED: "false"
  RETENTION_DAYS: "180"
```

### Using a bind mount

By default the named volume `cue-data` stores `/data`. To keep backups simple:

```yaml
volumes:
  - ./data:/data
```

On Linux, make sure the container user (UID 1001) can write to `./data`:

```bash
mkdir -p data && sudo chown -R 1001:1001 data
```

### Tags and images

Compose builds from source, which is the most reproducible option. Tagged releases are also published to GHCR as `ghcr.io/chandanritvik/cue:<version>` and `:latest` by the release workflow. If you use a prebuilt image, pin a version:

```yaml
services:
  cue:
    image: ghcr.io/chandanritvik/cue:0.1.0
```

## HTTPS with Caddy

The repository includes an optional overlay and Caddyfile:

```bash
DOMAIN=research.example.com docker compose -f docker-compose.yml -f docker-compose.caddy.yml up -d --build
```

Caddy obtains and renews certificates automatically. It expects ports 80/443 to be reachable. The app port is bound to localhost only in the overlay.

### nginx example

```nginx
server {
  listen 443 ssl http2;
  server_name research.example.com;
  client_max_body_size 60m;          # recording chunks are small, but leave headroom

  location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_read_timeout 300s;         # AI and transcription can be slow
  }
}
```

Set `BASE_URL=https://research.example.com` and `COOKIE_SECURE=true`.

## Backups

Everything important is in `/data`:

- `cue.db` (plus `cue.db-wal` and `cue.db-shm` while running)
- `recordings/`

Safest options, in order:

1. Stop the container, copy `/data`, start again. Consistent and simple.
2. Use SQLite's online backup: `docker compose exec cue node -e "..."` is not exposed in v0.1; use `sqlite3 /data/cue.db ".backup '/tmp/cue.db'"` inside the container, then copy recordings separately.
3. Snapshot the volume at the filesystem level, accepting a small chance of a torn WAL.

Example stop-and-copy:

```bash
docker compose stop
docker run --rm -v cue-data:/data -v "$PWD:/backup" alpine \
  tar czf /backup/cue-backup-$(date +%F).tar.gz -C /data .
docker compose start
```

Recordings are large; back them up incrementally or only keep the database plus the sessions you need.

### Restore

```bash
docker compose down
docker run --rm -v cue-data:/data -v "$PWD:/backup" alpine \
  sh -c 'rm -rf /data/* && tar xzf /backup/cue-backup-YYYY-MM-DD.tar.gz -C /data'
docker compose up -d
```

## Upgrades

```bash
git pull
docker compose up -d --build
```

Migrations run on boot inside a transaction. Back up before major upgrades. There is no downgrade path; restore the backup instead.

## Storage sizing

A 10-minute screen recording at ~2.4 Mbps is roughly 180 MB, but real content varies widely. Plan:

- 10 participants × 10 minutes ≈ 1–2 GB.
- Enable `RETENTION_DAYS` or delete sessions after analysis.
- Monitor the volume: `docker system df -v`.

The upload cap is `MAX_RECORDING_MB` (default 512 MB). Increase it only if you expect very long sessions.

## Reverse proxy and cookies

- Terminate TLS at the proxy and forward `X-Forwarded-Proto`/`X-Forwarded-Host`.
- Keep the public origin in `BASE_URL`; Cue rejects mutating API requests whose `Origin` does not match the request host or `BASE_URL`.
- `COOKIE_SECURE=true` is required over HTTPS. Without it, modern browsers still accept `SameSite=Lax` cookies, but you should not serve research data over plain HTTP.
- WebSocket is not used, so no upgrade headers are required.

## Email

There is no SMTP dependency. Cue does not send invitations or password-reset emails; accounts are created by an administrator or the public sign-up page. If you need password resets, an admin can create a new account or reset the database manually. Email is on the roadmap.

## Health and monitoring

```bash
curl -fsS http://localhost:8080/api/health
# {"ok":true,"version":"0.1.0","uptime":42}
```

The image has a built-in healthcheck. Container logs are plain stdout:

```bash
docker compose logs -f cue
```

There is no metrics endpoint. Monitor disk space and HTTP availability.

## Troubleshooting

| Symptom                                                   | Likely cause                                                        | Fix                                                                                   |
| --------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Participants see “recording required” but cannot continue | Browser blocked screen capture, or the page is not a secure context | Use HTTPS or localhost; desktop Chrome/Edge/Firefox                                   |
| Video shows “No recording uploaded”                       | Screen share was stopped, upload failed, or the tab closed early    | Check container logs; recordings upload in 3 s chunks, so a crash loses only the tail |
| Share link points at localhost                            | `BASE_URL` is not set                                               | Set it to the public origin and restart                                               |
| Login cookie does not stick behind a proxy                | Wrong `BASE_URL`/`COOKIE_SECURE`, or proxy rewrites Host            | Set both, forward `Host` and `X-Forwarded-Proto`                                      |
| “Cross-origin request blocked”                            | `Origin` differs from host/`BASE_URL`                               | Use one canonical origin; avoid mixing www and apex                                   |
| AI test fails                                             | Wrong URL/model, or the container cannot reach the host             | See [AI.md](AI.md#troubleshooting)                                                    |
| `SQLITE_BUSY`                                             | Another process writing to the same file                            | Run one container; do not mount the same SQLite file into two instances               |
| Disk full                                                 | Recordings without retention                                        | Enable retention, delete sessions, expand the volume                                  |

## Security checklist

- [ ] HTTPS everywhere, `BASE_URL` set, `COOKIE_SECURE=true`
- [ ] `SIGNUP_ENABLED=false` after creating accounts
- [ ] Strong admin password; unique per person
- [ ] Retention configured to your policy
- [ ] Backups tested and encrypted at rest
- [ ] Data volume access limited to the host
- [ ] Reverse proxy limits request body size and rate (optional, defence in depth)
- [ ] AI endpoint is local, or the data-processing implications are accepted
