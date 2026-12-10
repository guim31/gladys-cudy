# Cudy

Siga su router **Cudy** en Gladys Assistant: quién está en casa, el estado de la WAN y de Internet,
los dispositivos conectados y sus velocidades y, en los routers 4G/5G, la red móvil, su operador y
su señal. Todo se queda en su red local: la integración lee la interfaz web del router, como su
navegador, y nunca modifica nada en él.

Desarrollada sin el hardware: sus comentarios son bienvenidos, en
[las issues del proyecto](https://github.com/guim31/gladys-cudy/issues). Esta integración no está
afiliada a Cudy.

## Resumen

- **Presencia**: cada dispositivo que elija (un teléfono, un portátil, un NAS por cable) se
  convierte en un sensor de presencia, presente mientras el router lo ve conectado, por Wi-Fi, por
  el mesh o por cable.
- **Router**: WAN conectada, el número de dispositivos conectados, las velocidades de descarga y
  de subida sumadas de los dispositivos, la versión del firmware.
- **4G/5G** (series LT y P): 4G/5G conectada, el tipo de red móvil, el operador, la señal en
  barras, el RSRP y el SINR.
- **Escenas**: ha llegado o se ha ido un dispositivo seguido, Internet cortado y restablecido, una
  nueva dirección IP pública; una acción que lee el router y pasa sus valores a los pasos
  siguientes.
- **Widgets**: el router Cudy y los dispositivos en casa.
- **Solo lectura**: ningún comando, nunca se escribe nada en el router.

## Requisitos

- Un router, sistema mesh o router 4G/5G Cudy con el **firmware de Cudy** (la interfaz web con el
  logotipo de Cudy, en `http://192.168.10.1` por defecto). Se admiten los tres modos de inicio de
  sesión de este firmware: el formulario simple antiguo, el formulario con sal de las series LT y P
  y el formulario cifrado de los firmwares 2.5 y posteriores.
- La **contraseña** de la interfaz web (el usuario es `admin`).
- Gladys Assistant **5.1.0** o posterior.
- Un router Cudy con **OpenWrt oficial** ya no tiene el firmware de Cudy: utilice entonces la
  [integración OpenWrt](https://github.com/guim31/gladys-openwrt).

## Configuración

- **Dirección del router**: la dirección IP de la interfaz web, `192.168.10.1` salvo que la haya
  cambiado. Añada `:puerto` si hace falta, o `https://` si ha activado HTTPS (se acepta el
  certificado autofirmado del router).
- **Usuario**: `admin`.
- **Contraseña**: la contraseña de la interfaz web.
- **Intervalo de actualización**: de 30 segundos a 5 minutos (1 minuto por defecto).
- **Retardo de salida (minutos)**: un dispositivo que ya no se ve solo cuenta como ausente tras
  este retardo (5 minutos por defecto): un teléfono en reposo deja el Wi-Fi unos minutos sin salir
  de casa.
- **Idioma de los nombres**: idioma de los nombres de dispositivos y funciones, fijados cuando se
  añade un dispositivo (francés por defecto).

Pulse **Probar la conexión** después de guardar: el informe indica el modelo, el firmware, la WAN,
la dirección pública, la red móvil y el número de dispositivos.

## Dispositivos

Abra la pestaña **Descubrir** de la integración y añada el router y los dispositivos que quiera
seguir.

### El router

Cada función aparece en cuanto el router ha dado su valor:

| Función                      | Valor                                                  |
| ---------------------------- | ------------------------------------------------------ |
| WAN conectada                | 1 mientras el enlace WAN está activo                   |
| 4G/5G conectada              | 1 mientras el enlace móvil está activo (series LT y P) |
| Dispositivos conectados      | dispositivos de la lista del router                    |
| Descarga de los dispositivos | suma de las velocidades de descarga, en Mbit/s         |
| Subida de los dispositivos   | suma de las velocidades de subida, en Mbit/s           |
| Tipo de red móvil            | 4G, 5G-NSA, 5G-SA…                                     |
| Operador móvil               | tal como lo da el módem                                |
| Señal móvil (barras)         | de 0 a 4, como en la interfaz web                      |
| RSRP (dBm)                   | potencia recibida de la señal móvil                    |
| SINR (dB)                    | calidad de la señal móvil                              |
| Versión del firmware         | versión del firmware de Cudy                           |

### Dispositivos de la red (presencia)

Cada dispositivo que lista el router se ofrece en la pestaña Descubrir, con su nombre en el router.
Cada uno que añada se convierte en un dispositivo con una función, **Presencia**: 1 mientras el
router lo lista, 0 cuando no se ha visto durante el retardo de salida. Una avería del router nunca
marca a nadie como ausente: el retardo vuelve a empezar cuando el router responde de nuevo.

## Widgets

- **Router Cudy**: los dispositivos conectados, sus velocidades de descarga y subida, Internet, la
  WAN (en un router con módem), la red móvil con su señal, la dirección IP pública, el tiempo en
  línea y el firmware. Ajustes: _Mostrar los dispositivos conectados_, _Mostrar las velocidades de
  los dispositivos_, _Mostrar la red móvil_, _Mostrar IP pública, tiempo y firmware_.
- **Dispositivos en casa**: los dispositivos seguidos, presentes primero, con los nombres que les
  ha dado en Gladys y desde cuándo están ausentes. Ajuste: _Mostrar_ todos o solo los presentes.

## Disparadores de escena

- **Ha llegado un dispositivo seguido** y **Se ha ido un dispositivo seguido**: las variables son
  el dispositivo, su nombre, su dirección MAC y su dirección IP.
- **Internet cortado**: el enlace WAN está cortado, y también el enlace móvil en un router con
  módem.
- **Internet restablecido**: con la duración del corte en minutos.
- **Dirección IP pública cambiada**: la nueva dirección y la anterior, para actualizar un DNS o
  recibir un aviso.

## Acciones de escena

- **Leer el router Cudy**: lee el router de inmediato y da a los pasos siguientes el número de
  dispositivos conectados, Internet (1 o 0), la dirección IP pública, el operador móvil y la señal
  en barras. Un router que no se puede leer detiene la escena con un error, en lugar de pasar
  valores antiguos.

## Acciones de configuración

- **Probar la conexión**: inicia sesión, lee el router y muestra lo que ha encontrado, o por qué
  ha fallado.

## Ejemplos de escenas

- Cuando _Se ha ido un dispositivo seguido_ y era el último teléfono del hogar, apagar las luces.
- Cuando _Internet cortado_, enviar un mensaje a la vuelta con _Internet restablecido_ y su
  duración.
- Cuando _Dirección IP pública cambiada_, enviarse la nueva dirección.
- Cada mañana, _Leer el router Cudy_ y enviarse la señal del router 4G.

## Uso de la red

Cada lectura carga, en una sesión que se mantiene entre lecturas, la lista de dispositivos, el
estado de la WAN y, en los routers con módem, el estado del módem: tres o cuatro páginas pequeñas
de la interfaz web. La contraseña solo se envía al iniciar sesión (con hash y cifrada en los
firmwares recientes). Una contraseña rechazada solo se vuelve a probar 30 minutos después, para
que el router no bloquee su inicio de sesión; guardar la configuración o **Probar la conexión**
lo intenta de inmediato. Nada sale a Internet.

## Solución de problemas

- _El router no responde en esta dirección_: compruebe la dirección en un navegador, desde la red
  de Gladys.
- _No hay interfaz web de Cudy en esta dirección_: la dirección responde, pero no con la página de
  inicio de sesión de Cudy (otro dispositivo, u OpenWrt: vea los requisitos).
- _Usuario o contraseña rechazados por el router_: compruébelos en la interfaz web. La integración
  espera 30 minutos antes de volver a intentarlo, salvo que guarde la configuración.
- Falta un valor: la integración lee las páginas en inglés; un firmware que nombra un campo de otra
  manera pierde ese valor. Abra una issue con el modelo y la versión del firmware.

## Límites

- Desarrollada sin el hardware, a partir de las páginas de routers reales publicadas por las
  integraciones de Home Assistant `cudy_router`: algunos modelos o firmwares pueden nombrar sus
  campos de otra manera.
- Las velocidades son la suma de las de la lista de dispositivos, no las de la WAN.
- Un router por integración. Los satélites mesh se ven a través del router principal.
- Los SMS, la VPN, los ajustes Wi-Fi y el reinicio no están cubiertos: la integración es de solo
  lectura a propósito.
