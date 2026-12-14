#!/bin/bash
# Installed as /usr/local/sbin/flatwaiver-scratch-boot and run once per boot by
# flatwaiver-scratch.service, before Docker starts the worker.
#
# Reopens the single 13 GiB image reserved by scratch.sh with a fresh random
# key and formats it. The previous boot's key is gone, so nothing written
# before the reboot is recoverable: same model as the encrypted swap. It never
# allocates disk and refuses anything other than exactly one reserved image.
set -euo pipefail
umask 077
cd /opt/flatwaiver
if mountpoint -q scratch; then exit 0; fi
[[ ! -e /dev/mapper/flatwaiver-scratch ]]
[[ -d scratch && ! -L scratch && -z $(ls -A scratch) ]]
shopt -s nullglob
images=(scratch-image.*)
[[ ${#images[@]} == 1 && -f ${images[0]} && ! -L ${images[0]} ]]
image=/opt/flatwaiver/${images[0]}
[[ $(stat -c %s "$image") == $((13 * 1024 ** 3)) ]]
cryptsetup open --type plain --cipher aes-xts-plain64 --key-size 512 \
  --key-file /dev/urandom "$image" flatwaiver-scratch
mkfs.ext4 -q -F -m 0 -N 262144 /dev/mapper/flatwaiver-scratch
mount -o nodev,nosuid,noexec /dev/mapper/flatwaiver-scratch scratch
install -d -m 0700 -o flatwaiver -g flatwaiver scratch/jobs
