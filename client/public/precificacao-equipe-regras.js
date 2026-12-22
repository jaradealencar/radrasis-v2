(function (root) {
  "use strict";

  function parseDecimal(value) {
    if (value == null || String(value).trim() === "") return NaN;
    var raw = String(value).trim();
    if (!/^\d+(?:[.,]\d{1,2})?$/.test(raw)) return NaN;
    return Number(raw.replace(",", "."));
  }

  function parsePayrollRemuneration(value) {
    if (value == null || String(value).trim() === "") return NaN;
    var raw = String(value).trim();
    var groupedBrazilianAmount = raw.match(/^(\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?$/);
    if (groupedBrazilianAmount) {
      var whole = groupedBrazilianAmount[1].replace(/\./g, "");
      return Number(whole + (groupedBrazilianAmount[2] ? "." + groupedBrazilianAmount[2] : ""));
    }
    var extraTrailingZero = raw.match(/^(\d{1,3}\.\d{3})0$/);
    if (extraTrailingZero) return Number(extraTrailingZero[1].replace(".", ""));
    return parseDecimal(raw);
  }

  function optionalDecimal(value) {
    return value == null || String(value).trim() === "" ? 0 : parseDecimal(value);
  }

  function inRange(value, min, max) {
    return Number.isFinite(value) && value >= min && value <= max;
  }

  function monthlyContingency(employee, legalBase, policy) {
    var turnover = parseDecimal(policy && policy.annualTurnoverPercent);
    if (!inRange(turnover, 0, 100)) return { value: 0, complete: false };
    if (turnover === 0) return { value: 0, complete: true };

    var noticeMonths = parseDecimal(policy && policy.averageNoticeMonths);
    var finePercent = parseDecimal(policy && policy.fgtsFinePercent);
    var accumulatedFgts = parseDecimal(employee && employee.fgtsAccumulatedBalance);
    if (!inRange(noticeMonths, 0, 12)) return { value: 0, complete: false };

    var monthlyNoticeReserve = legalBase * noticeMonths * turnover / 100 / 12;
    if (!inRange(finePercent, 0, 100) || !Number.isFinite(accumulatedFgts) || accumulatedFgts < 0) {
      return { value: monthlyNoticeReserve, complete: false };
    }
    var monthlyFgtsFineReserve = accumulatedFgts * finePercent / 100 * turnover / 100 / 12;
    return { value: monthlyNoticeReserve + monthlyFgtsFineReserve, complete: true };
  }

  function legacyDismissalFine(employee, pay, fgtsRate) {
    var finePercent = parseDecimal(employee && employee.severanceFineProvisionRate);
    if (!inRange(finePercent, 0, 100) || !inRange(fgtsRate, 0, 100)) return { value: 0, complete: false };
    var historicalMonthlyFgtsBase = pay + pay / 12 + pay * 4 / 3 / 12;
    var monthlyFgts = historicalMonthlyFgtsBase * fgtsRate / 100;
    return { value: monthlyFgts * finePercent / 100, complete: true };
  }

  function dismissalReserveInfo(employee, policy) {
    var manualReserve = optionalDecimal(employee && employee.monthlyRiskReserve);
    var legacyNotice = optionalDecimal(employee && employee.monthlyNoticeProvision);
    var multiplier = parseDecimal(policy && policy.dismissalReserveMultiplier);
    if (!Number.isFinite(multiplier)) multiplier = 3;
    var baseComplete = Number.isFinite(manualReserve) && manualReserve >= 0 && Number.isFinite(legacyNotice) && legacyNotice >= 0;
    var baseReserve = (baseComplete ? manualReserve + legacyNotice : 0);
    if (!employee || employee.status !== "Ativo") {
      return { complete: false, value: NaN, estimated: 0, newEstimate: 0, legacyFine: 0, multiplier: multiplier, estimateComplete: false };
    }
    if (employee.contractType !== "CLT") {
      return { complete: baseComplete, value: baseReserve, estimated: 0, newEstimate: 0, legacyFine: 0, multiplier: multiplier, estimateComplete: true };
    }
    if (!inRange(multiplier, 0, 10)) {
      return { complete: false, value: baseReserve, estimated: 0, newEstimate: 0, legacyFine: 0, multiplier: multiplier, estimateComplete: false };
    }

    var pay = parsePayrollRemuneration(employee.monthlyRemuneration);
    var offBook = parseDecimal(employee.monthlyOffBookPay);
    var allowance = parseDecimal(employee.monthlyCostAllowance);
    var inputsForBaseComplete = [pay, offBook, allowance].every(function (value) { return Number.isFinite(value) && value >= 0; });
    var offBookNature = employee.offBookPayNature || (offBook > 0 ? "unconfirmed" : "not_applicable");
    var allowanceNature = employee.monthlyCostAllowanceNature || "unconfirmed";
    var legalBase = inputsForBaseComplete
      ? pay + (offBookNature === "remuneratory" ? offBook : 0) + (allowanceNature === "remuneratory" ? allowance : 0)
      : NaN;
    var turnover = parseDecimal(policy && policy.annualTurnoverPercent);
    var newEstimate = inRange(turnover, 0, 100) && (turnover === 0 || inputsForBaseComplete)
      ? monthlyContingency(employee, legalBase, policy)
      : { value: 0, complete: false };
    var fgtsRate = parseDecimal(employee.fgtsRate);
    var oldFine = Number.isFinite(pay) && pay >= 0 ? legacyDismissalFine(employee, pay, fgtsRate) : { value: 0, complete: false };
    var estimated = newEstimate.complete ? newEstimate.value : newEstimate.value + oldFine.value;
    var complete = baseComplete && (newEstimate.complete || oldFine.complete);
    return {
      complete: complete,
      value: baseReserve + estimated * multiplier,
      estimated: estimated,
      newEstimate: newEstimate.value,
      legacyFine: newEstimate.complete ? 0 : oldFine.value,
      multiplier: multiplier,
      estimateComplete: newEstimate.complete
    };
  }

  function payrollPercentageReserveInfo(employee, policy) {
    var manualReserve = optionalDecimal(employee && employee.monthlyRiskReserve);
    var legacyNotice = optionalDecimal(employee && employee.monthlyNoticeProvision);
    var baseComplete = Number.isFinite(manualReserve) && manualReserve >= 0 && Number.isFinite(legacyNotice) && legacyNotice >= 0;
    var additionalReserve = baseComplete ? manualReserve + legacyNotice : 0;
    var configuredPercent = policy && policy.dismissalReservePercent;
    var percent = configuredPercent == null ? 12.2 : parseDecimal(configuredPercent);
    if (!employee || employee.status !== "Ativo") {
      return { complete: false, value: NaN, estimated: 0, payrollBase: 0, percent: percent, estimateComplete: false };
    }
    if (employee.contractType === "PRO_LABORE") {
      return { complete: baseComplete, value: 0, estimated: 0, payrollBase: 0, percent: percent, estimateComplete: true };
    }
    if (employee.contractType !== "CLT" && employee.contractType !== "PJ") {
      return { complete: false, value: additionalReserve, estimated: 0, payrollBase: 0, percent: percent, estimateComplete: false };
    }

    var pay = parsePayrollRemuneration(employee.monthlyRemuneration);
    var payComplete = Number.isFinite(pay) && pay >= 0;
    var percentComplete = inRange(percent, 0, 100);
    var payrollBase = payComplete ? pay : 0;
    var estimated = payComplete && percentComplete ? payrollBase * percent / 100 : 0;
    return {
      complete: baseComplete && payComplete && percentComplete,
      value: additionalReserve + estimated,
      estimated: estimated,
      payrollBase: payrollBase,
      percent: percent,
      estimateComplete: payComplete && percentComplete
    };
  }

  function employeeLiabilityInfo(employee) {
    if (!employee || employee.status === "A confirmar") {
      return { complete: false, total: NaN, thirteenth: NaN, vacation: NaN, other: NaN };
    }
    var type = employee.contractType;
    var other = parseDecimal(employee.otherLiability);
    if (!Number.isFinite(other) || other < 0) {
      return { complete: false, total: NaN, thirteenth: NaN, vacation: NaN, other: NaN };
    }
    if (type === "PJ" || type === "PRO_LABORE") {
      return { complete: true, total: other, thirteenth: 0, vacation: 0, other: other };
    }
    if (type !== "CLT") {
      return { complete: false, total: NaN, thirteenth: NaN, vacation: NaN, other: other };
    }

    var pay = parsePayrollRemuneration(employee.monthlyRemuneration);
    var offBook = parseDecimal(employee.monthlyOffBookPay);
    var allowance = parseDecimal(employee.monthlyCostAllowance);
    var thirteenthMonths = parseDecimal(employee.thirteenthAccruedMonths);
    var vacationMonths = parseDecimal(employee.vacationAccruedMonths);
    if (!Number.isFinite(pay) || pay < 0 || !Number.isFinite(offBook) || offBook < 0 || !Number.isFinite(allowance) || allowance < 0 ||
        !inRange(thirteenthMonths, 0, 12) || !inRange(vacationMonths, 0, 12)) {
      return { complete: false, total: NaN, thirteenth: NaN, vacation: NaN, other: other };
    }
    var offBookNature = employee.offBookPayNature || (offBook > 0 ? "unconfirmed" : "not_applicable");
    var allowanceNature = employee.monthlyCostAllowanceNature || "unconfirmed";
    var legalBase = pay + (offBookNature === "remuneratory" ? offBook : 0) + (allowanceNature === "remuneratory" ? allowance : 0);
    var thirteenth = legalBase * thirteenthMonths / 12;
    var vacation = legalBase * vacationMonths / 12 * 4 / 3;
    return { complete: true, total: thirteenth + vacation + other, thirteenth: thirteenth, vacation: vacation, other: other };
  }

  function employeeDirectProvisionsInfo(employee, policy) {
    var result = {
      complete: false,
      value: 0,
      subtotal: 0,
      payrollBase: 0,
      thirteenth: 0,
      vacation: 0,
      fgtsBase: 0,
      fgtsRate: 0,
      fgtsOnBase: 0,
      fgtsOnProvisions: 0,
      pjAnnualBenefits: 0,
      reason: "Confirme o vínculo e a remuneração na primeira coluna."
    };
    if (!employee || employee.status !== "Ativo") return result;
    if (employee.contractType === "PRO_LABORE") return { ...result, complete: true, reason: "" };

    if (employee.contractType === "CLT") {
      var pay = parsePayrollRemuneration(employee.monthlyRemuneration);
      var fgtsRate = parseDecimal(employee.fgtsRate);
      var payComplete = Number.isFinite(pay) && pay >= 0;
      var fgtsComplete = inRange(fgtsRate, 0, 100);
      var thirteenth = payComplete ? pay / 12 : 0;
      var vacation = payComplete ? pay * 4 / 3 / 12 : 0;
      var fgtsOnBase = payComplete && fgtsComplete ? pay * fgtsRate / 100 : 0;
      var fgtsOnProvisions = payComplete && fgtsComplete && policy && policy.fgtsIncludesProvisions === true
        ? (thirteenth + vacation) * fgtsRate / 100
        : 0;
      var subtotal = thirteenth + vacation + fgtsOnBase + fgtsOnProvisions;
      return {
        complete: payComplete && fgtsComplete,
        value: subtotal,
        subtotal: subtotal,
        payrollBase: payComplete ? pay : 0,
        thirteenth: thirteenth,
        vacation: vacation,
        fgtsBase: payComplete ? pay : 0,
        fgtsRate: fgtsRate,
        fgtsOnBase: fgtsOnBase,
        fgtsOnProvisions: fgtsOnProvisions,
        pjAnnualBenefits: 0,
        reason: !payComplete ? "Informe a remuneração da primeira coluna." : !fgtsComplete ? "Informe uma alíquota de FGTS válida." : ""
      };
    }

    if (employee.contractType === "PJ") {
      if (employee.pjAnnualBenefitsEligible !== true) return { ...result, complete: true, reason: "" };
      var pjPay = parsePayrollRemuneration(employee.monthlyRemuneration);
      var probability = parseDecimal(employee.pjAnnualProbabilityPercent);
      if (!Number.isFinite(probability)) probability = parseDecimal(policy && policy.pjAnnualProbabilityPercent);
      var pjPayComplete = Number.isFinite(pjPay) && pjPay >= 0;
      var probabilityComplete = inRange(probability, 0, 100);
      var probabilityFactor = probabilityComplete ? probability / 100 : 0;
      var pjAnnualBenefits = pjPayComplete && probabilityComplete
        ? pjPay * (1 / 12 + 4 / 3 / 12) * probability / 100
        : 0;
      return {
        complete: pjPayComplete && probabilityComplete,
        value: pjAnnualBenefits,
        subtotal: pjAnnualBenefits,
        payrollBase: pjPayComplete ? pjPay : 0,
        thirteenth: pjPayComplete ? pjPay / 12 * probabilityFactor : 0,
        vacation: pjPayComplete ? pjPay * 4 / 3 / 12 * probabilityFactor : 0,
        fgtsBase: 0,
        fgtsRate: 0,
        fgtsOnBase: 0,
        fgtsOnProvisions: 0,
        pjAnnualBenefits: pjAnnualBenefits,
        reason: !pjPayComplete ? "Informe a remuneração da primeira coluna." : !probabilityComplete ? "Informe a probabilidade anual do benefício contratual PJ." : ""
      };
    }
    return result;
  }

  function employeeMonthlyCostInfo(employee, policy) {
    if (!employee || employee.status !== "Ativo") {
      return { complete: false, monthlyCost: NaN, operatingMonthlyCost: NaN, directProvisions: NaN, riskReserve: NaN, riskExposure: 0, riskFlags: [], components: null, reason: "Cadastro não ativo" };
    }

    var pay = parsePayrollRemuneration(employee.monthlyRemuneration);
    var offBook = parseDecimal(employee.monthlyOffBookPay);
    var allowance = parseDecimal(employee.monthlyCostAllowance);
    var benefits = parseDecimal(employee.monthlyBenefits);
    var manualReserveValue = optionalDecimal(employee.monthlyRiskReserve);
    var legacyNoticeProvision = optionalDecimal(employee.monthlyNoticeProvision);
    var missing = [];
    if (!Number.isFinite(pay) || pay < 0) missing.push("remuneração mensal");
    if (!Number.isFinite(offBook) || offBook < 0) missing.push("complemento mensal");
    if (!Number.isFinite(allowance) || allowance < 0) missing.push("ajuda de custo");
    if (!Number.isFinite(benefits) || benefits < 0) missing.push("benefícios e custos adicionais");
    if (!Number.isFinite(manualReserveValue) || manualReserveValue < 0) missing.push("reserva manual");
    if (!Number.isFinite(legacyNoticeProvision) || legacyNoticeProvision < 0) missing.push("aviso prévio legado");
    if (missing.length) {
      return { complete: false, monthlyCost: NaN, operatingMonthlyCost: NaN, directProvisions: NaN, riskReserve: NaN, riskExposure: 0, riskFlags: [], components: null, reason: "Informe " + missing.join(", ") + " (use 0 quando não houver)." };
    }
    var manualReserve = manualReserveValue + legacyNoticeProvision;

    var type = employee.contractType;
    if (["CLT", "PJ", "PRO_LABORE"].indexOf(type) < 0) {
      return { complete: false, monthlyCost: NaN, operatingMonthlyCost: NaN, directProvisions: NaN, riskReserve: NaN, riskExposure: 0, riskFlags: [], components: null, reason: "Confirme o vínculo para definir as bases." };
    }

    var offBookNature = employee.offBookPayNature || (offBook > 0 ? "unconfirmed" : "not_applicable");
    var allowanceNature = employee.monthlyCostAllowanceNature || "unconfirmed";
    var remuneratoryOffBook = offBookNature === "remuneratory" ? offBook : 0;
    var remuneratoryAllowance = allowanceNature === "remuneratory" ? allowance : 0;
    var legalBase = pay + remuneratoryOffBook + remuneratoryAllowance;
    var riskFlags = [];
    var uncertainRemuneration = 0;
    if (offBook > 0) {
      riskFlags.push("Há complemento pago fora da folha/nota; confirme a classificação e os recolhimentos com a contabilidade.");
      if (offBookNature === "unconfirmed") uncertainRemuneration += offBook;
    }
    if (allowance > 0 && allowanceNature === "unconfirmed") {
      uncertainRemuneration += allowance;
      riskFlags.push("Ajuda de custo sem classificação confirmada; confira finalidade e comprovantes.");
    }

    var employerCharges = 0;
    var companyCosts = 0;
    var fgtsRate = 0;
    var fgtsOnBase = 0;
    var thirteenth = 0;
    var vacationProvision = 0;
    var fgtsOnProvisions = 0;
    var pjAnnualBenefits = 0;
    var directProvisions = 0;
    var operatingMonthlyCost = 0;
    var monthlyFgtsBase = 0;

    if (type === "CLT" || type === "PRO_LABORE") {
      employerCharges = parseDecimal(employee.monthlyEmployerCharges);
      if (!Number.isFinite(employerCharges) || employerCharges < 0) {
        return { complete: false, monthlyCost: NaN, operatingMonthlyCost: NaN, directProvisions: NaN, riskReserve: NaN, riskExposure: 0, riskFlags: riskFlags, components: null, reason: "Informe os encargos patronais mensais conforme a folha/contabilidade (use 0 quando não houver)." };
      }
    }

    if (type === "CLT") {
      fgtsRate = parseDecimal(employee.fgtsRate);
      if (!inRange(fgtsRate, 0, 100)) {
        return { complete: false, monthlyCost: NaN, operatingMonthlyCost: NaN, directProvisions: NaN, riskReserve: NaN, riskExposure: 0, riskFlags: riskFlags, components: null, reason: "Informe uma alíquota de FGTS válida." };
      }
      thirteenth = pay / 12;
      vacationProvision = pay * 4 / 3 / 12;
      monthlyFgtsBase = pay;
      fgtsOnBase = monthlyFgtsBase * fgtsRate / 100;
      fgtsOnProvisions = policy && policy.fgtsIncludesProvisions === true
        ? (thirteenth + vacationProvision) * fgtsRate / 100
        : 0;
      directProvisions = thirteenth + vacationProvision + fgtsOnBase + fgtsOnProvisions;
      operatingMonthlyCost = pay + offBook + allowance + benefits + employerCharges;
    } else if (type === "PRO_LABORE") {
      directProvisions = 0;
      operatingMonthlyCost = pay + offBook + allowance + benefits + employerCharges;
    } else {
      companyCosts = parseDecimal(employee.monthlyCompanyCosts);
      if (!Number.isFinite(companyCosts) || companyCosts < 0) {
        return { complete: false, monthlyCost: NaN, operatingMonthlyCost: NaN, directProvisions: NaN, riskReserve: NaN, riskExposure: 0, riskFlags: riskFlags, components: null, reason: "Informe tributos e custos mensais da nota/contrato (use 0 quando não houver)." };
      }
      var pjEligible = employee.pjAnnualBenefitsEligible === true;
      if (pjEligible) {
        var probability = parseDecimal(employee.pjAnnualProbabilityPercent);
        if (!Number.isFinite(probability)) probability = parseDecimal(policy && policy.pjAnnualProbabilityPercent);
        if (!inRange(probability, 0, 100)) {
          return { complete: false, monthlyCost: NaN, operatingMonthlyCost: NaN, directProvisions: NaN, riskReserve: NaN, riskExposure: 0, riskFlags: riskFlags, components: null, reason: "Informe a probabilidade anual da provisão contratual PJ (0 a 100%)." };
        }
        pjAnnualBenefits = pay * (1 / 12 + 4 / 3 / 12) * probability / 100;
        directProvisions = pjAnnualBenefits;
      }
      operatingMonthlyCost = pay + offBook + allowance + benefits + companyCosts;
    }

    var riskExposure = 0;
    if (type === "CLT" && uncertainRemuneration > 0) {
      riskExposure = uncertainRemuneration * (1 / 12 + 4 / 3 / 12) +
        (uncertainRemuneration * (1 + 1 / 12 + 4 / 3 / 12) * fgtsRate / 100);
    }

    var usesPayrollReserve = Boolean(policy && Object.prototype.hasOwnProperty.call(policy, "dismissalReservePercent"));
    var reserveEstimate = usesPayrollReserve
      ? payrollPercentageReserveInfo(employee, policy)
      : type === "CLT" ? monthlyContingency(employee, legalBase, policy) : { value: 0, complete: true };
    var legacyFine = usesPayrollReserve
      ? { value: 0, complete: true }
      : type === "CLT" && !reserveEstimate.complete ? legacyDismissalFine(employee, pay, fgtsRate) : { value: 0, complete: true };
    var estimatedReserve = usesPayrollReserve
      ? reserveEstimate.estimated
      : reserveEstimate.value + legacyFine.value;
    var reserveMultiplier = usesPayrollReserve ? 1 : parseDecimal(policy && policy.dismissalReserveMultiplier);
    if (!Number.isFinite(reserveMultiplier)) reserveMultiplier = 3;
    if (!inRange(reserveMultiplier, 0, 10)) {
      return { complete: false, monthlyCost: NaN, operatingMonthlyCost: operatingMonthlyCost, directProvisions: directProvisions, riskReserve: manualReserve, riskExposure: riskExposure, riskFlags: riskFlags, components: null, reason: "Informe um fator de reserva de demissão entre 0 e 10." };
    }
    var scaledEstimatedReserve = estimatedReserve * reserveMultiplier;
    var riskReserve = usesPayrollReserve
      ? reserveEstimate.value
      : manualReserve + scaledEstimatedReserve;
    var includeReserve = policy && policy.includeContingencyInPricing === true;
    if (includeReserve && usesPayrollReserve && !reserveEstimate.complete) {
      return { complete: false, monthlyCost: NaN, operatingMonthlyCost: operatingMonthlyCost, directProvisions: directProvisions, riskReserve: riskReserve, riskExposure: riskExposure, riskFlags: riskFlags, components: null, reason: "Complete a remuneracao mensal e a aliquota da reserva para incluir a provisao de demissoes." };
    }
    if (includeReserve && !usesPayrollReserve && !reserveEstimate.complete && !legacyFine.complete) {
      return { complete: false, monthlyCost: NaN, operatingMonthlyCost: operatingMonthlyCost, directProvisions: directProvisions, riskReserve: riskReserve, riskExposure: riskExposure, riskFlags: riskFlags, components: null, reason: "Configure rotatividade, aviso médio e saldo de FGTS para incluir a reserva no custo de precificação." };
    }

    return {
      complete: true,
      monthlyCost: operatingMonthlyCost + directProvisions + (includeReserve ? riskReserve : 0),
      operatingMonthlyCost: operatingMonthlyCost,
      directProvisions: directProvisions,
      riskReserve: riskReserve,
      riskReserveEstimated: estimatedReserve,
      reserveEstimateComplete: usesPayrollReserve ? reserveEstimate.estimateComplete : reserveEstimate.complete,
      riskExposure: riskExposure,
      riskFlags: riskFlags,
      components: {
        contractType: type,
        pay: pay,
        offBookPay: offBook,
        offBookPayNature: offBookNature,
        costAllowance: allowance,
        costAllowanceNature: allowanceNature,
        benefits: benefits,
        legalBase: legalBase,
        thirteenthBase: type === "CLT" ? pay : 0,
        thirteenth: thirteenth,
        vacationProvision: vacationProvision,
        fgtsBase: monthlyFgtsBase,
        fgtsRate: fgtsRate,
        fgtsOnBase: fgtsOnBase,
        fgtsOnProvisions: fgtsOnProvisions,
        fgtsIncludesProvisions: policy && policy.fgtsIncludesProvisions === true,
        monthlyEmployerCharges: employerCharges,
        companyCosts: companyCosts,
        pjAnnualBenefits: pjAnnualBenefits,
        manualReserve: manualReserve,
        manualRiskReserve: manualReserveValue,
        legacyNoticeProvision: legacyNoticeProvision,
        estimatedReserve: estimatedReserve,
        scaledEstimatedReserve: scaledEstimatedReserve,
        reserveMultiplier: reserveMultiplier,
        newEstimatedReserve: usesPayrollReserve ? reserveEstimate.estimated : reserveEstimate.value,
        riskReservePercent: usesPayrollReserve ? reserveEstimate.percent : 0,
        riskReservePayrollBase: usesPayrollReserve ? reserveEstimate.payrollBase : 0,
        legacyFineReserve: legacyFine.value,
        legacyFineFallback: !usesPayrollReserve && !reserveEstimate.complete && legacyFine.complete,
        includeReserve: includeReserve
      }
    };
  }

  function aggregateByCenter(employees, centerName, costInfoFor, shareFor) {
    var result = {
      hasAssignments: false,
      complete: true,
      monthlyCost: 0,
      operatingMonthlyCost: 0,
      directProvisions: 0,
      riskReserve: 0,
      riskExposure: 0
    };
    (Array.isArray(employees) ? employees : []).forEach(function (employee) {
      if (!employee || employee.status !== "Ativo") return;
      var share = shareFor(employee, centerName);
      if (!Number.isFinite(share) || share <= 0) return;
      result.hasAssignments = true;
      var cost = costInfoFor(employee);
      if (!cost.complete) {
        result.complete = false;
        return;
      }
      result.monthlyCost += cost.monthlyCost * share / 100;
      result.operatingMonthlyCost += cost.operatingMonthlyCost * share / 100;
      result.directProvisions += cost.directProvisions * share / 100;
      result.riskReserve += cost.riskReserve * share / 100;
      result.riskExposure += cost.riskExposure * share / 100;
    });
    return result;
  }

  root.PrecificacaoEquipeRegras = Object.freeze({
    parseDecimal: parseDecimal,
    parsePayrollRemuneration: parsePayrollRemuneration,
    dismissalReserveInfo: dismissalReserveInfo,
    payrollPercentageReserveInfo: payrollPercentageReserveInfo,
    employeeDirectProvisionsInfo: employeeDirectProvisionsInfo,
    employeeMonthlyCostInfo: employeeMonthlyCostInfo,
    employeeLiabilityInfo: employeeLiabilityInfo,
    aggregateByCenter: aggregateByCenter
  });
})(typeof window !== "undefined" ? window : globalThis);
