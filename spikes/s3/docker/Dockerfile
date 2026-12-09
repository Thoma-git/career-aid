# Spike S3: a Linux desktop session without a display. The library only talks to D-Bus, so a
# container with a session bus stands in for a window manager without a Secret Service
# (KEYRING=no), or for a headless GNOME Keyring (KEYRING=gnome-keyring). Official Node image,
# Debian's own packages.
FROM node:24-bookworm-slim
ARG KEYRING=no
RUN apt-get update \
 && apt-get install -y --no-install-recommends dbus $([ "$KEYRING" = gnome-keyring ] && echo "gnome-keyring libsecret-tools") \
 && rm -rf /var/lib/apt/lists/*
USER node
WORKDIR /spike
