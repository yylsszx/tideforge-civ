const find = (selector) => document.querySelector(selector);
const canvas = find("#world"),
  ctx = canvas.getContext("2d"),
  screenMessage = find("#loadscreen");
const width = 3072,
  height = 1920,
  names = ["霜湾", "琥珀", "青岚", "赤原", "月泽", "紫杉"],
  orders = ["采集", "筑防", "远征"];
const colors = [
  "#9ae4ff",
  "#ffd57e",
  "#76f7c1",
  "#ff897c",
  "#f5f3b2",
  "#d8b5ff",
];
const say = (message) => (find("#status").textContent = message);
let core;
try {
  const resource = await fetch("core.wasm", { cache: "no-store" });
  if (!resource.ok) throw Error(resource.status);
  core = (await WebAssembly.instantiate(await resource.arrayBuffer())).instance
    .exports;
} catch (error) {
  screenMessage.textContent =
    "无法加载 Rust 引擎，请通过 HTTP 打开并检查 core.wasm：" + error.message;
  throw error;
}
let seed = 731,
  tick = 0,
  count = 0,
  selected = 0,
  states = [],
  history = [],
  actions = [],
  events = [],
  version = 0,
  running = true,
  speed = 1,
  restoring = false,
  overlay = 1,
  forecast = 0,
  error = 0;
const pending = new Map(),
  revisions = names.map(() => 0);
const map = {
  chunks: new Map(),
  left: 0,
  top: 0,
  zoom: 1,
  tiles: null,
  fit() {
    canvas.width = innerWidth;
    canvas.height = innerHeight;
    const available =
      innerWidth - (innerWidth > 920 && !find("aside").hidden ? 310 : 0);
    this.zoom = Math.min(available / width, innerHeight / height);
    this.left = (available - width * this.zoom) / 2;
    this.top = (innerHeight - height * this.zoom) / 2;
  },
  scale(factor, x = innerWidth / 2, y = innerHeight / 2) {
    const next = Math.max(0.08, Math.min(12, this.zoom * factor));
    this.left = x - ((x - this.left) * next) / this.zoom;
    this.top = y - ((y - this.top) * next) / this.zoom;
    this.zoom = next;
  },
  chunk(col, row) {
    const key = row * 24 + col;
    if (this.chunks.has(key)) return this.chunks.get(key);
    const block = document.createElement("canvas");
    block.width = block.height = 128;
    const brush = block.getContext("2d"),
      pixels = brush.createImageData(128, 128);
    const palette = [
      [24, 59, 83],
      [34, 87, 110],
      [55, 136, 144],
      [228, 201, 138],
      [160, 175, 103],
      [111, 152, 89],
      [61, 112, 78],
      [131, 134, 111],
      [220, 224, 211],
    ];
    for (let index = 0; index < 16384; index++) {
      const pos =
          (row * 128 + (index >> 7)) * width + col * 128 + (index & 127),
        level = this.tiles[pos];
      const rgb =
        palette[
          level < 40
            ? 0
            : level < 74
              ? 1
              : level < 91
                ? 2
                : level < 99
                  ? 3
                  : level < 131
                    ? 4
                    : level < 159
                      ? 5
                      : level < 192
                        ? 6
                        : level < 221
                          ? 7
                          : 8
        ];
      const grain = (Math.imul(pos ^ (pos >>> 12), 2654435761) >>> 24) / 255;
      const shade =
        (level - (this.tiles[pos - width - 1] ?? level)) * 1.8 +
        (grain - 0.5) * 14 +
        (level % 8) * 0.45;
      for (let channel = 0; channel < 3; channel++)
        pixels.data[index * 4 + channel] = rgb[channel] + shade;
      pixels.data[index * 4 + 3] = 255;
    }
    brush.putImageData(pixels, 0, 0);
    for (let local = 0; local < 128; local += 3) {
      for (let across = 0; across < 128; across += 3) {
        const pos = (row * 128 + local) * width + col * 128 + across,
          level = this.tiles[pos];
        if (
          level > 145 &&
          level < 187 &&
          Math.imul(pos ^ (pos >>> 10), 1597334677) >>> 28 < 4
        ) {
          brush.fillStyle = "#325e48";
          brush.fillRect(across, local, 3, 3);
          brush.fillStyle = "#82a55c";
          brush.fillRect(across, local - 1, 2, 2);
        }
      }
    }
    this.chunks.set(key, block);
    return block;
  },
  draw() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#112f42";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    const projectX = (col) => Math.round(this.left + col * 128 * this.zoom),
      projectY = (row) => Math.round(this.top + row * 128 * this.zoom);
    for (let row = 0; row < 15; row++) {
      for (let col = 0; col < 24; col++) {
        const x = projectX(col),
          y = projectY(row),
          endX = projectX(col + 1),
          endY = projectY(row + 1);
        if (x >= canvas.width || y >= canvas.height || endX <= 0 || endY <= 0)
          continue;
        ctx.drawImage(this.chunk(col, row), x, y, endX - x, endY - y);
      }
    }
  },
  point(x, y) {
    return [
      Math.round(this.left + x * this.zoom),
      Math.round(this.top + y * this.zoom),
    ];
  },
};
function link(from, to, color) {
  ctx.beginPath();
  ctx.moveTo(...map.point(from.x, from.y));
  ctx.lineTo(...map.point(to.x, to.y));
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.7;
  ctx.setLineDash([5, 5]);
  ctx.stroke();
  ctx.setLineDash([]);
}
function drawCity(city, index) {
  const [x, y] = map.point(city.x, city.y);
  const size = Math.max(1, Math.min(4, map.zoom));
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  const rect = (left, top, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(left, top, w, h);
  };
  rect(-12, -6, 25, 16, "#1b282ac0");
  rect(-10, -7, 20, 14, city.wall ? "#cfbe97" : "#736b5d");
  rect(-8, -5, 16, 10, "#544737");
  if (city.wall) {
    rect(-5, -8, 10, 11, "#e4d4ab");
    rect(-6, -10, 12, 4, colors[index]);
    rect(-4, -12, 8, 2, colors[index]);
    rect(0, -21, 1, 10, "#343635");
    rect(1, -21, 8, 5, colors[index]);
    if (city.towers)
      for (const shift of [-12, 7]) {
        rect(shift, -10, 5, 17, "#8e8168");
        rect(shift - 1, -11, 7, 4, "#e3cfa2");
      }
    rect(-3, 3, 6, 5, city.gate ? "#a17b4d" : "#242833");
  }
  ctx.restore();
  ctx.font = "bold 13px system-ui";
  ctx.textAlign = "center";
  const label = y - 24 * size - 10;
  ctx.fillStyle = "#132127ec";
  ctx.fillRect(x - 39, label - 13, 78, 22);
  ctx.fillStyle = colors[index];
  ctx.fillText(`${city.name} ${city.population}`, x, label + 3);
  if (index === selected) ctx.fillRect(x - 38, label + 8, 76, 2);
}
function read(steps) {
  const pointer = core.step(steps),
    memory = core.memory.buffer;
  [tick, count] = new Float32Array(memory, pointer, 2);
  const extra = 50 + count * 4,
    frame = new Float32Array(memory, pointer, extra + 182);
  const previous = states;
  states = names.map((name, index) => {
    const [x, y, food, wall, mode, action, loss, updates] = frame.subarray(
        2 + index * 8,
        10 + index * 8,
      ),
      start = extra + index * 18;
    const [gate, towers, science, trade, output, mse] = frame.subarray(
      start,
      start + 6,
    );
    const armies = [0, 1, 2].map((group) => {
      const offset = start + 6 + group * 4;
      const [target, supply, strength, age] = frame.subarray(
        offset,
        offset + 4,
      );
      const info = extra + 146 + index * 6 + group * 2;
      return {
        target,
        supply,
        strength,
        age,
        tactic: frame[info],
        updates: frame[info + 1],
      };
    });
    const trust = Array.from(
      frame.subarray(extra + 108 + index * 6, extra + 114 + index * 6),
    );
    return {
      name,
      x,
      y,
      food,
      wall,
      mode,
      action,
      loss,
      updates,
      gate,
      towers,
      science,
      trade,
      output,
      mse,
      armies,
      trust,
      population: 0,
    };
  });
  for (let offset = 50; offset < extra; offset += 4)
    states[frame[offset + 2]].population++;
  forecast = frame[extra + 144];
  error = frame[extra + 145];
  if (steps) {
    states.forEach((city, index) => {
      const old = previous[index];
      if (!old) return;
      if (!!city.wall !== !!old.wall)
        record(city.name + (city.wall ? " · 移民重建" : " · 城市陷落"));
      city.armies.forEach((army, group) => {
        if (army.target !== old.armies[group].target)
          record(
            `${city.name} ${group + 1} 军 · ${army.target < 0 ? "回撤" : "前往 " + names[army.target]}`,
          );
      });
    });
  }
  if (!history.length || tick - history.at(-1).tick >= 60) {
    history.push({
      tick,
      count,
      forecast,
      error,
      people: states.map((city) => city.population),
    });
    if (history.length > 4000) history.shift();
  }
  return frame.subarray(50, extra);
}
function record(message) {
  events.push(`${tick}　${message}`);
  if (events.length > 80) events.shift();
}
const buttons = names.map((name, index) => {
  const button = document.createElement("button");
  find("#list").append(button);
  button.style.color = colors[index];
  button.onclick = () => {
    selected = index;
    render();
  };
  return button;
});
function render(steps = 0) {
  const persons = read(steps);
  map.draw();
  states.forEach((city, index) => {
    if (!city.wall) return;
    if (overlay === 1)
      for (const army of city.armies) {
        if (army.target >= 0) link(city, states[army.target], colors[index]);
      }
    if (overlay === 2)
      city.trust.forEach((relation, other) => {
        if (other > index && relation > 0.2 && states[other].wall)
          link(city, states[other], "#b6efc8");
      });
  });
  for (let offset = 0; offset < persons.length; offset += 4) {
    const [x, y] = map.point(persons[offset], persons[offset + 1]),
      nation = persons[offset + 2],
      soldier = persons[offset + 3],
      size = Math.max(2, Math.min(7, Math.round(map.zoom * 1.3)));
    ctx.fillStyle = "#162630";
    ctx.fillRect(x - 1, y - 1, size + 2, size + 2);
    ctx.fillStyle = colors[nation];
    ctx.fillRect(x, y, size, size);
    if (soldier) {
      ctx.fillStyle = "#f9edc9";
      ctx.fillRect(x + size, y - 2, 1, size + 2);
    }
  }
  states.forEach((city, index) => {
    drawCity(city, index);
    const label = `◆ ${city.name}　${city.population} 人 <span>${city.wall ? orders[city.action] : "废城"}</span>`;
    if (buttons[index].dataset.label !== label) {
      buttons[index].innerHTML = label;
      buttons[index].dataset.label = label;
    }
    buttons[index].classList.toggle("active", selected === index);
  });
  const city = states[selected];
  find("select").value = city.mode;
  find("#metrics").innerHTML =
    `<strong>${city.name}</strong>　粮 ${city.food.toFixed(0)}　科技 ${city.science.toFixed(1)}　贸易 ${city.trade.toFixed(1)}<br>城门 ${city.gate.toFixed(0)}　箭塔 ${city.towers.toFixed(0)}　内城 ${city.wall.toFixed(0)}<br>训练 ${city.updates} 次　TD² ${city.loss.toFixed(5)}<br>下期产粮预测 ${(city.output * 240).toFixed(1)}　误差² ${city.mse.toFixed(4)}`;
  find("#bar div").style.width = city.wall / 2 + "%";
  find("#forces").innerHTML = city.armies
    .map(
      (army, index) =>
        `${index + 1} 军 · ${army.strength} 人　${names[army.target] ?? "驻防 / 回撤"}　粮 ${Math.round(army.supply)}% ${army.age ? army.age + "刻" : ""}<br><small>${["常速", "节粮", "急行"][army.tactic]} · 战术训练 ${army.updates} 次</small>`,
    )
    .join("<br>");
  find("#clock").textContent = `${seed} · ${tick} 刻 · ${count} 人`;
  find("#events").innerText = events.slice(-4).join("\n");
  find("#global").textContent =
    `下期人口预测 ${Math.round(forecast * 1440)} · 误差² ${error.toFixed(5)}`;
  const plot = find("#chart").getContext("2d");
  plot.clearRect(0, 0, 260, 54);
  plot.strokeStyle = "#80dabb";
  plot.beginPath();
  history
    .slice(-120)
    .forEach((entry, index) =>
      plot.lineTo(index * 2.17, 52 - entry.count / 29),
    );
  plot.stroke();
  if (steps && tick % 300 < steps)
    states.forEach((town, index) => {
      if (town.mode === 2 && town.wall && !pending.has(index)) delegate(index);
    });
}
function start(value) {
  version++;
  pending.clear();
  seed = value;
  tick = 0;
  history = [];
  actions = [];
  states = [];
  events = [];
  const pointer = core.init(seed);
  map.tiles = new Uint8Array(
    core.memory.buffer,
    pointer,
    width * height,
  ).slice();
  map.chunks.clear();
  map.fit();
  find("#seed").value = seed;
  record("六座聚落建立");
  say("");
  render();
}
function control(index, mode, order) {
  core.control(index, mode, order);
  actions.push([tick, index, mode, order]);
  revisions[index]++;
  render();
}
function pause(value) {
  running = !value;
  find("#pause").textContent = running ? "暂停" : "继续";
}
const archive = () =>
  JSON.stringify({ format: "tideforge-2", seed, tick, actions });
function download(name, content) {
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(
    new Blob([content], { type: "text/plain;charset=utf-8" }),
  );
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 5000);
}
async function restore(text) {
  try {
    const saved = JSON.parse(text),
      valid = (value, max) =>
        Number.isInteger(value) && value >= 0 && value <= max;
    if (
      saved?.format !== "tideforge-2" ||
      !valid(saved.seed, 4294967295) ||
      !valid(saved.tick, 1000000) ||
      !Array.isArray(saved.actions) ||
      saved.actions.length > 100000 ||
      !saved.actions.every(
        (row, index) =>
          Array.isArray(row) &&
          row.length === 4 &&
          valid(row[0], saved.tick) &&
          (!index || row[0] >= saved.actions[index - 1][0]) &&
          valid(row[1], 5) &&
          valid(row[2], 2) &&
          valid(row[3], 2),
      )
    )
      throw Error("存档格式或版本不匹配");
    pause(true);
    restoring = true;
    screenMessage.hidden = false;
    start(saved.seed);
    for (const [at, index, mode, order] of [
      ...saved.actions,
      [saved.tick, -1],
    ]) {
      while (tick < at) {
        read(Math.min(60, at - tick));
        if (tick % 3000 < 60) {
          screenMessage.textContent = `恢复世界与学习参数 ${tick} / ${saved.tick}`;
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
      }
      if (index >= 0) core.control(index, mode, order);
    }
    actions = saved.actions;
    render();
    say("已恢复 · 暂停中");
  } catch (problem) {
    say(problem.message);
  } finally {
    restoring = false;
    screenMessage.hidden = true;
  }
}
find("#save").onclick = () => {
  try {
    if (tick > 1000000 || actions.length > 100000) throw Error("超出回放限制");
    localStorage.setItem("tideforge-2", archive());
    say("已存入本机浏览器");
  } catch (problem) {
    say(problem.message);
  }
};
find("#restore").onclick = () =>
  restore(localStorage.getItem("tideforge-2") || "null");
find("#export").onclick = () =>
  download(`tide-${seed}-${tick}.json`, archive());
find("#import").onclick = () => find("#file").click();
find("#file").onchange = async (event) => {
  const file = event.target.files[0];
  if (file && file.size < 4000000) await restore(await file.text());
  else say("请选择小于 4 MB 的存档");
  event.target.value = "";
};
find("#csv").onclick = () =>
  download(
    `tide-${seed}.csv`,
    [
      "tick,count,normalizedForecast,normalizedMSE," + names.join(","),
      ...history.map((row) =>
        [row.tick, row.count, row.forecast, row.error, ...row.people].join(","),
      ),
    ].join("\n"),
  );
const tools = {
  risk: () =>
    states
      .filter((city) => city.wall)
      .map(
        (city) =>
          `${city.name}：${city.food < 70 ? "缺粮 " : ""}${city.gate < 20 ? "城门告急 " : ""}${city.wall < 60 ? "内城受损 " : ""}粮 ${Math.round(city.food)} · 内城 ${Math.round(city.wall)}`,
      )
      .join("\n"),
  fronts: () =>
    states
      .flatMap((city) =>
        city.armies.map((army, index) =>
          army.target < 0
            ? ""
            : `${city.name} ${index + 1} 军 → ${names[army.target]}，${army.strength} 人，已 ${army.age} 刻`,
        ),
      )
      .filter(Boolean)
      .join("\n") || "无远征",
  growth: () =>
    `近 ${tick - history.at(-20)?.tick || tick} 刻：${history.at(-20)?.count ?? history[0].count} → ${count} 人`,
  chronicle: () => events.slice(-12).join("\n"),
};
async function chat(messages, withTools = false) {
  const endpoint = new URL(find("#endpoint").value);
  if (!["http:", "https:"].includes(endpoint.protocol))
    throw Error("无效模型地址");
  const body = {
    model: find("#model").value,
    messages,
    temperature: 0.2,
    max_tokens: 700,
  };
  if (withTools)
    body.tools = Object.keys(tools).map((name) => ({
      type: "function",
      function: {
        name,
        description: {
          risk: "各国风险",
          fronts: "军团战线",
          growth: "人口趋势",
          chronicle: "最近事件",
        }[name],
        parameters: {
          type: "object",
          properties: {},
          additionalProperties: false,
        },
      },
    }));
  const response = await fetch(endpoint, {
    method: "POST",
    credentials: "omit",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(35000),
    body: JSON.stringify(body),
  });
  if (!response.ok) throw Error("HTTP " + response.status);
  return (await response.json()).choices[0].message;
}
async function delegate(index) {
  const epoch = version,
    revision = revisions[index],
    key = Symbol();
  pending.set(index, key);
  try {
    const result = await chat([
      {
        role: "user",
        content: `你仅负责${names[index]}。0采集 1筑防 2远征。仅输出一个数字。${JSON.stringify(states[index])}`,
      },
    ]);
    const reply = result.content.trim();
    if (!/^[012]$/.test(reply)) throw Error("指令无效");
    if (
      epoch === version &&
      revision === revisions[index] &&
      states[index].mode === 2 &&
      states[index].wall
    )
      control(index, 2, Number(reply));
  } catch (problem) {
    if (epoch === version && revision === revisions[index])
      say(names[index] + "：保留原令 · " + problem.message);
  } finally {
    if (pending.get(index) === key) pending.delete(index);
  }
}
find("select").onchange = (event) => {
  const mode = Number(event.target.value);
  control(selected, mode, states[selected].action);
  say("");
  if (mode === 2) delegate(selected);
};
document
  .querySelectorAll("[data-tool]")
  .forEach(
    (button) =>
      (button.onclick = () =>
        (find("#answer").textContent = tools[button.dataset.tool]())),
  );
find("#ask").onclick = async () => {
  const output = find("#answer"),
    button = find("#ask");
  button.disabled = true;
  output.textContent = "分析中…";
  const frozen = Object.fromEntries(
    Object.entries(tools).map(([name, run]) => [name, run()]),
  );
  const messages = [
    {
      role: "system",
      content: `你是研究副驾。使用只读工具，以第 ${tick} 刻数据回答，注明不确定性。`,
    },
    { role: "user", content: find("#question").value || "分析各国风险" },
  ];
  try {
    for (let round = 0; round < 4; round++) {
      const message = await chat(messages, round < 3);
      if (!message.tool_calls?.length) {
        output.textContent = message.content;
        return;
      }
      messages.push(message);
      for (const call of message.tool_calls.slice(0, 4)) {
        const key = call.function.name;
        if (!Object.hasOwn(frozen, key)) throw Error("拒绝未知工具");
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: frozen[key],
        });
      }
    }
    throw Error("工具轮次达到上限");
  } catch (problem) {
    output.textContent =
      "模型未完成分析：" + problem.message + "。可使用离线工具。";
  } finally {
    button.disabled = false;
  }
};
find("#open").onclick = () => find("#lab").showModal();
find("#close").onclick = () => find("#lab").close();
canvas.onwheel = (event) => {
  event.preventDefault();
  map.scale(Math.exp(-event.deltaY / 700), event.clientX, event.clientY);
  render();
};
canvas.onpointerdown = (event) => canvas.setPointerCapture(event.pointerId);
canvas.onpointermove = (event) => {
  if (event.buttons) {
    map.left += event.movementX;
    map.top += event.movementY;
    render();
  }
};
canvas.onclick = (event) => {
  const index = states.findIndex((city) => {
    const [x, y] = map.point(city.x, city.y);
    return Math.hypot(x - event.clientX, y - event.clientY) < 28;
  });
  if (index >= 0) {
    selected = index;
    find("aside").hidden = false;
    render();
  }
};
find("#fit").onclick = window.onresize = () => {
  map.fit();
  render();
};
find("#plus").onclick = () => {
  map.scale(1.5);
  render();
};
find("#minus").onclick = () => {
  map.scale(1 / 1.5);
  render();
};
find("#panel").onclick = () => {
  find("aside").toggleAttribute("hidden");
  map.fit();
  render();
};
find("#layer").onclick = (event) => {
  overlay = (overlay + 1) % 3;
  event.target.textContent = ["地貌", "战线", "友好"][overlay];
  render();
};
find("#fullscreen").onclick = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen();
find("#pause").onclick = () => pause(running);
find("#one").onclick = () => {
  pause(true);
  render(1);
};
find("#speed").onclick = (event) => {
  speed = speed === 8 ? 1 : speed * 2;
  event.target.textContent = speed + "×";
};
find("#reset").onclick = () => start((seed + 1) >>> 0);
find("#create").onclick = () => start(Number(find("#seed").value) >>> 0);
if (innerWidth < 720) find("aside").hidden = true;
start(seed);
screenMessage.hidden = true;
setInterval(() => {
  if (running && !restoring) render(speed);
}, 50);
