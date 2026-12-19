# 潮纪 / Tideforge

Independent Rust / WASM civilization sandbox, experimental v0.1. Original procedural pixel terrain. No external art or game code.

```sh
rustup target add wasm32-unknown-unknown
cargo test --release
cargo build --release --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/tideforge.wasm web/core.wasm
python -m http.server 8080 --directory web --bind 127.0.0.1
```

Open http://127.0.0.1:8080. Drag and scroll to explore. Each polity has separate weights. Online semi-gradient Q regression uses food, walls, population and bias, 12 tanh units, three actions, 15% exploration and a 60-tick reward interval. Weights reset with the world. No convergence guarantee. The assistant and LLM mode send the six-town snapshot to a user-selected OpenAI-compatible chat endpoint; use a trusted server with CORS enabled. No credentials are bundled. Invalid responses preserve orders.

ABI: init(seed) returns a 1024×640 u8 elevation pointer; step(ticks) returns f32 tick and count, six records of x/y/food/wall/mode/order/loss/updates, then x/y/nation/soldier for each person. Read before the next call. control(index,mode,order) sets a polity's controller. Modes 0 rules, 1 neural, 2 external. Orders 0 gather, 1 fortify, 2 march.

Scope: six initial towns, simplified contact damage and supply. Water is traversable. No layered siege structures, persistent training, diplomacy, or autonomous research tools yet. Planned boundaries: chunked ecology, entity logistics, campaigns, policy training, replay storage and tool-based research.

Deployment: create a separate Cloudflare Pages direct-upload project (production branch main), set GitHub secrets CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN and variable PAGES_PROJECT, then run Tideforge. Without the variable CI only uploads the web artifact.
