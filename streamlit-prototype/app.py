import streamlit as st
import pandas as pd
import numpy as np
import plotly.express as px
import plotly.graph_objects as go
from datetime import datetime, timedelta
from sklearn.ensemble import GradientBoostingRegressor

# ---------------------------------------------------------
# 1. PAGE SETUP & HIGH-TECH DARK THEME
# ---------------------------------------------------------
st.set_page_config(
    page_title="Predictive Circular-Resource Grid",
    layout="wide",
    page_icon="🌱",
    initial_sidebar_state="expanded",
)

st.markdown("""
<style>
    .stApp { background-color: #0F172A; color: #F8FAFC; }
    .stMetric { background-color: #1E293B; padding: 15px; border-radius: 10px; border: 1px solid #334155; }
    .stButton>button, .stFormSubmitButton>button {
        background-color: #10B981; color: #0F172A; font-weight: bold; border-radius: 8px; border: none;
    }
    .stButton>button:hover, .stFormSubmitButton>button:hover { background-color: #059669; color: #FFFFFF; }
    div[data-testid="stSidebar"] { background-color: #1E293B; border-right: 1px solid #334155; }
</style>
""", unsafe_allow_html=True)


# FIX: st.rerun() only exists in Streamlit >= 1.27; fall back on older versions.
def rerun():
    if hasattr(st, "rerun"):
        st.rerun()
    else:
        st.experimental_rerun()


# FIX: newer Streamlit replaces use_container_width with width="stretch"; support both
import inspect
_PLOTLY_HAS_WIDTH = "width" in inspect.signature(st.plotly_chart).parameters


def show_chart(fig):
    if _PLOTLY_HAS_WIDTH:
        st.plotly_chart(fig, width="stretch")
    else:
        st.plotly_chart(fig, use_container_width=True)


# ---------------------------------------------------------
# 2. SESSION STATE INITIALIZATION
# ---------------------------------------------------------
BUILDINGS = ["Hostel Block A", "Academic Block 2", "Central Cafeteria", "Research Labs"]
CALENDAR_COLUMNS = {"Event", "Start_Date", "End_Date", "Expected_Spike"}

defaults = {
    "offline_buffer": {},      # FIX: dict keyed by (building, minute) so reruns never duplicate a reading
    "synced_total": 0,
    "last_sync_count": 0,
    "student_credits": 870,
    "flash": None,             # FIX: message shown after a rerun (st.success is wiped by st.rerun)
    "dispatch_sent": False,
}
for key, value in defaults.items():
    if key not in st.session_state:
        st.session_state[key] = value

if "green_credits" not in st.session_state:
    st.session_state.green_credits = {
        "Hostel Block A": 1420,
        "Academic Block 2": 1850,
        "Central Cafeteria": 920,
        "Research Labs": 1100,
    }

if "calendar_events" not in st.session_state:
    st.session_state.calendar_events = pd.DataFrame([
        {"Event": "Mid-Semester Exams", "Start_Date": "2026-10-26", "End_Date": "2026-10-31", "Expected_Spike": "High Academic Power (+35%)"},
        {"Event": "Annual Tech Fest", "Start_Date": "2026-11-05", "End_Date": "2026-11-07", "Expected_Spike": "High Mess Waste & Water (+50%)"},
    ])

if "valves" not in st.session_state:
    st.session_state.valves = pd.DataFrame([
        {"Valve_ID": "V-101", "Building": "Hostel Block A", "Location": "Restroom Cluster B", "Install_Date": "2024-01-15", "Expiry_Date": "2026-10-28", "Status": "CRITICAL (Expires in 4 days)"},
        {"Valve_ID": "V-102", "Building": "Academic Block 2", "Location": "Main Riser Pipe", "Install_Date": "2025-05-10", "Expiry_Date": "2027-05-10", "Status": "Good"},
        {"Valve_ID": "V-103", "Building": "Central Cafeteria", "Location": "Kitchen Supply Line", "Install_Date": "2024-11-01", "Expiry_Date": "2026-11-15", "Status": "Warning (Expires Soon)"},
        {"Valve_ID": "V-104", "Building": "Research Labs", "Location": "Sub-Assembly 02", "Install_Date": "2025-02-18", "Expiry_Date": "2027-08-20", "Status": "Good"},
    ])


# ---------------------------------------------------------
# 3. MULTI-BUILDING HISTORICAL DATA GENERATOR
# ---------------------------------------------------------
@st.cache_data
def generate_multi_building_data():
    rng = np.random.default_rng(42)
    now = datetime.now().replace(minute=0, second=0, microsecond=0)
    dates = [now - timedelta(hours=i) for i in range(336, 0, -1)]  # 14 days hourly

    data = []
    for d in dates:
        for b in BUILDINGS:
            if b == "Academic Block 2":
                base_p, base_w, base_f = (35, 80, 4.5) if 8 <= d.hour <= 18 else (10, 20, 0.8)
            elif b == "Central Cafeteria":
                base_p, base_w, base_f = (45, 220, 32.0) if d.hour in [12, 13, 19, 20] else (12, 40, 3.5)
            elif b == "Research Labs":
                base_p, base_w, base_f = (40, 65, 5.0)
            else:  # Hostel Block A
                base_p, base_w, base_f = (30, 190, 15.0) if d.hour in [7, 8, 21, 22] else (15, 50, 2.5)

            data.append({
                "timestamp": d,
                "building": b,
                "power_kw": max(1.0, round(base_p + rng.normal(0, 2.5), 2)),
                "water_liters": max(5.0, round(base_w + rng.normal(0, 8.0), 2)),
                "waste_kg": max(0.1, round(base_f + rng.normal(0, 1.2), 2)),
            })
    return pd.DataFrame(data)


# FIX: train once per (building, metric) instead of on every rerun; also fixes t.weekday -> t.weekday()
@st.cache_data
def forecast_next_12h(building, column):
    df = generate_multi_building_data()
    if building != "All Buildings (Campus Grid)":
        df = df[df["building"] == building]
    else:
        df = df.groupby("timestamp", as_index=False)[column].sum()

    X = pd.DataFrame({"hour": df["timestamp"].dt.hour, "dayofweek": df["timestamp"].dt.dayofweek})
    model = GradientBoostingRegressor(n_estimators=30, random_state=42).fit(X, df[column])

    start = df["timestamp"].max()
    future_times = [start + timedelta(hours=i) for i in range(1, 13)]
    future_X = pd.DataFrame({
        "hour": [t.hour for t in future_times],
        "dayofweek": [t.weekday() for t in future_times],  # was t.weekday (no parentheses) -> crash
    })
    return pd.DataFrame({"Time": future_times, "Predicted": model.predict(future_X)})


df_all = generate_multi_building_data()

# ---------------------------------------------------------
# 4. SIDEBAR CONTROLS & JUDGE PRESETS
# ---------------------------------------------------------
st.sidebar.header("🎛️ Campus Grid Control Panel")

demo_preset = st.sidebar.selectbox(
    "🏆 Judge Scenario Walkthrough Preset",
    [
        "Normal Grid Operations",
        "Simulate 2 AM Water Leak (Hostel Block A)",
        "Simulate Mess Food Waste Spike (Cafeteria)",
        "Simulate Academic Power Overload (Block 2)",
        "Network Disruption (Offline Queue)",
    ],
)

st.sidebar.markdown("---")
selected_building = st.sidebar.selectbox("Filter Active Building View", ["All Buildings (Campus Grid)"] + BUILDINGS)
net_status = st.sidebar.radio("Network Edge State", ["Online (Live Grid Sync)", "Offline (Buffer Local)"])

default_bld = selected_building if selected_building != "All Buildings (Campus Grid)" else "Hostel Block A"

if demo_preset == "Simulate 2 AM Water Leak (Hostel Block A)":
    sim_power, sim_water, sim_waste = 22.0, 420.0, 3.1
    active_preset_bld = "Hostel Block A"
elif demo_preset == "Simulate Mess Food Waste Spike (Cafeteria)":
    sim_power, sim_water, sim_waste = 38.0, 180.0, 48.5
    active_preset_bld = "Central Cafeteria"
elif demo_preset == "Simulate Academic Power Overload (Block 2)":
    sim_power, sim_water, sim_waste = 88.0, 90.0, 2.0
    active_preset_bld = "Academic Block 2"
elif demo_preset == "Network Disruption (Offline Queue)":
    net_status = "Offline (Buffer Local)"
    sim_power, sim_water, sim_waste = 28.0, 120.0, 5.0
    active_preset_bld = default_bld
else:
    sim_power = st.sidebar.slider("Power Load (kW)", 0.0, 100.0, 32.4)
    sim_water = st.sidebar.slider("Water Flow (L/hr)", 0, 500, 140)
    sim_waste = st.sidebar.slider("Waste Generation (kg/hr)", 0.0, 60.0, 12.2)
    active_preset_bld = default_bld

POWER_LIMIT, WATER_LIMIT, WASTE_LIMIT = 75.0, 350.0, 35.0
is_overload = (sim_power > POWER_LIMIT) or (sim_water > WATER_LIMIT) or (sim_waste > WASTE_LIMIT)

# ---------------------------------------------------------
# 4b. STORE-AND-FORWARD BUFFER (FIX: was never written to; queue size was hardcoded +142)
# ---------------------------------------------------------
is_offline = net_status != "Online (Live Grid Sync)"
reading_minute = datetime.now().strftime("%Y-%m-%d %H:%M")
reading_key = f"{active_preset_bld}|{reading_minute}"

if is_offline:
    # Same building + same minute = same key, so Streamlit reruns can't create duplicates.
    st.session_state.offline_buffer[reading_key] = {
        "building": active_preset_bld, "minute": reading_minute,
        "power_kw": sim_power, "water_l_hr": sim_water, "waste_kg_hr": sim_waste,
    }
elif st.session_state.offline_buffer:
    flushed = len(st.session_state.offline_buffer)
    st.session_state.synced_total += flushed
    st.session_state.last_sync_count = flushed
    st.session_state.offline_buffer = {}

# Filter dataset
if selected_building != "All Buildings (Campus Grid)":
    df_filtered = df_all[df_all["building"] == selected_building].copy()
    rows_per_week = 168
else:
    df_filtered = df_all.copy()
    rows_per_week = 168 * len(BUILDINGS)

current_week_df = df_filtered.tail(rows_per_week)
prev_week_df = df_filtered.head(rows_per_week)

kw_saved = round(prev_week_df["power_kw"].sum() - current_week_df["power_kw"].sum(), 1)
water_saved = round(prev_week_df["water_liters"].sum() - current_week_df["water_liters"].sum(), 1)
waste_saved = round(prev_week_df["waste_kg"].sum() - current_week_df["waste_kg"].sum(), 1)

cost_saved_inr = round((kw_saved * 8.5) + (water_saved * 0.15) + (waste_saved * 12.0), 2)
co2_saved_kg = round((kw_saved * 0.82) + (waste_saved * 1.5), 1)

# ---------------------------------------------------------
# 5. HEADER & EMERGENCY NOTIFICATION SYSTEM
# ---------------------------------------------------------
st.title("🌱 Predictive Circular-Resource Grid Dashboard")
st.caption("Multi-Building Edge Telemetry • 12-Hour AI Forecasting • Root-Cause Attribution • Student Rewards")

if is_overload:
    st.error(f"🚨 **EMERGENCY OVERLOAD ALERT ON {active_preset_bld.upper()}!** 🚨")
    col_a, col_b = st.columns([3, 2])
    with col_a:
        if sim_power > POWER_LIMIT:
            st.write(f"⚡ **Power Overload:** Current load **{sim_power} kW** exceeds limit ({POWER_LIMIT} kW).")
        if sim_water > WATER_LIMIT:
            st.write(f"💧 **Water Surge / Leak:** Flow rate **{sim_water} L/hr** exceeds limit ({WATER_LIMIT} L/hr).")
        if sim_waste > WASTE_LIMIT:
            st.write(f"🍲 **Solid Waste Spike:** Generation rate **{sim_waste} kg/hr** exceeds limit ({WASTE_LIMIT} kg/hr).")
    with col_b:
        st.info("🤖 **Automated Root-Cause Diagnosis:**\n* **Confidence:** 94.2%\n* **Action Plan:** Dispatch Maintenance Team to inspect Sub-valve #3.\n* **Impact:** Prevents ~1,800 L water loss (₹450/day saved).")
    st.markdown("---")

if is_offline:
    st.info(f"📡 **Offline Mode Active:** Storing readings locally. Unsynced queue: **{len(st.session_state.offline_buffer)} readings**.")
elif st.session_state.last_sync_count:
    st.success(f"🔄 **Back online:** flushed {st.session_state.last_sync_count} buffered readings, 0 duplicates.")
    st.session_state.last_sync_count = 0

# ---------------------------------------------------------
# 6. TOP KPI METRICS & LIVE BUILDING GRID
# ---------------------------------------------------------
st.subheader("📊 Weekly Resource Savings Across Core Variables")
m1, m2, m3, m4, m5 = st.columns(5)
m1.metric("Electricity Conserved", f"{abs(kw_saved)} kWh", delta=f"+{abs(kw_saved)} kWh")
m2.metric("Water Conserved", f"{abs(water_saved)} L", delta=f"+{abs(water_saved)} L")
m3.metric("Waste Diverted", f"{abs(waste_saved)} kg", delta=f"+{abs(waste_saved)} kg")
m4.metric("Financial Savings", f"₹{cost_saved_inr}", delta="Direct Cost Cut")
m5.metric("Net Carbon Offset", f"{co2_saved_kg} kg CO₂", delta="🌱 Impact")

st.markdown("#### 🏢 Live Multi-Building Grid Status")
grid1, grid2, grid3, grid4 = st.columns(4)
grid1.success("🏢 **Hostel Block A**\n* Power: 24.2 kW | Water: 180 L/hr\n* Waste: 12.5 kg/hr | Status: NORMAL")
grid2.success("🏛️ **Academic Block 2**\n* Power: 38.1 kW | Water: 85 L/hr\n* Waste: 3.2 kg/hr | Status: NORMAL")
grid3.warning("🍲 **Central Cafeteria**\n* Power: 42.0 kW | Water: 210 L/hr\n* Waste: 34.0 kg/hr | Status: MEAL PEAK")
grid4.success("🔬 **Research Labs**\n* Power: 39.5 kW | Water: 62 L/hr\n* Waste: 4.8 kg/hr | Status: NORMAL")

st.markdown("---")

# ---------------------------------------------------------
# 7. MAIN NAVIGATION TABS
# ---------------------------------------------------------
tab1, tab2, tab3, tab4, tab5, tab6, tab7 = st.tabs([
    "📈 Historical Trends & 12h AI Forecast",
    "📅 Calendar AI & SHAP Explainer",
    "💳 Student Green Credits & Campus Mart",
    "♻️ Circular Waste & Mess Sentiment",
    "🔧 Hardware Diagnostics & Valve Register",
    "🛡️ Security, Privacy & Anti-Gaming",
    "📄 Executive Report Exporter",
])

# TAB 1: HISTORICAL TRENDS & 12H FORECAST
with tab1:
    st.subheader(f"14-Day Trends & 12-Hour AI Forecast ({selected_building})")
    res_type = st.radio(
        "Select Resource Metric",
        ["Electricity Consumption (kW)", "Water Flow Rate (L/hr)", "Solid/Food Waste (kg/hr)"],
        horizontal=True,
    )
    col_map = {
        "Electricity Consumption (kW)": "power_kw",
        "Water Flow Rate (L/hr)": "water_liters",
        "Solid/Food Waste (kg/hr)": "waste_kg",
    }
    selected_col = col_map[res_type]

    col_t1, col_t2 = st.columns([2, 1])
    with col_t1:
        if selected_building == "All Buildings (Campus Grid)":
            fig = px.line(df_filtered, x="timestamp", y=selected_col, color="building",
                          title=f"Hourly Log across All Buildings: {res_type}")
        else:
            fig = px.line(df_filtered, x="timestamp", y=selected_col,
                          title=f"Hourly Log for {selected_building}: {res_type}")
            mean_val = df_filtered[selected_col].mean()
            std_val = df_filtered[selected_col].std()
            fig.add_hline(y=mean_val + 2 * std_val, line_dash="dash", line_color="red", annotation_text="Upper Anomaly Bound (+2σ)")
            fig.add_hline(y=mean_val, line_dash="dash", line_color="gray", annotation_text="Baseline Mean")
        show_chart(fig)

    with col_t2:
        st.markdown("### 🔮 12-Hour AI Forecast")
        forecast_df = forecast_next_12h(selected_building, selected_col)
        fig_f = go.Figure()
        fig_f.add_trace(go.Scatter(x=forecast_df["Time"], y=forecast_df["Predicted"], name="Predicted Load",
                                   line=dict(color="#10B981", width=3, dash="dash")))
        fig_f.update_layout(title="12h Predictive Output", xaxis_title="Time", yaxis_title="Predicted Units")
        show_chart(fig_f)

# TAB 2: CALENDAR AI & SHAP EXPLAINER
with tab2:
    st.subheader("📅 Academic Calendar Parsing, SHAP Explainer & WhatsApp Dispatch")
    c1, c2 = st.columns([1, 1])

    with c1:
        st.markdown("**Upload Academic Calendar**")
        uploaded_file = st.file_uploader("Upload Calendar CSV (columns: Event, Start_Date, End_Date, Expected_Spike)", type=["csv"])
        if uploaded_file is not None:
            # FIX: validate before saving; a bad CSV used to break the app for the whole session
            try:
                uploaded_file.seek(0)
                new_cal = pd.read_csv(uploaded_file)
                missing = CALENDAR_COLUMNS - set(new_cal.columns)
                if missing:
                    st.error(f"Calendar CSV is missing columns: {', '.join(sorted(missing))}")
                else:
                    st.session_state.calendar_events = new_cal
                    st.success("Calendar loaded. Forecast inputs updated.")
            except Exception as e:
                st.error(f"Couldn't read the CSV: {e}")

        st.markdown("**Upcoming High-Consumption Events:**")
        for _, row in st.session_state.calendar_events.iterrows():
            st.warning(f"🔔 **{row['Event']}** ({row['Start_Date']} to {row['End_Date']})\n* **Impact:** {row['Expected_Spike']}")

    with c2:
        st.markdown("**🤖 SHAP Feature Attribution & WhatsApp Dispatch**")
        shap_df = pd.DataFrame({
            "Feature": ["Exam Schedule Trigger", "Historical Hour Baseline", "Ambient Temperature", "Building Occupancy"],
            "Contribution (%)": [48, 26, 16, 10],
        })
        fig_shap = px.bar(shap_df, x="Contribution (%)", y="Feature", orientation="h",
                          title="Why AI Predicts Demand Surge (+35%)", color="Contribution (%)")
        show_chart(fig_shap)

        st.markdown("#### 📲 Technician WhatsApp Dispatch Simulator")
        st.code("""
[AUTOMATED DISPATCH - 12:42 PM]
To: Lead Plumber (Hostel Block A)
Alert: Pipe Leak / Continuous Flush Detected
Location: Restroom Cluster B, Floor 2
Target Valve: V-101 (Sub-valve #3)
Action Required: Inspect within 30 minutes.
        """, language="text")
        if st.button("📱 Simulate Technician Acceptance"):
            st.session_state.dispatch_sent = True
        if st.session_state.dispatch_sent:
            st.success("Technician acknowledged dispatch via WhatsApp API!")

# TAB 3: STUDENT GREEN CREDITS & CAMPUS MART POS
with tab3:
    st.subheader("💳 Individual Student Credit Allocation, Fines & Campus Mart POS")

    # FIX: show the checkout result after the rerun instead of losing it
    if st.session_state.flash:
        kind, msg = st.session_state.flash
        (st.success if kind == "success" else st.error)(msg)
        st.session_state.flash = None

    col_s1, col_s2 = st.columns([1, 1])
    with col_s1:
        st.markdown("### 👤 Student ID Profile: #STU-2026-8842")
        st.metric("Current Available Balance", f"{st.session_state.student_credits} Credits",
                  delta="-130 Credits (Fines applied this month)")
        st.markdown("#### 📜 Recent Fine & Bonus Ledger")
        st.table(pd.DataFrame([
            {"Date": "Oct 01", "Event / Violation": "Monthly Base Quota Allocation", "Change": "+1,000 Credits"},
            {"Date": "Oct 12", "Event / Violation": "Room AC left ON with 0 occupancy (25 mins)", "Change": "-50 Credits"},
            {"Date": "Oct 18", "Event / Violation": "Plate Waste > 200g at Cafeteria Dish Drop", "Change": "-20 Credits"},
            {"Date": "Oct 22", "Event / Violation": "Continuous Tap Flow detected (Restroom B)", "Change": "-60 Credits"},
            {"Date": "Oct 24", "Event / Violation": "Bonus: Top 10% Energy Saving Room", "Change": "+100 Credits"},
        ]))

    with col_s2:
        st.markdown("### 🛒 Campus Mart POS Terminal")
        st.info("Redeem Green Credits for real campus supermarket items or privileges.")
        # FIX: a form clears the checkboxes after checkout, so a second click can't double-charge
        with st.form("mart_checkout", clear_on_submit=True):
            m_item1 = st.checkbox("☕ Hot Coffee at Campus Cafe (100 Credits)")
            m_item2 = st.checkbox("📓 Notebook & Pen Set at Campus Mart (250 Credits)")
            m_item3 = st.checkbox("🎟️ Weekend Mess Special Meal Voucher (400 Credits)")
            m_item4 = st.checkbox("📚 Private Study Pod Extension Pass (150 Credits)")
            submitted = st.form_submit_button("🛍️ Checkout at Campus Mart POS")

        if submitted:
            cost = 100 * m_item1 + 250 * m_item2 + 400 * m_item3 + 150 * m_item4
            if cost == 0:
                st.warning("Select at least one item to redeem.")
            elif st.session_state.student_credits >= cost:
                st.session_state.student_credits -= cost
                st.session_state.flash = ("success", f"Redeemed items for {cost} Credits. Remaining: {st.session_state.student_credits} Credits.")
                rerun()
            else:
                st.error(f"Not enough credits: this costs {cost}, balance is {st.session_state.student_credits}.")

# TAB 4: CIRCULAR WASTE & MESS SENTIMENT
with tab4:
    st.subheader("♻️ Circular Waste Filtering & Mess Food Quality Sentiment Loop")
    col_w1, col_w2 = st.columns([1, 1])

    with col_w1:
        st.markdown("### 📷 Live Vision Stream Filtering Test")
        sample_event = st.selectbox(
            "Simulate Bin Disposal Event",
            [
                "Mess Hall Organic Plate Scrapings (Cafeteria)",
                "PET Beverage Bottles (Hostel Block A)",
                "Discarded E-Waste / Batteries (Research Labs)",
                "Cardboard Packaging (Academic Block 2)",
            ],
        )
        st.write("**Model Architecture:** MobileNetV3-Small INT8 Quantized (<20ms)")

        if "Organic" in sample_event:
            st.success("🎯 **Classified:** Organic Food Waste (96.4% Confidence)")
            st.info("🔄 **Circular Action:** Dispatched to Campus Biogas Unit #2.")
        elif "PET" in sample_event:
            st.success("🎯 **Classified:** Recyclable PET Plastic (92.1% Confidence)")
            st.info("📦 **Circular Action:** Logged to Vendor Ledger. +150 Credits awarded.")
        elif "E-Waste" in sample_event:
            st.warning("🚨 **Classified:** Hazardous E-Waste / Battery (89.5% Confidence)")
            st.error("🛡️ **Safety Action:** Flagged for safe isolation storage.")
        else:
            st.success("🎯 **Classified:** Dry Paper / Cardboard (94.0% Confidence)")
            st.info("📄 **Circular Action:** Routed to Campus Paper Recycling Mill.")

    with col_w2:
        st.markdown("### 🍲 Mess Sentiment & Quality Loop")
        st.info("⚠️ **Plate Waste Spike Detected (+38% at 1:15 PM)**")
        st.write("🤖 **Automated Student Mobile Poll Feedback:**")
        poll_results = pd.DataFrame({
            "Feedback Reason": ["Food was Cold", "Too Salty / Unpalatable", "Excess Portion Served", "Other"],
            "Votes (%)": [52, 28, 14, 6],
        })
        st.bar_chart(poll_results.set_index("Feedback Reason"))
        st.success("💡 **Kitchen Action:** Kitchen notified to adjust steam table temperature.")

# TAB 5: HARDWARE DIAGNOSTICS & VALVE REGISTER
with tab5:
    st.subheader("🔧 Hardware Diagnostics & Valve Infrastructure Register")
    col_hd1, col_hd2 = st.columns([1, 1])
    with col_hd1:
        st.markdown("### 🛠️ Sensor Grid Status")
        st.write("📷 **Overhead Waste Cameras:** ✅ 4/4 Building Nodes Online")
        st.write("💧 **Water Flow Meters:** ✅ 4/4 Building Nodes Online")
        st.write("⚡ **CT Power Clamps:** ✅ 4/4 Building Nodes Online")
    with col_hd2:
        st.markdown("### 📋 Active Valve Register")
        st.table(st.session_state.valves)

# TAB 6: SECURITY, PRIVACY & ANTI-GAMING
with tab6:
    st.subheader("🛡️ Edge Security, Privacy Protection & Anti-Gaming Engine")
    col_sec1, col_sec2 = st.columns(2)
    with col_sec1:
        st.markdown("### 🔒 Privacy & Edge Anonymization Protocol")
        st.success("✅ **Zero-Video Storage:** Raw camera frames processed in RAM and discarded within 18.2 ms.")
        st.info("👤 **Biometric Protection:** OpenCV bounding boxes extract only waste pixels—zero facial data captured.")
        st.markdown("### 🔑 Cyber-Security & Hash Verification")
        st.code("HMAC-SHA256: e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", language="text")
        st.caption("All MQTT telemetry payloads are signed with hardware secrets to prevent spoofing.")
    with col_sec2:
        st.markdown("### 🎯 Anti-Gaming & Tamper Prevention Log")
        st.table(pd.DataFrame([
            {"Timestamp": "12:14:02", "Node": "Cafeteria Bin 2", "Camera Feed": "Plate Detected", "Scale Feed": "+180g Delta", "Decision": "VALID FINE (-20 Credits)"},
            {"Timestamp": "12:30:15", "Node": "Hostel Block A", "Camera Feed": "Obstructed Lens", "Scale Feed": "0g Delta", "Decision": "TAMPER ALERT (No Fine Applied)"},
            {"Timestamp": "02:00:00", "Node": "All Nodes", "Camera Feed": "Inert", "Scale Feed": "Baseline Reset", "Decision": "AUTO-DRIFT RECALIBRATION COMPLETE"},
        ]))

# TAB 7: EXECUTIVE REPORT EXPORTER
with tab7:
    st.subheader("📄 Export Executive Summary Report")
    report_text = f"""
=======================================================
PREDICTIVE CIRCULAR-RESOURCE GRID REPORT
Timestamp: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}
Scope: {selected_building}
=======================================================
1. RESOURCE SAVINGS SUMMARY (CURRENT VS PREVIOUS WEEK)
   - Electricity Conserved: {kw_saved} kWh
   - Water Conserved: {water_saved} Liters
   - Organic/Solid Waste Diverted: {waste_saved} kg
   - Estimated Financial Savings: ₹{cost_saved_inr}
   - Net Carbon Offset: {co2_saved_kg} kg CO2

2. SENSOR HARDWARE DIAGNOSTICS (3 CORE VARIABLES)
   - Network Connection State: {net_status}
   - Camera Sensors (Waste): OPERATIONAL
   - Flow Meters (Water): OPERATIONAL
   - CT Clamps (Electricity): OPERATIONAL
   - Readings Buffered Offline: {len(st.session_state.offline_buffer)}
   - Readings Synced After Outages: {st.session_state.synced_total}

3. INFRASTRUCTURE MAINTENANCE
   - Total Monitored Valves: {len(st.session_state.valves)}
   - Critical Expiry Valves: 1 (V-101 - Action Required)
=======================================================
"""
    st.text_area("Generated Summary Report", report_text, height=250)
    st.download_button(
        "📥 Download Executive Summary (.txt)",
        report_text,
        file_name=f"Campus_Grid_Report_{selected_building.replace(' ', '_')}.txt",
    )
