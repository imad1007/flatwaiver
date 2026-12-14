#!/bin/bash
# Provision once immediately before an approved worker launch. Never reuse or
# format an existing image. A reboot discards the key; fail closed afterwards.
set -euo pipefail
umask 077
cd /opt/flatwaiver
[[ $EUID == 0 && $(hostname) == ubuntu-4gb-nbg1-1 ]]
[[ -d scratch && ! -L scratch && ! -e /dev/mapper/flatwaiver-scratch ]]
if mountpoint -q scratch || [[ -n $(ls -A scratch) ]]; then exit 1; fi
if compgen -G 'scratch-image.*' >/dev/null; then
  echo 'Prior scratch image present. Review it before allocating more disk.' >&2
  exit 1
fi
[[ $(df -B1 --output=avail . | tail -1) -ge $((18*1024**3)) ]]
image=$(mktemp /opt/flatwaiver/scratch-image.XXXXXXXX)
echo "New scratch file $image"
fallocate -l 13G "$image"
cryptsetup open --type plain --cipher aes-xts-plain64 --key-size 512 --key-file /dev/urandom "$image" flatwaiver-scratch
device=/dev/mapper/flatwaiver-scratch
loop=$(losetup --list -j "$image" --noheadings --output NAME)
[[ -n $loop && -b $loop ]]
[[ -e /sys/class/block/$(basename "$(readlink -f "$device")")/slaves/${loop##*/} ]]
mkfs.ext4 -m 0 -N 262144 "$device"
mount -o nodev,nosuid,noexec "$device" scratch
install -d -m 0700 -o flatwaiver -g flatwaiver scratch/jobs
df -h scratch .
