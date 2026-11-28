let encyclopediaData = null;
let solver = null;
let startingBuildings = new Array(
  { kind: "P", size: 2 },
  { kind: "G", size: 2 }
);

const LIVE_SYNC_CONSOLE_SCRIPT = `(async function syncSimCoChallenge() {
  const auth = await fetch('/api/v3/companies/auth-data/').then(r => r.json());
  const companyId = auth.authCompany.companyId;
  const realm = auth.authCompany.realmId;
  const [buildings, resources, ticker, retailInfo, challenge] = await Promise.all([
    fetch('/api/v2/companies/me/buildings/').then(r => r.json()),
    fetch('/api/v3/resources/' + companyId + '/').then(r => r.json()),
    fetch('/api/v3/market-ticker/' + realm + '/').then(r => r.json()).catch(() => []),
    fetch('/api/v4/' + realm + '/resources-retail-info/').then(r => r.json()).catch(() => []),
    fetch('/api/v1/challenges/current/').then(r => r.json()).catch(() => null)
  ]);
  const snapshot = {
    syncedAt: new Date().toISOString(),
    realm,
    cash: auth.authCompany.money,
    adminOverhead: auth.authCompany.administrationOverhead || 0,
    buildings: buildings.map(b => ({ kind: b.kind, size: b.size, name: b.name })),
    warehouse: resources.reduce((acc, r) => { acc[r.kind] = (acc[r.kind] || 0) + r.amount; return acc; }, {}),
    marketPrices: ticker.reduce((acc, t) => { acc[t.kind] = t.price; return acc; }, {}),
    retailInfo,
    challenge
  };
  await navigator.clipboard.writeText(JSON.stringify(snapshot));
  alert('Challenge Realm state copied to clipboard! Paste it into your Speedrun Optimizer tab.');
})();`;

document.addEventListener("DOMContentLoaded", async () => {
  setupTabs();
  setupModal();
  setupEventListeners();
  renderStartingBuildings();

  try {
    const resp = await fetch("simcompanies_complete_encyclopedia.json");
    if (!resp.ok) throw new Error("Not found");
    initAppWithEncyclopedia(await resp.json());
  } catch (err) {
    const banner = document.getElementById("fallbackUploadBanner");
    if (banner) banner.classList.remove("hidden");
    const badge = document.getElementById("dbStatusBadge");
    if (badge) {
      badge.classList.remove("hidden");
      badge.innerHTML = '<span class="w-2 h-2 rounded-full bg-rose-400"></span> Select JSON File';
    }
  }
});

function initAppWithEncyclopedia(data) {
  encyclopediaData = data;
  solver = new SimCoSpeedrunSolver(data);

  const badge = document.getElementById("dbStatusBadge");
  if (badge) {
    badge.className = "hidden sm:inline-flex items-center gap-1.5 text-xs font-mono px-3 py-1.5 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/30";
    badge.innerHTML = `<span class="w-2 h-2 rounded-full bg-emerald-400"></span> DB Ready (${data.total_products} Items / ${data.total_buildings} Blds)`;
  }

  populateProductDropdown();
  renderMarketEditor();
  runOptimization();
}

function populateProductDropdown() {
  const select = document.getElementById("targetProductSelect");
  select.innerHTML = "";
  encyclopediaData.products
    .filter((p) => !p.isResearch && p.dbLetter !== 13)
    .sort((a, b) => a.name.localeCompare(b.name))
    .forEach((p) => {
      const opt = document.createElement("option");
      opt.value = p.dbLetter;
      opt.textContent = `${p.name} (#${p.dbLetter})`;
      if (p.dbLetter === 57) opt.selected = true;
      select.appendChild(opt);
    });
}

function setupTabs() {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => {
        b.className = "tab-btn px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider bg-slate-900 text-slate-400 hover:text-white border border-slate-800 cursor-pointer";
      });
      btn.className = "tab-btn active px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider bg-sky-500/20 text-sky-400 border border-sky-500/40 cursor-pointer";
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.add("hidden"));
      document.getElementById(`tab-${btn.dataset.tab}`).classList.remove("hidden");
    });
  });
}

function setupModal() {
  const modal = document.getElementById("syncModal");
  document.getElementById("syncSnippetBox").value = LIVE_SYNC_CONSOLE_SCRIPT;
  document.getElementById("openSyncModalBtn").addEventListener("click", () => modal.classList.remove("hidden"));
  document.getElementById("closeSyncModalBtn").addEventListener("click", () => modal.classList.add("hidden"));

  document.getElementById("copySnippetBtn").addEventListener("click", () => {
    const box = document.getElementById("syncSnippetBox");
    box.select();
    navigator.clipboard.writeText(box.value);
    document.getElementById("copySnippetBtn").textContent = "Copied!";
    setTimeout(() => (document.getElementById("copySnippetBtn").textContent = "Copy Code"), 2000);
  });

  document.getElementById("importSnapshotBtn").addEventListener("click", () => {
    try {
      const snap = JSON.parse(document.getElementById("pasteSnapshotInput").value.trim());
      if (snap.cash !== undefined) document.getElementById("startingCashInput").value = Math.floor(snap.cash);
      if (snap.adminOverhead !== undefined) document.getElementById("adminOverheadInput").value = Math.round(snap.adminOverhead * 100);
      if (Array.isArray(snap.buildings)) {
        startingBuildings = snap.buildings.map((b) => ({ kind: b.kind, size: b.size || 1 }));
        renderStartingBuildings();
      }
      if (snap.marketPrices && solver) {
        Object.assign(solver.marketPrices, snap.marketPrices);
        renderMarketEditor();
      }
      if (Array.isArray(snap.retailInfo) && solver) {
        snap.retailInfo.forEach((r) => {
          if (r.db_letter && r.averagePrice) {
            solver.retailInfo[r.db_letter] = { avgPrice: r.averagePrice, saturation: r.saturation || 0.3 };
          }
        });
      }
      modal.classList.add("hidden");
      runOptimization(snap.warehouse || {});
    } catch (e) {
      alert("Invalid JSON snapshot.");
    }
  });
}

function setupEventListeners() {
  document.getElementById("goalTypeSelect").addEventListener("change", (e) => {
    const isProduce = e.target.value === "produce";
    document.getElementById("targetProductGroup").classList.toggle("hidden", !isProduce);
    document.getElementById("targetCashGroup").classList.toggle("hidden", isProduce);
  });

  document.getElementById("loadPreset750Btn").addEventListener("click", () => {
    document.getElementById("goalTypeSelect").value = "produce";
    document.getElementById("targetProductGroup").classList.remove("hidden");
    document.getElementById("targetCashGroup").classList.add("hidden");
    document.getElementById("targetProductSelect").value = "57";
    document.getElementById("targetQtyInput").value = "750";
    document.getElementById("startingCashInput").value = "500000";
    document.getElementById("realmSpeedSelect").value = "2";
    document.getElementById("maxSlotsInput").value = "14";
    startingBuildings = new Array({ kind: "P", size: 2 }, { kind: "G", size: 2 });
    renderStartingBuildings();
    runOptimization();
  });

  document.getElementById("addStartBuildingBtn").addEventListener("click", () => {
    startingBuildings.push({ kind: "1", size: 1 });
    renderStartingBuildings();
  });

  document.getElementById("runOptimizerBtn").addEventListener("click", () => runOptimization());

  const fileInput = document.getElementById("manualJsonFileInput");
  if (fileInput) {
    fileInput.addEventListener("change", (e) => {
      const file = e.target.files.item(0);
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        const banner = document.getElementById("fallbackUploadBanner");
        if (banner) banner.classList.add("hidden");
        initAppWithEncyclopedia(JSON.parse(ev.target.result));
      };
      reader.readAsText(file);
    });
  }
}

function renderStartingBuildings() {
  const container = document.getElementById("startingBuildingsList");
  container.innerHTML = "";
  startingBuildings.forEach((b, idx) => {
    const row = document.createElement("div");
    row.className = "flex items-center gap-2 bg-slate-900/90 border border-slate-800 rounded-xl px-3 py-1.5";

    const bSelect = document.createElement("select");
    bSelect.className = "flex-1 bg-transparent text-xs text-white focus:outline-none";
    if (encyclopediaData) {
      encyclopediaData.buildings.forEach((bld) => {
        const opt = document.createElement("option");
        opt.value = bld.dbLetter;
        opt.textContent = bld.name;
        opt.className = "bg-slate-900";
        if (bld.dbLetter === b.kind) opt.selected = true;
        bSelect.appendChild(opt);
      });
    } else {
      bSelect.innerHTML = `<option value="${b.kind}">Building [${b.kind}]</option>`;
    }
    bSelect.addEventListener("change", (e) => (startingBuildings.at(idx).kind = e.target.value));

    const lvlInput = document.createElement("input");
    lvlInput.type = "number";
    lvlInput.min = 1;
    lvlInput.max = 20;
    lvlInput.value = b.size;
    lvlInput.className = "w-14 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-center text-sky-400";
    lvlInput.addEventListener("change", (e) => (startingBuildings.at(idx).size = Number(e.target.value)));

    const delBtn = document.createElement("button");
    delBtn.textContent = "×";
    delBtn.className = "text-rose-400 hover:text-rose-300 font-bold px-1.5 cursor-pointer";
    delBtn.addEventListener("click", () => {
      startingBuildings.splice(idx, 1);
      renderStartingBuildings();
    });

    row.append(bSelect, lvlInput, delBtn);
    container.appendChild(row);
  });
}

function formatDuration(hours) {
  const totalMins = Math.round(hours * 60);
  return `${Math.floor(totalMins / 60)}h ${(totalMins % 60).toString().padStart(2, "0")}m`;
}

function formatMoney(num) {
  return "$" + Math.round(num).toLocaleString("en-US");
}

function runOptimization(warehouse = {}) {
  if (!solver) return;
  const result = solver.solve({
    goalType: document.getElementById("goalTypeSelect").value,
    targetProductId: Number(document.getElementById("targetProductSelect").value),
    targetQty: Number(document.getElementById("targetQtyInput").value),
    targetCash: Number(document.getElementById("targetCashInput").value),
    startingCash: Number(document.getElementById("startingCashInput").value),
    realmSpeed: Number(document.getElementById("realmSpeedSelect").value),
    maxSlots: Number(document.getElementById("maxSlotsInput").value),
    adminOverheadPct: Number(document.getElementById("adminOverheadInput").value),
    existingBuildings: startingBuildings,
    warehouse
  });
  });
  updateKPIs(result);
  renderTimelineTab(result);
  renderBomTab(result);
  renderRetailTab(result);
}

function updateKPIs(res) {
  document.getElementById("kpiTotalTime").textContent = formatDuration(res.finalTotalHours);
  document.getElementById("kpiSpeedFactor").textContent = `Challenge Speed: ${res.realmSpeed.toFixed(1)}x Active`;
  document.getElementById("kpiTotalCost").textContent = formatMoney(res.netCapex);

  const cashStatusEl = document.getElementById("kpiCashStatus");
  if (res.cashDeficit > 0) {
    cashStatusEl.textContent = `Deficit: ${formatMoney(res.cashDeficit)} (Retail Bridge Active)`;
    cashStatusEl.className = "mt-1 text-xs text-amber-400 font-semibold";
  } else {
    cashStatusEl.textContent = `Surplus: +${formatMoney(res.startingCash - res.netCapex)} Leftover`;
    cashStatusEl.className = "mt-1 text-xs text-emerald-400";
  }

  if (res.topRetail) {
    document.getElementById("kpiRetailEngine").textContent = `${res.topRetail.productName} (${res.topRetail.storeName})`;
    document.getElementById("kpiRetailRate").textContent = `+${formatMoney(res.topRetail.netProfitPerHr)} / hr per store`;
  }

  if (res.goalType === "produce") {
    document.getElementById("kpiBottleneck").textContent = `${res.bestLayout.numBuildings}x ${res.rootBuilding.name} (L${res.bestLayout.targetLevel})`;
    document.getElementById("kpiSlotsUsed").textContent = `Map Slots Used: ${res.bestLayout.numBuildings} / ${res.maxSlots}`;
  } else {
    document.getElementById("kpiBottleneck").textContent = `${res.affordableStores}x ${res.topRetail.storeName}`;
    document.getElementById("kpiSlotsUsed").textContent = `Map Slots Used: ${res.affordableStores} / ${res.maxSlots}`;
  }
}

function renderTimelineTab(res) {
  const el = document.getElementById("tab-timeline");
  if (res.goalType !== "produce") {
    el.innerHTML = `<div class="p-5 rounded-2xl bg-slate-900/90 border border-emerald-500/30 space-y-3"><div class="text-xs font-mono uppercase text-emerald-400">Phase 1 — Instant Retail Setup (0h 00m)</div><h3 class="text-lg font-bold text-white">Build ${res.affordableStores}x ${res.topRetail.storeName} (Level 2)</h3><p class="text-sm text-slate-300">Stock <strong>${res.topRetail.productName}</strong> purchased from the NPC Exchange at <strong>${formatMoney(res.topRetail.buyCost)}</strong> and set your retail price to <strong>${formatMoney(res.topRetail.sellPrice)}</strong> (${res.topRetail.strategyLabel}) to generate <strong>${formatMoney(res.totalHourlyProfit)}/hr</strong>.</p></div>`;
    return;
  }

  const steps = new Array();
  if (res.demolishList.length > 0) {
    const items = res.demolishList.map((d) => `${d.buildingName} L${d.level} (+${d.refundCu} CUs)`).join(", ");
    steps.push({
      badge: "STEP 1 • MINUTE 0",
      color: "rose",
      title: `Demolish Unneeded Buildings (+${res.availableCuRefund} Free Construction Units)`,
      desc: `Scrap ${items} immediately to recover 50% of their base Construction Units—saving ${formatMoney(res.availableCuRefund * res.cuPrice)} in capex.`
    });
  }

  steps.push({
    badge: "STEP 2 • MINUTE 0",
    color: "sky",
    title: `Construct ${res.bestLayout.numBuildings}x ${res.rootBuilding.name} & Upgrade to Level ${res.bestLayout.targetLevel}`,
    desc: `Buy ${res.netCuToBuy} Construction Units from the NPC Exchange (${formatMoney(res.netCuToBuy * res.cuPrice)}). Level 1→2 upgrades are instant in Sim Companies! Total build timer: ${formatDuration(res.bestLayout.buildHours)}.`
  });

  if (res.cashDeficit > 0 && res.topRetail) {
    steps.push({
      badge: `STEP 3 • RETAIL CASH BRIDGE (+${formatDuration(res.retailBridgeHours)})`,
      color: "purple",
      title: `Run ${res.topRetail.storeName} Selling ${res.topRetail.productName} @ ${formatMoney(res.topRetail.sellPrice)}`,
      desc: `Your starting cash is ${formatMoney(res.cashDeficit)} short for full raw materials. Stock ${res.topRetail.productName} at ${res.topRetail.strategyLabel} to generate +${formatMoney(res.topRetail.netProfitPerHr)}/hr net profit until your cash balance covers all inputs.`
    });
  }

  steps.push({
    badge: `FINAL STEP • ${formatDuration(res.bestLayout.prodHours)} PRODUCTION RUN`,
    color: "emerald",
    title: `Procure NPC Inputs & Queue ${res.netTargetQty.toLocaleString()}x ${res.rootProduct.name}`,
    desc: `Buy all required sub-components directly from the NPC Exchange for ${formatMoney(res.totalMaterialsCost)} (0h crafting delay) and split ${res.netTargetQty} units evenly across your ${res.bestLayout.numBuildings} assembly buildings.`
  });

  el.innerHTML = steps.map((s) => `<div class="p-5 rounded-2xl bg-slate-900/90 border border-slate-800 hover:border-${s.color}-500/40 transition space-y-2"><span class="inline-block text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-md bg-${s.color}-500/10 text-${s.color}-400 border border-${s.color}-500/30">${s.badge}</span><h3 class="text-base font-bold text-white">${s.title}</h3><p class="text-sm text-slate-300 leading-relaxed">${s.desc}</p></div>`).join("");
}

function renderBomTab(res) {
  const el = document.getElementById("tab-bom");
  if (!res.bomDecisions || res.bomDecisions.length === 0) {
    el.innerHTML = '<p class="text-sm text-slate-400">No raw material recipe inputs required for this challenge type.</p>';
    return;
  }

  el.innerHTML = `<div class="overflow-x-auto"><table class="w-full text-left border-collapse"><thead><tr class="border-b border-slate-800 text-[11px] font-mono uppercase text-slate-400"><th class="py-3 px-3">Ingredient</th><th class="py-3 px-3">Needed</th><th class="py-3 px-3">NPC Price</th><th class="py-3 px-3">Buy Total (0h)</th><th class="py-3 px-3">In-House Time</th><th class="py-3 px-3">Optimal Action</th></tr></thead><tbody class="divide-y divide-slate-800/60 text-sm">${res.bomDecisions.map((item) => `<tr class="hover:bg-slate-900/60"><td class="py-3 px-3 font-semibold text-white flex items-center gap-2.5">${item.image ? `<img src="${item.image}" class="w-7 h-7 object-contain rounded bg-slate-950 p-0.5" alt="">` : ""}<span>${item.name}</span></td><td class="py-3 px-3 font-mono text-slate-300">${item.totalRequired.toLocaleString()}</td><td class="py-3 px-3 font-mono text-sky-400">$${item.npcUnitPrice.toFixed(2)}</td><td class="py-3 px-3 font-mono text-emerald-400">${formatMoney(item.buyTotalCost)}</td><td class="py-3 px-3 font-mono text-slate-400">${formatDuration(item.craftTotalHours)}</td><td class="py-3 px-3"><span class="px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">BUY NPC (Saves ${formatDuration(item.craftTotalHours)})</span></td></tr>`).join("")}</tbody></table></div>`;
}

function renderRetailTab(res) {
  const el = document.getElementById("tab-retail");
  const topList = (res.retailOptions || new Array()).slice(0, 8);
  el.innerHTML = `<div class="p-4 rounded-xl bg-purple-500/10 border border-purple-500/30 text-xs text-purple-200 mb-3"><strong>Challenge Realm Retail Rule:</strong> You cannot sell goods on the exchange in Challenge Realm—only via Retail Stores. Pricing <strong>5% to 15% below Average Retail Price</strong> boosts hourly sales velocity to maximize your net cash per hour.</div><div class="overflow-x-auto"><table class="w-full text-left border-collapse"><thead><tr class="border-b border-slate-800 text-[11px] font-mono uppercase text-slate-400"><th class="py-3 px-3">Product</th><th class="py-3 px-3">Retail Store</th><th class="py-3 px-3">Optimal Price</th><th class="py-3 px-3">Pricing Strategy</th><th class="py-3 px-3">Sales / Hr</th><th class="py-3 px-3">Net Profit / Hr</th></tr></thead><tbody class="divide-y divide-slate-800/60 text-sm">${topList.map((r) => `<tr class="hover:bg-slate-900/60"><td class="py-3 px-3 font-semibold text-white flex items-center gap-2">${r.productImage ? `<img src="${r.productImage}" class="w-6 h-6 object-contain" alt="">` : ""}<span>${r.productName}</span></td><td class="py-3 px-3 text-slate-300 text-xs">${r.storeName}</td><td class="py-3 px-3 font-mono text-emerald-400 font-bold">$${r.sellPrice.toFixed(2)}</td><td class="py-3 px-3 text-xs text-sky-300">${r.strategyLabel}</td><td class="py-3 px-3 font-mono text-slate-300">${r.unitsPerHr.toFixed(1)}/hr</td><td class="py-3 px-3 font-mono text-emerald-400 font-bold">+${formatMoney(r.netProfitPerHr)}/hr</td></tr>`).join("")}</tbody></table></div>`;
}

function renderMarketEditor() {
  const el = document.getElementById("tab-market");
  const trackedIds = Object.keys(solver.marketPrices).map(Number);
  el.innerHTML = `<p class="text-xs text-slate-400 mb-3">Edit any NPC Exchange price below (or use <strong>1-Click Live Game Sync</strong> to auto-fill live prices from Realm 2):</p><div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">${trackedIds.map((id) => {
    const p = solver.productsById[id];
    if (!p) return "";
    return `<div class="flex items-center justify-between bg-slate-900/90 border border-slate-800 rounded-xl px-3 py-2"><span class="text-xs font-medium text-slate-200 truncate pr-2">${p.name}</span><input type="number" step="0.01" data-price-id="${id}" value="${solver.marketPrices[id]}" class="npc-price-input w-24 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-right text-sky-400 focus:outline-none focus:border-sky-500" /></div>`;
  }).join("")}</div>`;
  document.querySelectorAll(".npc-price-input").forEach((inp) => {
    inp.addEventListener("change", (e) => {
      solver.marketPrices[Number(e.target.dataset.priceId)] = Number(e.target.value);
      runOptimization();
    });
  });
}
