# ThaneJoss 账户中心

[account.thanejoss.com](https://account.thanejoss.com/) 展示昵称、账户 ID、注册日期、通行密钥列表，以及文件中转站和 LogicMap 论文工作台的本月用量。用户可以修改昵称，前往登录中心添加通行密钥，或退出当前统一登录会话。访客可以从首页进入通行密钥登录或注册流程。

## 充值与分析密钥

登录后从总览进入[充值](https://account.thanejoss.com/recharge)，填写并保存自己的 OpenAI 项目 API 密钥。每个账户都从「未设置」开始，平台不提供共享密钥，也不会借用其他账户的密钥。保存时只校验格式，不请求 OpenAI，也不购买额度。费用由密钥所属项目承担。用户可随时替换或删除密钥，如需吊销请在 OpenAI 操作。通行密钥仅用于登录。

- 账户中心按统一账户 ID 分开保存密钥。AES-256-GCM 使用随机 IV 和包含账户 ID 的附加认证数据。页面只展示状态和末四位。更新表单绑定当前会话、账户、操作和版本。
- LogicMap 通过私有服务绑定调用具名入口 `LogicMapDecisions`。该入口单独核对 `logicmap` 客户端的登录令牌，只将核准的分析字段和解密后的密钥发送到 OpenAI Decisions，禁止跟随重定向。公开站点不提供这个接口。工作台仅可查询当前登录用户的密钥状态，无法获取明文、末四位或密钥版本。查询状态不会解密密钥或调用 OpenAI。
- 每次只允许同一账户的一批分析使用密钥。上游明确返回额度耗尽后，状态变为「额度已用尽」，后续请求在本地停止。补充额度后需手动重新启用，或替换密钥。失效的密钥必须更换，权限受限的密钥可在恢复权限后重新启用。普通限流和短暂故障不会停用密钥。所有失败都不会触发自动重试。

## 部署与依赖

Cloudflare Workers Builds 跟踪本仓库的 `main` 分支。推送前执行以下检查，合入 `main` 会自动构建并发布到生产 Worker `account`。

```sh
npm ci
npm test
npm run build
```

使用 Node.js 24 和 npm，依赖由 `package-lock.json` 锁定。`npm run build` 使用 Cloudflare CLI 和 Vite，在 `.cloudflare/output` 生成产物。`npm run deploy` 会发布已构建的版本，只有需要手动发布并已配置相应 Cloudflare 权限时才使用。

`cloudflare.config.ts` 配置自定义域名与三个 Worker 服务绑定。生产上须先部署被绑定的服务。首次接入时在 D1 数据库 `thanejoss-account-keys` 应用 [0001_openai_keys.sql](migrations/0001_openai_keys.sql)，绑定为 `VAULT`。在账户 Worker 上单独设置 `KEY_ENCRYPTION_SECRET`，使用安全随机生成的 32 字节密钥，以 64 位十六进制字符串表示。禁止将其写入源码或构建日志。已有数据时，轮换前需使用旧密钥解密、用新密钥重新加密，否则无法读取原有记录。先发布包含具名入口的账户 Worker，再部署使用该入口的 LogicMap。

| 绑定 | 对应 Worker | 职责 |
| --- | --- | --- |
| `LOGIN` | [login](https://github.com/ThaneJoss/login) | 通行密钥认证、OAuth 授权、账户资料、昵称更新和统一会话撤销 |
| `FILE` | [file-transfer](https://github.com/ThaneJoss/file-transfer) | 通过 `GET /api/auth/usage` 返回当前账户的本月用量与逐项限额 |
| `LOGICMAP` | [logicmap](https://github.com/ThaneJoss/LogicMap) | 通过 `GET /api/auth/usage` 返回当前账户本月的导入次数、论文篇数和分析批次 |

账户中心在验证令牌的客户端和 `usage:read` 权限后，并行读取两个服务的本月统计。两个服务都按 UTC 统计，各自独立处理超时和错误。任一服务不可用时仍可查看另一项用量并编辑账户资料。点击 LogicMap 卡片右上角的「进入」会通过[工作台登录入口](https://paper.thanejoss.com/api/auth/login)发起单点登录。`GET /health` 仅检查本站 Worker 能否响应。发布后还应从首页实际登录，核对用量、密钥列表、修改昵称和退出登录。

## 登录与数据边界

1. `GET /login` 通过 OAuth 2.0 授权码流程跳转至 `https://login.thanejoss.com/oauth/authorize`。客户端为 `account`，范围为 `profile usage:read`，回调地址固定为 `https://account.thanejoss.com/oauth/callback`。
2. 回调校验随机 `state`，通过 `LOGIN` 使用 S256 PKCE 换取令牌并核对账户身份和客户端。登录流程 Cookie 有效期为五分钟。会话 Cookie 有效期由授权服务给出，两者均为本域专用的 `__Host-` Cookie，带有 `Secure`、`HttpOnly` 和 `SameSite=Lax`。
3. 账户中心在服务端读取资料和用量，令牌只随指定服务绑定请求发送，页面不含令牌或内部邮箱。论文工作台用量只显示统计周期和三个汇总数字，不显示论文内容、标题或作者。响应禁止缓存，页面无需客户端脚本。跨域改名或退出请求会被拒绝。
4. `POST /profile` 修改昵称。`POST /logout` 通知登录中心撤销当前统一会话，相关应用的令牌随之失效。若撤销服务不可用，页面会明确提示退出失败，请恢复后重试。
5. 添加通行密钥和实际的 WebAuthn 验证由 [登录中心的安全设置](https://login.thanejoss.com/security) 处理。

## 测试

`npm test` 使用 Node.js 内置测试运行器和本地模拟绑定，覆盖 PKCE、异常回调、令牌归属、展示转义、两项用量的并发读取与独立降级、表单来源和统一退出。充值与分析测试使用本地 SQLite、随机测试密钥及模拟服务，覆盖并发、额度耗尽、权限错误、限流和密钥替换。测试不访问生产账户。应用严格限制请求来源主机为 `account.thanejoss.com`，默认的 localhost 页面不会进入生产登录流程。
