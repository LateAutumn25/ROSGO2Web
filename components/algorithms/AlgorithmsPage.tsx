/**
 * 算法中心：暂不开发，仅占位页面。
 * TODO(数据库)：算法列表数据同样存入数据库，表结构草案（与 mysql/init/001_schema.sql 保持一致）：
 *   CREATE TABLE algorithms (
 *     id CHAR(36) PRIMARY KEY,
 *     name VARCHAR(64) NOT NULL,           -- 算法名称，如 YOLOv8 行人检测
 *     version VARCHAR(32) NULL,            -- 版本号
 *     category VARCHAR(64) NULL,           -- 分类：检测/分割/跟踪…
 *     status VARCHAR(32) NOT NULL,         -- 状态：启用/停用/训练中
 *     created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
 *   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
 * 接入后本页改为算法卡片列表 + 增删改查，接口沿用 /api/** 仓储模式。
 */
import { EmptyState } from "@/components/ui/EmptyState";

export function AlgorithmsPage() {
  return (
    <div className="mx-auto w-full space-y-4 p-4">
      <header className="panel bg-surface border border-border rounded-lg px-4 py-3 flex items-center gap-2">
        <h1 className="text-lg font-semibold tracking-wide">算法中心</h1>
        <span className="text-xs text-ink-muted">暂未接入算法，敬请期待</span>
      </header>
      <EmptyState title="算法列表为空" hint="算法数据将存入数据库（预留接口），接入后在这里展示" />
    </div>
  );
}
