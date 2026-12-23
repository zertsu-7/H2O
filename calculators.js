
"use strict";

// =========================================
// RECTANGULAR TANK AREA CALCULATOR
// =========================================

function calculateRectangularArea() {
    const length = parseFloat(document.getElementById("rectLength").value);
    const width = parseFloat(document.getElementById("rectWidth").value);

    const result = document.getElementById("rectAreaResult");
    const details = document.getElementById("rectAreaDetails");
    const status = document.getElementById("rectCalculatorStatus");

    if (!Number.isFinite(length) || !Number.isFinite(width) ||
        length <= 0 || width <= 0) {
        result.textContent = "0.00 m²";
        details.textContent = "Enter valid tank dimensions.";
        status.textContent = "Length and width must be greater than zero.";
        return;
    }

    const area = length * width;

    result.textContent = `${area.toFixed(3)} m²`;
    details.textContent = `Length: ${length} m × Width: ${width} m`;
    status.textContent = "Calculation completed successfully.";
}


// =========================================
// CIRCULAR TANK AREA CALCULATOR
// =========================================

function calculateCircularArea() {
    const diameter = parseFloat(
        document.getElementById("circularDiameter").value
    );

    const result = document.getElementById("circularAreaResult");
    const details = document.getElementById("circularAreaDetails");
    const status = document.getElementById("circularCalculatorStatus");

    if (!Number.isFinite(diameter) || diameter <= 0) {
        result.textContent = "0.00 m²";
        details.textContent = "Enter a valid tank diameter.";
        status.textContent = "Diameter must be greater than zero.";
        return;
    }

    const radius = diameter / 2;
    const area = Math.PI * radius * radius;

    result.textContent = `${area.toFixed(3)} m²`;
    details.textContent = `Radius: ${radius.toFixed(3)} m`;
    status.textContent = "Calculation completed successfully.";
}


// =========================================
// WATER FLOW RATE CALCULATOR
// =========================================

function calculateFlowRate() {
    const diameter = parseFloat(
        document.getElementById("pipeDiameter").value
    );

    const velocity = parseFloat(
        document.getElementById("waterVelocity").value
    );

    const unit = document.getElementById("flowUnit").value;

    const result = document.getElementById("flowRateResult");
    const m3Result = document.getElementById("flowRateM3Result");
    const status = document.getElementById("flowCalculatorStatus");

    if (!Number.isFinite(diameter) || !Number.isFinite(velocity) ||
        diameter <= 0 || velocity <= 0) {
        result.textContent = unit === "lpm" ? "0.00 L/min" : "0.000000 m³/s";
        m3Result.textContent = "0.000000 m³/s";
        status.textContent =
            "Enter a valid pipe diameter and velocity greater than zero.";
        return;
    }

    // Convert diameter from millimetres to metres.
    const diameterMetres = diameter / 1000;

    // Calculate pipe cross-sectional area.
    const area = Math.PI * Math.pow(diameterMetres / 2, 2);

    // Volumetric flow rate in cubic metres per second.
    const flowRateM3S = area * velocity;

    // Convert to litres per minute.
    const flowRateLPM = flowRateM3S * 1000 * 60;

    if (unit === "lpm") {
        result.textContent = `${flowRateLPM.toFixed(2)} L/min`;
    } else {
        result.textContent = `${flowRateM3S.toFixed(6)} m³/s`;
    }

    m3Result.textContent =
        `${flowRateM3S.toFixed(6)} m³/s`;

    status.textContent =
        `Pipe area: ${area.toFixed(6)} m² | Calculation completed.`;
}


// =========================================
// EVENT LISTENERS
// =========================================

document.addEventListener("DOMContentLoaded", function () {

    // Rectangular tank inputs
    document.getElementById("rectLength")
        .addEventListener("input", calculateRectangularArea);

    document.getElementById("rectWidth")
        .addEventListener("input", calculateRectangularArea);

    // Circular tank input
    document.getElementById("circularDiameter")
        .addEventListener("input", calculateCircularArea);

    // Flow rate inputs
    document.getElementById("pipeDiameter")
        .addEventListener("input", calculateFlowRate);

    document.getElementById("waterVelocity")
        .addEventListener("input", calculateFlowRate);

    document.getElementById("flowUnit")
        .addEventListener("change", calculateFlowRate);

});
