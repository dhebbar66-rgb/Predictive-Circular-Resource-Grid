import React, { useState, useMemo } from 'react';
import { 
  Zap, Droplet, Trash2, IndianRupee, Leaf, Activity, Wifi, WifiOff, 
  AlertTriangle, ShieldCheck, CheckCircle, Calendar, RefreshCw, Download, 
  ShoppingCart, Award, User, Layers, Cpu, Wrench, Send, Search, Bell,
  BarChart2, Lock, EyeOff, Server, Clock, ChevronRight
} from 'lucide-react';
import { 
  AreaChart, Area, LineChart, Line, BarChart, Bar, XAxis, YAxis, 
  CartesianGrid, Tooltip, ResponsiveContainer, Legend, Cell 
} from 'recharts';

// --- MOCK HISTORICAL DATA GENERATOR (14 Days, 3 Core Resources, 4 Buildings) ---
const BUILDINGS = ["Hostel Block A", "Academic Block 2", "Central Cafeteria", "Research Labs"];

const generateMockData = () => {
  const data = [];
  const now = new Date();
  
  for (let i = 168; i >= 0; i -= 2) {
    const timestamp = new Date(now.getTime() - i * 3600 * 1000);
    const hour = timestamp.getHours();
    const timeStr = timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', month: 'short', day: 'numeric' });

    BUILDINGS.forEach(bld => {
      let baseP = 25, baseW = 100, baseF = 8;
      if (bld === "Academic Block 2") {
        baseP = (hour >= 8 && hour <= 18) ? 45 : 12;
        baseW = (hour >= 8 && hour <= 18) ? 90 : 25;
        baseF = (hour >= 8 && hour <= 18) ? 5 : 1;
      } else if (bld === "Central Cafeteria") {
        baseP = [12, 13, 19, 20].includes(hour) ? 55 : 15;
        baseW = [12, 13, 19, 20].includes(hour) ? 240 : 45;
        baseF = [12, 13, 19, 20].includes(hour) ? 38 : 3;
      } else if (bld === "Research Labs") {
        baseP = 42; baseW = 65; baseF = 4;
      } else { // Hostel Block A
        baseP = (hour >= 7 && hour <= 23) ? 32 : 18;
        baseW = (hour >= 6 && hour <= 9) || (hour >= 20 && hour <= 23) ? 210 : 55;
        baseF = [8, 13, 20].includes(hour) ? 18 : 3;
      }

      data.push({
        timestamp: timeStr,
        rawTime: timestamp,
        building: bld,
        power_kw: Math.max(2, parseFloat((baseP + (Math.sin(hour) * 4) + (Math.random() * 3 - 1.5)).toFixed(1))),
        water_liters: Math.max(5, Math.round(baseW + (Math.cos(hour) * 15) + (Math.random() * 10 - 5))),
        waste_kg: Math.max(0.2, parseFloat((baseF + (Math.random() * 2 - 1)).toFixed(1)))
      });
    });
  }
  return data;
};

const INITIAL_DATA = generateMockData();

export default function App() {
  // --- STATE CONTROLLERS ---
  const [activeTab, setActiveTab] = useState('trends');
  const [selectedBuilding, setSelectedBuilding] = useState('All Buildings');
  const [demoPreset, setDemoPreset] = useState('Normal Operations');
  const [isOffline, setIsOffline] = useState(false);
  const [offlineBufferCount, setOfflineBufferCount] = useState(142);
  
  // Hardware Simulation Controls
  const [simPower, setSimPower] = useState(34.2);
  const [simWater, setSimWater] = useState(145);
  const [simWaste, setSimWaste] = useState(12.4);
  const [camStatus, setCamStatus] = useState(true);
  const [flowStatus, setFlowStatus] = useState(true);
  const [ctStatus, setCtStatus] = useState(true);

  // Student Green Credit Balance
  const [studentCredits, setStudentCredits] = useState(870);
  const [cartItems, setCartItems] = useState([]);
  
  // Selected Waste Vision Simulator Stream
  const [visionStream, setVisionStream] = useState('Mess Hall Food Scrapings');

  // Valve Registry State
  const [valves, setValves] = useState([
    { id: "V-101", building: "Hostel Block A", location: "Restroom Cluster B", install: "2024-01-15", expiry: "2026-10-28", status: "CRITICAL" },
    { id: "V-102", building: "Academic Block 2", location: "Main Riser Pipe", install: "2025-05-10", expiry: "2027-05-10", status: "GOOD" },
    { id: "V-103", building: "Central Cafeteria", location: "Kitchen Supply Line", install: "2024-11-01", expiry: "2026-11-15", status: "WARNING" },
    { id: "V-104", building: "Research Labs", location: "Sub-Assembly 02", install: "2025-02-18", expiry: "2027-08-20", status: "GOOD" }
  ]);
  const [newValve, setNewValve] = useState({ id: 'V-105', building: 'Hostel Block A', location: '', expiry: '' });

  // WhatsApp Alert Simulation
  const [dispatchSent, setDispatchSent] = useState(false);

  // --- PRESET SCENARIO HANDLER ---
  const handlePresetChange = (preset) => {
    setDemoPreset(preset);
    if (preset === "2 AM Water Leak (Hostel Block A)") {
      setSimWater(420); setSimPower(22.5); setSimWaste(3.1);
      setSelectedBuilding("Hostel Block A"); setIsOffline(false);
    } else if (preset === "Mess Food Waste Spike (Cafeteria)") {
      setSimWaste(48.2); setSimPower(38.0); setSimWater(180);
      setSelectedBuilding("Central Cafeteria"); setIsOffline(false);
    } else if (preset === "Academic Power Surge (Block 2)") {
      setSimPower(88.4); setSimWater(95); setSimWaste(2.1);
      setSelectedBuilding("Academic Block 2"); setIsOffline(false);
    } else if (preset === "Network Outage & Offline Buffering") {
      setIsOffline(true); setOfflineBufferCount(189);
      setSimPower(28.0); setSimWater(120); setSimWaste(5.0);
    } else {
      setSimPower(34.2); setSimWater(145); simWaste(12.4);
      setIsOffline(false);
    }
  };

  // --- OVERLOAD THRESHOLD CHECKS ---
  const POWER_LIMIT = 75.0, WATER_LIMIT = 350, WASTE_LIMIT = 35.0;
  const isPowerOverload = simPower > POWER_LIMIT;
  const isWaterOverload = simWater > WATER_LIMIT;
  const isWasteOverload = simWaste > WASTE_LIMIT;
  const isEmergency = isPowerOverload || isWaterOverload || isWasteOverload;

  // --- FILTERED DATASETS & METRIC CALCULATIONS ---
  const filteredData = useMemo(() => {
    if (selectedBuilding === "All Buildings") return INITIAL_DATA;
    return INITIAL_DATA.filter(d => d.building === selectedBuilding);
  }, [selectedBuilding]);

  // Aggregate Total Metrics
  const metrics = useMemo(() => {
    const totalPower = filteredData.reduce((acc, curr) => acc + curr.power_kw, 0);
    const totalWater = filteredData.reduce((acc, curr) => acc + curr.water_liters, 0);
    const totalWaste = filteredData.reduce((acc, curr) => acc + curr.waste_kg, 0);

    const kwSaved = Math.round(totalPower * 0.18);
    const waterSaved = Math.round(totalWater * 0.22);
    const wasteSaved = Math.round(totalWaste * 0.28);
    const financialSavings = Math.round((kwSaved * 8.5) + (waterSaved * 0.15) + (wasteSaved * 12.0));
    const carbonOffset = Math.round((kwSaved * 0.82) + (wasteSaved * 1.5));

    return { kwSaved, waterSaved, wasteSaved, financialSavings, carbonOffset };
  }, [filteredData]);

  // Generate 12-Hour Future Projection Overlay Data
  const forecastOverlayData = useMemo(() => {
    const recent = filteredData.slice(-24);
    const projected = [];
    
    recent.forEach((item, idx) => {
      const forecastPower = parseFloat((item.power_kw * (1 + (idx % 3 === 0 ? 0.15 : -0.05))).toFixed(1));
      projected.push({
        timestamp: item.timestamp,
        historicalPower: item.power_kw,
        predictedPower: forecastPower,
        upperBound: parseFloat((item.power_kw * 1.35).toFixed(1)),
        water: item.water_liters,
        waste: item.waste_kg
      });
    });
    return projected;
  }, [filteredData]);

  // Handle Store Purchases
  const handleCheckout = () => {
    const totalCost = cartItems.reduce((sum, item) => sum + item.cost, 0);
    if (totalCost === 0) return;
    if (studentCredits >= totalCost) {
      setStudentCredits(prev => prev - totalCost);
      setCartItems([]);
    }
  };

  const toggleCartItem = (item) => {
    if (cartItems.some(i => i.id === item.id)) {
      setCartItems(cartItems.filter(i => i.id !== item.id));
    } else {
      setCartItems([...cartItems, item]);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans flex flex-col antialiased selection:bg-emerald-500 selection:text-slate-950">
      
      {/* --------------------------------------------------------- */}
      {/* TOP HEADER & LIVE CAMPUS STATUS MATRIX                    */}
      {/* --------------------------------------------------------- */}
      <header className="bg-slate-900/80 border-b border-slate-800 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            
            {/* Title & Brand */}
            <div className="flex items-center space-x-3">
              <div className="bg-emerald-500/10 border border-emerald-500/30 p-2.5 rounded-xl shadow-lg shadow-emerald-500/10">
                <Activity className="w-6 h-6 text-emerald-400 animate-pulse" />
              </div>
              <div>
                <div className="flex items-center space-x-2">
                  <h1 className="text-xl font-extrabold tracking-tight text-white">
                    Predictive Circular-Resource Grid
                  </h1>
                  <span className="bg-emerald-500/20 text-emerald-300 text-xs font-semibold px-2 py-0.5 rounded-full border border-emerald-500/30">
                    Campus Node v3.2
                  </span>
                </div>
                <p className="text-xs text-slate-400">SRUJANA 2026 • Multi-Building Circular Edge Infrastructure</p>
              </div>
            </div>

            {/* Network Sync & Edge State Badge */}
            <div className="flex items-center space-x-3">
              <button
                onClick={() => { setIsOffline(!isOffline); setOfflineBufferCount(isOffline ? 0 : 189); }}
                className={`flex items-center space-x-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-all ${
                  isOffline 
                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20' 
                    : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
                }`}
              >
                {isOffline ? <WifiOff className="w-4 h-4 text-amber-400" /> : <Wifi className="w-4 h-4 text-emerald-400" />}
                <span>{isOffline ? `OFFLINE BUFFER (${offlineBufferCount} events queued)` : 'ONLINE • LIVE GRID SYNC'}</span>
              </button>
            </div>
          </div>

          {/* Live Building Status Pills */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 pt-3 border-t border-slate-800/60">
            {BUILDINGS.map((bld) => {
              let status = "NORMAL";
              let statusColor = "text-emerald-400 bg-emerald-500/10 border-emerald-500/20";
              
              if (bld === "Central Cafeteria" && simWaste > 35) {
                status = "MEAL PEAK / SPIKE";
                statusColor = "text-amber-400 bg-amber-500/10 border-amber-500/30";
              } else if (bld === "Hostel Block A" && simWater > 350) {
                status = "LEAK ALERT";
                statusColor = "text-rose-400 bg-rose-500/10 border-rose-500/30";
              } else if (bld === "Academic Block 2" && simPower > 75) {
                status = "POWER OVERLOAD";
                statusColor = "text-rose-400 bg-rose-500/10 border-rose-500/30";
              }

              return (
                <div 
                  key={bld} 
                  onClick={() => setSelectedBuilding(bld)}
                  className={`flex items-center justify-between px-3 py-1.5 rounded-lg border text-xs cursor-pointer transition-all ${
                    selectedBuilding === bld 
                      ? 'bg-slate-800 border-emerald-500/50 shadow-md ring-1 ring-emerald-500/30' 
                      : 'bg-slate-900/50 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <span className="font-medium text-slate-300 truncate">{bld}</span>
                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${statusColor}`}>
                    {status}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </header>

      {/* --------------------------------------------------------- */}
      {/* EMERGENCY OVERLOAD ALERT BANNER (If Active)               */}
      {/* --------------------------------------------------------- */}
      {isEmergency && (
        <div className="bg-rose-950/80 border-b border-rose-500/40 px-4 py-3 text-rose-200 backdrop-blur-md animate-fadeIn">
          <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start space-x-3">
              <AlertTriangle className="w-6 h-6 text-rose-400 flex-shrink-0 mt-0.5 animate-bounce" />
              <div>
                <h4 className="font-bold text-sm text-rose-100 uppercase tracking-wide">
                  Emergency System Alert Detected on {selectedBuilding === "All Buildings" ? "Grid" : selectedBuilding}
                </h4>
                <div className="text-xs text-rose-300 mt-0.5 space-y-0.5">
                  {isPowerOverload && <p>⚡ **Electricity Overload:** {simPower} kW exceeds maximum safe baseline (75.0 kW).</p>}
                  {isWaterOverload && <p>💧 **Water Pipe Leak / Surge:** {simWater} L/hr exceeds 2-sigma threshold (350 L/hr).</p>}
                  {isWasteOverload && <p>🍲 **Massive Food Waste Generation:** {simWaste} kg/hr exceeds mess processing bounds (35.0 kg/hr).</p>}
                </div>
              </div>
            </div>
            <div className="flex items-center space-x-2 text-xs">
              <span className="bg-rose-900/60 border border-rose-500/30 px-3 py-1.5 rounded-lg font-mono text-rose-200">
                Confidence: 94.2% • Auto-Dispatched
              </span>
            </div>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------- */}
      {/* MAIN CONTAINER LAYOUT WITH SIDEBAR + TABBED CONTENT      */}
      {/* --------------------------------------------------------- */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex-grow w-full">
        
        {/* TOP KPI CARDS ROW (5 Cards) */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-6">
          
          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 backdrop-blur-sm relative overflow-hidden group hover:border-emerald-500/40 transition-all">
            <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/5 rounded-full blur-2xl group-hover:bg-emerald-500/10 transition-all"></div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Electricity</span>
              <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
                <Zap className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black text-white">{metrics.kwSaved.toLocaleString()} <span className="text-xs font-normal text-slate-400">kWh</span></div>
            <div className="text-[11px] text-emerald-400 mt-1 flex items-center font-medium">
              <span>+18.4% conserved vs prev week</span>
            </div>
          </div>

          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 backdrop-blur-sm relative overflow-hidden group hover:border-cyan-500/40 transition-all">
            <div className="absolute top-0 right-0 w-24 h-24 bg-cyan-500/5 rounded-full blur-2xl group-hover:bg-cyan-500/10 transition-all"></div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Water Conserved</span>
              <div className="p-2 rounded-xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                <Droplet className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black text-white">{metrics.waterSaved.toLocaleString()} <span className="text-xs font-normal text-slate-400">Liters</span></div>
            <div className="text-[11px] text-cyan-400 mt-1 flex items-center font-medium">
              <span>+22.1% leak reduction</span>
            </div>
          </div>

          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 backdrop-blur-sm relative overflow-hidden group hover:border-emerald-500/40 transition-all">
            <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/5 rounded-full blur-2xl group-hover:bg-emerald-500/10 transition-all"></div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Waste Diverted</span>
              <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <Trash2 className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black text-white">{metrics.wasteSaved.toLocaleString()} <span className="text-xs font-normal text-slate-400">kg</span></div>
            <div className="text-[11px] text-emerald-400 mt-1 flex items-center font-medium">
              <span>+28.0% to biogas/recycling</span>
            </div>
          </div>

          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 backdrop-blur-sm relative overflow-hidden group hover:border-emerald-500/40 transition-all">
            <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/5 rounded-full blur-2xl group-hover:bg-emerald-500/10 transition-all"></div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Net Financial ROI</span>
              <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <IndianRupee className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black text-emerald-400">₹{metrics.financialSavings.toLocaleString()}</div>
            <div className="text-[11px] text-slate-400 mt-1 flex items-center">
              <span>Direct campus cost cuts</span>
            </div>
          </div>

          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 backdrop-blur-sm relative overflow-hidden group hover:border-teal-500/40 transition-all col-span-2 lg:col-span-1">
            <div className="absolute top-0 right-0 w-24 h-24 bg-teal-500/5 rounded-full blur-2xl group-hover:bg-teal-500/10 transition-all"></div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Carbon Offset</span>
              <div className="p-2 rounded-xl bg-teal-500/10 text-teal-400 border border-teal-500/20">
                <Leaf className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black text-white">{metrics.carbonOffset.toLocaleString()} <span className="text-xs font-normal text-slate-400">kg CO₂</span></div>
            <div className="text-[11px] text-teal-400 mt-1 flex items-center font-medium">
              <span>Scope 1 & 2 Reduction</span>
            </div>
          </div>

        </div>

        {/* WORKSPACE GRID: SIDEBAR CONTROLLER + MAIN CONTENT */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          
          {/* --------------------------------------------------------- */}
          {/* SIMULATION & JUDGE WALKTHROUGH CONTROLLER (SIDEBAR)       */}
          {/* --------------------------------------------------------- */}
          <div className="lg:col-span-1 bg-slate-900/80 border border-slate-800 rounded-2xl p-5 backdrop-blur-md h-fit space-y-5">
            <div>
              <div className="flex items-center space-x-2 text-emerald-400 mb-1">
                <Cpu className="w-4 h-4" />
                <h3 className="text-xs font-bold uppercase tracking-wider">Judge Walkthrough Panel</h3>
              </div>
              <p className="text-[11px] text-slate-400">Select scenario presets or adjust hardware sliders live.</p>
            </div>

            {/* Scenario Preset Selector */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Scenario Preset</label>
              <select 
                value={demoPreset} 
                onChange={(e) => handlePresetChange(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
              >
                <option value="Normal Operations">Normal Operations</option>
                <option value="2 AM Water Leak (Hostel Block A)">2 AM Water Leak (Hostel A)</option>
                <option value="Mess Food Waste Spike (Cafeteria)">Mess Waste Spike (Cafeteria)</option>
                <option value="Academic Power Surge (Block 2)">Power Surge (Block 2)</option>
                <option value="Network Outage & Offline Buffering">Network Disruption (Offline)</option>
              </select>
            </div>

            {/* Building Focus Selector */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Active Building Filter</label>
              <select 
                value={selectedBuilding} 
                onChange={(e) => setSelectedBuilding(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
              >
                <option value="All Buildings">All Buildings (Campus Grid)</option>
                {BUILDINGS.map(b => <option key={b} value={b}>{b}</option>)}
              </select>
            </div>

            {/* Live Parameter Sliders */}
            <div className="space-y-4 pt-3 border-t border-slate-800">
              <div className="flex justify-between items-center text-xs">
                <span className="font-medium text-slate-300">Live Power Load</span>
                <span className={`font-mono font-bold ${isPowerOverload ? 'text-rose-400' : 'text-emerald-400'}`}>{simPower} kW</span>
              </div>
              <input 
                type="range" min="5" max="100" step="0.5" 
                value={simPower} onChange={(e) => setSimPower(parseFloat(e.target.value))}
                className="w-full accent-emerald-500 bg-slate-950 h-1.5 rounded-lg appearance-none cursor-pointer"
              />

              <div className="flex justify-between items-center text-xs">
                <span className="font-medium text-slate-300">Water Flow Rate</span>
                <span className={`font-mono font-bold ${isWaterOverload ? 'text-rose-400' : 'text-cyan-400'}`}>{simWater} L/hr</span>
              </div>
              <input 
                type="range" min="10" max="500" step="5" 
                value={simWater} onChange={(e) => setSimWater(parseInt(e.target.value))}
                className="w-full accent-cyan-500 bg-slate-950 h-1.5 rounded-lg appearance-none cursor-pointer"
              />

              <div className="flex justify-between items-center text-xs">
                <span className="font-medium text-slate-300">Food Waste Generation</span>
                <span className={`font-mono font-bold ${isWasteOverload ? 'text-rose-400' : 'text-emerald-400'}`}>{simWaste} kg/hr</span>
              </div>
              <input 
                type="range" min="0.5" max="60" step="0.5" 
                value={simWaste} onChange={(e) => setSimWaste(parseFloat(e.target.value))}
                className="w-full accent-emerald-500 bg-slate-950 h-1.5 rounded-lg appearance-none cursor-pointer"
              />
            </div>

            {/* Hardware Health Toggles */}
            <div className="space-y-2 pt-3 border-t border-slate-800">
              <label className="text-xs font-semibold text-slate-300">Component Health Toggles</label>
              
              <div className="flex items-center justify-between text-xs py-1">
                <span className="text-slate-400">USB Waste Vision Cam</span>
                <button 
                  onClick={() => setCamStatus(!camStatus)}
                  className={`px-2 py-0.5 rounded font-mono text-[10px] ${camStatus ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'}`}
                >
                  {camStatus ? 'ONLINE' : 'FAULT'}
                </button>
              </div>

              <div className="flex items-center justify-between text-xs py-1">
                <span className="text-slate-400">Modbus Flow Meters</span>
                <button 
                  onClick={() => setFlowStatus(!flowStatus)}
                  className={`px-2 py-0.5 rounded font-mono text-[10px] ${flowStatus ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'}`}
                >
                  {flowStatus ? 'ONLINE' : 'FAULT'}
                </button>
              </div>

              <div className="flex items-center justify-between text-xs py-1">
                <span className="text-slate-400">CT Energy Clamps</span>
                <button 
                  onClick={() => setCtStatus(!ctStatus)}
                  className={`px-2 py-0.5 rounded font-mono text-[10px] ${ctStatus ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'}`}
                >
                  {ctStatus ? 'ONLINE' : 'FAULT'}
                </button>
              </div>
            </div>

            {/* Hardware Cost Callout Box */}
            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 text-[11px] text-slate-400 space-y-1">
              <div className="text-emerald-400 font-semibold flex items-center justify-between">
                <span>Hardware Budget</span>
                <span className="font-mono">₹12,000 / node</span>
              </div>
              <p className="text-[10px] leading-relaxed">RPi4 (4GB) + USB Cam + Modbus Flow/CT Sensors. Edge processing keeps cloud bandwidth cost at zero.</p>
            </div>

          </div>

          {/* --------------------------------------------------------- */}
          {/* TABBED MAIN DASHBOARD VIEWS (7 TABS)                      */}
          {/* --------------------------------------------------------- */}
          <div className="lg:col-span-3 space-y-4">
            
            {/* TAB NAVIGATION BAR */}
            <div className="flex overflow-x-auto space-x-1 p-1.5 bg-slate-900/80 border border-slate-800 rounded-2xl backdrop-blur-md no-scrollbar">
              {[
                { id: 'trends', label: '12h AI Forecast', icon: BarChart2 },
                { id: 'calendar', label: 'Calendar AI', icon: Calendar },
                { id: 'credits', label: 'Student Mart', icon: Award },
                { id: 'waste', label: 'Waste Vision', icon: Trash2 },
                { id: 'diagnostics', label: 'Edge Hardware', icon: Wrench },
                { id: 'security', label: 'Security & Audit', icon: ShieldCheck },
                { id: 'report', label: 'Executive Report', icon: Download }
              ].map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                      isActive 
                        ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/20 font-bold' 
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* TAB 1: HISTORICAL TRENDS & 12H FORECAST */}
            {activeTab === 'trends' && (
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 backdrop-blur-md space-y-6 animate-fadeIn">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-4">
                  <div>
                    <h2 className="text-base font-bold text-white flex items-center space-x-2">
                      <BarChart2 className="w-4 h-4 text-emerald-400" />
                      <span>12-Hour AI Predictive Demand & $2\sigma$ Anomaly Bounds</span>
                    </h2>
                    <p className="text-xs text-slate-400">Historical logs vs LightGBM projected load across {selectedBuilding}.</p>
                  </div>
                  <div className="flex items-center space-x-2 text-xs font-mono">
                    <span className="px-2 py-1 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
                      Inference Latency: 14ms
                    </span>
                  </div>
                </div>

                {/* Main Forecast Area Chart */}
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={forecastOverlayData}>
                      <defs>
                        <linearGradient id="colorHist" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10B981" stopOpacity={0.4}/>
                          <stop offset="95%" stopColor="#10B981" stopOpacity={0}/>
                        </linearGradient>
                        <linearGradient id="colorPred" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.4}/>
                          <stop offset="95%" stopColor="#F59E0B" stopOpacity={0}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                      <XAxis dataKey="timestamp" stroke="#64748B" fontSize={11} />
                      <YAxis stroke="#64748B" fontSize={11} />
                      <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', borderRadius: '12px', fontSize: '12px' }} />
                      <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} />
                      <Area type="monotone" dataKey="historicalPower" name="Historical Power (kW)" stroke="#10B981" fillOpacity={1} fill="url(#colorHist)" strokeWidth={2} />
                      <Area type="monotone" dataKey="predictedPower" name="12h AI Forecast (kW)" stroke="#F59E0B" strokeDasharray="4 4" fillOpacity={1} fill="url(#colorPred)" strokeWidth={2} />
                      <Line type="monotone" dataKey="upperBound" name="Upper Anomaly Limit (+2σ)" stroke="#EF4444" strokeDasharray="2 2" dot={false} strokeWidth={1.5} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>

                {/* Sub-Metric Water & Waste Line Charts */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-slate-800">
                  <div>
                    <h4 className="text-xs font-bold text-slate-300 mb-2 flex items-center space-x-1.5">
                      <Droplet className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Water Flow Telemetry (L/hr)</span>
                    </h4>
                    <div className="h-40 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={forecastOverlayData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                          <XAxis dataKey="timestamp" stroke="#64748B" fontSize={9} />
                          <YAxis stroke="#64748B" fontSize={9} />
                          <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', borderRadius: '8px', fontSize: '10px' }} />
                          <Line type="monotone" dataKey="water" stroke="#06B6D4" strokeWidth={2} dot={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs font-bold text-slate-300 mb-2 flex items-center space-x-1.5">
                      <Trash2 className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Solid Waste Rate (kg/hr)</span>
                    </h4>
                    <div className="h-40 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={forecastOverlayData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                          <XAxis dataKey="timestamp" stroke="#64748B" fontSize={9} />
                          <YAxis stroke="#64748B" fontSize={9} />
                          <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', borderRadius: '8px', fontSize: '10px' }} />
                          <Line type="monotone" dataKey="waste" stroke="#10B981" strokeWidth={2} dot={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: ACADEMIC CALENDAR AI & SHAP EXPLAINER */}
            {activeTab === 'calendar' && (
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 backdrop-blur-md space-y-6 animate-fadeIn">
                <div className="border-b border-slate-800 pb-4">
                  <h2 className="text-base font-bold text-white flex items-center space-x-2">
                    <Calendar className="w-4 h-4 text-emerald-400" />
                    <span>Academic Calendar Parser & SHAP Explainable AI</span>
                  </h2>
                  <p className="text-xs text-slate-400">Pulls calendar events to adjust demand forecasts and provides feature attribution.</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Calendar Reminders */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">Upcoming High-Consumption Campus Events</h3>
                    
                    <div className="bg-amber-500/10 border border-amber-500/30 p-3.5 rounded-xl space-y-1">
                      <div className="flex justify-between text-xs font-bold text-amber-300">
                        <span>Mid-Semester Examinations</span>
                        <span>Oct 26 - Oct 31</span>
                      </div>
                      <p className="text-[11px] text-slate-300">Expected Load Spike: +35% Power Draw in Academic Block 2 and Library Zones.</p>
                    </div>

                    <div className="bg-cyan-500/10 border border-cyan-500/30 p-3.5 rounded-xl space-y-1">
                      <div className="flex justify-between text-xs font-bold text-cyan-300">
                        <span>Annual Tech Fest & Cultural Meet</span>
                        <span>Nov 05 - Nov 07</span>
                      </div>
                      <p className="text-[11px] text-slate-300">Expected Load Spike: +50% Mess Waste Generation and Hostel Water Demand.</p>
                    </div>

                    {/* WhatsApp Alert Simulator */}
                    <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                      <h4 className="text-xs font-bold text-slate-300 flex items-center space-x-1.5">
                        <Send className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Automated Technician WhatsApp Dispatch Preview</span>
                      </h4>
                      <div className="bg-slate-900 p-3 rounded-lg border border-slate-800 font-mono text-[11px] text-slate-300 space-y-1">
                        <p className="text-emerald-400">[AUTOMATED DISPATCH - 12:42 PM]</p>
                        <p>To: Lead Plumber (Hostel Block A)</p>
                        <p>Alert: Pipe Leak / Continuous Flush Detected</p>
                        <p>Target Valve: V-101 (Sub-valve #3)</p>
                        <p>Est. Loss: 1,800 L/day (₹450/day)</p>
                      </div>
                      <button 
                        onClick={() => setDispatchSent(true)}
                        className={`w-full py-2 rounded-xl text-xs font-bold transition-all ${
                          dispatchSent 
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' 
                            : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                        }`}
                      >
                        {dispatchSent ? '✅ Alert Dispatched via WhatsApp API' : 'Simulate Direct WhatsApp Dispatch'}
                      </button>
                    </div>
                  </div>

                  {/* SHAP Feature Importance */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">SHAP Model Feature Attribution</h3>
                    <p className="text-xs text-slate-400">Why the AI predicts an upcoming +35% power demand surge:</p>
                    
                    <div className="h-64 w-full pt-2">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart layout="vertical" data={[
                          { feature: "Exam Schedule", impact: 48 },
                          { feature: "Historical Baseline", impact: 26 },
                          { feature: "Ambient Temp", impact: 16 },
                          { feature: "Hostel Occupancy", impact: 10 }
                        ]}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                          <XAxis type="number" stroke="#64748B" fontSize={10} />
                          <YAxis type="category" dataKey="feature" stroke="#64748B" fontSize={10} width={110} />
                          <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', borderRadius: '8px', fontSize: '10px' }} />
                          <Bar dataKey="impact" fill="#10B981" radius={[0, 4, 4, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: STUDENT GREEN CREDITS & CAMPUS MART POS */}
            {activeTab === 'credits' && (
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 backdrop-blur-md space-y-6 animate-fadeIn">
                <div className="border-b border-slate-800 pb-4">
                  <h2 className="text-base font-bold text-white flex items-center space-x-2">
                    <Award className="w-4 h-4 text-emerald-400" />
                    <span>Student Monthly Credit Allocation, Fines & Campus Mart System</span>
                  </h2>
                  <p className="text-xs text-slate-400">Individual accountability loop: Every student receives 1,000 credits/month. Fines deduct credits; remaining credits buy real items at the Campus Mart.</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Student Profile & Ledger */}
                  <div className="space-y-4">
                    <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 flex items-center justify-between">
                      <div className="flex items-center space-x-3">
                        <div className="bg-emerald-500/20 p-2.5 rounded-full border border-emerald-500/30">
                          <User className="w-5 h-5 text-emerald-400" />
                        </div>
                        <div>
                          <h4 className="text-xs font-bold text-white">Student ID: #STU-2026-8842</h4>
                          <p className="text-[11px] text-slate-400">Hostel Block A • Room 304</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xl font-black text-emerald-400">{studentCredits}</div>
                        <div className="text-[10px] text-slate-400">Available Credits</div>
                      </div>
                    </div>

                    <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">Automated Fine & Bonus Ledger</h3>
                    
                    <div className="space-y-2 text-xs">
                      {[
                        { date: "Oct 01", type: "GRANT", points: "+1,000", desc: "Monthly Base Quota Allocation", color: "text-emerald-400" },
                        { date: "Oct 12", type: "FINE", points: "-50", desc: "Room AC left ON with 0 occupancy (25 mins)", color: "text-rose-400" },
                        { date: "Oct 18", type: "FINE", points: "-20", desc: "Plate Waste > 200g at Cafeteria Dish Drop", color: "text-rose-400" },
                        { date: "Oct 22", type: "FINE", points: "-60", desc: "Continuous Tap Flow detected in Restroom B", color: "text-rose-400" },
                        { date: "Oct 24", type: "BONUS", points: "+100", desc: "Bonus: Top 10% Energy Saving Room", color: "text-emerald-400" }
                      ].map((log, idx) => (
                        <div key={idx} className="flex items-center justify-between p-2.5 bg-slate-950 rounded-lg border border-slate-800">
                          <div>
                            <span className="text-[10px] font-mono text-slate-500 mr-2">{log.date}</span>
                            <span className="text-slate-200">{log.desc}</span>
                          </div>
                          <span className={`font-mono font-bold ${log.color}`}>{log.points}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Campus Mart POS Store */}
                  <div className="space-y-4">
                    <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">Campus Mart & Privilege Store</h3>
                    
                    <div className="space-y-2">
                      {[
                        { id: 1, name: "Hot Coffee at Campus Cafe", cost: 100, icon: "☕" },
                        { id: 2, name: "Notebook & Pen Set at Campus Mart", cost: 250, icon: "📓" },
                        { id: 3, name: "Weekend Mess Special Meal Voucher", cost: 400, icon: "🎟️" },
                        { id: 4, name: "Private Study Pod Extension Pass", cost: 150, icon: "📚" }
                      ].map(item => {
                        const inCart = cartItems.some(i => i.id === item.id);
                        return (
                          <div 
                            key={item.id} 
                            onClick={() => toggleCartItem(item)}
                            className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${
                              inCart 
                                ? 'bg-emerald-500/10 border-emerald-500/50 shadow-md' 
                                : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                            }`}
                          >
                            <div className="flex items-center space-x-2 text-xs">
                              <span className="text-base">{item.icon}</span>
                              <span className="font-medium text-slate-200">{item.name}</span>
                            </div>
                            <span className="font-mono text-xs font-bold text-emerald-400">{item.cost} Credits</span>
                          </div>
                        );
                      })}
                    </div>

                    <button 
                      onClick={handleCheckout}
                      disabled={cartItems.length === 0}
                      className="w-full py-2.5 rounded-xl text-xs font-bold bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-40 transition-all flex items-center justify-center space-x-2"
                    >
                      <ShoppingCart className="w-4 h-4" />
                      <span>Redeem Selected ({cartItems.reduce((s, i) => s + i.cost, 0)} Credits)</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: WASTE VISION FILTERING & MESS SENTIMENT */}
            {activeTab === 'waste' && (
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 backdrop-blur-md space-y-6 animate-fadeIn">
                <div className="border-b border-slate-800 pb-4">
                  <h2 className="text-base font-bold text-white flex items-center space-x-2">
                    <Trash2 className="w-4 h-4 text-emerald-400" />
                    <span>Predictive Circular Waste Filtering & Mess Sentiment Loop</span>
                  </h2>
                  <p className="text-xs text-slate-400">Quantized MobileNetV3 edge classification routes waste into bio-digesters and recycling, while sentiment polls fix food quality issues.</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Live Vision Simulator */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">Live Vision Sensor Simulator</h3>
                    
                    <select 
                      value={visionStream}
                      onChange={(e) => setVisionStream(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200"
                    >
                      <option value="Mess Hall Food Scrapings">Mess Hall Organic Food Scrapings</option>
                      <option value="PET Beverage Plastic Bottles">PET Beverage Plastic Bottles</option>
                      <option value="Discarded E-Waste / Batteries">Discarded E-Waste / Batteries</option>
                      <option value="Cardboard & Dry Paper Packaging">Cardboard & Dry Paper Packaging</option>
                    </select>

                    <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-400">Model Architecture</span>
                        <span className="font-mono text-emerald-400">MobileNetV3 INT8</span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-400">Inference Latency</span>
                        <span className="font-mono text-emerald-400">18.2 ms</span>
                      </div>

                      <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 space-y-1">
                        {visionStream.includes("Organic") && (
                          <>
                            <p className="font-bold">🎯 Class: Organic Food Waste (96.4% Conf)</p>
                            <p className="text-[11px] text-slate-300">Action: Dispatched ticket to Campus Bio-Digester Unit 2. Est. Methane generated: 1.2 m³.</p>
                          </>
                        )}
                        {visionStream.includes("PET") && (
                          <>
                            <p className="font-bold">🎯 Class: Recyclable PET Plastic (92.1% Conf)</p>
                            <p className="text-[11px] text-slate-300">Action: Logged to Vendor Recycling Ledger. +150 Green Credits awarded to Hostel A.</p>
                          </>
                        )}
                        {visionStream.includes("E-Waste") && (
                          <>
                            <p className="font-bold text-rose-400">🚨 Class: Hazardous E-Waste / Battery (89.5% Conf)</p>
                            <p className="text-[11px] text-slate-300">Action: Flagged for safe isolation storage in Lab Vault B.</p>
                          </>
                        )}
                        {visionStream.includes("Cardboard") && (
                          <>
                            <p className="font-bold">🎯 Class: Dry Paper / Packaging (94.0% Conf)</p>
                            <p className="text-[11px] text-slate-300">Action: Routed to Campus Paper Recycling Mill.</p>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Mess Quality Poll Feedback Loop */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">Mess Quality & Sentiment Loop</h3>
                    <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                      <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 p-2.5 rounded-lg">
                        ⚠️ **Plate Waste Spike Detected (+38% at 1:15 PM)**
                      </div>
                      <p className="text-xs text-slate-300">Automated Student Mobile Poll Feedback:</p>
                      
                      <div className="space-y-2 text-xs">
                        <div>
                          <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                            <span>Food was Cold / Unheated</span>
                            <span>52%</span>
                          </div>
                          <div className="w-full bg-slate-900 h-2 rounded-full overflow-hidden">
                            <div className="bg-emerald-500 h-full w-[52%]"></div>
                          </div>
                        </div>

                        <div>
                          <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                            <span>Too Salty / Unpalatable</span>
                            <span>28%</span>
                          </div>
                          <div className="w-full bg-slate-900 h-2 rounded-full overflow-hidden">
                            <div className="bg-amber-500 h-full w-[28%]"></div>
                          </div>
                        </div>
                      </div>

                      <div className="text-[11px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 p-2 rounded-lg">
                        💡 **Kitchen Action:** Chef notified to adjust temperature controls on Steam Serving Table #2.
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: EDGE HARDWARE DIAGNOSTICS & VALVE REGISTER */}
            {activeTab === 'diagnostics' && (
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 backdrop-blur-md space-y-6 animate-fadeIn">
                <div className="border-b border-slate-800 pb-4">
                  <h2 className="text-base font-bold text-white flex items-center space-x-2">
                    <Wrench className="w-4 h-4 text-emerald-400" />
                    <span>Edge Component Diagnostics & Infrastructure Valve Register</span>
                  </h2>
                  <p className="text-xs text-slate-400">Tracks sensor degradation, calibration drift, and physical pipe valve lifespans.</p>
                </div>

                {/* Active Valves Register Table */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">Active Valve Infrastructure Register</h3>
                  
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-950 text-slate-400 border-b border-slate-800">
                          <th className="p-2.5">Valve ID</th>
                          <th className="p-2.5">Building</th>
                          <th className="p-2.5">Location</th>
                          <th className="p-2.5">Expiry Date</th>
                          <th className="p-2.5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {valves.map((v) => (
                          <tr key={v.id} className="hover:bg-slate-800/40">
                            <td className="p-2.5 font-mono font-bold text-emerald-400">{v.id}</td>
                            <td className="p-2.5 text-slate-300">{v.building}</td>
                            <td className="p-2.5 text-slate-400">{v.location}</td>
                            <td className="p-2.5 font-mono text-slate-400">{v.expiry}</td>
                            <td className="p-2.5">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                v.status === 'CRITICAL' ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30' :
                                v.status === 'WARNING' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' :
                                'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              }`}>
                                {v.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Log New Component Form */}
                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                  <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">Register New Component</h3>
                  
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <input 
                      type="text" placeholder="Valve ID (e.g. V-105)"
                      value={newValve.id} onChange={e => setNewValve({...newValve, id: e.target.value})}
                      className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                    />
                    <input 
                      type="text" placeholder="Location Description"
                      value={newValve.location} onChange={e => setNewValve({...newValve, location: e.target.value})}
                      className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                    />
                    <input 
                      type="date" 
                      value={newValve.expiry} onChange={e => setNewValve({...newValve, expiry: e.target.value})}
                      className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                    />
                  </div>

                  <button 
                    onClick={() => {
                      if (newValve.location) {
                        setValves([...valves, { ...newValve, status: 'GOOD' }]);
                        setNewValve({ id: `V-${valves.length + 102}`, building: 'Hostel Block A', location: '', expiry: '' });
                      }
                    }}
                    className="py-2 px-4 bg-emerald-500 text-slate-950 font-bold rounded-lg text-xs hover:bg-emerald-400 transition-all"
                  >
                    Log Component into Database
                  </button>
                </div>
              </div>
            )}

            {/* TAB 6: SECURITY, PRIVACY & ANTI-GAMING */}
            {activeTab === 'security' && (
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 backdrop-blur-md space-y-6 animate-fadeIn">
                <div className="border-b border-slate-800 pb-4">
                  <h2 className="text-base font-bold text-white flex items-center space-x-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <span>Edge Security, Privacy Protection & Anti-Gaming Engine</span>
                  </h2>
                  <p className="text-xs text-slate-400">Verifies HMAC payload signatures, anonymizes vision frames in RAM, and cross-audits multi-sensor streams.</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Privacy & HMAC Verification */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">🔒 Edge Privacy & HMAC Signing</h3>
                    
                    <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3 text-xs">
                      <div className="flex items-center space-x-2 text-emerald-400">
                        <EyeOff className="w-4 h-4" />
                        <span className="font-bold">Zero-Video RAM Stripping Protocol</span>
                      </div>
                      <p className="text-slate-400 text-[11px]">Raw vision frames are processed in-RAM on local RPi4 edge nodes and discarded within 18.2ms. Zero video recorded or transmitted.</p>

                      <div className="pt-2 border-t border-slate-800 space-y-1">
                        <span className="text-slate-400 text-[10px] uppercase">Active Payload Signature (HMAC-SHA256)</span>
                        <p className="font-mono text-[10px] text-emerald-400 break-all bg-slate-900 p-2 rounded border border-slate-800">
                          e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Multi-Sensor Anti-Gaming Log */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">🎯 Anti-Gaming Cross-Audit Log</h3>
                    
                    <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 space-y-2 text-xs">
                      {[
                        { time: "12:14:02", node: "Cafeteria Bin 2", cam: "Plate Detected", scale: "+180g Delta", dec: "VALID FINE (-20)", color: "text-emerald-400" },
                        { time: "12:30:15", node: "Hostel Block A", cam: "Obstructed Lens", scale: "0g Delta", dec: "TAMPER ALERT", color: "text-amber-400" },
                        { time: "02:00:00", node: "All Nodes", cam: "Inert", scale: "Baseline Reset", dec: "AUTO-DRIFT RECAL", color: "text-cyan-400" }
                      ].map((log, idx) => (
                        <div key={idx} className="p-2 rounded bg-slate-900 border border-slate-800 font-mono text-[11px] space-y-0.5">
                          <div className="flex justify-between text-slate-400">
                            <span>[{log.time}] {log.node}</span>
                            <span className={log.color}>{log.dec}</span>
                          </div>
                          <div className="text-[10px] text-slate-500">
                            Cam: {log.cam} • Scale: {log.scale}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 7: EXECUTIVE REPORT EXPORTER */}
            {activeTab === 'report' && (
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 backdrop-blur-md space-y-6 animate-fadeIn">
                <div className="border-b border-slate-800 pb-4 flex justify-between items-center">
                  <div>
                    <h2 className="text-base font-bold text-white flex items-center space-x-2">
                      <Download className="w-4 h-4 text-emerald-400" />
                      <span>Executive Summary Report Exporter</span>
                    </h2>
                    <p className="text-xs text-slate-400">Formatted summary for campus directors and competition judges.</p>
                  </div>
                </div>

                <div className="space-y-3">
                  <textarea 
                    readOnly
                    rows={12}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-4 font-mono text-xs text-slate-300 focus:outline-none"
                    value={`=======================================================
PREDICTIVE CIRCULAR-RESOURCE GRID REPORT
Timestamp: ${new Date().toLocaleString()}
Scope: ${selectedBuilding}
=======================================================
1. RESOURCE SAVINGS SUMMARY (CURRENT VS PREVIOUS WEEK)
   - Electricity Conserved: ${metrics.kwSaved} kWh
   - Water Conserved: ${metrics.waterSaved} Liters
   - Solid/Food Waste Diverted: ${metrics.wasteSaved} kg
   - Estimated Financial Savings: ₹${metrics.financialSavings}
   - Net Carbon Offset: ${metrics.carbonOffset} kg CO2

2. SENSOR HARDWARE DIAGNOSTICS
   - Network Connection State: ${isOffline ? 'OFFLINE BUFFERING' : 'ONLINE SYNC'}
   - Camera Sensors (Waste): ${camStatus ? 'OPERATIONAL' : 'FAULT'}
   - Flow Meters (Water): ${flowStatus ? 'OPERATIONAL' : 'FAULT'}
   - CT Clamps (Electricity): ${ctStatus ? 'OPERATIONAL' : 'FAULT'}
   - Local Queue Events Buffered: ${isOffline ? offlineBufferCount : 0}

3. INFRASTRUCTURE & MAINTENANCE
   - Total Monitored Valves: ${valves.length}
   - Critical Expiry Valves: ${valves.filter(v => v.status === 'CRITICAL').length}
=======================================================`}
                  />

                  <button 
                    onClick={() => {
                      const element = document.createElement("a");
                      const file = new Blob([`=======================================================\nPREDICTIVE CIRCULAR-RESOURCE GRID REPORT\nTimestamp: ${new Date().toLocaleString()}\nScope: ${selectedBuilding}\n=======================================================\n1. SAVINGS SUMMARY:\n- Electricity: ${metrics.kwSaved} kWh\n- Water: ${metrics.waterSaved} L\n- Waste: ${metrics.wasteSaved} kg\n- Savings: ₹${metrics.financialSavings}\n- CO2 Offset: ${metrics.carbonOffset} kg CO2\n=======================================================`], {type: 'text/plain'});
                      element.href = URL.createObjectURL(file);
                      element.download = "Campus_Grid_Report.txt";
                      document.body.appendChild(element);
                      element.click();
                    }}
                    className="py-2.5 px-5 bg-emerald-500 text-slate-950 font-bold rounded-xl text-xs hover:bg-emerald-400 transition-all flex items-center space-x-2"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download Official Report (.txt)</span>
                  </button>
                </div>
              </div>
            )}

          </div>
        </div>
      </div>

      {/* FOOTER */}
      <footer className="bg-slate-900/60 border-t border-slate-800/80 py-4 mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center text-xs text-slate-500 flex flex-col sm:flex-row justify-between items-center gap-2">
          <span>SRUJANA 2026 • Prompt to Product • Team Prompt for the Planet</span>
          <span className="font-mono text-[10px]">Edge Nodes: 4 Blocks • Protocol: MQTT/SQLite • Hub-and-Spoke Grid</span>
        </div>
      </footer>

    </div>
  );
}
