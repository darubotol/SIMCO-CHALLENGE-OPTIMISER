class SimCoSpeedrunSolver {
  constructor(encyclopedia) {
    this.productsById = {};
    this.buildingsByLetter = {};

    (encyclopedia.products || new Array()).forEach((p) => {
      this.productsById[p.dbLetter] = p;
    });

    (encyclopedia.buildings || new Array()).forEach((b) => {
      this.buildingsByLetter[b.dbLetter] = b;
    });

    this.marketPrices = {
      1: 0.25, 2: 0.34, 6: 0.65, 10: 31.0, 12: 43.0, 13: 0.38, 14: 11.5, 15: 9.8,
      16: 6.2, 17: 15.0, 18: 19.5, 19: 12.0, 20: 112.0, 21: 36.0, 22: 52.0, 23: 56.0,
      40: 2.3, 41: 4.5, 42: 4.8, 43: 11.8, 44: 0.85, 45: 13.5, 46: 18.0, 47: 380.0,
      48: 145.0, 49: 460.0, 50: 215.0, 51: 790.0, 52: 495.0, 66: 0.26, 101: 185.0,
      102: 2.4, 103: 6.8, 104: 0.85, 105: 1.4, 106: 5.5, 107: 14.5, 108: 8.2,
      109: 52.0, 110: 68.0, 111: 2450.0, 112: 1950.0
    };

    this.retailInfo = {
      3: { avgPrice: 3.10, saturation: 0.35 }, 4: { avgPrice: 3.30, saturation: 0.35 },
      7: { avgPrice: 22.0, saturation: 0.30 }, 8: { avgPrice: 9.20, saturation: 0.32 },
      9: { avgPrice: 3.60, saturation: 0.30 }, 11: { avgPrice: 46.5, saturation: 0.25 },
      12: { avgPrice: 45.8, saturation: 0.25 }, 24: { avgPrice: 640.0, saturation: 0.28 },
      25: { avgPrice: 710.0, saturation: 0.28 }, 26: { avgPrice: 1180.0, saturation: 0.25 },
      53: { avgPrice: 3850.0, saturation: 0.25 }, 55: { avgPrice: 3250.0, saturation: 0.22 },
      57: { avgPrice: 5850.0, saturation: 0.20 }, 60: { avgPrice: 12.5, saturation: 0.30 },
      62: { avgPrice: 38.0, saturation: 0.28 }, 65: { avgPrice: 28.5, saturation: 0.30 },
      102: { avgPrice: 3.20, saturation: 0.35 }, 108: { avgPrice: 11.2, saturation: 0.32 }
    };
  }

  getNpcPrice(productId) {
    if (this.marketPrices[productId] !== undefined) return this.marketPrices[productId];
    const p = this.productsById[productId];
    if (!p) return 10;
    let est = 2.5;
    if (p.producedFrom) {
      est = Object.entries(p.producedFrom).reduce((sum, entry) => {
        return sum + this.getNpcPrice(Number(entry[0])) * entry[1];
      }, 0) * 1.18;
    }
    return Math.round(est * 100) / 100;
  }

  evaluateRetailCashGenerators(realmSpeed = 2, adminOverheadPct = 0) {
    const cuPrice = this.getNpcPrice(111);
    const results = new Array();

    Object.entries(this.retailInfo).forEach((entry) => {
      const id = Number(entry.at(0));
      const info = entry.at(1);
      const prod = this.productsById[id];
      if (!prod) return;

      const storeLetter = this.findRetailBuildingForProduct(id);
      const store = this.buildingsByLetter[storeLetter];
      if (!store) return;

      const buyCost = this.getNpcPrice(id);
      const baseWagesPerHr = 345 * store.salaryModifier * (1 + adminOverheadPct / 100);
      const buildHours = (store.buildDuration / 3600) / realmSpeed;
      const storeBuildCost = store.costUnits * cuPrice;

      const strategies = new Array(
        { label: "Average Price (100%)", mult: 1.0, demandBoost: 1.0 },
        { label: "5% Below Avg (Fast)", mult: 0.95, demandBoost: 1.32 },
        { label: "10% Below Avg (Speedrun)", mult: 0.90, demandBoost: 1.72 },
        { label: "15% Below Avg (Max Volume)", mult: 0.85, demandBoost: 2.18 }
      );

      let bestStrategy = null;

      strategies.forEach((st) => {
        const sellPrice = info.avgPrice * st.mult;
        const satFactor = Math.max(0.25, 1.35 - info.saturation);
        const unitsPerHr = (prod.unitsSoldAnHour || 10) * satFactor * st.demandBoost * realmSpeed;
        const grossMarginPerUnit = sellPrice - buyCost;
        const netProfitPerHr = (unitsPerHr * grossMarginPerUnit) - baseWagesPerHr;

        if (!bestStrategy || netProfitPerHr > bestStrategy.netProfitPerHr) {
          bestStrategy = {
            strategyLabel: st.label,
            sellPrice,
            unitsPerHr,
            netProfitPerHr,
            marginPerUnit: grossMarginPerUnit
          };
        }
      });

      if (bestStrategy && bestStrategy.netProfitPerHr > 0) {
        results.push({
          productId: id,
          productName: prod.name,
          productImage: prod.fullImageNewUrl || prod.fullImageUrl,
          storeLetter,
          storeName: store.name,
          buyCost,
          buildHours,
          storeBuildCost,
          ...bestStrategy
        });
      }
    });

    return results.sort((a, b) => b.netProfitPerHr - a.netProfitPerHr);
  }

  findRetailBuildingForProduct(productId) {
    const map = {
      2: new Array(53, 54, 55, 56, 57),
      G: new Array(3, 4, 5, 7, 8, 9, 119, 123, 124, 125, 126, 122, 127, 140, 152),
      A: new Array(11, 12),
      C: new Array(24, 25, 26, 27, 28, 98),
      H: new Array(60, 61, 62, 63, 64, 65, 70, 71),
      B: new Array(91, 94, 95, 96, 97, 99),
      d: new Array(102, 103, 108, 109, 110)
    };
    for (const entry of Object.entries(map)) {
      const letter = entry.at(0);
      const list = entry.at(1);
      if (list.includes(productId)) return letter;
    }
    return "G";
  }

  countExistingBuildings(existingBuildings = []) {
    return (existingBuildings || []).reduce((n, b) => n + Math.max(1, Number(b.count) || 1), 0);
  }

  existingSlotUsage(existingBuildings = []) {
    // A building occupies one map slot regardless of level. Level affects capacity.
    return this.countExistingBuildings(existingBuildings);
  }

  existingCapacityByType(existingBuildings = []) {
    const capacity = {};
    const count = {};
    (existingBuildings || []).forEach((b) => {
      const key = String(b.kind), qty = Math.max(1, Number(b.count) || 1), level = Math.max(1, Number(b.level || b.size) || 1);
      capacity[key] = (capacity[key] || 0) + qty * level;
      count[key] = (count[key] || 0) + qty;
    });
    return { capacity, count };
  }

  expandRequirements(productId, quantity, warehouse = {}) {
    const demand = new Map();
    const expanded = new Map();
    const queue = [];
    const root = this.productsById[productId];
    if (!root || quantity <= 0) return [];
    Object.entries(root.producedFrom || {}).forEach(([id, perUnit]) => queue.push({id:Number(id),qty:Math.ceil(quantity*Number(perUnit||0)),path:new Set([String(productId)])}));
    let guard = 0;
    while (queue.length && guard++ < 5000) {
      const item = queue.shift();
      if (!item.qty || item.path.has(String(item.id))) continue;
      demand.set(item.id,(demand.get(item.id)||0)+item.qty);
      const product = this.productsById[item.id];
      if (!product || product.isExchangeTradable) continue;
      const stock = Math.max(0,Number(warehouse[item.id])||0);
      const totalShortfall = Math.max(0,(demand.get(item.id)||0)-stock);
      const alreadyExpanded = expanded.get(item.id)||0;
      const delta = Math.max(0,totalShortfall-alreadyExpanded);
      if (!delta) continue;
      expanded.set(item.id,totalShortfall);
      const path = new Set(item.path); path.add(String(item.id));
      Object.entries(product.producedFrom||{}).forEach(([childId,perUnit])=>queue.push({id:Number(childId),qty:Math.ceil(delta*Number(perUnit||0)),path}));
    }
    return Array.from(demand.entries()).map(([id,required])=>{
      const product=this.productsById[id],stock=Math.max(0,Number(warehouse[id])||0);
      const stockUsed=Math.min(stock,required),shortfall=Math.max(0,required-stockUsed);
      const tradable=!!(product&&product.isExchangeTradable);
      const unitPrice=this.getNpcPrice(id);
      return {productId:id,name:product?product.name:"Unknown product "+id,depth:1,required,stockUsed,shortfall,unitPrice,buyCost:tradable?shortfall*unitPrice:0,action:shortfall===0?"USE STOCK":tradable?"BUY":"PRODUCE",producer:product?product.producedAt:null};
    }).sort((x,y)=>x.productId-y.productId);
  }

  solve(config) {
    const {
      goalType, targetProductId, targetQty, targetCash, startingCash,
      realmSpeed, maxSlots, adminOverheadPct, existingBuildings, warehouse
    } = config;

    const speed = Math.max(0.01, Number(realmSpeed) || 1);
    const slots = Math.max(1, Number(maxSlots) || 1);
    const cash = Math.max(0, Number(startingCash) || 0);
    const inventory = warehouse && typeof warehouse === "object" ? warehouse : {};
    const buildings = Array.isArray(existingBuildings) ? existingBuildings : [];
    const cuPrice = this.getNpcPrice(111);
    const transportPrice = this.getNpcPrice(13);
    if (goalType === "cash" || goalType === "cv") return this.solveCashChallenge({...config, startingCash:cash, realmSpeed:speed, maxSlots:slots}, cuPrice);

    const rootProduct = this.productsById[targetProductId];
    if (!rootProduct) throw new Error("Target product is missing from the encyclopedia.");
    const rootBuilding = this.buildingsByLetter[rootProduct.producedAt];
    if (!rootBuilding) throw new Error("No production building is mapped for " + rootProduct.name + ".");

    const stockTarget = Math.max(0, Number(inventory[targetProductId]) || 0);
    const netTargetQty = Math.max(0, Number(targetQty) - stockTarget);
    const {capacity: existingCapacity, count: existingCount} = this.existingCapacityByType(buildings);
    const productionBoost = Math.max(0, Number(config.productionBoostPct) || 0);
    const buildingBoost = Math.max(0, Number(config.buildingSpeedBoostPct) || 0);
    const productionSpeed = speed * (1 + productionBoost / 100);
    const constructionSpeed = speed * (1 + buildingBoost / 100);
    const currentRootLevels = existingCapacity[String(rootProduct.producedAt)] || 0;
    const currentRootBuildings = existingCount[String(rootProduct.producedAt)] || 0;
    const occupiedBuildings = this.countExistingBuildings(buildings);
    const occupiedSlots = this.existingSlotUsage(buildings);
    const freeSlots = Math.max(0, slots - occupiedSlots);
    const baseRate = Math.max(0.0001, Number(rootProduct.producedPerHourRaw) || 0) * productionSpeed;
    const protectedBuildingKinds = new Set([String(rootProduct.producedAt)]);
    const dependencyQueue = Object.keys(rootProduct.producedFrom || {}).map(Number);
    const visitedDependencies = new Set();
    while (dependencyQueue.length) {
      const dependencyId = dependencyQueue.shift();
      if (visitedDependencies.has(dependencyId)) continue;
      visitedDependencies.add(dependencyId);
      const dependency = this.productsById[dependencyId];
      if (!dependency || dependency.isExchangeTradable) continue;
      if (dependency.producedAt) protectedBuildingKinds.add(String(dependency.producedAt));
      Object.keys(dependency.producedFrom || {}).forEach((id) => dependencyQueue.push(Number(id)));
    }
    const demolitionCandidates = buildings.map((b) => {
      const qty = Math.max(1, Number(b.count) || 1), level = Math.max(1, Number(b.level || b.size) || 1);
      const meta = this.buildingsByLetter[b.kind];
      return {kind:String(b.kind),buildingName:meta?meta.name:"Building "+b.kind,level,quantity:qty,slotsFreed:qty,refundCu:0};
    }).filter((b) => !protectedBuildingKinds.has(b.kind));
    const subsets = [[]];
    if (demolitionCandidates.length <= 10) {
      for (let mask=1; mask<(1<<demolitionCandidates.length); mask++) {
        const selected=[];
        for(let i=0;i<demolitionCandidates.length;i++) if(mask&(1<<i)) selected.push(demolitionCandidates[i]);
        subsets.push(selected);
      }
    } else subsets.push(demolitionCandidates);
    let bestLayout=null;
    for(const demolitions of subsets) {
      const slotsFreed=demolitions.reduce((n,b)=>n+b.quantity,0);
      const refundCu=demolitions.reduce((n,b)=>n+b.refundCu,0);
      const availableSlots=Math.max(0,slots-occupiedBuildings+demolitions.reduce((n,b)=>n+b.quantity,0));
      const removedBuildings=demolitions.reduce((n,b)=>n+b.quantity,0);
      for(const newLevel of [1,2,3,4,5,6]) {
        const maxNewBuildings=availableSlots;
        for(let addCount=0;addCount<=maxNewBuildings;addCount++) {
          if(addCount===0&&currentRootLevels===0) continue;
          const addedLevels=addCount*newLevel,totalLevels=currentRootLevels+addedLevels;
          if(!totalLevels) continue;
          const buildMult=newLevel<=2?1:newLevel-1;
          const buildHours=addCount?(Number(rootBuilding.buildDuration||0)/3600)*buildMult/constructionSpeed:0;
          const prodHours=netTargetQty/(baseRate*totalLevels);
          const upgradeCu=addedLevels*Number(rootBuilding.costUnits||0);
          const wagesCost=prodHours*totalLevels*(345*(Number(rootBuilding.salaryModifier)||0)*(1+(Number(adminOverheadPct)||0)/100));
          const candidate={numBuildings:currentRootBuildings+addCount,addedBuildings:addCount,targetLevel:newLevel,totalLevels,buildHours,prodHours,totalHours:buildHours+prodHours,cuNeeded:upgradeCu,wagesCost,totalBuildingCapex:upgradeCu*cuPrice+wagesCost,demolishBuildings:demolitions,slotsFreed,demolitionRefundCu:refundCu,occupiedAfterPlan:Math.max(0,occupiedBuildings-removedBuildings)+addCount,slotsAfterPlan:occupiedBuildings-demolitions.reduce((n,b)=>n+b.quantity,0)+addCount};
          if(!bestLayout||candidate.totalHours<bestLayout.totalHours||(candidate.totalHours===bestLayout.totalHours&&candidate.demolishBuildings.length<bestLayout.demolishBuildings.length)) bestLayout=candidate;
        }
      }
    }
    if(!bestLayout) bestLayout={numBuildings:currentRootBuildings,addedBuildings:0,targetLevel:1,totalLevels:currentRootLevels,buildHours:0,prodHours:Infinity,totalHours:Infinity,cuNeeded:0,wagesCost:0,totalBuildingCapex:0,demolishBuildings:[],slotsFreed:0,demolitionRefundCu:0,occupiedAfterPlan:occupiedBuildings,slotsAfterPlan:occupiedSlots};

    const bomDecisions = [];
    const requirements = this.expandRequirements(Number(targetProductId), netTargetQty, inventory, bomDecisions);
    const directInputs = Object.entries(rootProduct.producedFrom || {}).map(([id, perUnit]) => {
      const productId = Number(id), p = this.productsById[productId];
      const required = Math.ceil(netTargetQty * Number(perUnit || 0));
      const stock = Math.max(0, Number(inventory[productId]) || 0);
      const shortfall = Math.max(0, required - stock);
      const tradable = !!(p && p.isExchangeTradable);
      const price = this.getNpcPrice(productId);
      return {productId,name:p?p.name:"Unknown product "+productId,image:p&&(p.fullImageNewUrl||p.fullImageUrl),qtyPerUnit:Number(perUnit),totalRequired:required,inStock:stock,npcUnitPrice:price,buyTotalCost:tradable?shortfall*price:0,craftTotalCost:0,craftTotalHours:0,producerBuilding:p&&this.buildingsByLetter[p.producedAt]?this.buildingsByLetter[p.producedAt].name:"",decision:shortfall===0?"USE STOCK":tradable?"BUY":"PRODUCE"};
    });
    const totalMaterialsCost = directInputs.reduce((sum,x)=>sum+x.buyTotalCost,0);
    const nonTradable = requirements.filter(x=>x.action==="PRODUCE");
    const materialProductionHours = nonTradable.reduce((max,x)=>{
      const p=this.productsById[x.productId], b=p&&this.buildingsByLetter[p.producedAt];
      return Math.max(max, b && p.producedPerHourRaw ? x.shortfall/(p.producedPerHourRaw*productionSpeed*Math.max(1,existingCapacity[String(p.producedAt)]||1)) : 0);
    },0);

    const demolishList = bestLayout.demolishBuildings || [];
    const availableCuRefund = bestLayout.demolitionRefundCu || 0;
    const netCuToBuy=Math.max(0,bestLayout.cuNeeded-availableCuRefund);
    const wagesCost=bestLayout.wagesCost;
    const netCapex=netCuToBuy*cuPrice+wagesCost+totalMaterialsCost;
    const cashDeficit=Math.max(0,netCapex-cash);
    const retailOptions=this.evaluateRetailCashGenerators(speed,Number(adminOverheadPct)||0);
    const topRetail=retailOptions[0]||null;
    const retailBridgeHours=cashDeficit>0&&topRetail&&topRetail.netProfitPerHr>0 ? cashDeficit/topRetail.netProfitPerHr : 0;
    const finalTotalHours=bestLayout.totalHours+materialProductionHours;

    const executionPlan=[];
    if(stockTarget>0) executionPlan.push({phase:"Inventory",title:"Use existing target inventory",description:"Count "+stockTarget.toLocaleString()+" "+rootProduct.name+" already in stock; produce only the remaining "+netTargetQty.toLocaleString()+"."});
    if(demolishList.length) executionPlan.push({phase:"Preparation",title:"Demolish selected buildings to free map slots",description:demolishList.map(b=>b.buildingName+" L"+b.level+" × "+b.quantity+" (free "+b.slotsFreed+" map slot(s))").join("; ")+". These were selected because their production lines are not required by the target recipe; confirm they are idle before scrapping."});
    if(bestLayout.addedBuildings>0) executionPlan.push({phase:"Construction",title:"Build "+bestLayout.addedBuildings+" additional "+rootBuilding.name+" building(s)",description:"Construct "+bestLayout.addedBuildings+" separate building(s), each at level "+bestLayout.targetLevel+". These use "+bestLayout.addedBuildings+" map slot(s) and provide "+(bestLayout.addedBuildings*bestLayout.targetLevel)+" effective production levels. Construction time assumes simultaneous construction: "+this.formatHours(bestLayout.buildHours)+". Construction-unit requirement: "+bestLayout.cuNeeded+". Planned final occupancy: "+bestLayout.slotsAfterPlan+"/"+slots+" slots."});
    if(directInputs.length) executionPlan.push({phase:"Procurement",title:"Procure all target recipe inputs",description:directInputs.map(x=>x.name+": need "+x.totalRequired.toLocaleString()+", use "+Math.min(x.totalRequired,x.inStock).toLocaleString()+" from inventory, buy "+Math.max(0,x.totalRequired-x.inStock).toLocaleString()+"; estimated cost "+this.formatMoney(x.buyTotalCost)+".").join(" ")+ " Buy tradable inputs before queuing production; inventory and market prices are treated separately."});
    if(nonTradable.length) executionPlan.push({phase:"Intermediate production",title:"Produce non-tradable intermediate materials",description:nonTradable.map(x=>x.name+": "+x.shortfall.toLocaleString()).join("; ")+". Their full upstream requirements are listed in the recursive bill of materials."});
    executionPlan.push({phase:"Final production",title:"Queue "+netTargetQty.toLocaleString()+" "+rootProduct.name,description:"Production building: "+rootBuilding.name+". Use "+bestLayout.numBuildings+" total building(s), with "+bestLayout.totalLevels+" effective production levels ("+bestLayout.addedBuildings+" newly constructed). Queue the full "+netTargetQty.toLocaleString()+" units; estimated run time after construction: "+this.formatHours(bestLayout.prodHours)+". Production speed boost applied: "+productionBoost+"%."});
    executionPlan.push({phase:"Completion",title:"Verify challenge progress",description:"Wait for the final production batches to complete, confirm the challenge counter updates, and claim the challenge reward if required."});

    return {goalType,rootProduct,rootBuilding,targetQty:Number(targetQty)||0,netTargetQty,realmSpeed:speed,productionBoostPct:productionBoost,buildingSpeedBoostPct:buildingBoost,startingCash:cash,cuPrice,transportPrice,bestLayout,bomDecisions:directInputs,recursiveBom:requirements,executionPlan,demolishList,availableCuRefund,netCuToBuy,totalMaterialsCost,netCapex,cashDeficit,retailOptions,topRetail,retailBridgeHours,finalTotalHours,maxSlots:slots,occupiedSlots,occupiedBuildings,freeSlots,slotsFreed:bestLayout.slotsFreed,slotsAfterPlan:bestLayout.slotsAfterPlan,materialProductionHours,productionHours:bestLayout.prodHours,buildHours:bestLayout.buildHours,warning:cashDeficit>0?"Funding shortfall is shown separately; it is not added to production completion time.":""};
  }

  formatMoney(amount) { return "$" + Math.round(Number(amount)||0).toLocaleString("en-US"); }

  formatHours(hours) {
    if (!Number.isFinite(hours)) return "Unavailable";
    const mins=Math.round(hours*60);
    return Math.floor(mins/60)+"h "+String(mins%60).padStart(2,"0")+"m";
  }

  solveCashChallenge(config, cuPrice) {
    const {targetCash, startingCash, realmSpeed, maxSlots, adminOverheadPct} = config;
    const retailOptions=this.evaluateRetailCashGenerators(realmSpeed,adminOverheadPct);
    const topRetail=retailOptions[0]||null;
    const cashNeeded=Math.max(0,(Number(targetCash)||0)-(Number(startingCash)||0));
    if(!topRetail) return {goalType:"cash",targetCash,startingCash,realmSpeed,cuPrice,retailOptions,topRetail:null,affordableStores:0,totalHourlyProfit:0,retailBridgeHours:Infinity,finalTotalHours:Infinity,netCapex:0,cashDeficit:0,bestLayout:{numBuildings:0,targetLevel:1,totalHours:Infinity},bomDecisions:[],demolishList:[],executionPlan:[]};
    const store=this.buildingsByLetter[topRetail.storeLetter];
    const costPerL2Store=(store?store.costUnits:0)*2*cuPrice;
    const stockFloatPerStore=topRetail.buyCost*topRetail.unitsPerHr*4;
    const affordableStores=Math.max(1,Math.min(maxSlots,Math.floor(startingCash/Math.max(1,costPerL2Store+stockFloatPerStore))));
    const totalHourlyProfit=topRetail.netProfitPerHr*affordableStores;
    const retailBridgeHours=totalHourlyProfit>0?topRetail.buildHours+(cashNeeded/totalHourlyProfit):Infinity;
    return {goalType:"cash",targetCash,startingCash,realmSpeed,cuPrice,retailOptions,topRetail,affordableStores,totalHourlyProfit,retailBridgeHours,finalTotalHours:retailBridgeHours,netCapex:affordableStores*costPerL2Store,cashDeficit:0,bestLayout:{numBuildings:affordableStores,targetLevel:2,totalHours:retailBridgeHours},bomDecisions:[],demolishList:[],executionPlan:[{phase:"Retail",title:"Build and operate retail stores",description:"Build "+affordableStores+" store(s), stock "+topRetail.productName+", and maintain the recommended price to generate estimated net cash per hour."}]};
  }
}
