# Trae Remote

用手机远程控制电脑上**正在运行的** Trae IDE 会话：看消息、发指令、审批操作、浏览/上传/下载工作区文件、@ 引用文件、切换工作区与模型。

> 关键点：控制的是 Trae 里**已打开的会话**（通过 CDP 附加到 Trae 窗口），不是独立的 CLI。

## 架构

```
┌──────────────┐   WebSocket    ┌──────────────┐   CDP (9222)   ┌──────────────┐
│  手机 App     │ ─────────────► │  Relay 服务端 │ ─────────────► │  Trae IDE     │
│ Expo / RN    │ ◄───────────── │  Node.js      │ ◄───────────── │  (已运行会话) │
└──────────────┘   :3000        └──────────────┘   :9222        └──────────────┘
                 （建议走 Tailscale 组网）
```

- **Relay**：把 Trae 的 DOM 状态抽取成结构化 `state` 广播给手机；把手机指令转成对 Trae 窗口的 DOM 操作。
- **手机 App**：渲染消息流、审批卡片、工作区文件面板，并回传用户操作。

## 目录结构

```
.
├── App.tsx                # 手机 App 入口（Expo）
├── src/                   # App 源码
│   ├── components/        #   UI 组件（消息气泡/审批卡片/各面板/输入栏/@ 选择器）
│   ├── services/          #   relay 连接、文件下载与预览
│   └── types.ts           #   前后端共享类型
└── relay/                 # Relay 服务端（Node.js）
    ├── src/
    │   ├── index.js           # 入口
    │   ├── relay-server.js    # WebSocket 服务 + 状态轮询 + 工作区文件读写
    │   ├── dom-extractor.js   # 从 Trae DOM 抽取会话状态
    │   ├── command-executor.js# 对 Trae 执行点击/输入等操作
    │   ├── cdp-client.js      # CDP 连接封装
    │   └── workspaces.js      # 打开/列出工作区
    └── selectors.json         # Trae DOM 选择器
```

## 前置条件

- 电脑：Windows，已安装 **Trae IDE**，**Node.js ≥ 18**
- 手机：Android（本项目用 EAS 打包 APK）
- 组网：**Tailscale**（手机与电脑加入同一 tailnet，拿到电脑的 Tailscale IP）

## 快速开始

### 1) 让 Trae 开启 CDP 调试端口

用 CDP 参数启动 Trae（端口 9222）：

```powershell
& "d:\Trae\Trae.exe" --remote-debugging-port=9222 --remote-allow-origins=*
```

浏览器打开 `http://127.0.0.1:9222/json` 能看到调试目标即成功。

### 2) 启动 Relay

```bash
cd relay
npm install
npm start          # 监听 0.0.0.0:3000
```

Windows 上也可以直接用仓库外层的 `start-relay.cmd` 双击启动。

### 3) 运行 / 打包手机 App

```bash
npm install
npx expo start            # 本地开发（Expo Go 需与 RN 版本匹配）
# 或云端打包 APK
npx eas-cli@latest build --platform android --profile preview
```

### 4) 在 App 里连接

打开 App，在顶部地址栏填入：

```
ws://<电脑的 Tailscale IP>:3000
```

连接后即可在手机上看到 Trae 的会话与状态。

## 功能

- 实时消息流（AI 回复、流式状态）
- **审批 / 选择**：批准、拒绝；带选项的提问可直接点选项；需要文字描述时用输入框回复
- **工作区文件**：浏览目录、点击文件下载并在手机上打开、上传文件（≤ 5 MB）
- **@ 引用**：点输入框左侧 `@` 选择工作区文件，插入 `@相对路径` 随消息发送
- 切换工作区（每个工作区各自保留自己的消息与文件卡片）、切换历史会话、切换模型

## 通信协议

手机 → Relay（`ClientCommand`）：

| type | 说明 |
| --- | --- |
| `send` | 发送聊天消息 |
| `stop` | 停止当前生成 |
| `approve` / `reject` | 批准 / 拒绝（可带 `index` 指定卡片） |
| `selectOption` | 选择某个提问卡片的选项（`index` + `label`） |
| `newChat` | 新建会话 |
| `setModel` / `getModels` | 设置 / 获取模型 |
| `downloadFile` | 下载工作区文件（文本或 base64 二进制） |
| `listWorkspaceDirectory` | 列出工作区目录 |
| `uploadWorkspaceFile` | 上传文件到工作区（base64，≤ 5 MB） |
| `switchSession` / `switchWorkspace` | 切换会话 / 工作区 |
| `refreshSessions` / `refreshWorkspaces` | 刷新会话 / 工作区列表 |
| `ping` | 心跳 |

Relay → 手机（`ServerMessage`）：`state`（完整状态，含消息/审批/工作区/会话/模型）、`result`（指令结果，带 `id` 关联）、`pong`、`error`。

## 环境变量（Relay）

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `RELAY_PORT` | `3000` | 手机连接的 WebSocket 端口 |
| `CDP_PORT` | `9222` | Trae CDP 调试端口 |
| `POLL_INTERVAL` | `500` | 状态轮询间隔（毫秒） |

## 安全说明

- Relay 默认监听 `0.0.0.0:3000` 且**无鉴权**。请只在可信网络中使用，推荐仅通过 **Tailscale** 访问，不要直接暴露到公网。
- App 已开启 `usesCleartextTraffic` 以支持 `ws://`，仅在私有组网下使用。

## 常见问题

- **连不上**：确认手机与电脑在同一 Tailscale 网络、填的是电脑的 Tailscale IP、Relay 已启动、防火墙放行 3000 端口。
- **切换工作区报 `EPERM ... Trae\logs`**：说明 Relay 是在 Trae 的沙箱环境里被启动的，其子进程继承了只读限制。请**在普通终端里手动启动 Relay**（而不是由 IDE 内的进程拉起）。
- **上传后 Trae 里看不到文件**：确认文件带扩展名；Relay 会按文件头自动补全后缀（如 `document_xxx` → `document_xxx.docx`）。
