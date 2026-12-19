# 潮纪 Tideforge 0.2

从空仓库搭建的 Rust/WASM 多文明研究沙盒。源代码与资产生成逻辑均在本项目中。原创像素画面，未引入其他游戏代码或素材。实验版，不承诺学习收敛或历史真实性。

## 使用

从 GitHub Actions 的 Tideforge 工作流下载 `tideforge-offline`，解压打开 HTML。滚轮缩放、拖动平移，点旗帜或列表选择国家。控制方式逐国设置。战线按钮轮换远征目标、友好关系和地貌；虚线连接出发地与目标，实体位置才是实际行军位置。国策改变不会立即召回在途军团。

「存档」覆盖浏览器本地的一个槽位。长期保留请导出 JSON，尤其是用 file:// 打开时。回放只保存同版本的种子、刻数和控制输入，利用相同 WASM 重算学习参数，不重发历史模型请求。读档后暂停，继续前检查外部模型设置。导入上限 100 万刻、10 万指令、文件小于 4 MB。CSV 只含最近 4000 次观测；曲线展示最近 120 次，重放的采样时刻可能不同。

## 构建与验收

需要当前稳定 Rust、Node.js 22+。以下命令在仓库根运行。

```sh
rustup target add wasm32-unknown-unknown
cargo test --release --locked
cargo build --release --target wasm32-unknown-unknown --locked
cp target/wasm32-unknown-unknown/release/tideforge.wasm web/core.wasm
node tests/soak.mjs
node scripts/standalone.mjs
python -m http.server 8731 --directory web --bind 127.0.0.1
```

`tests/soak.mjs` 检查五个种子各 20000 刻的数值范围，另以两种步长逐浮点比较种子 731 的最终公开快照。测试不证明最优策略、因果性或不同引擎版本间可复现。

## 核心边界

- `src/lib.rs`：3072×1920 高度场，720 个初始实体，六个固定城址。出生按食物与人口阈值处理。4×4 碰撞格只检查上一位实体；海面可慢速穿越。地形常驻内存，网页分 360 个 128×128 区块缓存、裁切渲染。
- `src/economy.rs`：个体以 ε 探索和指数平均学习三种采集任务的收益，地块会耗竭与再生。每 60 刻交易、技术扩散、信任更新。人口与粮食富余时，48 名移民可转移到空城址并重新建国，迁徙为即时转移，而非实体长途运输。
- `src/campaign.rs`：每国三个军团独立锁定目标，行军消耗受距离、人数、策略影响。粮尽、失去目标或后方危机时撤回。攻城伤害依次消耗城门、箭塔、内城，箭塔参与反击。建筑是耐久层，不是可逐格破坏的物理城墙。
- `src/brain.rs`：国家与神经模式下的出征军团各自拥有 9→12 tanh→3 网络，ε=0.15，γ=0.9，通过截断 TD 残差的半梯度更新两层权重。国家依据人口、粮食、科技和防御变化学习，军团依据兵力、补给、距离和目标内城变化学习。国家产粮及全球人口采用独立在线线性回归，预测值进入国策特征；误差显示的是归一化单次平方残差，不是累计均值。个体和回归器不是深度网络。初始城址、任务、奖励与规则人为定义，不是从无国家状态纯涌现。
- `web/app.js`：静态客户端、Canvas 地图、控制输入日志、副驾工具。离线分析无需模型。外部国策只发送本国快照；副驾支持 OpenAI 兼容 chat completions 的工具调用，可读取风险、战线、人口、纪事，最多四轮，不执行模型代码。无捆绑权重，未集成第三方智能体框架。需要可信、支持 CORS 的网关；生产网页应使用 HTTPS。不要把 API 密钥嵌入网页。模型输出无效时保留原令。

## ABI

`init(seed:u32)` 返回高度场 u8 指针。`control(index,mode,order)`：模式 0/1/2 为规则/神经/外部，命令 0/1/2 为采集/筑防/远征。`step(count)` 最多推进 100 刻，返回 f32 指针；下次调用前复制。布局：

1. 刻数、实体总数；六组 `[x,y,food,wall,mode,action,loss,updates]`。
2. 每个实体 `[x,y,nation,soldier]`。
3. 每城 `[gate,towers,science,trade,output,loss]` 和三组 `[target,supply,strength,age]`，无目标为 −1。
4. 行优先 6×6 信任矩阵、全球预测和平方误差、18 组 `[tactic,updates]`。

## 独立 Cloudflare Pages

在自己的 Cloudflare 账户创建直接上传项目 `tideforge-civ`，生产分支 `main`。先用 `npx wrangler login` 登录，再执行 `npx wrangler pages deploy web --project-name=tideforge-civ --branch=main`。首次执行前须完成构建。不要上传整个仓库。

持续部署：在本仓库 Actions secrets 设置 `CLOUDFLARE_ACCOUNT_ID` 与仅有目标账户 Pages 编辑权限的 `CLOUDFLARE_API_TOKEN`，再将 Actions variable `PAGES_PROJECT` 设为 `tideforge-civ`。手动运行 Tideforge 或推送 main。未配置该变量时只构建两份制品，**绿色构建并不表示已上线**。
