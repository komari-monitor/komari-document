# General FAQ

## Why does memory usage differ from other tools?

Starting with Agent `1.1.40`, Komari calculates memory usage in the same style as `htop`. Cache and buffer memory are treated as available memory, which can make the displayed usage differ from older Komari versions or other monitoring tools.

## Why does my container show the host's memory?

On a Linux Agent that supports this feature, enable `--cgroup-memory`, set `AGENT_CGROUP_MEMORY=true`, or use `{"cgroup_memory": true}` in the JSON configuration. Run `komari-agent check-mem --cgroup-memory` and look for `[cgroup]`.

The Agent reads the mounted container cgroup root. It uses `memory.max` and `memory.current` on v2, or `memory.limit_in_bytes` and `memory.usage_in_bytes` on v1. The usage includes page cache and takes precedence over other RAM accounting options. The feature is off by default. If the limit is unlimited or either file is unreadable, both values fall back to system accounting. Swap reporting stays unchanged.

## Why are disk statistics incorrect?

Komari filters disks with mount point and filesystem-type rules. For special mount points, ZFS pools, btrfs subvolume quotas, or container storage, use these Agent options:

- `--include-mountpoint` (semicolon-separated): specify the exact mount points to monitor.
- `--zfs-pools` (comma- or semicolon-separated; `*` for all pools): collect `SIZE`/`ALLOC` capacity of ZFS pools via `zpool list`.
- **btrfs qgroup quotas**: automatically detected from `/proc/self/mountinfo` and `/sys/fs/btrfs`; pass `--disable-btrfs-quota` to fall back to plain `statfs`.
- `--disk-total` (e.g. `1G`, `512M`): report a fixed disk total and compute used space by scanning files, useful when `statfs` reports the whole pool.

Run `komari-agent list-disk` to inspect detected mount points, ZFS pools, btrfs qgroup quotas, and the final reported values.

## Why does CPU usage inside a Linux container differ from the host?

To report container-wide Linux cgroup v2/v1 CPU usage relative to available cores and CPU quota, enable `--cgroup-cpu` (`AGENT_CGROUP_CPU=true`) on the Agent. It is disabled by default, falls back to system CPU on the first sample or unavailable counters, and leaves load averages unchanged.

## How do I reset network traffic monthly?

Starting with Komari `1.7.0`, there are two options:

1. **Server-side traffic cycle (recommended)**: in the node's traffic settings, pick `monthly` (`reset_day` `1`–`31`, plus `HH:mm:ss` `reset_time`), `fixed_days` (with an anchor date), or `manual`, optionally set a node timezone (otherwise falls back to `traffic_default_timezone`), and calibrate current-cycle usage whenever needed.
2. **Agent-side rotation (legacy)**: pass `--month-rotate` during Agent installation to match your provider's billing reset day.

## How do I show the traffic progress bar?

In the admin dashboard, edit a server from the server list or open its traffic settings panel and set the traffic threshold. After saving, the progress bar appears for that node.

Do not exceed the maximum `BIGINT` value: `9,223,372,036,854,775,807` bytes (roughly `9,223 PB` / `8 EiB`).
