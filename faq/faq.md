# 其他常见问题

## 内存显示与 xxx 不一致

自 Agent 1.1.40 版本开始，Komari 的内存统计逻辑与 htop 一致。
这意味着内存使用率的计算方式发生了变化，可能会导致与之前版本或其他监控工具显示的数据不一致。
具体来说，Komari 现在将缓存和缓冲区内存视为可用内存的一部分，从而提供更准确的内存使用情况。

## 容器中显示了宿主机内存怎么办？

在支持该选项的 Linux Agent 上启用 `--cgroup-memory`，或设置环境变量 `AGENT_CGROUP_MEMORY=true` 或 JSON 配置 `{"cgroup_memory": true}`。用 `komari-agent check-mem --cgroup-memory` 检查输出中的 `[cgroup]`。

Agent 从挂载的容器 cgroup 根目录读取内存限额和用量。v2 使用 `memory.max` 和 `memory.current`，v1 使用 `memory.limit_in_bytes` 和 `memory.usage_in_bytes`。用量包含页缓存，优先于其他内存统计选项。配置默认关闭。没有有限配额或任一计数器无法读取时，总量和用量都回退到原有系统统计。此选项不改变交换空间统计。

## 磁盘统计不正确

Komari 使用挂载点+文件系统类型判断逻辑来过滤磁盘。如果您的系统中存在特殊的挂载点、ZFS 存储池、btrfs 子卷配额或容器存储，可以通过以下 Agent 参数修正：

- `--include-mountpoint`（分号分隔）：手动指定需要统计的挂载点。
- `--zfs-pools`（逗号或分号分隔，`*` 表示全部）：通过 `zpool list` 采集指定 ZFS 存储池的 `SIZE`/`ALLOC` 容量。
- **btrfs qgroup 配额**：Agent 默认自动读取 `/proc/self/mountinfo` 和 `/sys/fs/btrfs` 检测子卷配额；如需回退到 `statfs`，可传入 `--disable-btrfs-quota`。
- `--disk-total`（如 `1G`、`512M`）：固定上报磁盘总量，并改为扫描文件占用计算已用量，适合 `statfs` 返回整个存储池的容器环境。

调试时可运行 `komari-agent list-disk` 查看挂载点、ZFS 存储池、btrfs qgroup 配额及最终上报结果。

## 容器环境 CPU 使用率与宿主机不一致

Linux 容器下如需按挂载的 cgroup v2/v1 根目录及 CPU 配额统计整个容器的 CPU 使用率，可为 Agent 启用 `--cgroup-cpu`（`AGENT_CGROUP_CPU=true`）。该选项默认关闭，首次采样或计数器不可用时回退到系统 CPU 统计，不改变负载平均值。

## 如何配置按月重置网络流量

Komari `1.7.0` 起支持两种方式：

1. **服务端流量周期（推荐）**：在后台节点流量设置中选择 `monthly`（按月，`reset_day` `1`–`31`，支持 `HH:mm:ss` 格式的 `reset_time`）、`fixed_days`（固定天数周期，配合起始日期）或 `manual`（手动重置），并可指定节点时区（留空则使用全局设置 `traffic_default_timezone`）及随时校准当前周期用量。
2. **Agent 端重置（兼容旧方式）**：在安装 Agent 时设置 `网络统计月重置日`（`--month-rotate`），匹配运营商的计费重置日。

## 如何打开流量进度条

在后台中，点击服务器列表中的铅笔图标进入编辑页面，或打开节点的流量设置面板，设置 `流量阈值` 后保存即可看到流量进度条。

注：请不要超过 `BIGINT` 上限（`9,223,372,036,854,775,807` 字节，约 `9,223 PB` / `8 EiB`），否则会触发参数校验错误或显示异常。
