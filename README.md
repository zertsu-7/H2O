# H2O – Smart Water Management System

A real-time smart water monitoring and automatic pump control system built using ESP32, ultrasonic sensors, Firebase Realtime Database and a web-based dashboard.

## Overview

H2O is designed to monitor water levels in an overhead tank and a sump tank, automate water pump operation and provide real-time system information through a web dashboard.

The system helps monitor water availability, reduce unnecessary manual intervention and prevent water overflow through automated pump control.

## Features

- Real-time overhead tank water-level monitoring.
- Real-time sump tank water-level monitoring.
- Automatic water pump control.
- ESP32 controller connectivity monitoring.
- Firebase Realtime Database integration.
- Live system diagnostics and sensor health monitoring.
- System event history with timestamps.
- Water-level analytics and visual charts.
- CSV data export.
- Water container volume calculators.
- Water flow-rate estimation.
- Light and dark dashboard themes.
- Responsive web interface.

## Hardware Components

| Component                      | Purpose                                  |
| ------------------------------ | ---------------------------------------- |
| ESP32                          | Main microcontroller                     |
| 2 × HC-SR04 ultrasonic sensors | Water-level measurement                  |
| Relay module                   | Automatic pump switching                 |
| Water pump                     | Water transfer                           |
| Resistors                      | Ultrasonic ECHO voltage-divider circuits |
| Connecting wires               | Circuit connections                      |
| Power supply                   | Hardware power                           |

## Technology Stack

**Hardware and firmware**

- ESP32
- Arduino IDE
- C++ / Arduino framework

**Website**

- HTML5
- CSS3
- JavaScript
- Chart.js

**Cloud database**

- Firebase Realtime Database

## System Architecture

1. Ultrasonic sensors measure the distance to the water surface.
2. ESP32 processes the sensor readings and calculates water levels.
3. The controller determines the appropriate pump state based on configured thresholds.
4. The relay controls the water pump.
5. System information is communicated to Firebase.
6. The website retrieves and displays the latest information.
7. Historical readings and system events support monitoring and analysis.

## Project Status

The project is under development and testing. Hardware integration, sensor calibration, controller communication and website functionality are being developed and evaluated.

## Running the Website Locally

1. Clone this repository:

   ```bash
   git clone https://github.com/YOUR_USERNAME/YOUR_REPOSITORY.git
   ```

2. Open the project folder in Visual Studio Code.

3. Install the Live Server extension if necessary.

4. Open `index.html` using Live Server.

5. Ensure that the Firebase configuration and database permissions are correctly configured.

## Deployment

The website can be deployed using GitHub Pages.

1. Open the repository on GitHub.
2. Navigate to Settings → Pages.
3. Select Deploy from a branch.
4. Choose the `main` branch and `/ (root)` folder.
5. Save the settings.

Your website will be published using the GitHub Pages URL provided by GitHub.

## Security

- Never commit private credentials, service-account keys or authentication secrets.
- Configure Firebase Realtime Database security rules before deployment.
- Restrict database write permissions to authenticated and authorized devices.
- Treat publicly accessible database readings as public information.
- Do not rely on hiding Firebase configuration values in frontend JavaScript.

## Disclaimer

This project is an educational engineering project. It is intended for demonstration, monitoring and experimental automation. Actual installations should include appropriate electrical protection, pump safety mechanisms and independent overflow and dry-run protection.

## License

This project is licensed under the MIT License. See the `LICENSE` file for details.
