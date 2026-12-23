const FIREBASE_ROOT =
    "https://smart-water-level-contro-93b64-default-rtdb.asia-southeast1.firebasedatabase.app";

const FIREBASE_URL = `${FIREBASE_ROOT}/waterSystem.json`;
const HISTORY_URL = `${FIREBASE_ROOT}/eventHistory.json`;
const WATER_READINGS_URL = `${FIREBASE_ROOT}/analytics/waterReadings.json`;
const PUMP_EVENTS_URL = `${FIREBASE_ROOT}/analytics/pumpEvents.json`;

const REFRESH_INTERVAL = 2000;
const HISTORY_REFRESH_INTERVAL = 5000;
const ANALYTICS_REFRESH_INTERVAL = 60000;
const MAX_EVENTS = 20;

const HEARTBEAT_TIMEOUT = 15000;


let previousSnapshot = null;
let historyLoading = false;
let analyticsLoading = false;

let overheadChart = null;
let sumpChart = null;

let waterReadings = [];
let pumpEvents = [];

let firebaseConnected = false;
let lastDataReceived = null;
let lastHeartbeatReceived = null;

// ------------------------------------
// BASIC DASHBOARD FUNCTIONS
// ------------------------------------

function updateGauge(gaugeId, value) {
    const gauge = document.getElementById(gaugeId);
    if (gauge) gauge.style.setProperty("--percentage", `${value}%`);
}

function updateWater(waterId, value) {
    const element = document.getElementById(waterId);
    if (element) element.style.height = `${value}%`;
}

function setDot(id, status) {
    const dot = document.getElementById(id);
    if (!dot) return;

    dot.classList.remove("online", "offline");

    if (status === true) {
        dot.classList.add("online");
    } else if (status === false) {
        dot.classList.add("offline");
    }
}

function parseBoolean(value) {
    if (typeof value === "boolean") return value;
    if (typeof value === "number") return value === 1;

    if (typeof value === "string") {
        return ["true", "on", "1", "ok"].includes(value.toLowerCase());
    }

    return null;
}

function parsePumpStatus(value) {
    if (typeof value === "boolean") return value;
    if (typeof value === "number") return value === 1;

    if (typeof value === "string") {
        return ["on", "true", "1"].includes(value.toLowerCase());
    }

    return null;
}

function getLevelStatus(value, isSump = false) {
    if (isSump && value <= 20) return "LOW";
    if (!isSump && value >= 90) return "FULL";
    if (value >= 60) return "GOOD";
    if (value >= 30) return "NORMAL";
    return "LOW";
}

function showAlert(title, description, type = "normal", symbol = "ℹ️") {
    const alertBox = document.getElementById("alertMessage");
    if (!alertBox) return;

    alertBox.classList.remove("warning", "danger");

    if (type === "warning") {
        alertBox.classList.add("warning");
    } else if (type === "danger") {
        alertBox.classList.add("danger");
    }

    document.getElementById("alertTitle").textContent = title;
    document.getElementById("alertDescription").textContent = description;
    document.getElementById("alertSymbol").textContent = symbol;
}

// ------------------------------------
// TIMESTAMP CONVERSION
// ------------------------------------

function getTimestampMs(value) {
    const timestamp = Number(value);

    if (!Number.isFinite(timestamp)) return null;

    return timestamp < 100000000000
        ? timestamp * 1000
        : timestamp;
}

// ------------------------------------
// SYSTEM HEALTH & DIAGNOSTICS
// ------------------------------------

function setDiagnosticStatus(
    indicatorId,
    statusId,
    status,
    description,
    type
) {
    const indicator = document.getElementById(indicatorId);
    const statusElement = document.getElementById(statusId);

    const descriptionElement = document.getElementById(
        statusId.replace("Status", "Description")
    );

    if (indicator) {
        indicator.classList.remove("online", "offline", "warning");

        if (type) {
            indicator.classList.add(type);
        }
    }

    if (statusElement) {
        statusElement.textContent = status;
    }

    if (descriptionElement) {
        descriptionElement.textContent = description;
    }
}

function updateDiagnostics(data, connectionAvailable) {
    const overallStatus = document.getElementById("diagnosticsOverallStatus");
    const overallDescription = document.getElementById("diagnosticsOverallDescription");
    const overallIcon = document.getElementById("diagnosticsOverallIcon");
    const overallBox = document.getElementById("diagnosticsOverall");
    const lastChecked = document.getElementById("diagnosticLastChecked");
    const lastUpdate = document.getElementById("diagnosticLastUpdate");
    const lastUpdateDescription = document.getElementById("diagnosticLastUpdateDescription");

    const espIndicator = document.getElementById("diagnosticEspIndicator");
    const espStatus = document.getElementById("diagnosticEspStatus");
    const espDescription = document.getElementById("diagnosticEspDescription");

    const sensorIndicator = document.getElementById("diagnosticSensorIndicator");
    const sensorStatusElement = document.getElementById("diagnosticSensorStatus");
    const sensorDescription = document.getElementById("diagnosticSensorDescription");

    const firebaseIndicator = document.getElementById("diagnosticFirebaseIndicator");
    const firebaseStatusElement = document.getElementById("diagnosticFirebaseStatus");
    const firebaseDescription = document.getElementById("diagnosticFirebaseDescription");

    if (lastChecked) {
        lastChecked.textContent = new Date().toLocaleTimeString();
    }

    if (firebaseIndicator) {
        firebaseIndicator.classList.remove("online", "offline", "warning");
        firebaseIndicator.classList.add(connectionAvailable ? "online" : "offline");
    }

    if (firebaseStatusElement) {
        firebaseStatusElement.textContent =
            connectionAvailable ? "CONNECTED" : "DISCONNECTED";
    }

    if (firebaseDescription) {
        firebaseDescription.textContent = connectionAvailable
            ? "Firebase is responding to live dashboard requests."
            : "Unable to retrieve live data from Firebase.";
    }

    if (!connectionAvailable || !data) {
        setDiagnosticStatus(
            "diagnosticEspIndicator",
            "diagnosticEspStatus",
            "UNVERIFIED",
            "Controller status cannot be verified without Firebase data.",
            "warning"
        );

        setDiagnosticStatus(
            "diagnosticSensorIndicator",
            "diagnosticSensorStatus",
            "UNAVAILABLE",
            "Sensor condition cannot be verified without live data.",
            "warning"
        );

        if (lastUpdate) lastUpdate.textContent = "NO CONNECTION";

        if (lastUpdateDescription) {
            lastUpdateDescription.textContent = lastDataReceived
                ? `Last successful dashboard response: ${lastDataReceived.toLocaleString()}`
                : "No successful dashboard response received yet.";
        }

        if (overallStatus) overallStatus.textContent = "CONNECTION LOST";

        if (overallDescription) {
            overallDescription.textContent =
                "The website cannot currently communicate with Firebase.";
        }

        if (overallIcon) overallIcon.textContent = "🔌";

        if (overallBox) {
            overallBox.style.borderColor = "rgba(255, 91, 104, 0.45)";
            overallBox.style.background = "rgba(255, 91, 104, 0.07)";
        }

        return;
    }

    const heartbeatTimestamp = getTimestampMs(data.lastHeartbeat);

    let heartbeatAge = null;
    let espOnline = false;
    let heartbeatValid = false;

    if (heartbeatTimestamp !== null && heartbeatTimestamp > 0) {
        heartbeatAge = Date.now() - heartbeatTimestamp;

        if (heartbeatAge >= -5000) {
            heartbeatValid = true;
            heartbeatAge = Math.max(0, heartbeatAge);
            espOnline = heartbeatAge <= HEARTBEAT_TIMEOUT;
        }
    }

    if (heartbeatValid) {
        lastHeartbeatReceived = new Date(heartbeatTimestamp);
    }

    if (espOnline) {
        setDiagnosticStatus(
            "diagnosticEspIndicator",
            "diagnosticEspStatus",
            "ONLINE",
            `ESP32 heartbeat received ${Math.floor(heartbeatAge / 1000)} seconds ago. Controller is communicating normally.`,
            "online"
        );
    } else if (heartbeatValid) {
        setDiagnosticStatus(
            "diagnosticEspIndicator",
            "diagnosticEspStatus",
            "OFFLINE",
            `Last heartbeat was ${Math.floor(heartbeatAge / 1000)} seconds ago. No recent controller update received.`,
            "offline"
        );
    } else {
        setDiagnosticStatus(
            "diagnosticEspIndicator",
            "diagnosticEspStatus",
            "WAITING FOR HEARTBEAT",
            "No valid ESP32 heartbeat timestamp is available in Firebase.",
            "warning"
        );
    }

    const overhead = Number(data.overheadLevel);
    const sump = Number(data.sumpLevel);

    const validOverhead =
        Number.isFinite(overhead) && overhead >= 0 && overhead <= 100;

    const validSump =
        Number.isFinite(sump) && sump >= 0 && sump <= 100;

    const validLevels = validOverhead && validSump;

    const sensorsOkay =
        espOnline &&
        data.sensorStatus === "OK" &&
        validLevels;

    if (sensorsOkay) {
        setDiagnosticStatus(
            "diagnosticSensorIndicator",
            "diagnosticSensorStatus",
            "HEALTHY",
            "Both water-level sensors are reporting valid readings.",
            "online"
        );
    } else if (!espOnline) {
        setDiagnosticStatus(
            "diagnosticSensorIndicator",
            "diagnosticSensorStatus",
            "UNVERIFIED",
            "The controller is not sending a recent heartbeat. Sensor readings may be stale.",
            "warning"
        );
    } else {
        setDiagnosticStatus(
            "diagnosticSensorIndicator",
            "diagnosticSensorStatus",
            "CHECK SENSORS",
            "Sensor status or water-level readings indicate a possible issue.",
            "warning"
        );
    }

    if (lastUpdate) {
        lastUpdate.textContent = heartbeatValid
            ? lastHeartbeatReceived.toLocaleTimeString()
            : "NOT AVAILABLE";
    }

    if (lastUpdateDescription) {
        lastUpdateDescription.textContent = heartbeatValid
            ? `Last ESP32 heartbeat received ${Math.floor(heartbeatAge / 1000)} seconds ago.`
            : "Waiting for a valid heartbeat timestamp from the ESP32.";
    }

    let condition;
    let description;
    let icon;
    let borderColor;
    let background;

    if (!espOnline && heartbeatValid) {
        condition = "CONTROLLER OFFLINE";
        description = "Firebase is reachable, but the ESP32 has stopped sending recent heartbeats.";
        icon = "🔴";
        borderColor = "rgba(255, 91, 104, 0.45)";
        background = "rgba(255, 91, 104, 0.07)";
    } else if (!heartbeatValid) {
        condition = "WAITING FOR HEARTBEAT";
        description = "Firebase is connected, but a valid ESP32 heartbeat has not been received.";
        icon = "⏳";
        borderColor = "rgba(255, 189, 74, 0.45)";
        background = "rgba(255, 189, 74, 0.07)";
    } else if (!sensorsOkay) {
        condition = "WARNING";
        description = "The ESP32 is online, but one or more water sensors need attention.";
        icon = "⚠️";
        borderColor = "rgba(255, 189, 74, 0.45)";
        background = "rgba(255, 189, 74, 0.07)";
    } else {
        condition = "HEALTHY";
        description = "ESP32 is online, Firebase is connected, and both water-level sensors are reporting normally.";
        icon = "✅";
        borderColor = "rgba(0, 229, 168, 0.35)";
        background = "rgba(0, 229, 168, 0.05)";
    }

    if (overallStatus) overallStatus.textContent = condition;
    if (overallDescription) overallDescription.textContent = description;
    if (overallIcon) overallIcon.textContent = icon;

    if (overallBox) {
        overallBox.style.borderColor = borderColor;
        overallBox.style.background = background;
    }
}

// ------------------------------------

async function recordEvent(title, description, icon, type) {
    const event = {
        title,
        description,
        icon,
        type,
        timestamp: Date.now()
    };

    try {
        const response = await fetch(HISTORY_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(event)
        });

        if (!response.ok) {
            throw new Error(`History save error: ${response.status}`);
        }

        console.log("Event recorded:", title);
        await loadEventHistory();
    } catch (error) {
        console.error("Unable to save event history:", error);
    }
}

function trackEvents(data) {
    const overhead = Number(data.overheadLevel);
    const sump = Number(data.sumpLevel);

    const pump = parsePumpStatus(data.pumpStatus);

    const current = {
        pump,
        sensor: data.sensorStatus,
        alert: parseBoolean(data.alertActive),
        overheadFull: Number.isFinite(overhead) && overhead >= 90,
        sumpLow: Number.isFinite(sump) && sump <= 20
    };

    if (previousSnapshot === null) {
        previousSnapshot = current;
        return;
    }

    const old = previousSnapshot;

    if (current.pump !== null && old.pump !== null && current.pump !== old.pump) {
        if (current.pump) {
            recordEvent("Water pump switched ON", "The automatic water pump has started.", "🚰", "success");
        } else {
            recordEvent("Water pump switched OFF", "The water pump has stopped.", "⚙️", "warning");
        }
    }

    if (current.sensor !== old.sensor) {
        if (current.sensor === "OK") {
            recordEvent("Sensors recovered", "Sensor readings are now reporting normally.", "📏", "success");
        } else {
            recordEvent("Sensor error detected", "The sensor system is reporting an issue.", "⚠️", "danger");
        }
    }

    if (current.overheadFull !== old.overheadFull) {
        if (current.overheadFull) {
            recordEvent("Overhead tank almost full", "The overhead tank has reached 90% or more.", "🏠", "warning");
        } else {
            recordEvent("Overhead tank level normal", "The overhead tank is below the full-level warning threshold.", "💧", "success");
        }
    }

    if (current.sumpLow !== old.sumpLow) {
        if (current.sumpLow) {
            recordEvent("Sump water level low", "The sump has reached 20% or less.", "🚨", "danger");
        } else {
            recordEvent("Sump water level recovered", "The sump water level is now above the low-level threshold.", "🌊", "success");
        }
    }

    if (current.alert === true && old.alert !== true) {
        recordEvent("System alert activated", "The water management system has reported an active alert.", "🔔", "warning");
    }

    previousSnapshot = current;
}

function formatEventTime(timestamp) {
    return new Date(Number(timestamp)).toLocaleString([], {
        dateStyle: "medium",
        timeStyle: "short"
    });
}

function renderEventHistory(events) {
    const list = document.getElementById("eventHistoryList");
    const count = document.getElementById("eventCount");

    if (!list || !count) return;

    list.innerHTML = "";

    const entries = Object.values(events || {})
        .filter(event =>
            event &&
            typeof event.title === "string" &&
            Number.isFinite(Number(event.timestamp))
        )
        .sort((a, b) => Number(b.timestamp) - Number(a.timestamp))
        .slice(0, MAX_EVENTS);

    count.textContent = `${entries.length} EVENTS`;

    if (entries.length === 0) {
        const empty = document.createElement("div");
        empty.className = "event-empty";

        const icon = document.createElement("span");
        icon.textContent = "📭";

        const title = document.createElement("strong");
        title.textContent = "No events recorded yet";

        const description = document.createElement("p");
        description.textContent = "System activities will appear here.";

        empty.append(icon, title, description);
        list.appendChild(empty);
        return;
    }

    entries.forEach(event => {
        const item = document.createElement("div");
        item.className = "event-item";

        const eventIcon = document.createElement("div");
        eventIcon.className = `event-icon ${event.type || ""}`;
        eventIcon.textContent = event.icon || "📋";

        const details = document.createElement("div");
        details.className = "event-details";

        const title = document.createElement("strong");
        title.textContent = event.title;

        const description = document.createElement("p");
        description.textContent = event.description || "";

        details.append(title, description);

        const time = document.createElement("span");
        time.className = "event-time";
        time.textContent = formatEventTime(event.timestamp);

        item.append(eventIcon, details, time);
        list.appendChild(item);
    });
}

async function loadEventHistory() {
    if (historyLoading) return;

    historyLoading = true;

    try {
        const query = encodeURIComponent('"$key"');

        const response = await fetch(
            `${HISTORY_URL}?orderBy=${query}&limitToLast=${MAX_EVENTS}`,
            { method: "GET", cache: "no-store" }
        );

        if (!response.ok) {
            throw new Error(`History fetch error: ${response.status}`);
        }

        renderEventHistory(await response.json());
    } catch (error) {
        console.error("Unable to load event history:", error);
    } finally {
        historyLoading = false;
    }
}

async function clearEventHistory() {
    const button = document.getElementById("clearHistoryButton");
    if (!button) return;

    const confirmed = window.confirm(
        "Are you sure you want to permanently delete all event history? This cannot be undone."
    );

    if (!confirmed) return;

    button.disabled = true;
    button.textContent = "CLEARING...";

    try {
        // Delete both logs: event history and system events
        const responses = await Promise.all(
            [HISTORY_URL, `${FIREBASE_ROOT}/systemEvents.json`].map(url =>
                fetch(url, { method: "DELETE" })
            )
        );
        const response = responses.find(r => !r.ok);

        if (response) {
            throw new Error(`History delete error: ${response.status}`);
        }

        renderEventHistory(null);

        console.log("Event history cleared successfully.");

        // Refresh the pump counts straight away (History page)
        if (typeof updatePumpStatistics === "function") updatePumpStatistics();

        showAlert(
            "Event history cleared",
            "All previous event records have been deleted.",
            "normal",
            "🗑️"
        );

        await loadEventHistory();
    } catch (error) {
        console.error("Unable to clear event history:", error);
        window.alert("Could not clear the history. Please try again.");

        showAlert(
            "Unable to clear history",
            "Firebase could not delete the event records. Please try again.",
            "danger",
            "⚠️"
        );

        await loadEventHistory();
    } finally {
        button.disabled = false;
        button.textContent = "🗑️ Clear History";
    }
}

// ------------------------------------
// LIVE DASHBOARD
// ------------------------------------

function updateDashboard(data) {
    if (!data || typeof data !== "object") {
        throw new Error("No water system data found.");
    }

    const overhead = Number(data.overheadLevel);
    const sump = Number(data.sumpLevel);
    const pump = parsePumpStatus(data.pumpStatus);

    const validOverhead =
        Number.isFinite(overhead) && overhead >= 0 && overhead <= 100;

    const validSump =
        Number.isFinite(sump) && sump >= 0 && sump <= 100;


    if (!validOverhead || !validSump) {
        document.getElementById("sensorStatus").textContent = "ERROR";
        document.getElementById("espStatus").textContent = "CONNECTED";
        document.getElementById("pumpHealth").textContent = "CHECK DATA";

        showAlert(
            "Sensor data unavailable",
            "One or both water level readings are invalid. Check the sensors.",
            "danger",
            "⚠️"
        );

        document.getElementById("overheadLevel").textContent = "--%";
        document.getElementById("sumpLevel").textContent = "--%";
        document.getElementById("overheadState").textContent = "ERROR";
        document.getElementById("sumpState").textContent = "ERROR";

        updateWater("overheadWater", 0);
        updateWater("sumpWater", 0);
        updateGauge("overheadGauge", 0);
        updateGauge("sumpGauge", 0);

        document.getElementById("lastUpdated").textContent =
            new Date().toLocaleTimeString();

        return;
    }

    document.getElementById("overheadLevel").textContent = `${Math.round(overhead)}%`;
    document.getElementById("overheadState").textContent = getLevelStatus(overhead);
    document.getElementById("overheadLabel").textContent = `${Math.round(overhead)}% water available`;

    updateWater("overheadWater", overhead);
    updateGauge("overheadGauge", overhead);

    document.getElementById("sumpLevel").textContent = `${Math.round(sump)}%`;
    document.getElementById("sumpState").textContent = getLevelStatus(sump, true);
    document.getElementById("sumpLabel").textContent = `${Math.round(sump)}% water available`;

    updateWater("sumpWater", sump);
    updateGauge("sumpGauge", sump);

    const pumpVisual = document.getElementById("pumpVisual");
    const pumpStatusText = document.getElementById("pumpStatus");

    if (pump === true) {
        pumpVisual.classList.add("running");
        pumpStatusText.textContent = "PUMP ON";

        document.getElementById("pumpDescription").textContent =
            "The water pump is currently running.";

        setDot("pumpDot", true);
        document.getElementById("pumpHealth").textContent = "RUNNING";
    } else if (pump === false) {
        pumpVisual.classList.remove("running");
        pumpStatusText.textContent = "PUMP OFF";

        document.getElementById("pumpDescription").textContent =
            "The water pump is currently stopped.";

        setDot("pumpDot", false);
        document.getElementById("pumpHealth").textContent = "STOPPED";
    } else {
        pumpVisual.classList.remove("running");
        pumpStatusText.textContent = "UNKNOWN";

        document.getElementById("pumpDescription").textContent =
            "Pump information is unavailable.";

        document.getElementById("pumpHealth").textContent = "UNKNOWN";
        setDot("pumpDot", null);
    }

    document.getElementById("espStatus").textContent = "CONNECTED";

    const sensorStatus = data.sensorStatus;

    document.getElementById("sensorStatus").textContent =
        sensorStatus === "OK" ? "NORMAL" : "CHECK SENSOR";

    if (sensorStatus !== "OK") {
        showAlert("Sensor warning", "The sensor system is reporting an issue.", "danger", "⚠️");
    } else if (sump <= 20) {
        showAlert("Sump water level is low", "The sump has 20% or less water remaining.", "danger", "🚨");
    } else if (overhead >= 90) {
        showAlert("Overhead tank is almost full", "The overhead tank has reached 90% or more.", "warning", "⚠️");
    } else if (data.alertActive === true) {
        showAlert("Active system alert", "The water system has reported an active alert.", "warning", "🔔");
    } else if (pump === true) {
        showAlert("Water pump is running", "The automatic water filling system is active.", "normal", "🚰");
    } else {
        showAlert("System operating normally", "Water levels are being monitored successfully.", "normal", "✅");
    }

    document.getElementById("lastUpdated").textContent =
        new Date().toLocaleTimeString();
}

async function fetchWaterData() {
    try {
        const response = await fetch(FIREBASE_URL, {
            method: "GET",
            cache: "no-store"
        });

        if (!response.ok) {
            throw new Error(`Firebase HTTP error: ${response.status}`);
        }

        const data = await response.json();

        if (!data) {
            throw new Error("Firebase returned empty data.");
        }

        firebaseConnected = true;
        lastDataReceived = new Date();

        setDot("connectionDot", true);

        document.getElementById("connectionStatus").textContent = "Connected";

        trackEvents(data);
        updateDashboard(data);
        updateDiagnostics(data, true);

    } catch (error) {
        console.error("Firebase error:", error);

        firebaseConnected = false;

        setDot("connectionDot", false);

        document.getElementById("connectionStatus").textContent = "Disconnected";
        document.getElementById("espStatus").textContent = "DISCONNECTED";
        document.getElementById("sensorStatus").textContent = "UNAVAILABLE";
        document.getElementById("pumpHealth").textContent = "UNAVAILABLE";

        updateDiagnostics(null, false);

        showAlert(
            "Connection lost",
            "Unable to retrieve live data from Firebase. Checking again...",
            "danger",
            "🔌"
        );
    }
}

// ------------------------------------
// SYSTEM ANALYTICS
// ------------------------------------

function getAnalyticsPeriod() {
    const selector = document.getElementById("analyticsPeriod");
    return selector ? selector.value : "today";
}

function getPeriodStart(period, now) {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);

    if (period === "today") return start.getTime();

    const days = Number(period);
    start.setDate(start.getDate() - (days - 1));

    return start.getTime();
}

function formatRuntime(milliseconds) {
    const totalMinutes = Math.floor(milliseconds / 60000);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;

    if (hours === 0 && minutes === 0) return "0 min";
    if (hours === 0) return `${minutes} min`;
    if (minutes === 0) return `${hours} hr`;

    return `${hours} hr ${minutes} min`;
}

function calculateAverage(values) {
    if (!values.length) return null;

    const total = values.reduce((sum, value) => sum + value, 0);
    return total / values.length;
}

function groupReadingsByDay(readings) {
    const groups = {};

    readings.forEach(reading => {
        const date = new Date(reading.timestamp);

        const key = [
            date.getFullYear(),
            String(date.getMonth() + 1).padStart(2, "0"),
            String(date.getDate()).padStart(2, "0")
        ].join("-");

        if (!groups[key]) {
            groups[key] = { overhead: [], sump: [] };
        }

        groups[key].overhead.push(reading.overheadLevel);
        groups[key].sump.push(reading.sumpLevel);
    });

    return groups;
}

// ------------------------------------
// PUMP PERFORMANCE CALCULATIONS
// ------------------------------------

function calculatePumpStats(events, startTime, endTime) {
    const sortedEvents = events
        .filter(event =>
            event &&
            Number.isFinite(event.timestamp) &&
            event.timestamp <= endTime
        )
        .sort((a, b) => a.timestamp - b.timestamp);

    let pumpIsOn = null;
    let runtime = 0;
    let activations = 0;
    let completedSessions = 0;
    let sessionStart = null;

    sortedEvents.forEach(event => {
        if (event.timestamp >= startTime) return;

        const status = getPumpEventStatus(event);
        if (status === null) return;

        pumpIsOn = status;
    });

    if (pumpIsOn === true) {
        sessionStart = startTime;
    }

    sortedEvents.forEach(event => {
        if (event.timestamp < startTime || event.timestamp > endTime) return;

        const newStatus = getPumpEventStatus(event);
        if (newStatus === null || newStatus === pumpIsOn) return;

        if (newStatus === true) {
            activations++;
            sessionStart = event.timestamp;
        } else if (pumpIsOn === true && sessionStart !== null) {
            const duration = Math.max(0, event.timestamp - sessionStart);

            runtime += duration;
            completedSessions++;
            sessionStart = null;
        }

        pumpIsOn = newStatus;
    });

    if (pumpIsOn === true && sessionStart !== null) {
        runtime += Math.max(0, endTime - sessionStart);
    }

    return {
        runtime,
        activations,
        completedSessions,
        averageSessionRuntime: completedSessions > 0
            ? runtime / (completedSessions + (pumpIsOn === true ? 1 : 0))
            : null
    };
}

function getPumpEventStatus(event) {
    if (typeof event.pumpStatus === "boolean") {
        return event.pumpStatus;
    }

    if (event.event === "PUMP_ON") return true;
    if (event.event === "PUMP_OFF") return false;

    return null;
}

// ------------------------------------
// WATER LEVEL INSIGHTS
// ------------------------------------

function getExtremeReading(readings, property, highest = true) {
    if (!readings.length) return null;

    return readings.reduce((best, reading) => {
        if (!best) return reading;

        if (highest) {
            return reading[property] > best[property] ? reading : best;
        }

        return reading[property] < best[property] ? reading : best;
    }, null);
}

function formatInsightDate(timestamp) {
    if (!timestamp) return "--";

    return new Date(timestamp).toLocaleString([], {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function setInsightValue(id, value) {
    const element = document.getElementById(id);
    if (element) element.textContent = value;
}

function renderAutomaticInsights(readings, pumpStats, period) {
    const container = document.getElementById("automaticInsightsList");
    if (!container) return;

    container.innerHTML = "";

    const insights = [];

    if (readings.length === 0) {
        insights.push({
            icon: "📊",
            title: "Waiting for water readings",
            description: "Performance observations will appear after the ESP32 records water level readings."
        });
    } else {
        const avgOverhead = calculateAverage(readings.map(r => r.overheadLevel));
        const avgSump = calculateAverage(readings.map(r => r.sumpLevel));

        const lowestOverhead = getExtremeReading(readings, "overheadLevel", false);
        const highestOverhead = getExtremeReading(readings, "overheadLevel", true);
        const lowestSump = getExtremeReading(readings, "sumpLevel", false);

        if (avgOverhead >= 85) {
            insights.push({
                icon: "🏠",
                title: "Overhead tank usually stays high",
                description: `The average overhead tank level was ${avgOverhead.toFixed(1)}%. Monitor for possible unnecessary filling if this pattern continues.`
            });
        } else if (avgOverhead <= 30) {
            insights.push({
                icon: "💧",
                title: "Overhead tank levels are low",
                description: `The average overhead tank level was ${avgOverhead.toFixed(1)}%. Consider checking water availability and pump operation.`
            });
        } else {
            insights.push({
                icon: "✅",
                title: "Overhead tank level looks balanced",
                description: `The average overhead tank level was ${avgOverhead.toFixed(1)}% during the selected period.`
            });
        }

        if (lowestSump && lowestSump.sumpLevel <= 20) {
            insights.push({
                icon: "🚨",
                title: "Low sump level detected",
                description: `The sump reached ${lowestSump.sumpLevel.toFixed(1)}% on ${formatInsightDate(lowestSump.timestamp)}. Check the water supply if this happens frequently.`
            });
        } else if (avgSump >= 80) {
            insights.push({
                icon: "🌊",
                title: "Sump water availability is good",
                description: `The average sump level was ${avgSump.toFixed(1)}% during the selected period.`
            });
        } else {
            insights.push({
                icon: "📉",
                title: "Keep an eye on sump levels",
                description: `The average sump level was ${avgSump.toFixed(1)}%. Continue monitoring incoming water availability.`
            });
        }

        if (highestOverhead.overheadLevel >= 95) {
            insights.push({
                icon: "⚠️",
                title: "Near-full overhead tank reading",
                description: `The overhead tank reached ${highestOverhead.overheadLevel.toFixed(1)}% on ${formatInsightDate(highestOverhead.timestamp)}.`
            });
        }

        insights.push({
            icon: "📈",
            title: "Water level averages",
            description: `Across ${readings.length} recorded readings, the overhead tank averaged ${avgOverhead.toFixed(1)}% and the sump averaged ${avgSump.toFixed(1)}%.`
        });
    }

    if (pumpStats.activations > 0) {
        insights.push({
            icon: "🚰",
            title: "Pump activity recorded",
            description: `The pump started ${pumpStats.activations} time(s) during the selected period.`
        });
    } else {
        insights.push({
            icon: "⚙️",
            title: "No pump starts recorded",
            description: "No pump start transition was found in the selected period. This may mean the pump did not start or that event data is incomplete."
        });
    }

    if (pumpStats.completedSessions > 0) {
        insights.push({
            icon: "⏱️",
            title: "Average pump session",
            description: `The average completed pump session lasted ${formatRuntime(pumpStats.averageSessionRuntime)}.`
        });
    }

    insights.forEach(insight => {
        const item = document.createElement("div");
        item.className = "automatic-insight-item";

        const icon = document.createElement("div");
        icon.className = "automatic-insight-icon";
        icon.textContent = insight.icon;

        const details = document.createElement("div");

        const title = document.createElement("strong");
        title.textContent = insight.title;

        const description = document.createElement("p");
        description.textContent = insight.description;

        details.append(title, description);
        item.append(icon, details);
        container.appendChild(item);
    });

    const note = document.getElementById("insightsDataNote");

    if (note) {
        const periodText = period === "today" ? "today" : `the last ${period} days`;

        note.textContent =
            `Insights are based on ${readings.length} stored water readings and pump transition records from ${periodText}. Results become more reliable as more data is collected.`;
    }
}

function updatePerformanceInsights(readings, pumpStats, period, startTime, now) {
    const highestOverhead = getExtremeReading(readings, "overheadLevel", true);
    const lowestOverhead = getExtremeReading(readings, "overheadLevel", false);
    const highestSump = getExtremeReading(readings, "sumpLevel", true);
    const lowestSump = getExtremeReading(readings, "sumpLevel", false);

    setInsightValue("insightHighestTank", highestOverhead ? `${highestOverhead.overheadLevel.toFixed(1)}%` : "--");
    setInsightValue("insightHighestTankDate", highestOverhead ? formatInsightDate(highestOverhead.timestamp) : "No data yet");
    setInsightValue("insightLowestTank", lowestOverhead ? `${lowestOverhead.overheadLevel.toFixed(1)}%` : "--");
    setInsightValue("insightLowestTankDate", lowestOverhead ? formatInsightDate(lowestOverhead.timestamp) : "No data yet");
    setInsightValue("insightHighestSump", highestSump ? `${highestSump.sumpLevel.toFixed(1)}%` : "--");
    setInsightValue("insightHighestSumpDate", highestSump ? formatInsightDate(highestSump.timestamp) : "No data yet");
    setInsightValue("insightLowestSump", lowestSump ? `${lowestSump.sumpLevel.toFixed(1)}%` : "--");
    setInsightValue("insightLowestSumpDate", lowestSump ? formatInsightDate(lowestSump.timestamp) : "No data yet");

    const daysInPeriod = period === "today" ? 1 : Number(period);

    const elapsedDays = Math.max(
        1,
        Math.min(daysInPeriod, (now - startTime) / 86400000)
    );

    const averageStarts = pumpStats.activations / elapsedDays;

    setInsightValue("insightAverageStarts", averageStarts.toFixed(1));

    setInsightValue(
        "insightAverageRun",
        pumpStats.averageSessionRuntime === null
            ? "--"
            : formatRuntime(pumpStats.averageSessionRuntime)
    );

    renderAutomaticInsights(readings, pumpStats, period);
}

// ------------------------------------
// CHARTS
// ------------------------------------

const DEFAULT_CHART_COLOURS = {
    overheadHistoryChart: "#0a7cff",
    sumpHistoryChart: "#12945a"
};

function getChartColour(canvasId) {
    try {
        const saved = localStorage.getItem(`h2o-colour-${canvasId}`);
        if (/^#[0-9a-f]{6}$/i.test(saved)) return saved;
    } catch (e) {}
    return DEFAULT_CHART_COLOURS[canvasId];
}

// Colour pickers exist only on the Analytics page
document.querySelectorAll("input[data-chart]").forEach(input => {
    const id = input.dataset.chart;
    input.value = getChartColour(id);

    input.addEventListener("input", () => {
        try { localStorage.setItem(`h2o-colour-${id}`, input.value); } catch (e) {}

        const chart = id === "overheadHistoryChart" ? overheadChart : sumpChart;
        if (!chart) return;

        Object.assign(chart.data.datasets[0], {
            borderColor: input.value,
            backgroundColor: `${input.value}33`,
            pointBackgroundColor: input.value
        });
        chart.update();
    });
});

function createAnalyticsChart(canvasId, existingChart, labels, values, label) {
    const canvas = document.getElementById(canvasId);

    if (!canvas || typeof Chart === "undefined") {
        console.warn("Chart.js or chart canvas unavailable:", canvasId);
        return existingChart;
    }

    if (existingChart) existingChart.destroy();

    const colour = getChartColour(canvasId);

    return new Chart(canvas, {
        type: "line",
        data: {
            labels,
            datasets: [{
                label,
                data: values,
                borderColor: colour,
                backgroundColor: `${colour}33`,
                pointBackgroundColor: colour,
                borderWidth: 2,
                tension: 0.35,
                fill: true,
                pointRadius: 3,
                pointHoverRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                intersect: false,
                mode: "index"
            },
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: context =>
                            `${context.dataset.label}: ${context.parsed.y}%`
                    }
                }
            },
            scales: {
                y: {
                    min: 0,
                    max: 100,
                    ticks: {
                        callback: value => `${value}%`
                    }
                },
                x: {
                    ticks: {
                        maxTicksLimit: 8
                    }
                }
            }
        }
    });
}

function setChartEmptyState(emptyId, hasData) {
    const element = document.getElementById(emptyId);

    if (element) {
        element.style.display = hasData ? "none" : "block";
    }
}

// ------------------------------------
// UPDATE ANALYTICS DASHBOARD
// ------------------------------------

function updateAnalyticsDashboard() {
    const period = getAnalyticsPeriod();
    const now = Date.now();
    const startTime = getPeriodStart(period, now);

    const filteredReadings = waterReadings.filter(reading =>
        reading.timestamp >= startTime &&
        reading.timestamp <= now
    );

    const overheadValues = filteredReadings.map(reading => reading.overheadLevel);
    const sumpValues = filteredReadings.map(reading => reading.sumpLevel);

    const averageOverhead = calculateAverage(overheadValues);
    const averageSump = calculateAverage(sumpValues);

    const pumpStats = calculatePumpStats(pumpEvents, startTime, now);

    document.getElementById("analyticsPumpRuntime").textContent =
        formatRuntime(pumpStats.runtime);

    document.getElementById("analyticsPumpActivations").textContent =
        pumpStats.activations;

    document.getElementById("analyticsAverageTank").textContent =
        averageOverhead === null ? "--" : `${averageOverhead.toFixed(1)}%`;

    document.getElementById("analyticsAverageSump").textContent =
        averageSump === null ? "--" : `${averageSump.toFixed(1)}%`;

    const runtimeDescription = document.getElementById("analyticsRuntimeDescription");

    if (runtimeDescription) {
        runtimeDescription.textContent =
            period === "today"
                ? "Pump operating time today"
                : `Pump operating time over the last ${period} days`;
    }

    let chartLabels = [];
    let overheadChartValues = [];
    let sumpChartValues = [];

    if (period === "today") {
        const sorted = [...filteredReadings].sort((a, b) => a.timestamp - b.timestamp);

        chartLabels = sorted.map(reading =>
            new Date(reading.timestamp).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit"
            })
        );

        overheadChartValues = sorted.map(reading => reading.overheadLevel);
        sumpChartValues = sorted.map(reading => reading.sumpLevel);
    } else {
        const grouped = groupReadingsByDay(filteredReadings);
        const days = Number(period);

        for (let i = days - 1; i >= 0; i--) {
            const date = new Date();
            date.setHours(0, 0, 0, 0);
            date.setDate(date.getDate() - i);

            const key = [
                date.getFullYear(),
                String(date.getMonth() + 1).padStart(2, "0"),
                String(date.getDate()).padStart(2, "0")
            ].join("-");

            const group = grouped[key];

            chartLabels.push(
                date.toLocaleDateString([], {
                    day: "numeric",
                    month: "short"
                })
            );

            overheadChartValues.push(group ? calculateAverage(group.overhead) : null);
            sumpChartValues.push(group ? calculateAverage(group.sump) : null);
        }
    }

    const hasOverheadData = overheadChartValues.some(
        value => value !== null && value !== undefined
    );

    const hasSumpData = sumpChartValues.some(
        value => value !== null && value !== undefined
    );

    setChartEmptyState("overheadChartEmpty", hasOverheadData);
    setChartEmptyState("sumpChartEmpty", hasSumpData);

    overheadChart = createAnalyticsChart(
        "overheadHistoryChart",
        overheadChart,
        chartLabels,
        overheadChartValues,
        "Overhead Tank"
    );

    sumpChart = createAnalyticsChart(
        "sumpHistoryChart",
        sumpChart,
        chartLabels,
        sumpChartValues,
        "Underground Sump"
    );

    const updatedElement = document.getElementById("analyticsUpdated");

    if (updatedElement) {
        updatedElement.textContent = `Updated ${new Date().toLocaleTimeString()}`;
    }

    const summary = document.getElementById("analyticsSummary");

    if (summary) {
        if (filteredReadings.length === 0) {
            summary.textContent =
                "No water readings are available for this period yet. " +
                "The analytics will update as your ESP32 records new readings.";
        } else {
            summary.textContent =
                `Based on ${filteredReadings.length} recorded water readings, ` +
                `the overhead tank averaged ${averageOverhead.toFixed(1)}% ` +
                `and the sump averaged ${averageSump.toFixed(1)}%. ` +
                `The pump ran for ${formatRuntime(pumpStats.runtime)} ` +
                `and recorded ${pumpStats.activations} activations.`;
        }
    }

    updatePerformanceInsights(
        filteredReadings,
        pumpStats,
        period,
        startTime,
        now
    );
}

// ------------------------------------
// ANALYTICS CONNECTION STATUS
// ------------------------------------

function updateAnalyticsConnectionStatus(connected) {
    const connectionStatus = document.getElementById("connectionStatus");

    setDot("connectionDot", connected);

    if (connectionStatus) {
        connectionStatus.textContent = connected
            ? "Connected"
            : "Disconnected";
    }
}

// ------------------------------------
// LOAD ANALYTICS FROM FIREBASE
// ------------------------------------

async function loadAnalytics() {
    if (analyticsLoading) return;

    analyticsLoading = true;

    try {
        const [waterResponse, pumpResponse] = await Promise.all([
            fetch(WATER_READINGS_URL, {
                method: "GET",
                cache: "no-store"
            }),
            fetch(PUMP_EVENTS_URL, {
                method: "GET",
                cache: "no-store"
            })
        ]);

        if (!waterResponse.ok) {
            throw new Error(`Water analytics error: ${waterResponse.status}`);
        }

        if (!pumpResponse.ok) {
            throw new Error(`Pump analytics error: ${pumpResponse.status}`);
        }

        const waterData = await waterResponse.json();
        const pumpData = await pumpResponse.json();

        updateAnalyticsConnectionStatus(true);

        waterReadings = Object.values(waterData || {})
            .map(reading => ({
                timestamp: getTimestampMs(reading.timestamp),
                overheadLevel: Number(reading.overheadLevel),
                sumpLevel: Number(reading.sumpLevel)
            }))
            .filter(reading =>
                reading.timestamp !== null &&
                Number.isFinite(reading.overheadLevel) &&
                Number.isFinite(reading.sumpLevel) &&
                reading.overheadLevel >= 0 &&
                reading.overheadLevel <= 100 &&
                reading.sumpLevel >= 0 &&
                reading.sumpLevel <= 100
            );

        pumpEvents = Object.values(pumpData || {})
            .map(event => ({
                timestamp: getTimestampMs(event.timestamp),
                event: event.event,
                pumpStatus: parsePumpStatus(event.pumpStatus)
            }))
            .filter(event => event.timestamp !== null);

        console.log("Analytics loaded:", {
            waterReadings: waterReadings.length,
            pumpEvents: pumpEvents.length
        });

        updateAnalyticsDashboard();
    } catch (error) {
        console.error("Unable to load analytics:", error);

        updateAnalyticsConnectionStatus(false);

        const summary = document.getElementById("analyticsSummary");

        if (summary) {
            summary.textContent =
                "Unable to retrieve analytics from Firebase. " +
                "Please check your connection and try again.";
        }

        const note = document.getElementById("insightsDataNote");

        if (note) {
            note.textContent =
                "Unable to retrieve performance insight data from Firebase.";
        }
    } finally {
        analyticsLoading = false;
    }
}

// ------------------------------------
// CSV EXPORT FUNCTIONS
// ------------------------------------

function escapeCSV(value) {
    if (value === null || value === undefined) return "";

    const text = String(value);
    return `"${text.replace(/"/g, '""')}"`;
}

function downloadCSV(filename, rows) {
    if (!rows || rows.length === 0) {
        setExportStatus("There is no data available to export.");
        return false;
    }

    const csvContent = "\uFEFF" + rows
        .map(row => row.map(escapeCSV).join(","))
        .join("\r\n");

    const blob = new Blob([csvContent], {
        type: "text/csv;charset=utf-8;"
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = filename;

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    URL.revokeObjectURL(url);

    setExportStatus(`${filename} downloaded successfully.`);
    console.log("CSV exported:", filename);

    return true;
}

function setExportStatus(message) {
    const status = document.getElementById("exportStatus");

    if (status) {
        status.textContent = message;
    }
}

function getExportPeriodData() {
    const period = getAnalyticsPeriod();
    const now = Date.now();
    const startTime = getPeriodStart(period, now);

    const readings = waterReadings
        .filter(reading =>
            reading.timestamp >= startTime &&
            reading.timestamp <= now
        )
        .sort((a, b) => a.timestamp - b.timestamp);

    const events = pumpEvents
        .filter(event =>
            event.timestamp >= startTime &&
            event.timestamp <= now
        )
        .sort((a, b) => a.timestamp - b.timestamp);

    return {
        period,
        now,
        startTime,
        readings,
        events
    };
}

function getPeriodLabel(period) {
    if (period === "today") return "Today";
    return `Last ${period} Days`;
}

function getExportFilename(name, period) {
    const date = new Date().toISOString().slice(0, 10);
    const periodName = period === "today" ? "today" : `${period}-days`;

    return `H2O_${name}_${periodName}_${date}.csv`;
}

function exportWaterReadings() {
    const data = getExportPeriodData();

    if (data.readings.length === 0) {
        setExportStatus("No water readings found for the selected period.");
        return;
    }

    const rows = [
        [
            "Timestamp",
            "Date",
            "Time",
            "Overhead Tank Level (%)",
            "Underground Sump Level (%)"
        ]
    ];

    data.readings.forEach(reading => {
        const date = new Date(reading.timestamp);

        rows.push([
            date.toISOString(),
            date.toLocaleDateString(),
            date.toLocaleTimeString(),
            reading.overheadLevel,
            reading.sumpLevel
        ]);
    });

    downloadCSV(getExportFilename("Water_Readings", data.period), rows);
}

function exportPumpEvents() {
    const data = getExportPeriodData();

    if (data.events.length === 0) {
        setExportStatus("No pump events found for the selected period.");
        return;
    }

    const rows = [
        ["Timestamp", "Date", "Time", "Event", "Pump Status"]
    ];

    data.events.forEach(event => {
        const date = new Date(event.timestamp);

        let status = "Unknown";

        if (event.pumpStatus === true) status = "ON";
        else if (event.pumpStatus === false) status = "OFF";

        rows.push([
            date.toISOString(),
            date.toLocaleDateString(),
            date.toLocaleTimeString(),
            event.event || "Pump transition",
            status
        ]);
    });

    downloadCSV(getExportFilename("Pump_Events", data.period), rows);
}

function exportPerformanceReport() {
    const data = getExportPeriodData();

    if (data.readings.length === 0 && data.events.length === 0) {
        setExportStatus("No analytics data found for the selected period.");
        return;
    }

    const overheadValues = data.readings.map(reading => reading.overheadLevel);
    const sumpValues = data.readings.map(reading => reading.sumpLevel);

    const averageOverhead = calculateAverage(overheadValues);
    const averageSump = calculateAverage(sumpValues);

    const highestOverhead = getExtremeReading(data.readings, "overheadLevel", true);
    const lowestOverhead = getExtremeReading(data.readings, "overheadLevel", false);
    const highestSump = getExtremeReading(data.readings, "sumpLevel", true);
    const lowestSump = getExtremeReading(data.readings, "sumpLevel", false);

    const pumpStats = calculatePumpStats(pumpEvents, data.startTime, data.now);

    const rows = [
        ["H2O SMART WATER MANAGEMENT SYSTEM"],
        ["PERFORMANCE REPORT"],
        ["Report Period", getPeriodLabel(data.period)],
        ["Generated At", new Date(data.now).toLocaleString()],
        [],
        ["PERFORMANCE METRIC", "VALUE"],
        ["Total Water Readings", data.readings.length],
        ["Total Pump Events", data.events.length],
        ["Average Overhead Tank Level", averageOverhead === null ? "No data" : `${averageOverhead.toFixed(2)}%`],
        ["Average Underground Sump Level", averageSump === null ? "No data" : `${averageSump.toFixed(2)}%`],
        ["Highest Overhead Tank Level", highestOverhead ? `${highestOverhead.overheadLevel.toFixed(2)}%` : "No data"],
        ["Highest Tank Reading Date", highestOverhead ? new Date(highestOverhead.timestamp).toLocaleString() : "No data"],
        ["Lowest Overhead Tank Level", lowestOverhead ? `${lowestOverhead.overheadLevel.toFixed(2)}%` : "No data"],
        ["Lowest Tank Reading Date", lowestOverhead ? new Date(lowestOverhead.timestamp).toLocaleString() : "No data"],
        ["Highest Underground Sump Level", highestSump ? `${highestSump.sumpLevel.toFixed(2)}%` : "No data"],
        ["Highest Sump Reading Date", highestSump ? new Date(highestSump.timestamp).toLocaleString() : "No data"],
        ["Lowest Underground Sump Level", lowestSump ? `${lowestSump.sumpLevel.toFixed(2)}%` : "No data"],
        ["Lowest Sump Reading Date", lowestSump ? new Date(lowestSump.timestamp).toLocaleString() : "No data"],
        ["Pump Runtime", formatRuntime(pumpStats.runtime)],
        ["Pump Activations", pumpStats.activations],
        ["Completed Pump Sessions", pumpStats.completedSessions],
        ["Average Pump Session", pumpStats.averageSessionRuntime === null ? "Insufficient data" : formatRuntime(pumpStats.averageSessionRuntime)],
        [],
        ["WATER READING RECORDS"],
        ["Timestamp", "Overhead Tank Level (%)", "Underground Sump Level (%)"]
    ];

    data.readings.forEach(reading => {
        rows.push([
            new Date(reading.timestamp).toISOString(),
            reading.overheadLevel,
            reading.sumpLevel
        ]);
    });

    rows.push([]);
    rows.push(["PUMP EVENT RECORDS"]);
    rows.push(["Timestamp", "Event", "Pump Status"]);

    data.events.forEach(event => {
        let status = "Unknown";

        if (event.pumpStatus === true) status = "ON";
        if (event.pumpStatus === false) status = "OFF";

        rows.push([
            new Date(event.timestamp).toISOString(),
            event.event || "Pump transition",
            status
        ]);
    });

    downloadCSV(getExportFilename("Performance_Report", data.period), rows);
}

// ------------------------------------
// ENGINEERING CALCULATORS
// ------------------------------------

// Convert a measurement to centimetres.
function convertToCm(value, unit) {
    switch (String(unit).toLowerCase()) {
        case "mm":
            return value / 10;

        case "m":
            return value * 100;

        case "cm":
        default:
            return value;
    }
}

// Convert a measurement to square centimetres.
function convertAreaToCm2(area, unit) {
    switch (String(unit).toLowerCase()) {
        case "mm":
            return area / 100;

        case "m":
            return area * 10000;

        case "cm":
        default:
            return area;
    }
}

function getCalculatorNumber(id) {
    const element = document.getElementById(id);

    if (!element || element.value.trim() === "") {
        return null;
    }

    const value = Number(element.value);

    return Number.isFinite(value) ? value : null;
}

function setCalculatorText(id, value) {
    const element = document.getElementById(id);

    if (element) {
        element.textContent = value;
    }
}

function setCalculatorStatus(id, message, type = "normal") {
    const element = document.getElementById(id);

    if (!element) return;

    element.textContent = message;
    element.classList.remove("success", "error", "warning");

    if (type !== "normal") {
        element.classList.add(type);
    }
}

// ------------------------------------
// RECTANGULAR CONTAINER AREA
// ------------------------------------

function calculateRectangularArea() {
    const length = getCalculatorNumber("rectLength");
    const width = getCalculatorNumber("rectWidth");
    const height = getCalculatorNumber("rectHeight");

    const unitElement = document.getElementById("rectUnit");
    const unit = unitElement ? unitElement.value : "cm";

    if (
        length === null ||
        width === null ||
        height === null ||
        length <= 0 ||
        width <= 0 ||
        height <= 0
    ) {
        setCalculatorText("rectAreaResult", "--");
        setCalculatorText("rectAreaCmResult", "--");

        setCalculatorStatus(
            "rectCalculatorStatus",
            "Enter valid positive length, width and height values.",
            "error"
        );

        return null;
    }

    const lengthCm = convertToCm(length, unit);
    const widthCm = convertToCm(width, unit);

    const areaCm2 = lengthCm * widthCm;
    const areaM2 = areaCm2 / 10000;

    setCalculatorText(
        "rectAreaResult",
        `${areaM2.toFixed(4)} m²`
    );

    setCalculatorText(
        "rectAreaCmResult",
        `${areaCm2.toFixed(2)} cm²`
    );

    setCalculatorStatus(
        "rectCalculatorStatus",
        "Rectangular container area calculated successfully.",
        "success"
    );

    return {
        areaCm2,
        heightCm: convertToCm(height, unit)
    };
}

// ------------------------------------
// CIRCULAR CONTAINER AREA
// ------------------------------------

function calculateCircularArea() {
    const diameter = getCalculatorNumber("circleDiameter");
    const height = getCalculatorNumber("circleHeight");

    const unitElement = document.getElementById("circleUnit");
    const unit = unitElement ? unitElement.value : "cm";

    if (
        diameter === null ||
        height === null ||
        diameter <= 0 ||
        height <= 0
    ) {
        setCalculatorText("circleAreaResult", "--");
        setCalculatorText("circleAreaCmResult", "--");

        setCalculatorStatus(
            "circleCalculatorStatus",
            "Enter valid positive diameter and height values.",
            "error"
        );

        return null;
    }

    const diameterCm = convertToCm(diameter, unit);
    const radiusCm = diameterCm / 2;

    const areaCm2 = Math.PI * radiusCm * radiusCm;
    const areaM2 = areaCm2 / 10000;

    setCalculatorText(
        "circleAreaResult",
        `${areaM2.toFixed(4)} m²`
    );

    setCalculatorText(
        "circleAreaCmResult",
        `${areaCm2.toFixed(2)} cm²`
    );

    setCalculatorStatus(
        "circleCalculatorStatus",
        "Circular container area calculated successfully.",
        "success"
    );

    return {
        areaCm2,
        heightCm: convertToCm(height, unit)
    };
}

// ------------------------------------
// FLOW RATE ESTIMATOR
// ------------------------------------

function calculateFlowRate() {
    const sourceElement = document.getElementById("flowAreaSource");

    const source = sourceElement
        ? sourceElement.value
        : "rectangular";

    const previousLevel = getCalculatorNumber("flowPreviousLevel");
    const currentLevel = getCalculatorNumber("flowCurrentLevel");
    const elapsedSeconds = getCalculatorNumber("flowElapsedSeconds");

    if (
        previousLevel === null ||
        currentLevel === null ||
        elapsedSeconds === null ||
        previousLevel < 0 ||
        currentLevel < 0 ||
        previousLevel > 100 ||
        currentLevel > 100 ||
        elapsedSeconds <= 0
    ) {
        setCalculatorText("flowRateResult", "--");
        setCalculatorText("flowRateM3Result", "--");

        setCalculatorStatus(
            "flowCalculatorStatus",
            "Enter valid water levels (0–100%) and a positive elapsed time.",
            "error"
        );

        return;
    }

    if (currentLevel <= previousLevel) {
        setCalculatorText("flowRateResult", "--");
        setCalculatorText("flowRateM3Result", "--");

        setCalculatorStatus(
            "flowCalculatorStatus",
            currentLevel === previousLevel
                ? "No water-level rise detected. Enter a higher current level."
                : "The water level has decreased. This calculator estimates filling flow only.",
            "warning"
        );

        return;
    }

    let container;

    if (source === "circular") {
        container = calculateCircularArea();
    } else {
        container = calculateRectangularArea();
    }

    if (!container) {
        setCalculatorText("flowRateResult", "--");
        setCalculatorText("flowRateM3Result", "--");

        setCalculatorStatus(
            "flowCalculatorStatus",
            "Complete the selected container dimensions before calculating flow.",
            "error"
        );

        return;
    }

    const levelRisePercent = currentLevel - previousLevel;

    const actualRiseCm =
        container.heightCm * (levelRisePercent / 100);

    const volumeChangeCm3 =
        container.areaCm2 * actualRiseCm;

    const volumeChangeLitres =
        volumeChangeCm3 / 1000;

    const flowLitresPerSecond =
        volumeChangeLitres / elapsedSeconds;

    const flowLitresPerMinute =
        flowLitresPerSecond * 60;

    const flowCubicMetresPerSecond =
        volumeChangeCm3 / 1000000 / elapsedSeconds;

    if (
        !Number.isFinite(flowLitresPerMinute) ||
        !Number.isFinite(flowCubicMetresPerSecond)
    ) {
        setCalculatorText("flowRateResult", "--");
        setCalculatorText("flowRateM3Result", "--");

        setCalculatorStatus(
            "flowCalculatorStatus",
            "Unable to calculate flow rate. Check the entered dimensions.",
            "error"
        );

        return;
    }

    setCalculatorText(
        "flowRateResult",
        `${flowLitresPerMinute.toFixed(3)} L/min`
    );

    setCalculatorText(
        "flowRateM3Result",
        `${flowCubicMetresPerSecond.toFixed(7)} m³/s`
    );

    setCalculatorStatus(
        "flowCalculatorStatus",
        `Estimated filling flow: ${volumeChangeLitres.toFixed(3)} litres added in ${elapsedSeconds} seconds.`,
        "success"
    );
}

// ------------------------------------
// CALCULATOR EVENT LISTENERS
// ------------------------------------

function initialiseCalculators() {
    const rectangularInputs = [
        "rectLength",
        "rectWidth",
        "rectHeight",
        "rectUnit"
    ];

    rectangularInputs.forEach(id => {
        const element = document.getElementById(id);

        if (element) {
            element.addEventListener("input", () => {
                calculateRectangularArea();

                const source = document.getElementById("flowAreaSource");

                if (!source || source.value === "rectangular") {
                    calculateFlowRate();
                }
            });

            element.addEventListener("change", () => {
                calculateRectangularArea();
                calculateFlowRate();
            });
        }
    });

    const circularInputs = [
        "circleDiameter",
        "circleHeight",
        "circleUnit"
    ];

    circularInputs.forEach(id => {
        const element = document.getElementById(id);

        if (element) {
            element.addEventListener("input", () => {
                calculateCircularArea();

                const source = document.getElementById("flowAreaSource");

                if (source && source.value === "circular") {
                    calculateFlowRate();
                }
            });

            element.addEventListener("change", () => {
                calculateCircularArea();
                calculateFlowRate();
            });
        }
    });

    const flowInputs = [
        "flowPreviousLevel",
        "flowCurrentLevel",
        "flowElapsedSeconds",
        "flowAreaSource"
    ];

    flowInputs.forEach(id => {
        const element = document.getElementById(id);

        if (element) {
            element.addEventListener("input", calculateFlowRate);
            element.addEventListener("change", calculateFlowRate);
        }
    });

    // Show initial calculator guidance.
    calculateRectangularArea();
    calculateCircularArea();

    setCalculatorText("flowRateResult", "--");
    setCalculatorText("flowRateM3Result", "--");

    setCalculatorStatus(
        "flowCalculatorStatus",
        "Enter the container dimensions, previous level, current level and elapsed time."
    );

    console.log("Engineering calculators initialized.");
}

// ------------------------------------
// START WEBSITE
// ------------------------------------

const clearHistoryButton = document.getElementById("clearHistoryButton");

if (clearHistoryButton) {
    clearHistoryButton.addEventListener("click", clearEventHistory);
}

const analyticsPeriodSelector = document.getElementById("analyticsPeriod");

if (analyticsPeriodSelector) {
    analyticsPeriodSelector.addEventListener("change", () => {
        updateAnalyticsDashboard();

        setExportStatus(
            `Export period changed to ${getPeriodLabel(getAnalyticsPeriod())}.`
        );
    });
}

const exportWaterButton = document.getElementById("exportWaterButton");

if (exportWaterButton) {
    exportWaterButton.addEventListener("click", exportWaterReadings);
}

const exportPumpButton = document.getElementById("exportPumpButton");

if (exportPumpButton) {
    exportPumpButton.addEventListener("click", exportPumpEvents);
}

const exportReportButton = document.getElementById("exportReportButton");

if (exportReportButton) {
    exportReportButton.addEventListener("click", exportPerformanceReport);
}

// ------------------------------------
// PAGE-SPECIFIC INITIALISATION
// ------------------------------------

// Each HTML page loads this shared script, but only starts the features
// that actually exist on that page.
const isDashboardPage = Boolean(
    document.getElementById("overheadLevel") &&
    document.getElementById("sumpLevel")
);

const isAnalyticsPage = Boolean(
    document.getElementById("analyticsPumpRuntime")
);

const isHistoryPage = Boolean(
    document.getElementById("eventHistoryList")
);

const isCalculatorsPage = Boolean(
    document.getElementById("rectLength") ||
    document.getElementById("circleDiameter") ||
    document.getElementById("flowAreaSource")
);

// Dashboard-only controls and live Firebase monitoring.
if (isDashboardPage) {
    updateDiagnostics(null, false);
    fetchWaterData();
    setInterval(fetchWaterData, REFRESH_INTERVAL);
}

// Event history is loaded only on the Event History page.
if (isHistoryPage) {
    loadEventHistory();
    setInterval(loadEventHistory, HISTORY_REFRESH_INTERVAL);
}

// Analytics page has its own Firebase connection check.
if (isAnalyticsPage) {
    loadAnalytics();
    setInterval(loadAnalytics, ANALYTICS_REFRESH_INTERVAL);
}

// Calculator event listeners are registered only on the Calculators page.
if (isCalculatorsPage) {
    initialiseCalculators();
}