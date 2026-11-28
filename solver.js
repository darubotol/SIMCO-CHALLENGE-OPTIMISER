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
    const demolishList = new Array();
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
    const levelsToTest = new Array(1, 2, 3);

    for (let numBuildings = 1; numBuildings <= maxParallel; numBuildings++) {
      for (const targetLevel of levelsToTest) {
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
    const bomDecisions = new Array();
    let totalMaterialsCost = 0;

    const inputs = Object.entries(rootProduct.producedFrom || {});
    inputs.forEach((entry) => {
      const inId = Number(entry.at(0));
      const qtyPerUnit = entry.at(1);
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
      const rawSubCost = Object.entries(inProd.producedFrom || {}).reduce((acc, subEntry) => {
        return acc + (totalRequired * subEntry.at(1) * this.getNpcPrice(Number(subEntry.at(0))));
      }, 0);
      const craftTotalCost = (inBld.costUnits * 2 * cuPrice) + craftWages + rawSubCost;

      totalMaterialsCost += buyTotalCost;

      bomDecisions.push({
        productId: inId,
        name: inProd.name,
        image: inProd.fullImageNewUrl || inProd.fullImageUrl,
        qtyPerUnit,
        totalRequired,
        inStock,
        npcUnitPrice,
        buyTotalCost,
        craftTotalCost,
        craftTotalHours: craftBuildHours + craftProdHours,
        producerBuilding: inBld.name,
        decision: "BUY"
      });
    });

    existingBuildings.forEach((b) => {
      if (b.kind !== rootProduct.producedAt) {
        const bMeta = this.buildingsByLetter[b.kind];
        if (bMeta) {
          const refundCu = Math.floor((bMeta.costUnits * (b.size || 1)) * 0.5);
          availableCuRefund += refundCu;
          demolishList.push({
            buildingName: bMeta.name,
            level: b.size || 1,
            refundCu,
            savedCash: refundCu * cuPrice
          });
        }
      }
    });

    const netCuToBuy = Math.max(0, bestLayout.cuNeeded - availableCuRefund);
    const netCapex = (netCuToBuy * cuPrice) + bestLayout.wagesCost + totalMaterialsCost;
    const cashDeficit = Math.max(0, netCapex - startingCash);

    const retailOptions = this.evaluateRetailCashGenerators(realmSpeed, adminOverheadPct);
    const topRetail = retailOptions.at(0) || null;
    let retailBridgeHours = 0;

    if (cashDeficit > 0 && topRetail) {
      const retailStoresCount = Math.min(2, Math.max(1, maxSlots - bestLayout.numBuildings));
      const combinedProfitPerHr = topRetail.netProfitPerHr * retailStoresCount;
      retailBridgeHours = topRetail.buildHours + (cashDeficit / combinedProfitPerHr);
    }

    const finalTotalHours = bestLayout.totalHours + retailBridgeHours;

    return {
      goalType,
      rootProduct,
      rootBuilding,
      targetQty,
      netTargetQty,
      realmSpeed,
      startingCash,
      cuPrice,
      transportPrice,
      bestLayout,
      bomDecisions,
      demolishList,
      availableCuRefund,
      netCuToBuy,
      totalMaterialsCost,
      netCapex,
      cashDeficit,
      retailOptions,
      topRetail,
      retailBridgeHours,
      finalTotalHours,
      maxSlots
    };
  }

  solveCashChallenge(config, cuPrice) {
    const { targetCash, startingCash, realmSpeed, maxSlots, adminOverheadPct } = config;
    const retailOptions = this.evaluateRetailCashGenerators(realmSpeed, adminOverheadPct);
    const topRetail = retailOptions.at(0);
    const cashNeeded = Math.max(0, targetCash - startingCash);

    const store = this.buildingsByLetter[topRetail.storeLetter];
    const costPerL2Store = store.costUnits * 2 * cuPrice;
    const stockFloatPerStore = topRetail.buyCost * topRetail.unitsPerHr * 4;
    const affordableStores = Math.max(1, Math.min(maxSlots, Math.floor(startingCash / (costPerL2Store + stockFloatPerStore))));

    const totalHourlyProfit = topRetail.netProfitPerHr * affordableStores * 2;
    const retailBridgeHours = topRetail.buildHours + (cashNeeded / totalHourlyProfit);

    return {
      goalType: "cash",
      targetCash,
      startingCash,
      realmSpeed,
      cuPrice,
      retailOptions,
      topRetail,
      affordableStores,
      totalHourlyProfit,
      retailBridgeHours,
      finalTotalHours: retailBridgeHours,
      netCapex: affordableStores * costPerL2Store,
      cashDeficit: 0,
      bestLayout: { numBuildings: affordableStores, targetLevel: 2, totalHours: retailBridgeHours },
      bomDecisions: new Array(),
      demolishList: new Array()
    };
  }
}
