# mysql/ — ROSGO2 数据库环境（准备就绪，暂未启用）

按设计文档：「创建 mysql 文件夹，用于存放 mysql 数据库。在 mysql 文件夹里面，创建 go2data
作为数据的存放位置。先安装好数据库环境，方便迁移 Linux 服务器。」

当前状态：**数据库尚未搭建**。前端页面的数据走 `lib/repo/store.ts` 内存仓储（初始为空），
页面/接口均已预留数据库接口。本目录提供了现成的 MySQL 8.0 环境（docker compose），
后序搭建成功后统一切换。

## 目录结构

```
mysql/
├── docker-compose.yml   # MySQL 8.0 容器（3306，数据挂载到 ./go2data）
├── init/
│   └── 001_schema.sql   # 建库建表草稿（devices/maps/data_items/algorithms，首次启动自动执行）
├── go2data/             # MySQL 数据文件目录（挂载点，内容不入库 git）
└── README.md
```

## 启用步骤（需先安装 Docker）

```bash
cd mysql
docker compose up -d
# 查看状态
docker compose ps
# 连接（默认账号 go2 / rosgo2-dev，可经环境变量覆盖）
docker exec -it rosgo2-mysql mysql -ugo2 -prosgo2-dev go2
```

环境变量（可选，写在 mysql/.env 或 shell 中）：`MYSQL_ROOT_PASSWORD`、`MYSQL_PASSWORD`。

## 迁移 Linux 服务器

1. 拷贝整个 `mysql/` 目录到服务器任意位置（如 `/opt/rosgo2/mysql`）
2. 修正数据目录属主（MySQL 容器内用户 uid=999，否则启动会因无法写数据目录而失败）：

   ```bash
   sudo chown -R 999:999 /opt/rosgo2/mysql/go2data
   ```

3. 若服务器启用了 SELinux / AppArmor，需允许 Docker 挂载该目录（SELinux 可在挂载加 `:Z`，
   或执行 `sudo chcon -Rt svirt_sandbox_file_t /opt/rosgo2/mysql`）
4. `cd /opt/rosgo2/mysql && docker compose up -d`

## 备份 / 恢复

```bash
# 备份（mysqldump 导出 SQL）
docker exec rosgo2-mysql mysqldump -uroot -p go2 > backup_$(date +%F).sql
# 恢复
docker exec -i rosgo2-mysql mysql -uroot -p go2 < backup.sql
```

## 切换步骤（数据库建成后）

1. 核对 `mysql/init/001_schema.sql` 与 `lib/repo/types.ts` 字段一致
2. 将 `lib/repo/store.ts` 内存仓储替换为 SQL 查询（文件内 TODO(MySQL) 注释已列出对应语句）
3. 按建议配置环境变量：`MYSQL_HOST / MYSQL_PORT / MYSQL_USER / MYSQL_PASSWORD / MYSQL_DATABASE`
4. 前端页面与 API 路由无需改动
