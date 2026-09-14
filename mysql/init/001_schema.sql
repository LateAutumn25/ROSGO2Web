-- ROSGO2 智能巡检平台数据库初始化脚本（草稿，首次启动容器时自动执行）
-- ⚠️ 与 lib/repo/store.ts 的 TODO(MySQL) 注释、lib/repo/types.ts 字段保持一致，
--    仓储层替换为 SQL 查询前请先核对两边的字段是否同步。

CREATE DATABASE IF NOT EXISTS go2 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE go2;

-- 设备表（首页设备列表 / 控制中心与设备管理右侧分类树的数据源）
CREATE TABLE IF NOT EXISTS devices (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(64) NOT NULL COMMENT '设备名称，如 测试1号狗',
  code VARCHAR(64) NOT NULL UNIQUE COMMENT '设备编号（与机器狗 hello 的 robotId 匹配判定在线）',
  category ENUM('机器狗','无人车','无人机') NOT NULL COMMENT '设备分类（分类树一级分组）',
  type VARCHAR(64) NOT NULL COMMENT '设备类型（细分），如 四足机器人',
  ip VARCHAR(64) NOT NULL COMMENT 'IP 地址',
  image LONGTEXT NULL COMMENT '设备图片（当前 dataURL，将来改存文件/OSS 地址）',
  map_id CHAR(36) NULL COMMENT '绑定地图 id（查看轨迹用）',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '录入时间',
  KEY idx_maps_map_id (map_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='设备表';

-- 地图表（首页地图列表 / 地图管理右侧地图列表的数据源）
CREATE TABLE IF NOT EXISTS maps (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(64) NOT NULL COMMENT '地图名称',
  map_type ENUM('普通图片','3D激光点云') NOT NULL DEFAULT '普通图片' COMMENT '地图类型：普通图片地图 / 3D激光点云雷达图',
  image LONGTEXT NULL COMMENT '地图图片（普通图片必填，点云可传预览图；当前 dataURL，将来改存文件/OSS 地址）',
  point_cloud_file VARCHAR(128) NULL COMMENT '点云文件（.pcd/.ply/.las，当前仅记录文件名，3D 渲染预留）',
  line_length DOUBLE NULL COMMENT '线路长度（m），无则 NULL（前端显示 --）',
  point_count INT NULL COMMENT '点数量，无则 NULL',
  point_density DOUBLE NULL COMMENT '点密度（个/m），无则 NULL',
  area DOUBLE NULL COMMENT '面积（m²），无则 NULL',
  build_time VARCHAR(64) NULL COMMENT '建图时间，无则 NULL',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '导入时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='地图表';

-- 数据中心条目表（告警信息存入数据中心；当前由豆包告警历史经 /api/datacenter 提供）
CREATE TABLE IF NOT EXISTS data_items (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(128) NOT NULL COMMENT '名字：格式+纯数字日期，如 JPG_20260906_143022',
  type ENUM('image','video') NOT NULL DEFAULT 'image' COMMENT '数据类型：异常图片/异常视频',
  description TEXT NOT NULL COMMENT '说明（豆包分析描述）',
  device_name VARCHAR(64) NULL COMMENT '来源设备名称，未知为 NULL（前端显示 --）',
  map_name VARCHAR(64) NULL COMMENT '来源地图名称，未知为 NULL',
  captured_at DATETIME NOT NULL COMMENT '采集时间',
  level ENUM('绿','黄','红','紫') NULL COMMENT '警报等级',
  image_name VARCHAR(128) NULL COMMENT '告警截图文件名（图片类型预览/下载用）',
  is_deleted TINYINT(1) NOT NULL DEFAULT 0 COMMENT '软删除标记（对应内存仓储 hiddenDataIds）',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_captured (captured_at),
  KEY idx_device (device_name),
  KEY idx_map (map_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='数据中心条目表（告警记录）';

-- 算法表（算法中心页暂未开发，接入后使用）
CREATE TABLE IF NOT EXISTS algorithms (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(64) NOT NULL COMMENT '算法名称，如 YOLOv8 行人检测',
  version VARCHAR(32) NULL COMMENT '版本号',
  category VARCHAR(64) NULL COMMENT '分类：检测/分割/跟踪…',
  status VARCHAR(32) NOT NULL COMMENT '状态：启用/停用/训练中',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='算法表';
