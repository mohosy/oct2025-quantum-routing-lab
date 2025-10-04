const canvas = document.getElementById("network");
const ctx = canvas.getContext("2d");

const controls = {
  nodeCount: document.getElementById("nodeCount"),
  nodeCountValue: document.getElementById("nodeCountValue"),
  volatility: document.getElementById("volatility"),
  volatilityValue: document.getElementById("volatilityValue"),
  source: document.getElementById("source"),
  target: document.getElementById("target"),
  status: document.getElementById("status"),
};

const state = {
  nodes: [],
  edges: [],
  time: 0,
  bestPath: [],
  packets: [],
  animatingBurst: false,
};

function rand(min, max) {
  return Math.random() * (max - min) + min;
}

function edgeKey(a, b) {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function generateTopology() {
  const count = Number(controls.nodeCount.value);
  state.nodes = Array.from({ length: count }, (_, id) => ({
    id,
    x: rand(60, canvas.width - 60),
    y: rand(60, canvas.height - 60),
  }));

  const edgeMap = new Map();
  state.nodes.forEach((node) => {
    const neighbors = state.nodes
      .filter((n) => n.id !== node.id)
      .map((n) => ({ id: n.id, d: dist(node, n) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 3 + Math.floor(Math.random() * 3));

    neighbors.forEach(({ id, d }) => {
      if (Math.random() < 0.88) {
        edgeMap.set(edgeKey(node.id, id), {
          a: node.id,
          b: id,
          baseCost: Math.max(1, Math.round(d / 14)),
          phase: rand(0, Math.PI * 2),
          jitter: rand(0.4, 1.6),
          load: 0,
        });
      }
    });
  });

  state.edges = [...edgeMap.values()];
  state.bestPath = [];
  state.packets = [];
  state.animatingBurst = false;

  populateSelects();
  controls.status.textContent = `Topology ready: ${state.nodes.length} nodes, ${state.edges.length} links.`;
}

function populateSelects() {
  controls.source.innerHTML = "";
  controls.target.innerHTML = "";

  state.nodes.forEach((n) => {
    const s = document.createElement("option");
    s.value = String(n.id);
    s.textContent = `Node ${n.id}`;
    controls.source.appendChild(s);

    const t = document.createElement("option");
    t.value = String(n.id);
    t.textContent = `Node ${n.id}`;
    controls.target.appendChild(t);
  });

  controls.source.value = "0";
  controls.target.value = String(Math.max(1, state.nodes.length - 1));
}

function currentEdgeCost(edge) {
  const volatility = Number(controls.volatility.value) / 100;
  const wave = (Math.sin(state.time * edge.jitter + edge.phase) + 1) * 0.5;
  edge.load = wave;
  return edge.baseCost + Math.round(1 + wave * 8 * volatility);
}

function adjacency() {
  const graph = Array.from({ length: state.nodes.length }, () => []);
  state.edges.forEach((e) => {
    const c = currentEdgeCost(e);
    graph[e.a].push({ to: e.b, cost: c });
    graph[e.b].push({ to: e.a, cost: c });
  });
  return graph;
}

function dijkstra(start, target) {
  const n = state.nodes.length;
  const visited = Array(n).fill(false);
  const cost = Array(n).fill(Infinity);
  const prev = Array(n).fill(-1);
  const graph = adjacency();

  cost[start] = 0;

  for (let i = 0; i < n; i++) {
    let v = -1;
    for (let j = 0; j < n; j++) {
      if (!visited[j] && (v === -1 || cost[j] < cost[v])) v = j;
    }

    if (v === -1 || cost[v] === Infinity) break;
    visited[v] = true;
    if (v === target) break;

    for (const edge of graph[v]) {
      const nc = cost[v] + edge.cost;
      if (nc < cost[edge.to]) {
        cost[edge.to] = nc;
        prev[edge.to] = v;
      }
    }
  }

  if (cost[target] === Infinity) {
    return { path: [], cost: Infinity };
  }

  const path = [];
  for (let at = target; at !== -1; at = prev[at]) path.push(at);
  path.reverse();
  return { path, cost: cost[target] };
}

function routeEdgeSet(path) {
  const set = new Set();
  for (let i = 0; i < path.length - 1; i++) {
    set.add(edgeKey(path[i], path[i + 1]));
  }
  return set;
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const routeSet = routeEdgeSet(state.bestPath);

  state.edges.forEach((e) => {
    const a = state.nodes[e.a];
    const b = state.nodes[e.b];
    const onRoute = routeSet.has(edgeKey(e.a, e.b));

    const r = Math.round(121 + e.load * 120);
    const g = Math.round(242 - e.load * 120);
    const bcol = Math.round(166 - e.load * 80);

    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineWidth = onRoute ? 4.2 : 1.4;
    ctx.strokeStyle = onRoute ? "#ffd166" : `rgb(${r},${g},${bcol})`;
    ctx.stroke();
  });

  state.nodes.forEach((n) => {
    const isEndpoint = n.id === Number(controls.source.value) || n.id === Number(controls.target.value);
    const onRoute = state.bestPath.includes(n.id);

    ctx.beginPath();
    ctx.arc(n.x, n.y, isEndpoint ? 9 : 7, 0, Math.PI * 2);
    ctx.fillStyle = isEndpoint ? "#79f2a6" : onRoute ? "#ffd166" : "#8cc9ff";
    ctx.fill();

    ctx.font = "10px ui-monospace";
    ctx.fillStyle = "#04121f";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(n.id), n.x, n.y);
  });

  state.packets.forEach((p) => {
    const from = state.nodes[p.path[p.segment]];
    const to = state.nodes[p.path[p.segment + 1]];
    if (!from || !to) return;

    const x = from.x + (to.x - from.x) * p.t;
    const y = from.y + (to.y - from.y) * p.t;

    ctx.beginPath();
    ctx.arc(x, y, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = "#ff5a6a";
    ctx.fill();
  });
}

function tickBurst() {
  if (!state.animatingBurst) return;

  let active = false;
  state.packets.forEach((p) => {
    if (p.segment >= p.path.length - 1) return;

    p.t += p.speed;
    if (p.t >= 1) {
      p.t = 0;
      p.segment += 1;
    }

    if (p.segment < p.path.length - 1) active = true;
  });

  if (!active) {
    state.animatingBurst = false;
    controls.status.textContent = "Packet burst delivered. Re-optimize to adapt to new congestion.";
  }
}

function animate() {
  state.time += 0.016;
  draw();
  tickBurst();
  requestAnimationFrame(animate);
}

document.getElementById("regenerate").addEventListener("click", generateTopology);

document.getElementById("optimize").addEventListener("click", () => {
  const src = Number(controls.source.value);
  const dst = Number(controls.target.value);

  if (src === dst) {
    controls.status.textContent = "Source and destination must be different.";
    return;
  }

  const result = dijkstra(src, dst);
  state.bestPath = result.path;
  state.packets = [];
  state.animatingBurst = false;

  if (!result.path.length) {
    controls.status.textContent = "No route currently available. Regenerate topology.";
    return;
  }

  controls.status.textContent = `Optimal route: ${result.path.join(" -> ")} | projected cost=${result.cost}`;
});

document.getElementById("burst").addEventListener("click", () => {
  if (state.bestPath.length < 2) {
    controls.status.textContent = "Optimize a route before sending packets.";
    return;
  }

  state.packets = Array.from({ length: 14 }, (_, i) => ({
    path: state.bestPath.slice(),
    segment: 0,
    t: -(i * 0.1),
    speed: rand(0.012, 0.026),
  }));

  state.animatingBurst = true;
  controls.status.textContent = "Running packet burst through selected route...";
});

controls.nodeCount.addEventListener("input", () => {
  controls.nodeCountValue.textContent = controls.nodeCount.value;
});

controls.volatility.addEventListener("input", () => {
  controls.volatilityValue.textContent = controls.volatility.value;
});

generateTopology();
animate();
