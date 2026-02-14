# DoH Server Fetcher

DNS over HTTPS 服务器列表生成器

## 功能

- 一键获取多个数据源的 DoH 服务器列表
- 支持自定义网址添加
- 多格式预览（纯文本、JSON、YAML）
- 多格式下载（TXT、JSON、YAML、CSV）
- 自动去重

## 部署

### Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/wintopic/DoH_Test_Site)

### Cloudflare Pages

1. Fork 本仓库
2. 在 Cloudflare Pages 中连接仓库
3. 构建命令留空，输出目录为 `/`

## 数据来源

- [curl/curl Wiki](https://github.com/curl/curl/wiki/DNS-over-HTTPS)
- [doh.cmliussss.net](https://doh.cmliussss.net)

## License

MIT
