# XieCast watch

The always-on half of the hazards board. One small program for one small server.

## What it does

- Asks the official feeds **every 15 seconds**: Environment Agency flood
  warnings (England), USGS earthquakes (last hour), NASA EONET events every two
  minutes.
- Reads a curated slice of the camera registry **every 30 seconds** — 40 frames
  per pass, up to 240 cameras — measuring brightness, contrast, colour and edge
  detail against each camera's own history.
- Writes `state/snapshot.json` every 5 seconds and serves it at
  `http://<server>:8080/snapshot.json`, plus `/health`.
- Records every level change to `state/events.jsonl`, and, if `ALERT_WEBHOOK` is
  set, POSTs `{"text": "..."}` to it the moment a warning level rises.

It does not predict anything, and it never issues a warning of its own. Every
alert carries the agency's name.

## Why it does not read all 5,500 cameras

Public cameras are lent to us. Pulling 5,500 frames every 30 seconds is about
180 requests a second against other people's servers; they would block us, and
they would be right. The worker reads a spread of the registry politely, with
our name in the User-Agent, and 150 ms between frames.

## Run it

```bash
python3 -m venv venv && ./venv/bin/pip install -r requirements.txt
FEED_INTERVAL=15 CAMERA_INTERVAL=30 ./venv/bin/python watch.py
```

Or with Docker:

```bash
docker build -t xiecast-watch . && docker run -p 8080:8080 xiecast-watch
```

## Put it on a server (Hetzner, ~€4.50 a month)

Hetzner is a sound choice: German company, data centres in Germany, Finland and
Singapore, and the cheapest tier is enough for this.

1. Create a **CX22** (2 vCPU, 4 GB, Ubuntu 24.04) in Nuremberg or Falkenstein.
2. Add your SSH key when it asks; that is how you will log in.
3. Log in: `ssh root@<server-ip>`
4. Then:

```bash
adduser --system --group xiecast
apt update && apt install -y python3-venv git
mkdir -p /opt/xiecast
git clone https://github.com/rrhpv879nz-design/Xiecast-website.git /opt/xiecast
python3 -m venv /opt/xiecast/venv
/opt/xiecast/venv/bin/pip install -r /opt/xiecast/worker/requirements.txt
cp /opt/xiecast/worker/xiecast-watch.service /etc/systemd/system/
chown -R xiecast:xiecast /opt/xiecast
systemctl daemon-reload && systemctl enable --now xiecast-watch
systemctl status xiecast-watch
curl -s localhost:8080/snapshot.json | head -c 400
```

5. Open port 8080 only to yourself if you can, or put it behind Caddy later.
6. Optional alerts: set `Environment=ALERT_WEBHOOK=https://ntfy.sh/your-topic` in
   the service file, then `systemctl daemon-reload && systemctl restart xiecast-watch`.
   ntfy is free and pushes to a phone.

## Cost and honesty

- The server is the only cost: about €4.50 a month.
- Fifteen-second checks do not make the warnings fresher than their source: the
  Agency publishes every 15 minutes, USGS within a minute. What the worker buys
  is that the moment a source changes, the change is on a page — not that it can
  see into the future.
