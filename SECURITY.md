# Security policy

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub instead: open the **Security** tab of this
repository, then **Report a vulnerability**.

No such button? Private reporting is not enabled yet: open an issue that only
asks the maintainers for a private contact, without any detail of the problem,
and send the report there.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, passwords and addresses first).

The fix ships as a new version of the integration, and the advisory is
published once users can update.

## Supported versions

Only the latest release receives security fixes: update the integration from
Gladys before reporting a problem.

## Scope

In scope: the code of this repository and the Docker image it publishes.

The integration stores nothing in `/data`. The password of the router lives in
the configuration of the integration, kept by Gladys; it is sent to the router
only at login (hashed, and encrypted with the router's RSA key, on the recent
firmware), and never written to the logs. The session cookie the router returns
stays in memory. The integration only talks to the address you give, on the
local network, and only reads: it never posts anything to the router but the
login form. A router set to HTTPS is reached without checking its self-signed
certificate, which a local router cannot avoid.

Out of scope: Gladys Assistant itself (see its
[security policy](https://github.com/GladysAssistant/Gladys/security/policy)),
and the third-party services and devices the integration talks to, including
the firmware of the router.
