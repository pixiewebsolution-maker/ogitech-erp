# Deploying OAGITECH ERP on an Ubuntu server (no Docker)

Target: Ubuntu 24.04 LTS, one server. Test server first; the same steps apply to production later.
Components: PostgreSQL 16 (apt) · Node.js 22 · the app under systemd · Caddy (HTTPS) · local disk for uploaded files.

## 1. One-time server setup

```bash
sudo apt update && sudo apt install -y postgresql postgresql-contrib git curl ufw debian-keyring debian-archive-keyring apt-transport-https
# Node.js 22 (NodeSource) and Caddy (official repo): follow their install pages, then:
sudo adduser --system --group --home /opt/oagitech oagitech
sudo mkdir -p /opt/oagitech/releases /var/lib/oagitech/files /etc/oagitech /var/backups/oagitech
sudo chown -R oagitech:oagitech /opt/oagitech /var/lib/oagitech /var/backups/oagitech
sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw enable
```

Database (set a long random superuser password; it is used only by `db:bootstrap`):

```bash
sudo -u postgres psql -c "alter user postgres password 'CHANGE-ME-LONG-RANDOM'"
```
PostgreSQL listens on localhost only by default. Do not open port 5432.

## 2. Configuration

Create `/etc/oagitech/oagitech.env` (mode 600, owner `oagitech`) from `.env.example`:
production URLs (`BETTER_AUTH_URL`, `APP_BASE_URL` = `https://your-domain`; printed equipment QR labels embed this address, so fix it before printing labels), `DB_PORT=5432`, random passwords for
`APP_OWNER_PASSWORD` / `APP_USER_PASSWORD`, `BETTER_AUTH_SECRET` = `openssl rand -hex 32`,
`FILE_STORAGE_DIR=/var/lib/oagitech/files`, and a strong `SEED_ADMIN_PASSWORD`. Never commit this file.

## 3. First release

```bash
sudo -u oagitech git clone <repo-url> /opt/oagitech/repo && cd /opt/oagitech/repo
set -a; . /etc/oagitech/oagitech.env; set +a
npm ci && npm run db:bootstrap        # creates database + the two app roles (once)
deploy/release.sh                      # build, migrate, seed, switch, restart, health-check
sudo cp deploy/oagitech.service deploy/oagitech-backup.service deploy/oagitech-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now oagitech oagitech-backup.timer
sudo cp deploy/Caddyfile /etc/caddy/Caddyfile   # edit the domain first
sudo systemctl reload caddy
```
Allow the deploy user to restart the service without a password:
`echo 'oagitech ALL=(root) NOPASSWD: /bin/systemctl restart oagitech' | sudo tee /etc/sudoers.d/oagitech`

The first Super Admin is created from `SEED_ADMIN_*`; they must set up two-factor authentication at first sign-in.

## 4. Updating

```bash
cd /opt/oagitech/repo && git pull && deploy/release.sh
```
The script keeps the 5 newest releases and rolls the code back automatically if the health check fails.

## 5. Backups and restore

- Nightly at 02:30 via the systemd timer: `pg_dump` + uploaded files, kept 14 days in `/var/backups/oagitech`.
- Test-phase data is treated as non-critical. **Before production go-live, copy `/var/backups/oagitech` to a second machine**
  (rsync/scp job); a backup on the same disk does not protect against disk or server loss.
- Restore (stop the app first): `sudo systemctl stop oagitech && deploy/restore.sh <db-dump> [files-tarball]`.
  Rehearse a restore on the test server before go-live.

## 6. Domain and HTTPS

Phones need HTTPS to install the employee portal and to use the camera reliably. Point a DNS A record at the server and put the
domain in `deploy/Caddyfile`. For a test server reachable only by IP, use Caddy `tls internal` (browsers warn once).

## 7. Local development on Windows (no Docker)

```bash
cp .env.example .env            # then set values (see below)
npm install
npm run dev:db                  # real PostgreSQL via embedded-postgres, data in .local/pgdata (leave running)
npm run db:bootstrap && npm run db:migrate && npm run db:seed
npm run dev                     # http://localhost:3000
npm run db:test                 # RLS / authorisation tests
```
For local development use `DB_PORT=54329` and the matching `DATABASE_*_URL` ports; the app roles and RLS behave exactly as on the server.
