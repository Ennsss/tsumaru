# Free production deployment

Tsumaru runs as one Dockerized web/API service with SQLite, a daily backup service,
and a Cloudflare Tunnel. The tunnel makes the site public without opening ports 80,
443, or 3001 on the VM.

## What costs money

- Domain registration: paid yearly at the registrar you choose.
- Oracle Cloud Always Free VM: $0 while the account and VM remain eligible.
- Cloudflare DNS and Tunnel: $0 on the free plan for this setup.
- GitHub Actions: normally $0 for a public repository and within the included quota
  for a private repository.

Free cloud capacity is not guaranteed. Oracle can reclaim an idle Always Free
compute instance, so keep the SQLite backup volume in mind and periodically copy a
backup off the VM.

## 1. Buy and connect the domain

Buy the domain from a registrar such as Porkbun or Cloudflare Registrar. Add the
domain to a free Cloudflare account, then replace the registrar's nameservers with
the two nameservers Cloudflare gives you. Wait until Cloudflare reports the zone as
active.

## 2. Create the free server

In Oracle Cloud, create an Always Free Ubuntu 24.04 VM. An Ampere A1 shape with 2
OCPUs, 12 GB RAM, and a 50 GB boot volume is plenty. Save the SSH private key.
Oracle's network security list only needs inbound TCP 22 from your IP; the app's
public traffic travels outbound through Cloudflare Tunnel.

Connect to the VM and run:

```bash
curl -fsSL https://raw.githubusercontent.com/Ennsss/tsumaru/master/scripts/bootstrap-ubuntu.sh | bash
```

Reconnect once so your user gets Docker permissions.

## 3. Create the tunnel

In the Cloudflare dashboard, go to Networking > Tunnels and create a Cloudflared tunnel.
Add a public hostname, for example `read.yourdomain.com`, and point its service to:

```text
http://app:3001
```

Choose the Docker environment and copy only the token from Cloudflare's generated
command. On the VM:

```bash
nano /opt/tsumaru/.env.production
```

Replace the placeholder value of `CLOUDFLARE_TUNNEL_TOKEN`, save, and deploy:

Also set `PUBLIC_ORIGIN` to the exact public URL, such as
`https://read.yourdomain.com`. This makes the API reject browser writes from any
other origin.

```bash
cd /opt/tsumaru
bash scripts/deploy.sh
```

The deploy command builds the image, starts the app, backup worker, and tunnel, then
waits for the health check. HTTPS is handled automatically by Cloudflare.

## 4. Enable automatic deployments

Create a dedicated SSH key for GitHub Actions and add these secrets to the GitHub
repository's `production` environment:

- `DEPLOY_HOST`: the VM's public IP address
- `DEPLOY_USER`: usually `ubuntu`
- `DEPLOY_SSH_KEY`: the private deployment key
- `DEPLOY_HOST_KEY`: the VM line returned by `ssh-keyscan <VM_IP>` after you verify
  its fingerprint

Add the public deployment key to `/home/ubuntu/.ssh/authorized_keys` on the VM.
After that, every successful CI run on `master` updates the server with a
fast-forward-only pull and reruns the verified deploy script.

## Operations

```bash
cd /opt/tsumaru

# Status and logs
docker compose --env-file .env.production -f docker-compose.prod.yml --profile tunnel ps
docker compose --env-file .env.production -f docker-compose.prod.yml logs -f --tail=100

# Create an immediate SQLite backup
docker compose --env-file .env.production -f docker-compose.prod.yml run --rm \
  -e BACKUP_RUN_ONCE=1 backup

# Verify the local health endpoint
curl --fail http://127.0.0.1:3001/api/health
```

Backups run every 24 hours and backups older than seven days are removed by default.
Both data and backups use Docker volumes on the same VM. Copy a recent backup to a
second location before risky server maintenance.
