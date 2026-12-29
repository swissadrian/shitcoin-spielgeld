# Shitcoin-Spielgeld

App für Home Assistant (Raspberry Pi 5). Sie handelt Solana-Shitcoins im Sekundentakt, **nur mit 83 € Spielgeld**. Es gibt keine Wallet, keinen privaten Schlüssel und keinen Code für echte Orders.

## Installieren
1. Home Assistant: Einstellungen → Apps → App Store → Menü oben rechts → Repositories
2. `https://github.com/swissadrian/shitcoin-spielgeld` einfügen und hinzufügen
3. «Shitcoin-Spielgeld» öffnen, installieren, «In Seitenleiste anzeigen» einschalten, starten

## Takt
- Ohne Schlüssel: eine Abfrage alle 2,1 Sekunden
- Mit kostenlosem Jupiter-Schlüssel (developers.jup.ag/portal), eingetragen unter «Konfiguration»: etwa jede Sekunde. Der Schlüssel liest nur Kurse.

## Aufbau
- `shitcoin_scalper/logik.mjs`: alle Regeln (Block `R`)
- `shitcoin_scalper/server.mjs`: Kursabfrage und Webseite
- Daten: Jupiter (Coins, Kurse, Sicherheitsangaben), Coinbase (Bitcoin, Euro)
- Tests: `node --test`
