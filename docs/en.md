# Cudy

Follow your **Cudy** router in Gladys Assistant: who is at home, the state of the WAN and of
Internet, the devices connected and their rates, and, on the 4G/5G routers, the mobile network, its
operator and its signal. Everything stays on your local network: the integration reads the web
interface of the router, as your browser does, and never changes anything on it.

Developed without the hardware: feedback welcome, on
[the issues of the project](https://github.com/guim31/gladys-cudy/issues). This integration is not
affiliated with Cudy.

## Overview

- **Presence**: each device you choose (a phone, a laptop, a wired NAS) becomes a presence sensor,
  present while the router lists it as connected, on its Wi-Fi, its mesh or a cable.
- **Router**: WAN connected, the number of devices connected, the total download and upload rates
  of the devices, the firmware version.
- **4G/5G** (LT and P series): 4G/5G connected, the type of mobile network, the operator, the signal
  in bars, RSRP and SINR.
- **Scenes**: a followed device arrived or left, Internet down and restored, a new public IP
  address; an action that reads the router and hands its values to the next steps.
- **Widgets**: the Cudy router, and the devices at home.
- **Read-only**: no command, nothing is ever written to the router.

## Requirements

- A Cudy router, mesh system or 4G/5G router with the **Cudy firmware** (the web interface with the
  Cudy logo, at `http://192.168.10.1` by default). The three login schemes of this firmware are
  supported: the older plain form, the salted form of the LT and P series, and the encrypted form of
  the firmware 2.5 and later.
- The **password** of the web interface (the user is `admin`).
- Gladys Assistant **5.1.0** or later.
- A Cudy router flashed with **official OpenWrt** is not a Cudy firmware any more: use the
  [OpenWrt integration](https://github.com/guim31/gladys-openwrt) instead.

## Configuration

- **Router address**: the IP address of the web interface, `192.168.10.1` unless you changed it.
  Add `:port` if needed, or `https://` if you enabled HTTPS (the self-signed certificate of the
  router is accepted).
- **User name**: `admin`.
- **Password**: the password of the web interface.
- **Refresh interval**: 30 seconds to 5 minutes (1 minute by default).
- **Departure delay (minutes)**: a device no longer seen counts as away only after this delay (5
  minutes by default): a phone asleep drops off the Wi-Fi for a few minutes without leaving home.
- **Language of the names**: language of the device and feature names, set when a device is added
  (French by default).

Click **Test the connection** after saving: the report gives the model, the firmware, the WAN, the
public address, the mobile network and the number of devices.

## Devices

Open the **Discover** tab of the integration, then add the router and the devices you want to follow.

### The router

Each feature appears once the router has given its value:

| Feature               | Value                                               |
| --------------------- | --------------------------------------------------- |
| WAN connected         | 1 while the WAN link is up                          |
| 4G/5G connected       | 1 while the mobile link is up (LT and P series)     |
| Connected devices     | devices in the device list of the router            |
| Devices download rate | sum of the download rates of the devices, in Mbit/s |
| Devices upload rate   | sum of the upload rates of the devices, in Mbit/s   |
| Mobile network type   | 4G, 5G-NSA, 5G-SA…                                  |
| Mobile operator       | as the modem gives it                               |
| Mobile signal (bars)  | 0 to 4, as the web interface shows it               |
| RSRP (dBm)            | received power of the mobile signal                 |
| SINR (dB)             | quality of the mobile signal                        |
| Firmware version      | version of the Cudy firmware                        |

### Network devices (presence)

Every device the router lists is offered in the Discover tab, with its name in the router. Each one
you add becomes a device with one feature, **Presence**: 1 while the router lists it, 0 once it has
not been seen for the departure delay. An outage of the router never marks anyone away: the delay
starts again once the router answers.

## Widgets

- **Cudy router**: the devices connected, their download and upload rates, Internet, the WAN (on a
  router with a modem), the mobile network with its signal, the public IP address, the time online
  and the firmware. Settings: _Show the devices connected_, _Show the rates of the devices_, _Show
  the mobile network_, _Show public IP, time online and firmware_.
- **Devices at home**: the followed devices, present first, with the names you gave them in
  Gladys and how long they have been away. Setting: _Show_ all of them or the present ones only.

## Scene triggers

- **A followed device arrived** and **A followed device left**: the variables are the device, its
  name, its MAC address and its IP address.
- **Internet down**: the WAN link is down, and the mobile link too on a router with a modem.
- **Internet restored**: with the length of the outage in minutes.
- **Public IP address changed**: the new and the previous address, to update a DNS record or to be
  told.

## Scene actions

- **Read the Cudy router**: reads the router at once and gives the following steps the number of
  connected devices, Internet (1 or 0), the public IP address, the mobile operator and the signal
  in bars. A router that cannot be read stops the scene with an error, instead of passing on old
  values.

## Configuration actions

- **Test the connection**: logs in, reads the router and shows what it found, or why it failed.

## Scene examples

- When _A followed device left_ and it was the last phone of the household, turn off the lights.
- When _Internet down_, send a message once it is back with _Internet restored_ and its length.
- When _Public IP address changed_, send yourself the new address.
- Every morning, _Read the Cudy router_ and send yourself the signal of the 4G router.

## Network use

Each reading loads, in one session kept between readings, the device list, the WAN status and, on
the routers with a modem, the modem status: three or four small pages of the web interface. The
password is sent only at login (hashed and encrypted on the recent firmware). A refused password is
tried again 30 minutes later only, so that the router does not lock its login; saving the
configuration or **Test the connection** tries at once. Nothing goes to the Internet.

## Troubleshooting

- _The router does not answer at this address_: check the address in a browser, from the network of
  Gladys.
- _No Cudy web interface at this address_: the address answers, but not with the Cudy login page
  (another device, or OpenWrt: see the requirements).
- _User name or password refused by the router_: check them in the web interface. The integration
  waits 30 minutes before trying again, unless you save the configuration.
- A value is missing: the integration reads the pages in English; a firmware that names a field
  otherwise loses that value. Open an issue with the name of the model and the firmware version.

## Limits

- Developed without the hardware, from the pages of real routers published by the Home Assistant
  integrations `cudy_router`: some models or firmware versions may name their fields differently.
- The rates are the sum of the rates the device list shows, not the rates of the WAN.
- One router per integration. Mesh satellites are seen through the main router.
- The SMS, the VPN, the Wi-Fi settings and the reboot are not covered: the integration is
  read-only on purpose.
