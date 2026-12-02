// Front end: Three.js viewer for the selected mesh, three linked D3 charts of the IKEA data.
// State is one small object; every control writes to it and calls render().
import * as THREE from "three";
import { OrbitControls } from "./vendor/OrbitControls.js";

const state = { meshes: [], mesh: null, category: "Chairs", type: "chair", near: false, furniture: [], cats: [] };
const TYPES = ["chair", "stool", "bench", "table-and-seating set", "part or accessory", "other", "All types"];
const fmt = { r: d3.format(".2f"), n: d3.format(","), sar: (v) => `${d3.format(",.0f")(v)} SAR`, pct: d3.format(".0%") };
const tip = document.getElementById("tooltip");

// ---------------------------------------------------------------- tooltip helpers
function showTip(event, html) {
  tip.innerHTML = html;
  tip.hidden = false;
  const pad = 14, w = tip.offsetWidth, h = tip.offsetHeight;
  let x = event.clientX + pad, y = event.clientY + pad;
  if (x + w > window.innerWidth - 8) x = event.clientX - w - pad;
  if (y + h > window.innerHeight - 8) y = event.clientY - h - pad;
  tip.style.left = `${x}px`;
  tip.style.top = `${y}px`;
}
const hideTip = () => { tip.hidden = true; };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function getJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

// ---------------------------------------------------------------- Three.js viewer
const viewer = (() => {
  const canvas = document.getElementById("viewer");
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setClearColor(0x000000, 0); // let the CSS panel colour show through
  } catch (e) {
    document.getElementById("viewer-error").hidden = false;
    canvas.hidden = true;
    return { show() {}, setWire() {}, setBox() {}, reset() {} };
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 5000);
  camera.up.set(0, 0, 1); // ModelNet chairs are Z-up
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(60, -80, 120);
  scene.add(sun);

  const material = new THREE.MeshStandardMaterial({ color: 0x56a8c5, flatShading: true, roughness: 0.7, side: THREE.DoubleSide });
  let object = null, box = null, grid = null, home = null;
  let wire = false, showBox = true;

  function frame(geometry) {
    geometry.computeBoundingSphere();
    const s = geometry.boundingSphere;
    const dist = s.radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.05;
    const dir = new THREE.Vector3(1.1, -1.6, 0.8).normalize();
    home = { pos: s.center.clone().addScaledVector(dir, dist), target: s.center.clone() };
    camera.near = dist / 100; camera.far = dist * 10; camera.updateProjectionMatrix();
    resetView();
  }
  function resetView() {
    if (!home) return;
    camera.position.copy(home.pos);
    controls.target.copy(home.target);
    controls.update();
  }
  function show(geo) {
    if (object) { scene.remove(object); object.geometry.dispose(); }
    if (box) scene.remove(box);
    if (grid) scene.remove(grid);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(geo.vertices.flat(), 3));
    g.setIndex(geo.triangles.flat());
    g.computeVertexNormals();
    object = new THREE.Mesh(g, material);
    material.wireframe = wire;
    scene.add(object);
    g.computeBoundingBox();
    box = new THREE.Box3Helper(g.boundingBox, 0xc0392b);
    box.visible = showBox;
    scene.add(box);
    const size = g.boundingBox.getSize(new THREE.Vector3());
    const span = Math.max(size.x, size.y) * 2.2;
    grid = new THREE.GridHelper(span, 10, 0x9aa0a6, 0xd5d8dc);
    grid.rotation.x = Math.PI / 2; // lie in the XY floor plane
    scene.add(grid);
    frame(g);
  }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
  }
  renderer.setAnimationLoop(() => { resize(); controls.update(); renderer.render(scene, camera); });
  return {
    show,
    setWire(v) { wire = v; material.wireframe = v; },
    setBox(v) { showBox = v; if (box) box.visible = v; },
    reset: resetView,
  };
})();

// ---------------------------------------------------------------- mesh selector and measurements
function renderSelector() {
  const host = document.getElementById("mesh-selector");
  host.innerHTML = "";
  for (const m of state.meshes) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = m.model_id;
    b.title = m.looks_like;
    b.setAttribute("aria-pressed", String(m.model_id === state.mesh.model_id));
    b.addEventListener("click", () => selectMesh(m.model_id));
    host.appendChild(b);
  }
}

function renderMeasures() {
  const m = state.mesh;
  const rows = [
    ["Looks like", esc(m.looks_like)],
    ["Vertices / triangles", `${fmt.n(m.vertices)} / ${fmt.n(m.triangles)}`],
    ["Width × depth × height", `${m.width_x} × ${m.depth_y} × ${m.height_z} model units`],
    ["Surface area", `${fmt.n(Math.round(m.surface_area))} model units²`],
    ["Watertight", m.watertight ? "yes" : "no (open mesh, so no volume is computed)"],
    ["Height ÷ width", `<b>${fmt.r(m.height_to_width)}</b> (unit-free)`],
    ["Depth ÷ width", `${fmt.r(m.depth_to_width)} (unit-free)`],
    ["Source file", `<a href="${esc(m.source_url)}" target="_blank" rel="noopener">${esc(m.source_file)}</a> (${fmt.n(m.bytes)} bytes, SHA-256 checked)`],
  ];
  document.getElementById("measures").innerHTML =
    rows.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join("");
}

async function selectMesh(id) {
  state.mesh = state.meshes.find((m) => m.model_id === id);
  renderSelector();
  renderMeasures();
  render();
  try {
    viewer.show(await getJSON(`/api/meshes/${encodeURIComponent(id)}`));
  } catch (e) {
    const err = document.getElementById("viewer-error");
    err.textContent = `Could not load the mesh geometry (${e.message}).`;
    err.hidden = false;
  }
}

// ---------------------------------------------------------------- data helpers
const withDims = (rows) => rows.filter((r) => r.width_cm > 0 && r.height_cm > 0);
const catRows = () => state.furniture.filter((r) => r.category === state.category && (state.type === "All types" || r.item_type === state.type));
const label = () => `${state.category} (${state.type})`;
const nearMesh = (r) => Math.abs(r.height_cm / r.width_cm / state.mesh.height_to_width - 1) <= 0.10;

function chartBox(id, height, margin) {
  const host = document.getElementById(id);
  host.innerHTML = "";
  const width = Math.max(320, host.clientWidth || 600);
  const svg = d3.select(host).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("role", "img");
  return { svg, width, height, inner: { w: width - margin.l - margin.r, h: height - margin.t - margin.b }, m: margin };
}

// ---------------------------------------------------------------- chart 1: height/width histogram
function renderHistogram() {
  const rows = withDims(catRows());
  const ratios = rows.map((r) => r.height_cm / r.width_cm);
  const C = chartBox("chart-hist", 300, { t: 12, r: 16, b: 46, l: 48 });
  C.svg.attr("aria-label", `Histogram of height to width ratio for ${state.category}`);
  const g = C.svg.append("g").attr("transform", `translate(${C.m.l},${C.m.t})`);
  const meshRatios = state.meshes.map((m) => m.height_to_width);
  const hi = Math.min(4, Math.max(2.4, d3.max(ratios) ?? 2.4, d3.max(meshRatios) + 0.2));
  const x = d3.scaleLinear().domain([0, hi]).range([0, C.inner.w]);
  const bins = d3.bin().domain(x.domain()).thresholds(d3.range(0, hi + 1e-9, 0.1))(ratios.map((v) => Math.min(v, hi - 1e-9)));
  const y = d3.scaleLinear().domain([0, d3.max(bins, (b) => b.length) || 1]).nice().range([C.inner.h, 0]);

  g.append("g").attr("class", "grid").call(d3.axisLeft(y).ticks(5).tickSize(-C.inner.w).tickFormat(""));
  g.selectAll("rect.bin").data(bins).join("rect").attr("class", "bin")
    .attr("x", (b) => x(b.x0) + 1).attr("width", (b) => Math.max(0, x(b.x1) - x(b.x0) - 2))
    .attr("y", (b) => y(b.length)).attr("height", (b) => C.inner.h - y(b.length))
    .attr("rx", 2).attr("fill", "var(--dot)")
    .on("mousemove", (e, b) => showTip(e, `<b>Height ÷ width ${fmt.r(b.x0)} to ${fmt.r(b.x1)}</b><br>${b.length} item${b.length === 1 ? "" : "s"} · ${esc(label())}`))
    .on("mouseleave", hideTip);

  for (const m of state.meshes) {
    const sel = m.model_id === state.mesh.model_id;
    g.append("line").attr("x1", x(m.height_to_width)).attr("x2", x(m.height_to_width))
      .attr("y1", sel ? -4 : C.inner.h - 18).attr("y2", C.inner.h)
      .attr("stroke", sel ? "var(--mesh)" : "var(--mute)").attr("stroke-width", sel ? 2.5 : 1.5)
      .on("mousemove", (e) => showTip(e, `<b>${m.model_id}</b><br>height ÷ width ${fmt.r(m.height_to_width)}`))
      .on("mouseleave", hideTip);
  }
  const mx = x(state.mesh.height_to_width);
  g.append("text").attr("x", mx + (mx > C.inner.w * 0.7 ? -6 : 6)).attr("y", 10)
    .attr("text-anchor", mx > C.inner.w * 0.7 ? "end" : "start").attr("fill", "var(--mesh)").attr("font-size", 12)
    .attr("stroke", "var(--card)").attr("stroke-width", 4).attr("paint-order", "stroke")
    .text(`${state.mesh.model_id}: ${fmt.r(state.mesh.height_to_width)}`);

  g.append("g").attr("class", "axis").attr("transform", `translate(0,${C.inner.h})`).call(d3.axisBottom(x).ticks(8));
  g.append("g").attr("class", "axis").call(d3.axisLeft(y).ticks(5));
  g.append("text").attr("class", "axis-label").attr("x", C.inner.w / 2).attr("y", C.inner.h + 38).attr("text-anchor", "middle")
    .text(`height ÷ width (unit-free)${hi < (d3.max(ratios) ?? 0) ? `; values above ${hi} shown in the last bin` : ""}`);
  g.append("text").attr("class", "axis-label").attr("transform", "rotate(-90)").attr("x", -C.inner.h / 2).attr("y", -36)
    .attr("text-anchor", "middle").text("IKEA items");

  const below = ratios.filter((v) => v < state.mesh.height_to_width).length;
  // all five meshes against the same IKEA distribution
  const pctBelow = (r) => (ratios.length ? ratios.filter((v) => v < r).length / ratios.length : NaN);
  document.getElementById("hist-table").innerHTML =
    `<thead><tr><th scope="col">Mesh</th><th scope="col">Height ÷ width</th><th scope="col">IKEA items it is taller-for-width than</th></tr></thead><tbody>` +
    [...state.meshes].sort((a, b) => a.height_to_width - b.height_to_width).map((m) =>
      `<tr${m.model_id === state.mesh.model_id ? ' class="sel"' : ""}><td>${m.model_id}</td><td>${fmt.r(m.height_to_width)}</td><td>${ratios.length ? fmt.pct(pctBelow(m.height_to_width)) : "n/a"}</td></tr>`).join("") +
    `</tbody>`;
  document.getElementById("hist-readout").textContent = ratios.length
    ? `${state.mesh.model_id} (${fmt.r(state.mesh.height_to_width)}) is taller for its width than ${below} of ${ratios.length} ${label()} items (${fmt.pct(below / ratios.length)}); IKEA median ${fmt.r(d3.median(ratios))}.`
    : `No ${label()} items list both width and height. Try another item type.`;
}

// ---------------------------------------------------------------- chart 2: price by category
function renderPrice() {
  const cats = state.cats;
  const rowH = 22;
  const C = chartBox("chart-price", cats.length * rowH + 54, { t: 8, r: 70, b: 42, l: 240 });
  C.svg.attr("aria-label", "Price range by IKEA category");
  const g = C.svg.append("g").attr("transform", `translate(${C.m.l},${C.m.t})`);
  const x = d3.scaleLog().domain([d3.min(cats, (c) => c.price_q1) * 0.8, d3.max(cats, (c) => c.price_q3) * 1.25]).range([0, C.inner.w]).nice();
  const y = d3.scaleBand().domain(cats.map((c) => c.category)).range([0, C.inner.h]).padding(0.25);

  g.append("g").attr("class", "grid").attr("transform", `translate(0,${C.inner.h})`)
    .call(d3.axisBottom(x).ticks(6, "~s").tickSize(-C.inner.h).tickFormat(""));
  const row = g.selectAll("g.row-hit").data(cats).join("g")
    .attr("class", (c) => `row-hit${c.category === state.category ? " active" : ""}`)
    .attr("transform", (c) => `translate(0,${y(c.category)})`)
    .attr("tabindex", 0).attr("role", "button").attr("aria-label", (c) => `Filter to ${c.category}`)
    .on("click", (e, c) => setCategory(c.category))
    .on("keydown", (e, c) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setCategory(c.category); } })
    .on("mousemove", (e, c) => showTip(e, `<b>${esc(c.category)}</b><br>${c.n} products · median ${fmt.sar(c.price_median)}<br>middle half ${fmt.sar(c.price_q1)} to ${fmt.sar(c.price_q3)}<br>${c.n_with_dims} list width and height`))
    .on("mouseleave", hideTip);
  row.append("rect").attr("class", "row-bg").attr("x", -C.m.l).attr("width", C.inner.w + C.m.l + C.m.r)
    .attr("y", -y.step() * y.paddingInner() / 2).attr("height", y.step()).attr("fill", "transparent");
  row.append("rect").attr("x", (c) => x(c.price_q1)).attr("width", (c) => Math.max(2, x(c.price_q3) - x(c.price_q1)))
    .attr("height", y.bandwidth()).attr("rx", 3)
    .attr("fill", (c) => (c.category === state.category ? "var(--dot)" : "var(--dot-soft)"));
  row.append("circle").attr("cx", (c) => x(c.price_median)).attr("cy", y.bandwidth() / 2).attr("r", 4)
    .attr("fill", "var(--card)").attr("stroke", "var(--ink)").attr("stroke-width", 1.5);
  row.append("text").attr("x", -8).attr("y", y.bandwidth() / 2).attr("dy", "0.35em").attr("text-anchor", "end")
    .attr("font-size", 12).attr("fill", "var(--ink)").attr("font-weight", (c) => (c.category === state.category ? 600 : 400))
    .text((c) => c.category);
  row.append("text").attr("x", C.inner.w + 6).attr("y", y.bandwidth() / 2).attr("dy", "0.35em").attr("font-size", 11)
    .attr("fill", "var(--mute)").text((c) => `n = ${c.n}`);

  g.append("g").attr("class", "axis").attr("transform", `translate(0,${C.inner.h})`)
    .call(d3.axisBottom(x).ticks(6, "~s"));
  g.append("text").attr("class", "axis-label").attr("x", C.inner.w / 2).attr("y", C.inner.h + 34).attr("text-anchor", "middle")
    .text("price (SAR, log scale)");
}

// ---------------------------------------------------------------- chart 3: width vs height scatter
function renderScatter() {
  const rows = withDims(catRows());
  const C = chartBox("chart-scatter", 380, { t: 12, r: 24, b: 46, l: 56 });
  C.svg.attr("aria-label", `Width against height for ${state.category}`);
  const g = C.svg.append("g").attr("transform", `translate(${C.m.l},${C.m.t})`);
  const maxW = d3.max(rows, (r) => r.width_cm) || 100, maxH = d3.max(rows, (r) => r.height_cm) || 100;
  const x = d3.scaleLinear().domain([0, maxW * 1.05]).nice().range([0, C.inner.w]);
  const y = d3.scaleLinear().domain([0, maxH * 1.05]).nice().range([C.inner.h, 0]);

  g.append("g").attr("class", "grid").call(d3.axisLeft(y).ticks(6).tickSize(-C.inner.w).tickFormat(""));
  // band spanned by all five mesh ratios, then the selected mesh's line
  const rs = state.meshes.map((m) => m.height_to_width);
  const [rlo, rhi] = d3.extent(rs);
  const X = x.domain()[1], Y = y.domain()[1];
  const clipPt = (r) => (r * X <= Y ? [X, r * X] : [Y / r, Y]);
  const [ax, ay] = clipPt(rlo), [bx, by] = clipPt(rhi);
  const bandPts = [[0, 0], [ax, ay]];
  if (ay < Y && by >= Y) bandPts.push([X, Y]);
  bandPts.push([bx, by]);
  g.append("path").attr("d", d3.line()(bandPts.map(([px, py]) => [x(px), y(py)])) + "Z")
    .attr("fill", "var(--band)").attr("stroke", "none");
  const [ex, ey] = clipPt(state.mesh.height_to_width);
  g.append("line").attr("x1", x(0)).attr("y1", y(0)).attr("x2", x(ex)).attr("y2", y(ey))
    .attr("stroke", "var(--mesh)").attr("stroke-width", 2);
  const leftSide = x(ex) < 260; // keep the label inside the plot on narrow screens
  g.append("text").attr("x", leftSide ? x(ex) + 6 : x(ex) - 4).attr("y", y(ey) + 14)
    .attr("text-anchor", leftSide ? "start" : "end").attr("fill", "var(--mesh)")
    .attr("font-size", 12).text(`${state.mesh.model_id} proportions (H = ${fmt.r(state.mesh.height_to_width)} × W)`);

  const near = (r) => state.near && nearMesh(r);
  g.selectAll("circle.pt").data(rows, (r) => r.item_id).join("circle").attr("class", "pt")
    .attr("cx", (r) => x(r.width_cm)).attr("cy", (r) => y(r.height_cm))
    .attr("r", (r) => (near(r) ? 5 : 4))
    .attr("fill", (r) => (state.near && !nearMesh(r) ? "var(--dot-soft)" : "var(--dot)"))
    .attr("fill-opacity", 0.8).attr("stroke", "var(--card)").attr("stroke-width", 1)
    .on("mousemove", (e, r) => showTip(e,
      `<b>${esc(r.name)}</b> ${esc(r.short_description)}<br>type: ${esc(r.item_type)}<br>${r.width_cm} W × ${r.depth_cm ?? "?"} D × ${r.height_cm} H cm<br>` +
      `height ÷ width ${fmt.r(r.height_cm / r.width_cm)} · ${fmt.sar(r.price_sar)}<br>designer: ${esc(r.designer ?? "not recorded")}<br><i>click to open the IKEA page</i>`))
    .on("mouseleave", hideTip)
    .on("click", (e, r) => window.open(r.link, "_blank", "noopener"));

  g.append("g").attr("class", "axis").attr("transform", `translate(0,${C.inner.h})`).call(d3.axisBottom(x).ticks(8));
  g.append("g").attr("class", "axis").call(d3.axisLeft(y).ticks(6));
  g.append("text").attr("class", "axis-label").attr("x", C.inner.w / 2).attr("y", C.inner.h + 38).attr("text-anchor", "middle").text("width (cm)");
  g.append("text").attr("class", "axis-label").attr("transform", "rotate(-90)").attr("x", -C.inner.h / 2).attr("y", -42)
    .attr("text-anchor", "middle").text("height (cm)");

  const nNear = rows.filter(nearMesh).length;
  document.getElementById("scatter-readout").textContent =
    `${rows.length} ${label()} items with width and height · ${nNear} within ±10% of ${state.mesh.model_id}'s ratio · grey band = range of the five meshes (${fmt.r(rlo)} to ${fmt.r(rhi)}).`;
}

// ---------------------------------------------------------------- wiring
function setCategory(cat) {
  state.category = cat;
  if (state.type !== "All types" && !state.furniture.some((r) => r.category === cat && r.item_type === state.type)) {
    state.type = "All types"; // e.g. Beds has no chairs; show everything rather than an empty chart
    document.getElementById("type-filter").value = state.type;
  }
  document.getElementById("cat-filter").value = cat;
  render();
}

function render() {
  if (!state.mesh || !state.furniture.length) return;
  document.querySelectorAll(".js-cat").forEach((el) => { el.textContent = state.category; });
  document.querySelectorAll(".js-type").forEach((el) => { el.textContent = state.type; });
  renderHistogram();
  renderPrice();
  renderScatter();
}

async function init() {
  const [meshes, cats, furniture] = await Promise.all([
    getJSON("/api/meshes"), getJSON("/api/furniture/categories"), getJSON("/api/furniture"),
  ]);
  state.meshes = meshes;
  state.cats = cats;
  state.furniture = furniture;
  const sel = document.getElementById("cat-filter");
  sel.innerHTML = cats.map((c) => `<option value="${esc(c.category)}">${esc(c.category)} (${c.n})</option>`).join("");
  if (!cats.some((c) => c.category === state.category)) state.category = cats[0].category;
  sel.value = state.category;
  sel.addEventListener("change", () => setCategory(sel.value));
  const tsel = document.getElementById("type-filter");
  tsel.innerHTML = TYPES.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join("");
  tsel.value = state.type;
  tsel.addEventListener("change", () => { state.type = tsel.value; render(); });
  document.getElementById("only-near").addEventListener("change", (e) => { state.near = e.target.checked; renderScatter(); });

  const wireBtn = document.getElementById("btn-wire"), boxBtn = document.getElementById("btn-box");
  wireBtn.addEventListener("click", () => { const v = wireBtn.getAttribute("aria-pressed") !== "true"; wireBtn.setAttribute("aria-pressed", String(v)); viewer.setWire(v); });
  boxBtn.addEventListener("click", () => { const v = boxBtn.getAttribute("aria-pressed") !== "true"; boxBtn.setAttribute("aria-pressed", String(v)); viewer.setBox(v); });
  document.getElementById("btn-reset").addEventListener("click", () => viewer.reset());

  await selectMesh(meshes[0].model_id);
  let t;
  window.addEventListener("resize", () => { clearTimeout(t); t = setTimeout(render, 150); });
}

init().catch((e) => {
  document.querySelector("main").insertAdjacentHTML("afterbegin",
    `<p class="card wide" style="color:var(--mesh)">Could not load the data: ${esc(e.message)}</p>`);
});
