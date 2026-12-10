# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-10

### Added

- Cudy routers, mesh systems and 4G/5G routers (LT, P series) with the Cudy
  firmware, read through their web interface on the local network, read-only.
  The three login schemes of the firmware: plain, salted (LT, P) and the
  encrypted challenge of the firmware 2.5 and later.
- Presence sensors for the devices you choose in the Discovery tab, with a
  departure delay; an outage of the router never marks anyone away.
- The router as a device: WAN connected, connected devices, total download and
  upload rates of the devices, firmware version, and on the routers with a
  modem: 4G/5G connected, network type, operator, signal in bars, RSRP, SINR.
- Scene triggers: a followed device arrived, left; Internet down, restored
  (with the outage length); public IP address changed.
- Scene action "Read the Cudy router", with its values for the next steps.
- Dashboard widgets: the Cudy router, and the devices at home.
- "Test the connection" in the configuration.
- Every text in English, French, German and Spanish.

[Unreleased]: https://github.com/guim31/gladys-cudy/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-cudy/releases/tag/v1.0.0
