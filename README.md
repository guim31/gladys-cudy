# Cudy for Gladys Assistant

An external integration for [Gladys Assistant](https://gladysassistant.com)
that follows a **Cudy** router (routers, mesh systems and the LT / P 4G/5G
routers with the Cudy firmware) on the local network: presence of the devices
you choose, state of the WAN, connected devices and their rates, mobile
network, operator and signal, scene triggers and actions, and two dashboard
widgets. **Read-only**: nothing is ever changed on the router.

**Developed without the hardware: feedback welcome**, on
[the issues](https://github.com/guim31/gladys-cudy/issues).

> This project is not affiliated with, endorsed by or sponsored by Shenzhen
> Cudy Technology. "Cudy" and its logo are trademarks of their owner, used here
> only to name the hardware the integration talks to.

## Features

- **Presence**: each device you add from the Discovery tab becomes a presence
  sensor, present while the router lists it as connected (Wi-Fi, mesh or
  cable), away after a departure delay. An outage of the router never marks
  anyone away.
- **Router**: WAN connected, connected devices, total download and upload rates
  of the devices, firmware version.
- **4G/5G** (LT, P series): mobile link connected, network type (4G, 5G-NSA…),
  operator, signal in bars, RSRP, SINR.
- **Scene triggers**: a followed device arrived or left, Internet down and
  restored (with the outage length), public IP address changed.
- **Scene action**: read the router now, with its values for the next steps
  (connected devices, Internet, public IP, operator, signal).
- **Widgets**: the Cudy router, and the devices at home.
- English, French, German and Spanish.

## Requirements

- A Cudy router with the **Cudy firmware** (its LuCI-based web interface, at
  `http://192.168.10.1` by default). The three login schemes of this firmware
  are supported: plain (older firmware), salted SHA-256 (LT and P series) and
  the challenge with RSA-OAEP of the firmware 2.5 and later.
- The password of the web interface (user `admin`).
- Gladys Assistant 5.1 or later.

A Cudy router flashed with official OpenWrt does not run the Cudy firmware any
more: use [gladys-openwrt](https://github.com/guim31/gladys-openwrt), which
reads OpenWrt through ubus and its rpcd logins. On the Cudy firmware, use this
integration: it reads the Cudy pages of the web interface, which gladys-openwrt
does not know.

## Installation

1. In Gladys, open **Integrations** → **Install from GitHub** and enter the
   address of this repository: `https://github.com/guim31/gladys-cudy`
   (or install **Cudy** from the catalog once it is listed).
2. In **Configuration**, enter the address of the router and the password of
   its web interface. Save, then click **Test the connection**.
3. Open the **Discover** tab and add the router and the devices to follow.

The user guide is in [`docs/en.md`](docs/en.md) (also in
[French](docs/fr.md), [German](docs/de.md) and [Spanish](docs/es.md)); Gladys
links it from the Configuration screen.

## How it works

- **Login**: the client reads the LuCI login page (model and firmware from its
  footer), then uses the scheme the firmware offers, so that the password is
  sent once per login: `POST admin/login` returns a challenge (salt, PBKDF2
  iterations, nonce, RSA key) on the firmware 2.5+, the form carries `token`
  and `salt` on the LT / P series, else the plain form is posted. The session
  cookie (`sysauth`) is kept between readings and renewed once when it
  expires. A refused password is tried again after 30 minutes only.
- **Reading**, every refresh interval (30 s to 5 min, 1 min by default):
  `admin/network/devices/devlist?detail=1` (two known layouts),
  `admin/network/wan/status?detail=1&iface=wan` and, on the routers with a
  modem, `admin/network/gcom/status` (tried at the first reading, then skipped
  on a router without modem). The pages are read in English.
- The devices are published with `should_poll: false`: the container reads the
  router on its own timer (GladysAssistant/Gladys#3198), and only publishes the
  values that change (plus a heartbeat).
- No dependency but the Gladys SDK: the pages are read with a few regular
  expressions (`src/cudy/html.js`), the crypto is Node's.

## Limits

- Developed without the hardware, from the pages of real routers published by
  the Home Assistant integrations: some models or firmware versions may name
  their fields differently, and lose those values.
- The WAN is up when its status page says "Connected", else when it has an
  address: the "Disconnected" wording is an assumption.
- The rates are the sum of the rates of the device list, not those of the WAN.
- One router per integration. SMS, VPN, Wi-Fi settings and reboot are not
  covered, on purpose.

## Development

```bash
npm install
npm test                 # node --test, against the SDK's fake Gladys and a fake Cudy router
npm run lint
npm run format:check
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

The tests never touch the network: `test/helpers/fakeCudy.js` serves the
fixtures of `test/fixtures/cudy/` and checks the password as the router does
(it decrypts the challenge answer with its own key).

## Credits

- The protocol and the page layouts come from the Home Assistant integrations
  [corebonts/hass-cudy-router](https://github.com/corebonts/hass-cudy-router)
  and
  [usersaynoso/ha-cudy-router](https://github.com/usersaynoso/ha-cudy-router)
  (GPL-3.0). No code is copied; the HTML fixtures of `test/fixtures/cudy/` are
  pages of real routers recorded in the tests of the latter (addresses moved to
  the documentation ranges), credited to their authors.
- Cover: the Cudy logo,
  [File:Logo Cudy Technology (China).png](<https://commons.wikimedia.org/wiki/File:Logo_Cudy_Technology_(China).png>)
  on Wikimedia Commons (public domain, from the Cudy website), on the blue of
  the brand, used to name the hardware.

## License

[Apache-2.0](LICENSE).
