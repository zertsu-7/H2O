(function () {
  "use strict";

  const BASE = `${FIREBASE_ROOT}/waterSystem/calibration`; // from script.js
  const yes = document.getElementById("calibrateYes");
  const no = document.getElementById("calibrateNo");
  const message = document.getElementById("calibrationMessage");
  const current = document.getElementById("calibrationCurrent");

  async function request(path, options) {
    const response = await fetch(`${BASE}/${path}.json`, { cache: "no-store", ...options });
    if (!response.ok) throw new Error(`Firebase error ${response.status}`);
    return response.json();
  }

  function showHeights(result) {
    const tank = Number(result && result.tankHeight);
    const sump = Number(result && result.sumpHeight);
    if (!(tank > 0 && sump > 0)) {
      current.textContent = "Not calibrated yet. The controller is using 50 cm for both tanks.";
      return;
    }
    current.textContent =
      `Overhead: ${tank} cm high, pump stops at ${Math.min(tank * 0.9, tank - 2.5).toFixed(1)} cm of water. ` +
      `Sump: ${sump} cm high, pump stops below ${(sump * 0.2).toFixed(1)} cm (20%).`;
  }

  const manual = document.getElementById("manualHeights");
  const save = document.getElementById("saveHeights");

  // heights is empty when the sensors should measure
  async function calibrate(heights) {
    yes.disabled = no.disabled = save.disabled = true;
    message.textContent = heights.tankHeight
      ? "Sending heights to the controller..."
      : "Measuring. Keep both tanks empty...";

    try {
      // Firebase fills in its own time, which the ESP32 uses to reject old requests
      const sent = await request("request", {
        method: "PUT",
        body: JSON.stringify({ id: { ".sv": "timestamp" }, ...heights }),
      });

      for (let i = 0; i < 30; i++) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        const result = await request("result");
        if (result && result.requestId === sent.id) {
          if (result.ok) showHeights(result);
          message.textContent = result.ok
            ? "Calibration saved on the controller."
            : `Calibration failed. ${result.error}`;
          return;
        }
      }
      message.textContent = "No reply from the ESP32. Check that it is online, then try again.";
    } catch (error) {
      console.error(error);
      message.textContent = "Could not reach Firebase. Check your connection and try again.";
    } finally {
      yes.disabled = no.disabled = save.disabled = false;
    }
  }

  yes.addEventListener("click", () => {
    manual.hidden = true;
    calibrate({});
  });

  no.addEventListener("click", () => {
    manual.hidden = false;
    message.textContent = "Enter each height from the sensor face to the tank bottom.";
  });

  save.addEventListener("click", () => {
    const tankHeight = Number(document.getElementById("manualTank").value);
    const sumpHeight = Number(document.getElementById("manualSump").value);

    if (![tankHeight, sumpHeight].every((h) => h >= 5 && h <= 450)) {
      message.textContent = "Enter both heights, each between 5 and 450 cm.";
      return;
    }
    calibrate({ tankHeight, sumpHeight });
  });

  request("result")
    .then(showHeights)
    .catch(() => { current.textContent = "Could not load saved heights."; });

  // Live tank height and water depth on each tank card
  async function showDepths() {
    try {
      const response = await fetch(`${FIREBASE_ROOT}/waterSystem.json`, { cache: "no-store" });
      const data = await response.json();
      for (const [id, height, level] of [
        ["overheadHeightInfo", data.tankHeight, data.overheadLevel],
        ["sumpHeightInfo", data.sumpHeight, data.sumpLevel],
      ]) {
        if (!(height > 0)) continue;
        document.getElementById(id).textContent =
          `Height: ${height} cm | Water: ${((height * level) / 100).toFixed(1)} cm`;
      }
    } catch (error) {
      console.error(error);
    }
  }

  showDepths();
  setInterval(showDepths, 2000);
})();