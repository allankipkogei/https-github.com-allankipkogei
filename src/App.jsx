import { useState, useReducer, useEffect, useCallback } from "react";

// ============================================================
// KENYA TAX CALCULATION ENGINE (2026 RATES)
// ============================================================

const TAX_CONFIG = {
  PERSONAL_RELIEF: 2400,
  PAYE_BANDS: [
    { max: 24000, rate: 0.10 },
    { max: 32333, rate: 0.25 },
    { max: 500000, rate: 0.30 },
    { max: 800000, rate: 0.325 },
    { max: Infinity, rate: 0.35 },
  ],
  NSSF: {
    TIER1_MAX: 7000,
    TIER2_MAX: 36000,
    TIER1_RATE: 0.06,
    TIER2_RATE: 0.06,
    EMPLOYEE_MAX_TIER1: 420,
    EMPLOYEE_MAX_TIER2: 1740, // 6% of (36000-7000)
  },
  SHIF_RATE: 0.0275, // Social Health Insurance Fund 2.75%
  TOT_RATE: 0.03,
  RENTAL_RATE: 0.075,
  VAT_STANDARD: 0.16,
  VAT_FUEL: 0.08,
};

// --- PAYE CALCULATOR ---
function computePAYE(grossSalary) {
  const gross = parseFloat(grossSalary) || 0;

  // NSSF (NSSF Act 2013 - Tier I & Tier II)
  const tier1Contribution = Math.min(gross * TAX_CONFIG.NSSF.TIER1_RATE, TAX_CONFIG.NSSF.EMPLOYEE_MAX_TIER1);
  const tier2Base = Math.max(0, Math.min(gross, TAX_CONFIG.NSSF.TIER2_MAX) - TAX_CONFIG.NSSF.TIER1_MAX);
  const tier2Contribution = Math.min(tier2Base * TAX_CONFIG.NSSF.TIER2_RATE, TAX_CONFIG.NSSF.EMPLOYEE_MAX_TIER2);
  const nssfEmployee = tier1Contribution + tier2Contribution;

  // SHIF (2.75% of gross)
  const shif = gross * TAX_CONFIG.SHIF_RATE;

  // Taxable income = gross - NSSF employee portion
  const taxableIncome = gross - nssfEmployee;

  // Compute gross PAYE from bands
  let taxLiability = 0;
  let prevMax = 0;
  for (const band of TAX_CONFIG.PAYE_BANDS) {
    if (taxableIncome <= prevMax) break;
    const bandable = Math.min(taxableIncome, band.max) - prevMax;
    taxLiability += bandable * band.rate;
    prevMax = band.max;
  }

  // Apply personal relief
  const netPAYE = Math.max(0, taxLiability - TAX_CONFIG.PERSONAL_RELIEF);

  const totalDeductions = nssfEmployee + shif + netPAYE;
  const netPay = gross - totalDeductions;

  return {
    grossSalary: gross,
    nssfEmployee: Math.round(nssfEmployee * 100) / 100,
    shif: Math.round(shif * 100) / 100,
    paye: Math.round(netPAYE * 100) / 100,
    totalDeductions: Math.round(totalDeductions * 100) / 100,
    netPay: Math.round(netPay * 100) / 100,
    effectiveTaxRate: gross > 0 ? ((netPAYE / gross) * 100).toFixed(2) : 0,
  };
}

// --- TURNOVER TAX ---
function computeTOT(grossMonthlySales) {
  const sales = parseFloat(grossMonthlySales) || 0;
  const tot = sales * TAX_CONFIG.TOT_RATE;
  return {
    grossSales: sales,
    totPayable: Math.round(tot * 100) / 100,
    netAfterTOT: Math.round((sales - tot) * 100) / 100,
  };
}

// --- RESIDENTIAL RENTAL TAX ---
function computeRentalTax(grossRent) {
  const rent = parseFloat(grossRent) || 0;
  const tax = rent * TAX_CONFIG.RENTAL_RATE;
  return {
    grossRent: rent,
    taxPayable: Math.round(tax * 100) / 100,
    netRent: Math.round((rent - tax) * 100) / 100,
  };
}

// --- VAT CALCULATOR ---
function computeVAT(amount, type = "standard") {
  const base = parseFloat(amount) || 0;
  const rate = type === "fuel" ? TAX_CONFIG.VAT_FUEL : TAX_CONFIG.VAT_STANDARD;
  const vatAmount = base * rate;
  return {
    preTaxAmount: base,
    vatAmount: Math.round(vatAmount * 100) / 100,
    totalWithVAT: Math.round((base + vatAmount) * 100) / 100,
    rate: (rate * 100).toFixed(0),
  };
}

// ============================================================
// STATE MANAGEMENT (useReducer as local store)
// ============================================================

const initialState = {
  calculationHistory: [],
  activeTab: "dashboard",
  currentCalculation: null,
  showReport: false,
  adTrigger: false,
};

function reducer(state, action) {
  switch (action.type) {
    case "SET_TAB":
      return { ...state, activeTab: action.tab, showReport: false, currentCalculation: null };
    case "SET_CALCULATION":
      return { ...state, currentCalculation: action.payload, showReport: false };
    case "SAVE_CALCULATION":
      return {
        ...state,
        calculationHistory: [
          { ...action.payload, id: Date.now(), savedAt: new Date().toLocaleString() },
          ...state.calculationHistory.slice(0, 9),
        ],
        adTrigger: true,
      };
    case "SHOW_REPORT":
      return { ...state, showReport: true };
    case "DISMISS_AD":
      return { ...state, adTrigger: false };
    case "CLEAR_HISTORY":
      return { ...state, calculationHistory: [] };
    default:
      return state;
  }
}

// ============================================================
// UTILITIES
// ============================================================

const fmt = (n) =>
  new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES", maximumFractionDigits: 2 }).format(n);

function getDeadlineCountdown() {
  const now = new Date();
  const deadline = new Date(now.getFullYear(), now.getMonth(), 20, 23, 59, 59);
  if (now > deadline) {
    deadline.setMonth(deadline.getMonth() + 1);
  }
  const diff = deadline - now;
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  return { days, hours, mins, urgent: days < 3 };
}

// ============================================================
// STYLES
// ============================================================

const styles = `
  @import url('https://fonts.googleapis.com/css2?family=Sora:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@400;500&display=swap');

  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  :root {
    --navy: #0A1628;
    --navy-mid: #112240;
    --navy-light: #1A3A5C;
    --teal: #0D9488;
    --teal-light: #14B8A6;
    --teal-glow: rgba(13,148,136,0.25);
    --emerald: #10B981;
    --gold: #F59E0B;
    --red: #EF4444;
    --white: #F8FAFC;
    --gray: #94A3B8;
    --gray-dim: #334155;
    --card-bg: rgba(17,34,64,0.85);
    --border: rgba(13,148,136,0.2);
    --font: 'Sora', sans-serif;
    --mono: 'JetBrains Mono', monospace;
  }

  body { font-family: var(--font); background: var(--navy); color: var(--white); }

  .app {
    min-height: 100vh;
    background: linear-gradient(160deg, #0A1628 0%, #0D2137 50%, #0A1628 100%);
    position: relative;
    overflow-x: hidden;
  }

  .app::before {
    content: '';
    position: fixed;
    top: -200px; right: -200px;
    width: 600px; height: 600px;
    background: radial-gradient(circle, rgba(13,148,136,0.12) 0%, transparent 70%);
    pointer-events: none;
    z-index: 0;
  }

  .header {
    background: rgba(10,22,40,0.95);
    backdrop-filter: blur(20px);
    border-bottom: 1px solid var(--border);
    padding: 0 20px;
    position: sticky; top: 0; z-index: 100;
    display: flex; align-items: center; justify-content: space-between;
    height: 60px;
  }

  .header-logo {
    display: flex; align-items: center; gap: 10px;
    font-size: 15px; font-weight: 700; letter-spacing: -0.3px;
  }

  .logo-icon {
    width: 34px; height: 34px;
    background: linear-gradient(135deg, var(--teal), var(--emerald));
    border-radius: 8px;
    display: flex; align-items: center; justify-content: center;
    font-size: 16px; font-weight: 800; color: white;
    box-shadow: 0 4px 12px var(--teal-glow);
  }

  .header-badge {
    font-size: 10px; font-weight: 600;
    background: var(--teal-glow);
    border: 1px solid var(--teal);
    color: var(--teal-light);
    padding: 3px 8px; border-radius: 20px;
    letter-spacing: 0.5px;
  }

  .content { padding: 20px; max-width: 480px; margin: 0 auto; position: relative; z-index: 1; }

  /* DASHBOARD */
  .deadline-card {
    background: linear-gradient(135deg, var(--navy-mid), var(--navy-light));
    border: 1px solid var(--border);
    border-radius: 20px;
    padding: 24px;
    margin-bottom: 24px;
    position: relative;
    overflow: hidden;
  }

  .deadline-card::after {
    content: '';
    position: absolute;
    bottom: -30px; right: -30px;
    width: 120px; height: 120px;
    border-radius: 50%;
    background: var(--teal-glow);
    pointer-events: none;
  }

  .deadline-label {
    font-size: 11px; font-weight: 600;
    color: var(--teal-light);
    letter-spacing: 1.5px; text-transform: uppercase;
    margin-bottom: 12px;
    display: flex; align-items: center; gap: 6px;
  }

  .deadline-label::before {
    content: '';
    width: 6px; height: 6px;
    border-radius: 50%;
    background: var(--teal-light);
    animation: pulse 2s infinite;
  }

  @keyframes pulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.5; transform: scale(1.4); }
  }

  .deadline-countdown {
    display: flex; gap: 16px; align-items: flex-end;
  }

  .countdown-unit {
    text-align: center;
  }

  .countdown-num {
    font-size: 42px; font-weight: 800;
    font-family: var(--mono);
    line-height: 1;
    color: var(--white);
  }

  .countdown-num.urgent { color: var(--gold); }

  .countdown-label {
    font-size: 10px; font-weight: 500;
    color: var(--gray);
    letter-spacing: 1px; text-transform: uppercase;
    margin-top: 4px;
  }

  .countdown-sep {
    font-size: 32px; color: var(--gray-dim);
    padding-bottom: 6px; font-weight: 300;
  }

  .deadline-sub {
    margin-top: 14px;
    font-size: 12px; color: var(--gray);
    line-height: 1.5;
  }

  .section-title {
    font-size: 12px; font-weight: 700;
    letter-spacing: 2px; text-transform: uppercase;
    color: var(--gray);
    margin-bottom: 14px;
    display: flex; align-items: center; gap: 10px;
  }

  .section-title::after {
    content: '';
    flex: 1;
    height: 1px;
    background: var(--border);
  }

  /* TAX CARDS */
  .tax-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 24px; }

  .tax-card {
    background: var(--card-bg);
    border: 1px solid var(--border);
    border-radius: 18px;
    padding: 20px 16px;
    cursor: pointer;
    transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
    backdrop-filter: blur(10px);
    position: relative;
    overflow: hidden;
    -webkit-tap-highlight-color: transparent;
  }

  .tax-card:active { transform: scale(0.97); }

  .tax-card::before {
    content: '';
    position: absolute;
    top: 0; left: 0; right: 0;
    height: 2px;
    background: var(--accent-gradient);
    opacity: 0;
    transition: opacity 0.25s;
  }

  .tax-card:hover::before { opacity: 1; }
  .tax-card:hover {
    border-color: var(--teal);
    box-shadow: 0 8px 32px rgba(13,148,136,0.15);
    transform: translateY(-2px);
  }

  .card-emoji { font-size: 28px; margin-bottom: 12px; }

  .card-title {
    font-size: 12px; font-weight: 700;
    color: var(--white); margin-bottom: 4px;
    line-height: 1.3;
  }

  .card-rate {
    font-size: 11px; color: var(--teal-light);
    font-family: var(--mono); font-weight: 500;
  }

  .card-arrow {
    position: absolute; bottom: 16px; right: 16px;
    font-size: 16px; color: var(--gray-dim);
    transition: all 0.2s;
  }

  .tax-card:hover .card-arrow { color: var(--teal); transform: translateX(3px); }

  /* HISTORY */
  .history-item {
    background: var(--card-bg);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 14px 16px;
    margin-bottom: 10px;
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .history-badge {
    font-size: 10px; font-weight: 700;
    padding: 4px 8px; border-radius: 6px;
    white-space: nowrap;
  }

  .badge-paye { background: rgba(16,185,129,0.15); color: var(--emerald); border: 1px solid rgba(16,185,129,0.3); }
  .badge-tot { background: rgba(245,158,11,0.15); color: var(--gold); border: 1px solid rgba(245,158,11,0.3); }
  .badge-rental { background: rgba(99,102,241,0.15); color: #818CF8; border: 1px solid rgba(99,102,241,0.3); }
  .badge-vat { background: rgba(239,68,68,0.15); color: var(--red); border: 1px solid rgba(239,68,68,0.3); }

  .history-info { flex: 1; min-width: 0; }
  .history-amount { font-size: 14px; font-weight: 600; font-family: var(--mono); color: var(--white); }
  .history-time { font-size: 10px; color: var(--gray); margin-top: 2px; }

  /* CALCULATOR */
  .calc-header {
    display: flex; align-items: center; gap: 14px;
    margin-bottom: 24px;
  }

  .back-btn {
    width: 40px; height: 40px;
    border-radius: 12px;
    background: var(--card-bg);
    border: 1px solid var(--border);
    color: var(--white);
    font-size: 18px;
    cursor: pointer;
    display: flex; align-items: center; justify-content: center;
    transition: all 0.2s;
  }

  .back-btn:hover { border-color: var(--teal); color: var(--teal); }

  .calc-title { font-size: 20px; font-weight: 700; }
  .calc-subtitle { font-size: 12px; color: var(--gray); margin-top: 2px; }

  .input-group { margin-bottom: 18px; }

  .input-label {
    font-size: 11px; font-weight: 700;
    letter-spacing: 1px; text-transform: uppercase;
    color: var(--teal-light);
    margin-bottom: 8px;
    display: block;
  }

  .input-wrap {
    position: relative;
    display: flex; align-items: center;
  }

  .input-prefix {
    position: absolute; left: 14px;
    font-size: 13px; font-weight: 600;
    color: var(--gray); font-family: var(--mono);
  }

  .tax-input {
    width: 100%;
    background: var(--card-bg);
    border: 1.5px solid var(--border);
    border-radius: 14px;
    padding: 16px 16px 16px 50px;
    font-size: 18px; font-weight: 600;
    font-family: var(--mono);
    color: var(--white);
    outline: none;
    transition: border-color 0.2s;
    -webkit-appearance: none;
  }

  .tax-input:focus { border-color: var(--teal); box-shadow: 0 0 0 3px var(--teal-glow); }
  .tax-input::placeholder { color: var(--gray-dim); font-weight: 400; font-size: 15px; }

  .vat-toggle {
    display: grid; grid-template-columns: 1fr 1fr;
    gap: 10px; margin-bottom: 18px;
  }

  .toggle-btn {
    padding: 12px;
    border-radius: 12px;
    border: 1.5px solid var(--border);
    background: transparent;
    color: var(--gray);
    font-family: var(--font);
    font-size: 13px; font-weight: 600;
    cursor: pointer;
    transition: all 0.2s;
  }

  .toggle-btn.active {
    background: var(--teal-glow);
    border-color: var(--teal);
    color: var(--teal-light);
  }

  .calc-btn {
    width: 100%;
    background: linear-gradient(135deg, var(--teal), #0f766e);
    border: none;
    border-radius: 16px;
    padding: 18px;
    font-size: 16px; font-weight: 700;
    font-family: var(--font);
    color: white;
    cursor: pointer;
    transition: all 0.2s;
    box-shadow: 0 8px 24px var(--teal-glow);
    margin-top: 8px;
  }

  .calc-btn:hover { transform: translateY(-1px); box-shadow: 0 12px 32px rgba(13,148,136,0.4); }
  .calc-btn:active { transform: scale(0.99); }

  /* RESULTS */
  .result-card {
    background: linear-gradient(135deg, var(--navy-mid), var(--navy-light));
    border: 1px solid var(--teal);
    border-radius: 20px;
    padding: 24px;
    margin-bottom: 16px;
    box-shadow: 0 0 40px var(--teal-glow);
    animation: slideIn 0.3s ease;
  }

  @keyframes slideIn {
    from { opacity: 0; transform: translateY(16px); }
    to { opacity: 1; transform: translateY(0); }
  }

  .result-header {
    display: flex; align-items: center; justify-content: space-between;
    margin-bottom: 20px;
  }

  .result-title { font-size: 13px; font-weight: 700; color: var(--teal-light); letter-spacing: 1px; text-transform: uppercase; }

  .result-row {
    display: flex; justify-content: space-between; align-items: center;
    padding: 11px 0;
    border-bottom: 1px solid rgba(255,255,255,0.05);
  }

  .result-row:last-child { border-bottom: none; }

  .result-key { font-size: 13px; color: var(--gray); }
  .result-val { font-size: 14px; font-weight: 600; font-family: var(--mono); color: var(--white); }
  .result-val.highlight { color: var(--teal-light); font-size: 16px; }
  .result-val.red { color: var(--red); }
  .result-val.green { color: var(--emerald); }

  .result-net {
    background: rgba(16,185,129,0.08);
    border: 1px solid rgba(16,185,129,0.2);
    border-radius: 12px;
    padding: 16px;
    margin-top: 16px;
    display: flex; justify-content: space-between; align-items: center;
  }

  .net-label { font-size: 12px; font-weight: 700; color: var(--emerald); letter-spacing: 0.5px; text-transform: uppercase; }
  .net-val { font-size: 22px; font-weight: 800; font-family: var(--mono); color: var(--emerald); }

  .action-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 14px; }

  .btn-secondary {
    background: transparent;
    border: 1.5px solid var(--border);
    border-radius: 12px;
    padding: 14px;
    font-size: 13px; font-weight: 600;
    font-family: var(--font);
    color: var(--gray);
    cursor: pointer;
    transition: all 0.2s;
  }

  .btn-secondary:hover { border-color: var(--teal); color: var(--teal-light); }

  .btn-save {
    background: linear-gradient(135deg, #1e3a5f, #1A3A5C);
    border: 1.5px solid var(--teal);
    border-radius: 12px;
    padding: 14px;
    font-size: 13px; font-weight: 700;
    font-family: var(--font);
    color: var(--teal-light);
    cursor: pointer;
    transition: all 0.2s;
    display: flex; align-items: center; justify-content: center; gap: 6px;
  }

  .btn-save:hover { background: var(--teal-glow); }

  /* REPORT */
  .report-container {
    background: var(--card-bg);
    border: 1px solid var(--border);
    border-radius: 20px;
    padding: 24px;
    margin-bottom: 16px;
  }

  .report-logo-row {
    display: flex; align-items: center; justify-content: space-between;
    margin-bottom: 20px; padding-bottom: 16px;
    border-bottom: 1px solid var(--border);
  }

  .report-title { font-size: 16px; font-weight: 700; }
  .report-date { font-size: 11px; color: var(--gray); font-family: var(--mono); }

  .report-row {
    display: flex; justify-content: space-between;
    padding: 9px 0;
    border-bottom: 1px solid rgba(255,255,255,0.04);
    font-size: 13px;
  }

  .report-key { color: var(--gray); }
  .report-val { font-weight: 600; font-family: var(--mono); }

  /* NATIVE AD */
  .ad-container {
    border: 1.5px dashed rgba(148,163,184,0.2);
    border-radius: 14px;
    padding: 16px;
    text-align: center;
    margin-bottom: 20px;
    background: rgba(255,255,255,0.02);
  }

  .ad-label { font-size: 9px; letter-spacing: 1.5px; text-transform: uppercase; color: var(--gray-dim); margin-bottom: 8px; }
  .ad-content { font-size: 12px; color: var(--gray); }
  .ad-cta { font-size: 11px; color: var(--teal-light); margin-top: 4px; font-weight: 600; cursor: pointer; }

  /* INTERSTITIAL AD */
  .interstitial-overlay {
    position: fixed; inset: 0;
    background: rgba(10,22,40,0.95);
    backdrop-filter: blur(20px);
    z-index: 999;
    display: flex; align-items: center; justify-content: center;
    padding: 20px;
    animation: fadeIn 0.25s ease;
  }

  @keyframes fadeIn {
    from { opacity: 0; }
    to { opacity: 1; }
  }

  .interstitial-card {
    background: var(--navy-mid);
    border: 1px solid var(--border);
    border-radius: 24px;
    padding: 32px 24px;
    width: 100%; max-width: 360px;
    text-align: center;
  }

  .interstitial-title { font-size: 18px; font-weight: 700; margin-bottom: 8px; }
  .interstitial-sub { font-size: 13px; color: var(--gray); margin-bottom: 24px; line-height: 1.6; }
  .interstitial-close {
    font-size: 10px; color: var(--gray-dim);
    cursor: pointer; margin-top: 16px;
    letter-spacing: 0.5px;
  }
  .interstitial-close:hover { color: var(--gray); }

  /* BOTTOM NAV */
  .bottom-nav {
    position: fixed; bottom: 0; left: 0; right: 0;
    background: rgba(10,22,40,0.97);
    backdrop-filter: blur(20px);
    border-top: 1px solid var(--border);
    display: flex;
    z-index: 100;
    padding-bottom: env(safe-area-inset-bottom, 0);
  }

  .nav-item {
    flex: 1; padding: 12px 8px 10px;
    display: flex; flex-direction: column;
    align-items: center; gap: 4px;
    cursor: pointer;
    border: none; background: none;
    color: var(--gray-dim);
    transition: color 0.2s;
    font-family: var(--font);
    -webkit-tap-highlight-color: transparent;
  }

  .nav-item.active { color: var(--teal-light); }
  .nav-icon { font-size: 20px; }
  .nav-label { font-size: 9px; font-weight: 600; letter-spacing: 0.5px; text-transform: uppercase; }

  .pb-nav { padding-bottom: 80px; }

  .empty-state { text-align: center; padding: 40px 20px; color: var(--gray); }
  .empty-emoji { font-size: 40px; margin-bottom: 12px; }
  .empty-text { font-size: 14px; }
`;

// ============================================================
// COMPONENTS
// ============================================================

const taxTypes = [
  { id: "paye", label: "PAYE", emoji: "👔", rate: "Tiered 10–35%", accent: "#10B981", gradientVar: "linear-gradient(135deg,#10B981,#059669)" },
  { id: "tot", label: "Turnover Tax", emoji: "🏪", rate: "3% of sales", accent: "#F59E0B", gradientVar: "linear-gradient(135deg,#F59E0B,#D97706)" },
  { id: "rental", label: "Rental Tax", emoji: "🏠", rate: "7.5% gross rent", accent: "#818CF8", gradientVar: "linear-gradient(135deg,#818CF8,#6366F1)" },
  { id: "vat", label: "VAT", emoji: "🧾", rate: "16% / 8% fuel", accent: "#EF4444", gradientVar: "linear-gradient(135deg,#EF4444,#DC2626)" },
];

function Header() {
  return (
    <header className="header">
      <div className="header-logo">
        <div className="logo-icon">K</div>
        <span>KenTax<span style={{ color: "var(--teal-light)" }}>Pro</span></span>
      </div>
      <div className="header-badge">2026 RATES</div>
    </header>
  );
}

function DeadlineCard() {
  const [cd, setCd] = useState(getDeadlineCountdown);

  useEffect(() => {
    const t = setInterval(() => setCd(getDeadlineCountdown()), 60000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="deadline-card">
      <div className="deadline-label">KRA Monthly Deadline — 20th</div>
      <div className="deadline-countdown">
        <div className="countdown-unit">
          <div className={`countdown-num ${cd.urgent ? "urgent" : ""}`}>{String(cd.days).padStart(2, "0")}</div>
          <div className="countdown-label">Days</div>
        </div>
        <div className="countdown-sep">:</div>
        <div className="countdown-unit">
          <div className={`countdown-num ${cd.urgent ? "urgent" : ""}`}>{String(cd.hours).padStart(2, "0")}</div>
          <div className="countdown-label">Hours</div>
        </div>
        <div className="countdown-sep">:</div>
        <div className="countdown-unit">
          <div className={`countdown-num ${cd.urgent ? "urgent" : ""}`}>{String(cd.mins).padStart(2, "0")}</div>
          <div className="countdown-label">Mins</div>
        </div>
      </div>
      <div className="deadline-sub">
        {cd.urgent ? "⚠️ Deadline approaching! File PAYE, TOT & VAT returns now." : "File PAYE, TOT & VAT returns before the 20th to avoid penalties."}
      </div>
    </div>
  );
}

function Dashboard({ dispatch }) {
  return (
    <div className="pb-nav">
      <DeadlineCard />
      <div className="section-title">Tax Calculators</div>
      <div className="tax-grid">
        {taxTypes.map((t) => (
          <div
            key={t.id}
            className="tax-card"
            style={{ "--accent-gradient": t.gradientVar }}
            onClick={() => dispatch({ type: "SET_TAB", tab: t.id })}
          >
            <div className="card-emoji">{t.emoji}</div>
            <div className="card-title">{t.label}</div>
            <div className="card-rate">{t.rate}</div>
            <div className="card-arrow">→</div>
          </div>
        ))}
      </div>
      <div className="section-title">Quick Facts</div>
      {[
        ["Personal Relief", "KES 2,400 / month"],
        ["SHIF Rate", "2.75% of gross"],
        ["NSSF Tier I Max", "KES 420 employee"],
        ["TOT Threshold", "KES 1M – 25M p.a."],
      ].map(([k, v]) => (
        <div key={k} className="history-item">
          <div className="history-info">
            <div style={{ fontSize: 13, fontWeight: 600 }}>{k}</div>
          </div>
          <div style={{ fontSize: 13, fontFamily: "var(--mono)", color: "var(--teal-light)", fontWeight: 600 }}>{v}</div>
        </div>
      ))}
    </div>
  );
}

function PAYECalculator({ dispatch }) {
  const [gross, setGross] = useState("");
  const [result, setResult] = useState(null);
  const [showReport, setShowReport] = useState(false);

  const calculate = () => {
    if (!gross) return;
    setResult(computePAYE(gross));
    setShowReport(false);
  };

  const save = () => {
    if (!result) return;
    dispatch({ type: "SAVE_CALCULATION", payload: { type: "paye", label: "PAYE", data: result, summary: `Gross: ${fmt(result.grossSalary)} → Net: ${fmt(result.netPay)}` } });
  };

  return (
    <div className="pb-nav">
      <div className="calc-header">
        <button className="back-btn" onClick={() => dispatch({ type: "SET_TAB", tab: "dashboard" })}>←</button>
        <div>
          <div className="calc-title">👔 PAYE Calculator</div>
          <div className="calc-subtitle">Pay As You Earn — 2026 Kenyan Tiers</div>
        </div>
      </div>
      <div className="input-group">
        <label className="input-label">Gross Monthly Salary</label>
        <div className="input-wrap">
          <span className="input-prefix">KES</span>
          <input
            className="tax-input"
            type="number"
            placeholder="e.g. 85,000"
            value={gross}
            onChange={(e) => setGross(e.target.value)}
          />
        </div>
      </div>
      <button className="calc-btn" onClick={calculate}>Calculate PAYE →</button>

      {result && (
        <>
          <div style={{ height: 20 }} />
          <div className="result-card">
            <div className="result-header">
              <div className="result-title">Calculation Result</div>
              <div style={{ fontSize: 11, color: "var(--gray)", fontFamily: "var(--mono)" }}>{new Date().toLocaleDateString("en-KE")}</div>
            </div>

            {[
              ["Gross Salary", fmt(result.grossSalary), ""],
              ["NSSF (Employee)", fmt(result.nssfEmployee), "red"],
              ["SHIF (2.75%)", fmt(result.shif), "red"],
              ["PAYE Tax", fmt(result.paye), "red"],
              ["Total Deductions", fmt(result.totalDeductions), "red"],
              ["Effective Tax Rate", `${result.effectiveTaxRate}%`, "highlight"],
            ].map(([k, v, cls]) => (
              <div className="result-row" key={k}>
                <div className="result-key">{k}</div>
                <div className={`result-val ${cls}`}>{v}</div>
              </div>
            ))}

            <div className="result-net">
              <div className="net-label">Net Pay</div>
              <div className="net-val">{fmt(result.netPay)}</div>
            </div>
          </div>

          <div className="action-row">
            <button className="btn-secondary" onClick={() => setShowReport(!showReport)}>📄 {showReport ? "Hide" : "Generate"} Report</button>
            <button className="btn-save" onClick={save}>💾 Save Calc</button>
          </div>

          {showReport && (
            <div className="report-container" style={{ marginTop: 16 }}>
              <div className="report-logo-row">
                <div>
                  <div className="report-title">PAYE Tax Report</div>
                  <div className="report-date">{new Date().toLocaleString("en-KE")}</div>
                </div>
                <div style={{ fontSize: 20 }}>📋</div>
              </div>
              {[
                ["Gross Salary", fmt(result.grossSalary)],
                ["NSSF Deduction", fmt(result.nssfEmployee)],
                ["SHIF (2.75%)", fmt(result.shif)],
                ["Gross Tax Liability", fmt(result.paye + TAX_CONFIG.PERSONAL_RELIEF)],
                ["Personal Relief", fmt(TAX_CONFIG.PERSONAL_RELIEF)],
                ["Net PAYE", fmt(result.paye)],
                ["Total Deductions", fmt(result.totalDeductions)],
                ["Net Pay", fmt(result.netPay)],
                ["Effective Rate", `${result.effectiveTaxRate}%`],
              ].map(([k, v]) => (
                <div className="report-row" key={k}>
                  <div className="report-key">{k}</div>
                  <div className="report-val" style={{ color: k === "Net Pay" ? "var(--emerald)" : "var(--white)" }}>{v}</div>
                </div>
              ))}
              <div style={{ marginTop: 16, fontSize: 10, color: "var(--gray-dim)", lineHeight: 1.6 }}>
                Computed per Kenya Revenue Authority 2026 rates. NSSF per NSSF Act 2013 (Tier I & II). SHIF at 2.75%. Personal Relief KES 2,400/month.
              </div>
            </div>
          )}

          <NativeAd />
        </>
      )}
    </div>
  );
}

function TOTCalculator({ dispatch }) {
  const [sales, setSales] = useState("");
  const [result, setResult] = useState(null);

  const calculate = () => { if (sales) setResult(computeTOT(sales)); };
  const save = () => {
    if (!result) return;
    dispatch({ type: "SAVE_CALCULATION", payload: { type: "tot", label: "TOT", data: result, summary: `Sales: ${fmt(result.grossSales)} → TOT: ${fmt(result.totPayable)}` } });
  };

  return (
    <div className="pb-nav">
      <div className="calc-header">
        <button className="back-btn" onClick={() => dispatch({ type: "SET_TAB", tab: "dashboard" })}>←</button>
        <div>
          <div className="calc-title">🏪 Turnover Tax</div>
          <div className="calc-subtitle">TOT — 3% of Gross Monthly Sales</div>
        </div>
      </div>
      <div className="input-group">
        <label className="input-label">Gross Monthly Sales</label>
        <div className="input-wrap">
          <span className="input-prefix">KES</span>
          <input className="tax-input" type="number" placeholder="e.g. 500,000" value={sales} onChange={(e) => setSales(e.target.value)} />
        </div>
      </div>
      <button className="calc-btn" style={{ background: "linear-gradient(135deg, #D97706, #B45309)" }} onClick={calculate}>Calculate TOT →</button>

      {result && (
        <>
          <div style={{ height: 20 }} />
          <div className="result-card" style={{ borderColor: "#F59E0B", boxShadow: "0 0 40px rgba(245,158,11,0.15)" }}>
            <div className="result-header"><div className="result-title" style={{ color: "#FCD34D" }}>TOT Result</div></div>
            {[
              ["Gross Monthly Sales", fmt(result.grossSales), ""],
              ["TOT Rate", "3%", "highlight"],
              ["TOT Payable", fmt(result.totPayable), "red"],
              ["Net After TOT", fmt(result.netAfterTOT), "green"],
            ].map(([k, v, cls]) => (
              <div className="result-row" key={k}><div className="result-key">{k}</div><div className={`result-val ${cls}`}>{v}</div></div>
            ))}
            <div className="result-net" style={{ background: "rgba(245,158,11,0.08)", borderColor: "rgba(245,158,11,0.2)" }}>
              <div className="net-label" style={{ color: "#F59E0B" }}>TOT Due</div>
              <div className="net-val" style={{ color: "#F59E0B" }}>{fmt(result.totPayable)}</div>
            </div>
          </div>
          <div className="action-row">
            <div />
            <button className="btn-save" onClick={save}>💾 Save Calc</button>
          </div>
          <NativeAd />
        </>
      )}
    </div>
  );
}

function RentalCalculator({ dispatch }) {
  const [rent, setRent] = useState("");
  const [result, setResult] = useState(null);

  const calculate = () => { if (rent) setResult(computeRentalTax(rent)); };
  const save = () => {
    if (!result) return;
    dispatch({ type: "SAVE_CALCULATION", payload: { type: "rental", label: "Rental", data: result, summary: `Rent: ${fmt(result.grossRent)} → Tax: ${fmt(result.taxPayable)}` } });
  };

  return (
    <div className="pb-nav">
      <div className="calc-header">
        <button className="back-btn" onClick={() => dispatch({ type: "SET_TAB", tab: "dashboard" })}>←</button>
        <div>
          <div className="calc-title">🏠 Rental Income Tax</div>
          <div className="calc-subtitle">7.5% Residential Rental Tax</div>
        </div>
      </div>
      <div className="input-group">
        <label className="input-label">Gross Monthly Rent</label>
        <div className="input-wrap">
          <span className="input-prefix">KES</span>
          <input className="tax-input" type="number" placeholder="e.g. 80,000" value={rent} onChange={(e) => setRent(e.target.value)} />
        </div>
      </div>
      <button className="calc-btn" style={{ background: "linear-gradient(135deg, #6366F1, #4F46E5)" }} onClick={calculate}>Calculate Rental Tax →</button>

      {result && (
        <>
          <div style={{ height: 20 }} />
          <div className="result-card" style={{ borderColor: "#818CF8", boxShadow: "0 0 40px rgba(99,102,241,0.15)" }}>
            <div className="result-header"><div className="result-title" style={{ color: "#A5B4FC" }}>Rental Tax Result</div></div>
            {[
              ["Gross Monthly Rent", fmt(result.grossRent), ""],
              ["Tax Rate", "7.5%", "highlight"],
              ["Tax Payable", fmt(result.taxPayable), "red"],
              ["Net Rent Income", fmt(result.netRent), "green"],
            ].map(([k, v, cls]) => (
              <div className="result-row" key={k}><div className="result-key">{k}</div><div className={`result-val ${cls}`}>{v}</div></div>
            ))}
          </div>
          <div className="action-row">
            <div />
            <button className="btn-save" onClick={save}>💾 Save Calc</button>
          </div>
          <NativeAd />
        </>
      )}
    </div>
  );
}

function VATCalculator({ dispatch }) {
  const [amount, setAmount] = useState("");
  const [vatType, setVatType] = useState("standard");
  const [result, setResult] = useState(null);

  const calculate = () => { if (amount) setResult(computeVAT(amount, vatType)); };
  const save = () => {
    if (!result) return;
    dispatch({ type: "SAVE_CALCULATION", payload: { type: "vat", label: "VAT", data: result, summary: `Pre-tax: ${fmt(result.preTaxAmount)} → VAT: ${fmt(result.vatAmount)}` } });
  };

  return (
    <div className="pb-nav">
      <div className="calc-header">
        <button className="back-btn" onClick={() => dispatch({ type: "SET_TAB", tab: "dashboard" })}>←</button>
        <div>
          <div className="calc-title">🧾 VAT Calculator</div>
          <div className="calc-subtitle">Standard 16% / Fuel 8%</div>
        </div>
      </div>
      <div className="section-title" style={{ marginBottom: 10 }}>VAT Type</div>
      <div className="vat-toggle">
        <button className={`toggle-btn ${vatType === "standard" ? "active" : ""}`} onClick={() => setVatType("standard")}>Standard 16%</button>
        <button className={`toggle-btn ${vatType === "fuel" ? "active" : ""}`} onClick={() => setVatType("fuel")}>Fuel 8%</button>
      </div>
      <div className="input-group">
        <label className="input-label">Pre-Tax Amount</label>
        <div className="input-wrap">
          <span className="input-prefix">KES</span>
          <input className="tax-input" type="number" placeholder="e.g. 10,000" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
      </div>
      <button className="calc-btn" style={{ background: "linear-gradient(135deg, #EF4444, #B91C1C)" }} onClick={calculate}>Calculate VAT →</button>

      {result && (
        <>
          <div style={{ height: 20 }} />
          <div className="result-card" style={{ borderColor: "#EF4444", boxShadow: "0 0 40px rgba(239,68,68,0.1)" }}>
            <div className="result-header"><div className="result-title" style={{ color: "#FCA5A5" }}>VAT Result</div></div>
            {[
              ["Pre-Tax Amount", fmt(result.preTaxAmount), ""],
              ["VAT Rate", `${result.rate}%`, "highlight"],
              ["VAT Amount", fmt(result.vatAmount), "red"],
              ["Total (Inc. VAT)", fmt(result.totalWithVAT), "green"],
            ].map(([k, v, cls]) => (
              <div className="result-row" key={k}><div className="result-key">{k}</div><div className={`result-val ${cls}`}>{v}</div></div>
            ))}
          </div>
          <div className="action-row">
            <div />
            <button className="btn-save" onClick={save}>💾 Save Calc</button>
          </div>
          <NativeAd />
        </>
      )}
    </div>
  );
}

function HistoryScreen({ history, dispatch }) {
  const badgeClass = { paye: "badge-paye", tot: "badge-tot", rental: "badge-rental", vat: "badge-vat" };

  return (
    <div className="pb-nav">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <div className="calc-title">📁 Saved Calculations</div>
        {history.length > 0 && (
          <button className="btn-secondary" style={{ padding: "8px 14px", fontSize: 11 }} onClick={() => dispatch({ type: "CLEAR_HISTORY" })}>Clear All</button>
        )}
      </div>

      {history.length === 0 ? (
        <div className="empty-state">
          <div className="empty-emoji">📭</div>
          <div className="empty-text">No saved calculations yet.<br />Run a calculation and press Save.</div>
        </div>
      ) : (
        history.map((h) => (
          <div className="history-item" key={h.id}>
            <div className={`history-badge ${badgeClass[h.type] || "badge-vat"}`}>{h.label}</div>
            <div className="history-info">
              <div className="history-amount">{h.summary}</div>
              <div className="history-time">{h.savedAt}</div>
            </div>
          </div>
        ))
      )}
    </div>
  );
}

function NativeAd() {
  return (
    <div className="ad-container">
      <div className="ad-label">Sponsored</div>
      <div className="ad-content">📊 KRA iTax Filing Made Easy — File returns in minutes</div>
      <div className="ad-cta">Learn more →</div>
    </div>
  );
}

function InterstitialAd({ dispatch }) {
  const [countdown, setCountdown] = useState(5);

  useEffect(() => {
    if (countdown <= 0) { dispatch({ type: "DISMISS_AD" }); return; }
    const t = setTimeout(() => setCountdown(c => c - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown]);

  return (
    <div className="interstitial-overlay">
      <div className="interstitial-card">
        <div style={{ fontSize: 40, marginBottom: 16 }}>💼</div>
        <div className="interstitial-title">Calculation Saved!</div>
        <div className="interstitial-sub">
          Keep your tax records organised with KenTax Pro. Consider upgrading for unlimited history, PDF exports, and real-time KRA rate alerts.
        </div>
        <div style={{ background: "var(--teal-glow)", border: "1px solid var(--teal)", borderRadius: 12, padding: "16px 24px", fontSize: 12, color: "var(--gray)", marginTop: 4 }}>
          🎯 Ad Placement — Premium Partner Slot
        </div>
        <div className="interstitial-close" onClick={() => dispatch({ type: "DISMISS_AD" })}>
          {countdown > 0 ? `Skip in ${countdown}s` : "✕ Close"}
        </div>
      </div>
    </div>
  );
}

function BottomNav({ active, dispatch }) {
  const items = [
    { id: "dashboard", icon: "🏠", label: "Home" },
    { id: "paye", icon: "👔", label: "PAYE" },
    { id: "history", icon: "📁", label: "History" },
  ];
  return (
    <nav className="bottom-nav">
      {items.map((i) => (
        <button key={i.id} className={`nav-item ${active === i.id ? "active" : ""}`} onClick={() => dispatch({ type: "SET_TAB", tab: i.id })}>
          <span className="nav-icon">{i.icon}</span>
          <span className="nav-label">{i.label}</span>
        </button>
      ))}
    </nav>
  );
}

// ============================================================
// ROOT APP
// ============================================================

export default function App() {
  const [state, dispatch] = useReducer(reducer, initialState);

  const renderScreen = () => {
    switch (state.activeTab) {
      case "dashboard": return <Dashboard dispatch={dispatch} />;
      case "paye": return <PAYECalculator dispatch={dispatch} />;
      case "tot": return <TOTCalculator dispatch={dispatch} />;
      case "rental": return <RentalCalculator dispatch={dispatch} />;
      case "vat": return <VATCalculator dispatch={dispatch} />;
      case "history": return <HistoryScreen history={state.calculationHistory} dispatch={dispatch} />;
      default: return <Dashboard dispatch={dispatch} />;
    }
  };

  return (
    <>
      <style>{styles}</style>
      <div className="app">
        <Header />
        <div className="content">{renderScreen()}</div>
        <BottomNav active={state.activeTab} dispatch={dispatch} />
        {state.adTrigger && <InterstitialAd dispatch={dispatch} />}
      </div>
    </>
  );
}
