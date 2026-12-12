# ThaneJoss 账户中心

[account.thanejoss.com](https://account.thanejoss.com/) 展示昵称、账户 ID、注册日期、通行密钥列表，以及文件中转站本月用量和逐项额度。用户可以修改昵称，前往登录中心添加通行密钥，或退出当前统一登录会话。访客可以从首页进入通行密钥登录或注册流程。

## 部署与依赖

Cloudflare Workers Builds 跟踪本仓库的 `main` 分支。推送前执行以下检查，合入 `main` 会自动构建并发布到生产 Worker `account`。

```sh
npm ci
npm test
npm run build
```

使用 Node.js 24 和 npm，依赖由 `package-lock.json` 锁定。`npm run build` 使用 Cloudflare CLI 和 Vite，在 `.cloudflare/output` 生成产物。`npm run deploy` 会发布已构建的版本，只有需要手动发布并已配置相应 Cloudflare 权限时才使用。

`cloudflare.config.ts` 配置自定义域名与两个 Worker 服务绑定。生产上须先部署被绑定的服务。账户中心不需要数据库、OAuth 客户端密钥或其他应用密钥。

| 绑定 | 对应 Worker | 职责 |
| --- | --- | --- |
| `LOGIN` | [login](https://github.com/ThaneJoss/login) | 通行密钥认证、OAuth 授权、账户资料、昵称更新和统一会话撤销 |
| `FILE` | [file-transfer](https://github.com/ThaneJoss/file-transfer) | 通过 `GET /api/auth/usage` 返回当前账户的本月用量与额度，统计周期按 UTC 计算 |

文件服务暂时不可用时仍可查看和编辑账户资料。`GET /health` 仅检查本站 Worker 能否响应。发布后还应从首页实际登录，核对用量、密钥列表、修改昵称和退出登录。

## 登录与数据边界

1. `GET /login` 通过 OAuth 2.0 授权码流程跳转至 `https://login.thanejoss.com/oauth/authorize`。客户端为 `account`，范围为 `profile usage:read`，回调地址固定为 `https://account.thanejoss.com/oauth/callback`。
2. 回调校验随机 `state`，通过 `LOGIN` 使用 S256 PKCE 换取令牌并核对账户身份和客户端。登录流程 Cookie 有效期为五分钟。会话 Cookie 有效期由授权服务给出，两者均为本域专用的 `__Host-` Cookie，带有 `Secure`、`HttpOnly` 和 `SameSite=Lax`。
3. 账户中心在服务端读取资料和用量，令牌只随指定服务绑定请求发送，页面不含令牌或内部邮箱。响应禁止缓存，页面无需客户端脚本。跨域改名或退出请求会被拒绝。
4. `POST /profile` 修改昵称。`POST /logout` 通知登录中心撤销当前统一会话，相关应用的令牌随之失效。若撤销服务不可用，页面会明确提示退出失败，请恢复后重试。
5. 添加密钥和实际的 WebAuthn 验证由 [登录中心的安全设置](https://login.thanejoss.com/security) 处理。

## 测试

`npm test` 使用 Node.js 内置测试运行器和本地模拟绑定，覆盖 PKCE、异常回调、令牌归属、展示转义、用量降级、表单来源和统一退出。测试不访问生产账户。应用严格限制请求来源主机为 `account.thanejoss.com`，默认的 localhost 页面不会进入生产登录流程。
