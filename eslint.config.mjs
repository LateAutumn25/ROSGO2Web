import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // 项目已有大量“props/外部数据变化后同步本地 UI 状态”的客户端模式；
    // Next 16 / React 19 的新规则属于重构建议，不作为当前 CI 阻断项。
    rules: {
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/purity": "off",
      "react-hooks/refs": "off",
    },
  },
  {
    files: ["deploy/**/*.cjs", "**/*.cjs"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    ".data/**",
    "yolo/image/**",
    "doubaominiv2/results/**",
  ]),
]);

export default eslintConfig;
