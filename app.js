let encyclopediaData = null;
let solver = null;
let startingBuildings = [];

const BOOKMARKLET_CODE = "javascript:(()=>{const APP_URL=\"https://darubotol.github.io/SIMCO-CHALLENGE-OPTIMISER/\";const APP_ORIGIN=new URL(APP_URL).origin;const receiver=window.open(\"about:blank\",\"_blank\");if(!receiver){alert(\"SIMCO CHALLENGE LAB could not open a new tab. Allow pop-ups for Sim Companies and click the bookmarklet again.\");return;}let snapshot=null,ready=false,sent=false;const sendSnapshot=()=>{if(!ready||!snapshot||sent||receiver.closed)return;receiver.postMessage({type:\"SIMCO_CHALLENGE_SNAPSHOT\",snapshot},APP_ORIGIN);sent=true;};const onMessage=e=>{if(e.origin!==APP_ORIGIN||e.source!==receiver||!e.data)return;if(e.data.type===\"SIMCO_IMPORT_READY\"){ready=true;sendSnapshot();}if(e.data.type===\"SIMCO_IMPORT_ACK\"){window.removeEventListener(\"message\",onMessage);alert(\"SIMCO CHALLENGE LAB received your Challenge Realm snapshot.\");}};window.addEventListener(\"message\",onMessage);(async()=>{try{const get=async(path,optional=false)=>{const res=await fetch(path,{credentials:\"same-origin\"});if(!res.ok){if(optional)return null;throw new Error(path+\" returned HTTP \"+res.status);}return res.json();};const auth=await get(\"/api/v3/companies/auth-data/\");const company=auth&&auth.authCompany;if(!company||!company.companyId||!company.realmId)throw new Error(\"Could not identify the active company and realm. Open Sim Companies and select your Challenge Realm company.\");const [resources,ticker,retailInfo,challenge]=await Promise.all([get(\"/api/v3/resources/\"+company.companyId+\"/\"),get(\"/api/v3/market-ticker/\"+company.realmId+\"/\",true),get(\"/api/v4/\"+company.realmId+\"/resources-retail-info/\",true),get(\"/api/v1/challenges/current/\",true)]);if(!Array.isArray(resources))throw new Error(\"The warehouse response was not an array. Check that you are logged in.\");const buildings=[];if(!challenge)throw new Error(\"No active challenge was returned. Make sure you are inside the Challenge Realm before running this bookmarklet.\");snapshot={source:\"SIMCO_CHALLENGE_BOOKMARKLET\",syncedAt:new Date().toISOString(),realm:company.realmId,cash:company.money,adminOverhead:company.administrationOverhead||0,temporals:auth.temporals||[],buildings:buildings.map(b=>{const image=String(b.image||\"\");const tier=image.match(/tier[_-]?0*(\\d+)/i);const level=Number(tier?tier[1]:(b.level||b.size||1));return{...b,kind:b.kind,size:level,level:level};}),warehouse:resources.reduce((o,x)=>{o[x.kind]=(o[x.kind]||0)+Number(x.amount||0);return o;},{}),marketPrices:(Array.isArray(ticker)?ticker:[]).reduce((o,x)=>{o[x.kind]=Number(x.price);return o;},{}),retailInfo:Array.isArray(retailInfo)?retailInfo:[],challenge:challenge};receiver.location.href=APP_URL+\"#bookmark-import\";sendSnapshot();setTimeout(()=>{if(!sent&&!receiver.closed){alert(\"The snapshot was collected, but SIMCO CHALLENGE LAB did not complete the handoff. Keep both tabs open and try again.\");}},12000);}catch(err){try{receiver.close();}catch(_){}window.removeEventListener(\"message\",onMessage);alert(\"SIMCO CHALLENGE LAB sync failed: \"+err.message);}})();})();";

let importedWarehouse = {};
let importedSnapshot = null;
let importedTemporals = [];

document.addEventListener("DOMContentLoaded", async () => {
  installBookmarkReceiver();
  setupTabs();
  setupModal();
  setupEventListeners();
  renderStartingBuildings();

  try {
    const resp = await fetch("simcompanies_complete_encyclopedia (2).json");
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
  if (importedSnapshot) applySnapshotToSolver(importedSnapshot);
  renderMarketEditor();
  if (importedSnapshot) {
    runOptimization(importedWarehouse);
  } else {
    document.getElementById("kpiTotalTime").textContent = "Awaiting sync";
    document.getElementById("kpiTotalCost").textContent = "—";
    document.getElementById("kpiRetailEngine").textContent = "Awaiting company data";
    document.getElementById("kpiBottleneck").textContent = "Not analysed";
    document.getElementById("kpiCashStatus").textContent = "Company cash has not been imported";
    document.getElementById("tab-timeline").innerHTML = '<div class="p-5 rounded-2xl bg-slate-900/70 border border-slate-800"><h3 class="text-sm font-bold text-white mb-2">Your execution plan will appear here</h3><p class="text-xs text-slate-400">Import your Challenge Realm snapshot or enter your actual company details, then calculate the route.</p></div>';
  }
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

function isSimCompaniesOrigin(origin) {
  try {
    const url = new URL(origin);
    return url.protocol === "https:" &&
      (url.hostname === "simcompanies.com" || url.hostname.endsWith(".simcompanies.com"));
  } catch (_) {
    return false;
  }
}

function applySnapshotToSolver(snap) {
  if (!solver || !snap) return;
  if (snap.marketPrices && typeof snap.marketPrices === "object") {
    Object.entries(snap.marketPrices).forEach(([kind, price]) => {
      const value = Number(price);
      if (Number.isFinite(value) && value >= 0) solver.marketPrices[kind] = value;
    });
  }
  if (Array.isArray(snap.retailInfo)) {
    snap.retailInfo.forEach((item) => {
      const id = Number(item.db_letter ?? item.dbLetter ?? item.kind);
      const averagePrice = Number(item.averagePrice ?? item.avgPrice);
      if (Number.isFinite(id) && Number.isFinite(averagePrice) && averagePrice > 0) {
        solver.retailInfo[id] = {
          avgPrice: averagePrice,
          saturation: Number(item.saturation ?? 0.3)
        };
      }
    });
  }
}

function importSnapshotData(snap, source = "manual") {
  if (!snap || typeof snap !== "object" || !snap.realm) {
    throw new Error("Snapshot is missing its realm identifier.");
  }
  if (!snap.warehouse || typeof snap.warehouse !== "object" || Array.isArray(snap.warehouse)) {
    throw new Error("Snapshot is missing its warehouse inventory.");
  }
  
  importedSnapshot = snap;
  importedWarehouse = snap.warehouse;
  importedTemporals = snap.temporals || [];

  if (snap.cash !== undefined && snap.cash !== null && Number.isFinite(Number(snap.cash))) {
    document.getElementById("startingCashInput").value = Math.floor(Number(snap.cash));
  }
  if (snap.adminOverhead !== undefined && Number.isFinite(Number(snap.adminOverhead))) {
    document.getElementById("adminOverheadInput").value = Math.round(Number(snap.adminOverhead) * 100);
  }

  startingBuildings = (Array.isArray(snap.buildings) ? snap.buildings : [])
    .filter((building) => building && building.kind)
    .map((building) => {
      const image = String(building.image || "");
      const imageTier = image.match(/tier[_-]?0*(\d+)/i);
      const level = Number(imageTier ? imageTier[1] : (building.level || building.size || 1));
      return { kind: building.kind, size: Number.isFinite(level) && level > 0 ? level : 1 };
    });
  renderStartingBuildings();

  applySnapshotToSolver(snap);
  if (solver) {
    renderMarketEditor();
    runOptimization(importedWarehouse);
  }

  const badge = document.getElementById("syncStatusBadge");
  if (badge) {
    badge.classList.remove("hidden");
    const date = snap.syncedAt ? new Date(snap.syncedAt) : new Date();
    badge.textContent = (startingBuildings.length ? "SNAPSHOT · " : "SNAPSHOT · ADD BUILDINGS · ") + date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    badge.title = "Imported from Challenge Realm · " + (snap.syncedAt || "timestamp unavailable");
  }

  const modal = document.getElementById("syncModal");
  if (modal) modal.classList.add("hidden");
  return source;
}

function installBookmarkReceiver() {
  if (window.location.hash !== "#bookmark-import" || !window.opener) return;

  window.addEventListener("message", (event) => {
    if (event.source !== window.opener || !isSimCompaniesOrigin(event.origin)) return;
    if (!event.data || event.data.type !== "SIMCO_CHALLENGE_SNAPSHOT") return;

    try {
      const snap = event.data.snapshot;
      if (!snap || !snap.challenge) {
        throw new Error("No active challenge was included. Run the bookmarklet from your Challenge Realm company.");
      }
      importSnapshotData(snap, "bookmarklet");
      window.opener.postMessage({ type: "SIMCO_IMPORT_ACK" }, event.origin);
      alert(startingBuildings.length ? "Challenge Realm data imported successfully." : "Inventory and challenge data imported. The buildings API is unavailable, so add your current buildings and levels in Starting Buildings before relying on the optimisation result.");
      history.replaceState(null, "", window.location.pathname + window.location.search);
    } catch (error) {
      window.opener.postMessage({ type: "SIMCO_IMPORT_ERROR", message: error.message }, event.origin);
      alert("Snapshot import failed: " + error.message);
    }
  });

  window.opener.postMessage({ type: "SIMCO_IMPORT_READY" }, "*");
}

function setupModal() {
  const modal = document.getElementById("syncModal");
  document.getElementById("syncSnippetBox").value = BOOKMARKLET_CODE;
  document.getElementById("openSyncModalBtn").addEventListener("click", () => modal.classList.remove("hidden"));
  document.getElementById("closeSyncModalBtn").addEventListener("click", () => modal.classList.add("hidden"));

  document.getElementById("copySnippetBtn").addEventListener("click", async () => {
    const box = document.getElementById("syncSnippetBox");
    try {
      await navigator.clipboard.writeText(box.value);
    } catch (_) {
      box.focus();
      box.select();
      document.execCommand("copy");
    }
    document.getElementById("copySnippetBtn").textContent = "Copied!";
    setTimeout(() => (document.getElementById("copySnippetBtn").textContent = "Copy bookmarklet"), 2000);
  });

  document.getElementById("importSnapshotBtn").addEventListener("click", () => {
    try {
      const snap = JSON.parse(document.getElementById("pasteSnapshotInput").value.trim());
      importSnapshotData(snap, "manual");
    } catch (error) {
      alert("Snapshot could not be imported: " + error.message);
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
    document.getElementById("startingCashInput").value = "";
    document.getElementById("realmSpeedSelect").value = "2";
    document.getElementById("maxSlotsInput").value = "14";
    startingBuildings = [];
    renderStartingBuildings();
    runOptimization();
  });

  document.getElementById("addStartBuildingBtn").addEventListener("click", () => {
    startingBuildings.push({ kind: "1", size: 1, count: 1 });
    renderStartingBuildings();
  });

  document.getElementById("runOptimizerBtn").addEventListener("click", () => runOptimization());
  document.getElementById("maxSlotsInput").addEventListener("input", updateBuildingSlotPreview);

  document.getElementById("saveChallengeRecordBtn").addEventListener("click", saveChallengeRecord);
  document.getElementById("exportChallengeArchiveBtn").addEventListener("click", exportChallengeArchive);
  document.getElementById("importChallengeArchiveFile").addEventListener("change", importChallengeArchive);
  renderChallengeArchive();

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
  const container=document.getElementById("startingBuildingsList");
  container.innerHTML="";
  startingBuildings.forEach((b,idx)=>{
    const row=document.createElement("div");
    row.className="flex items-center gap-2 bg-slate-900/90 border border-slate-800 rounded-xl px-3 py-1.5";
    const select=document.createElement("select");
    select.className="flex-1 min-w-0 bg-transparent text-xs text-white focus:outline-none";
    if(encyclopediaData) encyclopediaData.buildings.forEach((meta)=>{
      const opt=document.createElement("option"); opt.value=meta.dbLetter; opt.textContent=meta.name; opt.className="bg-slate-900";
      if(String(meta.dbLetter)===String(b.kind)) opt.selected=true;
      select.appendChild(opt);
    });
    else select.innerHTML=`<option value="${b.kind}">Building [${b.kind}]</option>`;
    select.addEventListener("change",e=>{startingBuildings[idx].kind=e.target.value;});
    const level=document.createElement("input");
    level.type="number"; level.min=1; level.max=20; level.value=Number(b.level||b.size)||1; level.title="Building level"; level.setAttribute("aria-label","Building level");
    level.className="w-14 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-center text-sky-400";
    level.addEventListener("change",e=>{startingBuildings[idx].size=Math.max(1,Number(e.target.value)||1);startingBuildings[idx].level=startingBuildings[idx].size;updateBuildingSlotPreview();});
    const qty=document.createElement("input");
    qty.type="number"; qty.min=1; qty.max=100; qty.value=Math.max(1,Number(b.count)||1); qty.title="Quantity"; qty.setAttribute("aria-label","Building quantity");
    qty.className="w-12 bg-slate-950 border border-slate-700 rounded-lg px-1 py-1 text-xs font-mono text-center text-emerald-300";
    qty.addEventListener("change",e=>{startingBuildings[idx].count=Math.max(1,Number(e.target.value)||1);updateBuildingSlotPreview();});
    const del=document.createElement("button"); del.textContent="×"; del.title="Remove building"; del.className="text-rose-400 hover:text-rose-300 font-bold px-1.5 cursor-pointer";
    del.addEventListener("click",()=>{startingBuildings.splice(idx,1);renderStartingBuildings();});
    row.append(select,level,qty,del); container.appendChild(row);
  });
  updateBuildingSlotPreview();
}

function updateBuildingSlotPreview() {
  const used=startingBuildings.reduce((sum,b)=>sum+Math.max(1,Number(b.size||b.level)||1)*Math.max(1,Number(b.count)||1),0);
  const max=Math.max(1,Number(document.getElementById("maxSlotsInput")?.value)||1);
  const el=document.getElementById("buildingSlotSummary");
  if(el){el.textContent="Building slots used: "+used+" / "+max+" · Available: "+Math.max(0,max-used)+" · Each level consumes one slot.";el.className="mini-note "+(used>max?"text-rose-300":"text-emerald-300");}
}

function formatDuration(hours) {
  const totalMins = Math.round(hours * 60);
  return `${Math.floor(totalMins / 60)}h ${(totalMins % 60).toString().padStart(2, "0")}m`;
}

function formatMoney(num) {
  return "$" + Math.round(num).toLocaleString("en-US");
}

function readBoostPercentages() {
  const raw = (document.getElementById("archiveBoostsInput")?.value || "") + "\n" + (document.getElementById("archiveModifiersInput")?.value || "");
  const production = raw.match(/(?:production|prod(?:uction)?\s*speed)[^\n]*?(\d+(?:\.\d+)?)\s*%/i);
  const building = raw.match(/(?:construction|building|build)[^\n]*?(\d+(?:\.\d+)?)\s*%/i);
  return {
    productionBoostPct: production ? Number(production[1]) : 0,
    buildingSpeedBoostPct: building ? Number(building[1]) : 0
  };
}

function runOptimization(warehouse = importedWarehouse) {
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
    warehouse: warehouse || importedWarehouse || {},
    ...readBoostPercentages()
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
  if (!document.getElementById("startingCashInput").value.trim()) {
    cashStatusEl.textContent = "Cash not imported — estimate assumes zero available cash";
    cashStatusEl.className = "mt-1 text-xs text-amber-400 font-semibold";
  } else if (res.cashDeficit > 0) {
    cashStatusEl.textContent = `Funding gap: ${formatMoney(res.cashDeficit)} (not included in production time)`;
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
    document.getElementById("kpiSlotsUsed").textContent = `Map Slots Used: ${res.slotsAfterPlan ?? res.occupiedSlots ?? 0} / ${res.maxSlots} (levels count as slots)`;
  } else {
    document.getElementById("kpiBottleneck").textContent = `${res.affordableStores}x ${res.topRetail.storeName}`;
    document.getElementById("kpiSlotsUsed").textContent = `Map Slots Used: ${res.affordableStores} / ${res.maxSlots}`;
  }
}

function renderTimelineTab(res) {
  const el = document.getElementById("tab-timeline");
  if (!res.executionPlan || !res.executionPlan.length) {
    el.innerHTML = '<p class="text-sm text-slate-400">No execution steps could be generated. Check the challenge inputs and encyclopedia data.</p>';
    return;
  }
  const warning = res.warning
    ? '<div class="p-4 mb-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-sm text-amber-200"><strong>Funding warning:</strong> ' + res.warning + ' Estimated funding gap: ' + formatMoney(res.cashDeficit || 0) + '. Funding time is not included in production completion time.</div>'
    : '';
  const cards = res.executionPlan.map((step, index) => {
    const colors = ["sky","purple","amber","cyan","indigo","emerald","teal"];
    const color = colors[index % colors.length];
    return '<div class="p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-2"><span class="inline-block text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-md bg-' + color + '-500/10 text-' + color + '-400 border border-' + color + '-500/30">STEP ' + (index + 1) + ' · ' + step.phase + '</span><h3 class="text-base font-bold text-white">' + step.title + '</h3><p class="text-sm text-slate-300 leading-relaxed">' + step.description + '</p></div>';
  }).join("");
  const slotSummary = '<div class="p-3 mb-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-300">Starting occupancy: '+(res.occupiedSlots||0)+' / '+res.maxSlots+' slots · Demolition frees: '+(res.slotsFreed||0)+' · Planned final occupancy: '+(res.slotsAfterPlan||0)+' / '+res.maxSlots+'</div>';
  const timing = '<div class="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4"><div class="p-3 rounded-xl bg-slate-900 border border-slate-800"><div class="text-xs text-slate-400">Construction</div><div class="text-lg font-bold text-white">' + formatDuration(res.buildHours || 0) + '</div></div><div class="p-3 rounded-xl bg-slate-900 border border-slate-800"><div class="text-xs text-slate-400">Final production</div><div class="text-lg font-bold text-white">' + formatDuration(res.productionHours || 0) + '</div></div><div class="p-3 rounded-xl bg-slate-900 border border-slate-800"><div class="text-xs text-slate-400">Intermediate production</div><div class="text-lg font-bold text-white">' + formatDuration(res.materialProductionHours || 0) + '</div></div></div>';
  el.innerHTML = warning + slotSummary + timing + cards;
}

function renderBomTab(res) {
  const el = document.getElementById("tab-bom");
  const direct = res.bomDecisions || [];
  const recursive = res.recursiveBom || [];
  if (!direct.length && !recursive.length) {
    el.innerHTML = '<p class="text-sm text-slate-400">No recipe inputs are required for this challenge type.</p>';
    return;
  }
  const directRows = direct.map(item => '<tr class="border-b border-slate-800/60"><td class="py-3 px-3 font-semibold text-white">' + item.name + '</td><td class="py-3 px-3 font-mono text-slate-300">' + item.totalRequired.toLocaleString() + '</td><td class="py-3 px-3 font-mono text-slate-300">' + item.inStock.toLocaleString() + '</td><td class="py-3 px-3 font-mono text-sky-400">' + formatMoney(item.npcUnitPrice) + '</td><td class="py-3 px-3 font-mono text-emerald-400">' + formatMoney(item.buyTotalCost) + '</td><td class="py-3 px-3 text-xs font-bold text-emerald-300">' + item.decision + '</td></tr>').join("");
  const treeRows = recursive.map(item => '<tr class="border-b border-slate-800/40"><td class="py-2 px-3 text-slate-300">' + '— '.repeat(Math.max(0,item.depth-1)) + item.name + '</td><td class="py-2 px-3 font-mono text-slate-300">' + item.required.toLocaleString() + '</td><td class="py-2 px-3 font-mono text-slate-300">' + item.stockUsed.toLocaleString() + '</td><td class="py-2 px-3 font-mono text-slate-300">' + item.shortfall.toLocaleString() + '</td><td class="py-2 px-3 text-xs font-bold ' + (item.action==="BUY"?"text-emerald-300":item.action==="PRODUCE"?"text-amber-300":"text-sky-300") + '">' + item.action + '</td></tr>').join("");
  el.innerHTML = '<div class="mb-5"><h3 class="text-sm font-bold text-white mb-2">Immediate inputs for target product</h3><div class="overflow-x-auto"><table class="w-full text-left text-sm"><thead class="text-[11px] uppercase text-slate-400"><tr><th class="py-2 px-3">Ingredient</th><th class="py-2 px-3">Required</th><th class="py-2 px-3">In stock</th><th class="py-2 px-3">NPC unit price</th><th class="py-2 px-3">Purchase total</th><th class="py-2 px-3">Action</th></tr></thead><tbody>' + directRows + '</tbody></table></div></div><div><h3 class="text-sm font-bold text-white mb-2">Recursive production requirements</h3><p class="text-xs text-slate-400 mb-2">Every upstream recipe dependency is expanded. Stock is applied to each required product before the remaining quantity is assigned an action.</p><div class="overflow-x-auto"><table class="w-full text-left text-sm"><thead class="text-[11px] uppercase text-slate-400"><tr><th class="py-2 px-3">Product</th><th class="py-2 px-3">Required</th><th class="py-2 px-3">Stock used</th><th class="py-2 px-3">Remaining</th><th class="py-2 px-3">Action</th></tr></thead><tbody>' + treeRows + '</tbody></table></div></div>';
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

const CHALLENGE_ARCHIVE_KEY = "simcoChallengeLab.challengeArchive.v1";
function readChallengeArchive(){try{const v=JSON.parse(localStorage.getItem(CHALLENGE_ARCHIVE_KEY)||"[]");return Array.isArray(v)?v:[];}catch(_){return[];}}
function writeChallengeArchive(v){localStorage.setItem(CHALLENGE_ARCHIVE_KEY,JSON.stringify(v));}
function saveChallengeRecord(){
 const name=document.getElementById("archiveNameInput").value.trim();
 if(!name){document.getElementById("archiveStatus").textContent="Enter a name before saving.";document.getElementById("archiveNameInput").focus();return;}
 const snap=importedSnapshot&&typeof importedSnapshot==="object"?JSON.parse(JSON.stringify(importedSnapshot)):{};
 const record={id:(crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random()),name,capturedAt:new Date().toISOString(),source:importedSnapshot?"current imported game snapshot":"manual entry",realm:snap.realm||null,challenge:snap.challenge||null,
 objective:{type:document.getElementById("goalTypeSelect").value,productId:document.getElementById("targetProductSelect").value,quantity:document.getElementById("targetQtyInput").value,cashTarget:document.getElementById("targetCashInput").value},
 company:{cash:document.getElementById("startingCashInput").value,adminOverhead:document.getElementById("adminOverheadInput").value,realmSpeed:document.getElementById("realmSpeedSelect").value,maxSlots:document.getElementById("maxSlotsInput").value},
 buildings:startingBuildings.map(b=>({kind:String(b.kind),level:Number(b.size)||1})),warehouse:JSON.parse(JSON.stringify(importedWarehouse||{})),marketPrices:snap.marketPrices||(solver?{...solver.marketPrices}:{}),retailInfo:snap.retailInfo||[],temporals:snap.temporals||importedTemporals||[],
 boosts:document.getElementById("archiveBoostsInput").value.trim(),modifiers:document.getElementById("archiveModifiersInput").value.trim(),notes:document.getElementById("archiveNotesInput").value.trim()};
 const all=readChallengeArchive();all.unshift(record);writeChallengeArchive(all);renderChallengeArchive();document.getElementById("archiveStatus").textContent='Saved "'+name+'" as a separate challenge record.';
}
function renderChallengeArchive(){
 const list=document.getElementById("challengeArchiveList");if(!list)return;const records=readChallengeArchive();document.getElementById("archiveCount").textContent=records.length+" record"+(records.length===1?"":"s");list.innerHTML="";
 if(!records.length){list.innerHTML='<p class="mini-note">No saved challenges yet. Capture your first challenge above.</p>';return;}
 records.forEach(r=>{const card=document.createElement("div");card.className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-700/70 bg-slate-950/50 p-3";const info=document.createElement("div");info.className="min-w-0 flex-1";const title=document.createElement("div");title.className="text-xs font-bold text-slate-100";title.textContent=r.name||"Unnamed challenge";const meta=document.createElement("div");meta.className="mini-note mt-1";meta.textContent=(r.capturedAt?new Date(r.capturedAt).toLocaleString():"Date unavailable")+" · "+(r.buildings||[]).length+" building entries"+(r.realm?" · Realm "+r.realm:"");info.append(title,meta);const actions=document.createElement("div");actions.className="flex flex-wrap gap-2";
 const mk=(label,fn)=>{const b=document.createElement("button");b.className="soft-btn";b.textContent=label;b.addEventListener("click",fn);return b;};
 actions.append(mk("Load record",()=>loadChallengeRecord(r.id)),mk("Export",()=>downloadArchiveJson(r,(r.name||"challenge")+".json")),mk("Delete",()=>{if(!confirm("Delete this saved challenge record?"))return;writeChallengeArchive(readChallengeArchive().filter(x=>x.id!==r.id));renderChallengeArchive();document.getElementById("archiveStatus").textContent="Record deleted.";}));card.append(info,actions);list.append(card);});
}
function loadChallengeRecord(id){
 const r=readChallengeArchive().find(x=>x.id===id);if(!r)return;const o=r.objective||{},c=r.company||{};
 document.getElementById("goalTypeSelect").value=o.type||"produce";document.getElementById("goalTypeSelect").dispatchEvent(new Event("change"));
 if(o.productId)document.getElementById("targetProductSelect").value=o.productId;if(o.quantity!==undefined)document.getElementById("targetQtyInput").value=o.quantity;if(o.cashTarget!==undefined)document.getElementById("targetCashInput").value=o.cashTarget;
 if(c.cash!==undefined)document.getElementById("startingCashInput").value=c.cash;if(c.adminOverhead!==undefined)document.getElementById("adminOverheadInput").value=c.adminOverhead;if(c.realmSpeed)document.getElementById("realmSpeedSelect").value=c.realmSpeed;if(c.maxSlots)document.getElementById("maxSlotsInput").value=c.maxSlots;
 startingBuildings=(r.buildings||[]).map(b=>({kind:String(b.kind),size:Number(b.level)||1}));importedWarehouse=r.warehouse||{};importedTemporals=r.temporals||[];
 importedSnapshot={source:"archive",realm:r.realm||"saved-record",syncedAt:r.capturedAt,cash:c.cash,adminOverhead:Number(c.adminOverhead||0)/100,buildings:startingBuildings.map(b=>({kind:b.kind,level:b.size})),warehouse:importedWarehouse,marketPrices:r.marketPrices||{},retailInfo:r.retailInfo||[],temporals:importedTemporals,challenge:r.challenge||{name:r.name}};
 if(solver&&r.marketPrices){Object.entries(r.marketPrices).forEach(([k,v])=>{if(Number.isFinite(Number(v)))solver.marketPrices[k]=Number(v);});renderMarketEditor();}
 renderStartingBuildings();if(solver)runOptimization(importedWarehouse);
 document.getElementById("archiveNameInput").value=r.name||"";document.getElementById("archiveBoostsInput").value=r.boosts||"";document.getElementById("archiveModifiersInput").value=r.modifiers||"";document.getElementById("archiveNotesInput").value=r.notes||"";
 document.getElementById("archiveStatus").textContent='Loaded "'+r.name+'". Changes here do not overwrite the saved record.';window.scrollTo({top:0,behavior:"smooth"});
}
function downloadArchiveJson(data,filename){const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=filename.replace(/[^a-z0-9._-]+/gi,"-");document.body.append(a);a.click();a.remove();URL.revokeObjectURL(url);}
function exportChallengeArchive(){const records=readChallengeArchive();if(!records.length){document.getElementById("archiveStatus").textContent="No records to export yet.";return;}downloadArchiveJson({format:"SIMCO_CHALLENGE_ARCHIVE",version:1,exportedAt:new Date().toISOString(),records},"simco-challenge-archive.json");document.getElementById("archiveStatus").textContent="Archive backup exported.";}
function importChallengeArchive(e){const f=e.target.files&&e.target.files[0];if(!f)return;const reader=new FileReader();reader.onload=()=>{try{const p=JSON.parse(reader.result),incoming=Array.isArray(p)?p:p.records;if(!Array.isArray(incoming))throw new Error("Invalid archive file.");const old=readChallengeArchive(),ids=new Set(old.map(x=>x.id)),added=incoming.filter(x=>x&&x.id&&!ids.has(x.id));writeChallengeArchive([...old,...added]);renderChallengeArchive();document.getElementById("archiveStatus").textContent="Imported "+added.length+" new record(s).";}catch(err){document.getElementById("archiveStatus").textContent="Import failed: "+err.message;}e.target.value="";};reader.readAsText(f);}
