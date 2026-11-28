let encyclopediaData = null;
let solver = null;
let startingBuildings = [
  { kind: "P", size: 2 },
  { kind: "G", size: 2 }
];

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
    startingBuildings = [{ kind: "P", size: 2 }, { kind: "G", size: 2 }];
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
      const file = e.target.files[0];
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
    bSelect.addEventListener("change", (e) => (startingBuildings[idx].kind = e.target.value));

    const lvlInput = document.createElement("input");
    lvlInput.type = "number";
    lvlInput.min = 1;
    lvlInput.max = 20;
    lvlInput.value = b.size;
    lvlInput.className = "w-14 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-center text-sky-400";
    lvlInput.addEventListener("change", (e) => (startingBuildings[idx].size = Number(e.target.value)));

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
