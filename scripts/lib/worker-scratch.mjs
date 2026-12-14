import { readFileSync, statSync, statfsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";

// Docker bind mounts retain the filesystem major:minor pair. Check the
// underlying device, not a marker file that could also exist on the host root.
export function requireScratch({ empty = false } = {}) {
  const host = statfsSync("/");
  if (host.bavail * host.bsize < 5 * 1024 ** 3)
    throw new Error("Host disk reserve reached");
  const root = "/scratch";
  const mounts = readFileSync("/proc/self/mountinfo", "utf8").split("\n")
    .map(line => line.split(" ")).filter(fields => fields[4] === root);
  const m = mounts[0];
  if (tmpdir() !== root || mounts.length !== 1 || m[3] !== "/jobs" ||
      m[m.indexOf("-") + 1] !== "ext4" || !/^\d+:\d+$/.test(m[2]) ||
      !["rw", "nodev", "noexec", "nosuid"].every(opt => m[5].split(",").includes(opt)))
    throw new Error("Scratch mount unavailable");
  const dm = "/sys/dev/block/" + m[2] + "/dm/";
  if (readFileSync(dm + "name","utf8").trim() !== "flatwaiver-scratch" ||
      !/^CRYPT-(PLAIN|LUKS2)-/.test(readFileSync(dm + "uuid","utf8")))
    throw new Error("Scratch encryption unavailable");
  const stat = statSync(root);
  if (stat.uid !== process.getuid() || stat.uid === 0 || (stat.mode & 0o777) !== 0o700)
    throw new Error("Invalid scratch access");
  const { bavail, bsize } = statfsSync(root);
  if (bavail * bsize < 12 * 1024 ** 3)
    throw new Error("Insufficient encrypted scratch space");
  if (empty && readdirSync(root).length)
    throw new Error("Scratch recovery required");
}
