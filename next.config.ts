import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 允许通过 127.0.0.1 / 局域网 IP 访问开发服务器（HMR/资源默认仅允许 localhost）
  // 新增局域网 IP 后需重启 dev server 生效；IP 若因 DHCP 变化请同步更新
  allowedDevOrigins: ["127.0.0.1", "192.168.31.64"],
  // 如需将 MediaMTX 的 WebRTC API 反向代理到同域，可在此添加 rewrites：
  // async rewrites() {
  //   return [{ source: "/mtx/:path*", destination: "http://127.0.0.1:8889/:path*" }];
  // },
};

export default nextConfig;
