# Security policy

## Supported versions

Only the latest release receives fixes.

## Reporting a vulnerability

Please report vulnerabilities privately through [GitHub's private vulnerability reporting](https://github.com/JunLovin/converge/security/advisories/new) instead of opening a public issue. Include steps to reproduce the problem and the version you used.

I aim to reply within a week. Once a fix is ready, it ships in a new release together with the advisory.

## Scope

converge trusts its peers: messages are neither authenticated nor validated, so a malicious peer can write anything to the list. That is a documented limitation, not a vulnerability. Reports about the demo page or about ways an honest peer could corrupt another replica's state are in scope.
