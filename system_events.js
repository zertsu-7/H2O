
const SYSTEM_FIREBASE_ROOT =
    "https://smart-water-level-contro-93b64-default-rtdb.asia-southeast1.firebasedatabase.app";

const SYSTEM_EVENTS_URL = `${SYSTEM_FIREBASE_ROOT}/systemEvents.json`;
const SYSTEM_WATER_URL = `${SYSTEM_FIREBASE_ROOT}/waterSystem.json`;

const SYSTEM_EVENT_REFRESH = 5000;
const SYSTEM_MONITOR_REFRESH = 2000;
const SYSTEM_HEARTBEAT_TIMEOUT = 15000;
const MAX_SYSTEM_EVENTS = 20;

let systemEventLoading = false;
let systemEventSaving = false;

let pendingSystemEvents = [];

let previousFirebaseState = null;
let previousEspState = null;
let previousSensorState = null;
let previousPumpState = null;

// ------------------------------------
// CREATE SYSTEM EVENT LOG
// ------------------------------------

function createSystemEventPanel() {
    if (document.getElementById("systemEventLog")) return;

    const existingPanel = document.querySelector(".event-history-panel");

    if (!existingPanel) {
        console.error("Existing event history panel not found.");
        return;
    }

    const panel = document.createElement("section");

    panel.className = "panel event-history-panel";
    panel.id = "systemEventLog";

    panel.innerHTML = `
        <div class="panel-heading">
            <div>
                <p class="eyebrow">ADVANCED SYSTEM MONITORING</p>
                <h3>System Event Log</h3>
                <p class="subtitle">
                    Connection changes, controller health and system events.
                </p>
            </div>
            <span class="small-icon">🛡️</span>
        </div>

        <div class="event-history-summary">
            <span class="live-dot"></span>
            <span>SYSTEM EVENTS</span>
            <strong id="systemEventCount">0 EVENTS</strong>
        </div>

        <div class="event-history-list" id="systemEventList">
            <div class="event-empty">
                <span>🔍</span>
                <strong>Monitoring system activity</strong>
                <p>System events will appear here automatically.</p>
            </div>
        </div>

        <p class="insights-footnote">
            Events are stored separately in Firebase under systemEvents.
        </p>
    `;

    existingPanel.insertAdjacentElement("afterend", panel);
}

// ------------------------------------
// RECORD SYSTEM EVENT
// ------------------------------------

function recordSystemEvent(title, description, icon, type) {
    const event = {
        title,
        description,
        icon,
        type,
        timestamp: Date.now()
    };

    pendingSystemEvents.push(event);

    console.log("System event detected:", title);

    flushSystemEvents();
}

// ------------------------------------
// SAVE PENDING EVENTS TO FIREBASE
// ------------------------------------

async function flushSystemEvents() {
    if (systemEventSaving || pendingSystemEvents.length === 0) {
        return;
    }

    systemEventSaving = true;

    try {
        while (pendingSystemEvents.length > 0) {
            const event = pendingSystemEvents[0];

            const response = await fetch(SYSTEM_EVENTS_URL, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(event)
            });

            if (!response.ok) {
                throw new Error(`System event save failed: ${response.status}`);
            }

            pendingSystemEvents.shift();

            console.log("System event saved:", event.title);
        }

        await loadSystemEvents();

    } catch (error) {
        console.error("Unable to save system events:", error);
    } finally {
        systemEventSaving = false;
    }
}

// ------------------------------------
// FORMAT TIMESTAMP
// ------------------------------------

function formatSystemEventTime(timestamp) {
    return new Date(Number(timestamp)).toLocaleString([], {
        dateStyle: "medium",
        timeStyle: "short"
    });
}

// ------------------------------------
// RENDER SYSTEM EVENTS
// ------------------------------------

function renderSystemEvents(events) {
    const list = document.getElementById("systemEventList");
    const count = document.getElementById("systemEventCount");

    if (!list || !count) return;

    list.innerHTML = "";

    const entries = Object.values(events || {})
        .filter(event =>
            event &&
            typeof event.title === "string" &&
            Number.isFinite(Number(event.timestamp))
        )
        .sort((a, b) => Number(b.timestamp) - Number(a.timestamp))
        .slice(0, MAX_SYSTEM_EVENTS);

    count.textContent = `${entries.length} EVENTS`;

    if (entries.length === 0) {
        const empty = document.createElement("div");
        empty.className = "event-empty";

        const icon = document.createElement("span");
        icon.textContent = "🔍";

        const title = document.createElement("strong");
        title.textContent = "No system events recorded yet";

        const description = document.createElement("p");
        description.textContent =
            "Connection and system changes will appear here.";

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
        time.textContent = formatSystemEventTime(event.timestamp);

        item.append(eventIcon, details, time);
        list.appendChild(item);
    });
}

// ------------------------------------
// LOAD SYSTEM EVENTS
// ------------------------------------

async function loadSystemEvents() {
    if (systemEventLoading) return;

    systemEventLoading = true;

    try {
        const query = encodeURIComponent('"$key"');

        const response = await fetch(
            `${SYSTEM_EVENTS_URL}?orderBy=${query}&limitToLast=${MAX_SYSTEM_EVENTS}`,
            {
                method: "GET",
                cache: "no-store"
            }
        );

        if (!response.ok) {
            throw new Error(`System event fetch failed: ${response.status}`);
        }

        const events = await response.json();

        renderSystemEvents(events);

    } catch (error) {
        console.error("Unable to load system events:", error);
    } finally {
        systemEventLoading = false;
    }
}

// ------------------------------------
// MONITOR SYSTEM CHANGES
// ------------------------------------

function trackSystemChanges(data, firebaseAvailable) {

    if (
        previousFirebaseState !== null &&
        previousFirebaseState !== firebaseAvailable
    ) {
        if (firebaseAvailable) {
            recordSystemEvent(
                "Firebase connection restored",
                "The website has successfully reconnected to Firebase.",
                "☁️",
                "success"
            );
        } else {
            recordSystemEvent(
                "Firebase disconnected",
                "The website can no longer communicate with Firebase.",
                "☁️",
                "danger"
            );
        }
    }

    previousFirebaseState = firebaseAvailable;

    if (!firebaseAvailable || !data) return;

    // ESP32 HEARTBEAT

    const heartbeat = Number(data.lastHeartbeat);

    let espOnline = false;

    if (Number.isFinite(heartbeat) && heartbeat > 0) {
        const heartbeatMs = heartbeat < 100000000000
            ? heartbeat * 1000
            : heartbeat;

        const age = Date.now() - heartbeatMs;

        espOnline = age >= -5000 &&
            age <= SYSTEM_HEARTBEAT_TIMEOUT;
    }

    if (
        previousEspState !== null &&
        previousEspState !== espOnline
    ) {
        if (espOnline) {
            recordSystemEvent(
                "ESP32 controller online",
                "A fresh heartbeat has been received from the ESP32 controller.",
                "📡",
                "success"
            );
        } else {
            recordSystemEvent(
                "ESP32 controller went offline",
                "No recent heartbeat was received from the ESP32 controller.",
                "🔌",
                "danger"
            );
        }
    }

    previousEspState = espOnline;

    // SENSOR STATUS

    const sensorState = data.sensorStatus;

    if (
        previousSensorState !== null &&
        previousSensorState !== sensorState
    ) {
        if (sensorState === "OK") {
            recordSystemEvent(
                "Water sensors recovered",
                "The ESP32 is reporting normal water sensor readings again.",
                "📏",
                "success"
            );
        } else {
            recordSystemEvent(
                "Water sensor error detected",
                "The ESP32 has reported a sensor error. Check the ultrasonic sensors and connections.",
                "⚠️",
                "danger"
            );
        }
    }

    previousSensorState = sensorState;

    // PUMP STATUS

    let pumpState = null;

    if (typeof data.pumpStatus === "boolean") {
        pumpState = data.pumpStatus;
    } else if (typeof data.pumpStatus === "number") {
        pumpState = data.pumpStatus === 1;
    } else if (typeof data.pumpStatus === "string") {
        pumpState = ["true", "on", "1"].includes(
            data.pumpStatus.toLowerCase()
        );
    }

    if (
        pumpState !== null &&
        previousPumpState !== null &&
        previousPumpState !== pumpState
    ) {
        if (pumpState) {
            recordSystemEvent(
                "Water pump switched ON",
                "The automatic water pump has started operating.",
                "🚰",
                "success"
            );
        } else {
            recordSystemEvent(
                "Water pump switched OFF",
                "The automatic water pump has stopped operating.",
                "⚙️",
                "warning"
            );
        }
    }

    if (pumpState !== null) {
        previousPumpState = pumpState;
    }
}

// ------------------------------------
// MONITOR FIREBASE CONNECTION
// ------------------------------------

async function monitorSystem() {
    try {
        const response = await fetch(SYSTEM_WATER_URL, {
            method: "GET",
            cache: "no-store"
        });

        if (!response.ok) {
            throw new Error(`Firebase error: ${response.status}`);
        }

        const data = await response.json();

        if (!data) {
            throw new Error("No water system data received.");
        }

        trackSystemChanges(data, true);

    } catch (error) {
        console.error("System monitoring error:", error);

        trackSystemChanges(null, false);
    }
}

// ------------------------------------
// START SYSTEM EVENT MONITORING
// ------------------------------------

createSystemEventPanel();

loadSystemEvents();
monitorSystem();

setInterval(monitorSystem, SYSTEM_MONITOR_REFRESH);
setInterval(loadSystemEvents, SYSTEM_EVENT_REFRESH);
