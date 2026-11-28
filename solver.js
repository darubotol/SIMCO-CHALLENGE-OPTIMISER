/**
 * Sim Companies Challenge Realm Speedrun Solver Engine
 * Evaluates recursive BOM trees, Make-vs-Buy critical paths, building construction
 * queues, demolition refunds, and retail cash-flow generation.
 */

class SimCoSpeedrunSolver {
  constructor(encyclopedia) {
    this.productsById = {};
    this.buildingsByLetter = {};

    (encyclopedia.products || []).forEach((p) => {
      this.productsById[p.dbLetter] = p;
    });

    (encyclopedia.buildings || []).forEach((b) => {
      this.buildingsByLetter[b.dbLetter] = b;
    });

    // Default realistic Challenge Realm (Realm 2) NPC Market & Retail baseline prices
    this.marketPrices = {
      1: 0.25,    // Power
      2: 0.34,    // Water
      6: 0.65,    // Grain
      10: 31.0,   // Crude oil
      12: 43.0,   // Diesel
      13: 0.38,   // Transport
      14: 11.5,   // Minerals
      15: 9.8,    // Bauxite
      16: 6.2,    // Silicon
      17: 15.0,   // Chemicals
      18: 19.5,   // Aluminium
      19: 12.0,   // Plastic
      20: 112.0,  // Processors
      21: 36.0,   // Electronic components
      22: 52.0,   // Batteries
      23: 56.0,   // Displays
      40: 2.3,    // Cotton
      41: 4.5,    // Fabric
      42: 4.8,    // Iron ore
      43: 11.8,   // Steel
      44: 0.85,   // Sand
      45: 13.5,   // Glass
      46: 18.0,   // Leather
      47: 380.0,  // On-board computer
      48: 145.0,  // Electric motor
      49: 460.0,  // Luxury car interior
      50: 215.0,  // Basic interior
      51: 790.0,  // Car body
      52: 495.0,  // Combustion engine
      66: 0.26,   // Seeds
      101: 185.0, // Reinforced concrete
      102: 2.4,   // Bricks
      103: 6.8,   // Cement
      104: 0.85,  // Clay
      105: 1.4,   // Limestone
      106: 5.5,   // Wood
      107: 14.5,  // Steel beams
      108: 8.2,   // Planks
      109: 52.0,  // Windows
      110: 68.0,  // Tools
      111: 2450.0,// Construction units
      112: 1950.0 // Bulldozer
    };

    // Default Retail Average Selling Prices & Saturation for Cash-Flow Simulation
    this.retailInfo = {
      3: { avgPrice: 3.10, saturation: 0.35 },   // Apples
      4: { avgPrice: 3.30, saturation: 0.35 },   // Oranges
      7: { avgPrice: 22.0, saturation: 0.30 },   // Steak
      8: { avgPrice: 9.20, saturation: 0.32 },   // Sausages
      9: { avgPrice: 3.60, saturation: 0.30 },   // Eggs
      11: { avgPrice: 46.5, saturation: 0.25 },  // Petrol
      12: { avgPrice: 45.8, saturation: 0.25 },  // Diesel
      24: { avgPrice: 640.0, saturation: 0.28 }, // Smart phones
      25: { avgPrice: 710.0, saturation: 0.28 }, // Tablets
      26: { avgPrice: 1180.0, saturation: 0.25 },// Laptops
      53: { avgPrice: 3850.0, saturation: 0.25 },// Economy e-car
      55: { avgPrice: 3250.0, saturation: 0.22 },// Economy car
      57: { avgPrice: 5850.0, saturation: 0.20 },// Truck
      60: { avgPrice: 12.5, saturation: 0.30 },  // Underwear
      62: { avgPrice: 38.0, saturation: 0.28 },  // Dress
      65: { avgPrice: 28.5, saturation: 0.30 },  // Sneakers
      102: { avgPrice: 3.20, saturation: 0.35 }, // Bricks
      108: { avgPrice: 11.2, saturation: 0.32 }  // Planks
    };
  }

  getNpcPrice(productId) {
    if (this.marketPrices[productId] !== undefined) return this.marketPrices[productId];
    const p = this.productsById[productId];
    if (!p) return 10;
    let est = 2.5;
    if (p.producedFrom) {
      est = Object.entries(p.producedFrom).reduce((sum, [inId, qty]) => {
        return sum + this.getNpcPrice(Number(inId)) * qty;
      }, 0) * 1.18;
    }
    return Math.round(est * 100) / 100;
  }

  /**
   * Simulates Sim Companies Retail Velocity & Profit/Hr across pricing strategies:
   * Selling below average price increases units sold per hour significantly.
   */
  evaluateRetailCashGenerators(realmSpeed = 2, adminOverheadPct = 0) {
    const cuPrice = this.getNpcPrice(111);
    const results = [];

    Object.entries(this.retailInfo).forEach(([idStr, info]) => {
      const id = Number(idStr);
      const prod = this.productsById[id];
      if (!prod) return;

      const storeLetter = this.findRetailBuildingForProduct(id);
      const store = this.buildingsByLetter[storeLetter];
      if (!store) return;

      const buyCost = this.getNpcPrice(id);
      const baseWagesPerHr = 345 * store.salaryModifier * (1 + adminOverheadPct / 100);
      const buildHours = (store.buildDuration / 3600) / realmSpeed;
      const storeBuildCost = store.costUnits * cuPrice;

      const strategies = [
        { label: "Average Price (100%)", mult: 1.0, demandBoost: 1.0 },
        { label: "5% Below Avg (Fast)", mult: 0.95, demandBoost: 1.32 },
        { label: "10% Below Avg (Speedrun)", mult: 0.90, demandBoost: 1.72 },
        { label: "15% Below Avg (Max Volume)", mult: 0.85, demandBoost: 2.18 }
      ];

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
      2:,
      G:,
      A:,
      C:,
      H:,
      B:,
      d: [102, 103, 108, 109, 110]
    };
    for (const [letter, list] of Object.entries(map)) {
      if (list.includes(productId)) return letter;
    }
    return "G";
  }

  solve(config) {
    const {
      goalType,
      targetProductId,
      targetQty,
      targetCash,
      startingCash,
      realmSpeed,
      maxSlots,
      adminOverheadPct,
      existingBuildings,
      warehouse
    } = config;

    const cuPrice = this.getNpcPrice(111);
    const transportPrice = this.getNpcPrice(13);

    let availableCuRefund = 0;
    const demolishList = [];
    const usableExisting = {};

    existingBuildings.forEach((b) => {
      const bMeta = this.buildingsByLetter[b.kind];
      if (!bMeta) return;
      usableExisting[b.kind] = (usableExisting[b.kind] || 0) + (b.size || 1);
    });

    if (goalType === "cash" || goalType === "cv") {
      return this.solveCashChallenge(config, cuPrice);
    }

    const rootProduct = this.productsById[targetProductId];
    const rootBuilding = this.buildingsByLetter[rootProduct.producedAt];
    const alreadyInWarehouse = warehouse[targetProductId] || 0;
    const netTargetQty = Math.max(0, targetQty - alreadyInWarehouse);
    const baseRatePerHr = rootProduct.producedPerHourRaw * realmSpeed;

    let bestLayout = null;
    const maxParallel = Math.max(1, Math.min(maxSlots - 2, 10));

    for (let numBuildings = 1; numBuildings <= maxParallel; numBuildings++) {
      for (const targetLevel of) {
        const totalLevels = numBuildings * targetLevel;
        const effectiveRate = baseRatePerHr * totalLevels;
        const prodHours = netTargetQty / effectiveRate;

        const buildMult = targetLevel <= 2 ? 1 : targetLevel - 1;
        const alreadyHaveLevels = Math.min(totalLevels, usableExisting[rootProduct.producedAt] || 0);
        const buildHours = alreadyHaveLevels >= totalLevels
          ? 0
          : ((rootBuilding.buildDuration / 3600) / realmSpeed) * buildMult;

        const totalHours = buildHours + prodHours;
        const cuNeeded = Math.max(0, totalLevels - alreadyHaveLevels) * rootBuilding.costUnits;
        const wagesCost = prodHours * totalLevels * (345 * rootBuilding.salaryModifier * (1 + adminOverheadPct / 100));
        const totalBuildingCapex = (cuNeeded * cuPrice) + wagesCost;

        if (!bestLayout || totalHours < bestLayout.totalHours - 0.15) {
          bestLayout = {
            numBuildings,
            targetLevel,
            totalLevels,
            buildHours,
            prodHours,
            totalHours,
            cuNeeded,
            wagesCost,
            totalBuildingCapex
          };
        }
      }
    }

    const bomDecisions = [];
    let totalMaterialsCost = 0;

    const inputs = Object.entries(rootProduct.producedFrom || {});
    inputs.forEach(([inIdStr, qtyPerUnit]) => {
      const inId = Number(inIdStr);
      const inProd = this.productsById[inId];
      const inBld = this.buildingsByLetter[inProd.producedAt];
      const inStock = warehouse[inId] || 0;
      const totalRequired = Math.max(0, Math.ceil(netTargetQty * qtyPerUnit - inStock));

      const npcUnitPrice = this.getNpcPrice(inId);
      const buyTotalCost = totalRequired * npcUnitPrice;

      const craftRatePerHr = inProd.producedPerHourRaw * realmSpeed * 2;
      const craftBuildHours = ((inBld.buildDuration / 3600) / realmSpeed);
      const craftProdHours = totalRequired / craftRatePerHr;
      const craftWages = craftProdHours * 2 * (345 * inBld.salaryModifier * (1 + adminOverheadPct / 100));
      const rawSubCost = Object.entries(inProd.producedFrom || {}).reduce((acc, [subId, subQ]) => {
