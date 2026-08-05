# Ethical Horizon — PubMed Signal Scanner

A standalone HTML/CSS/JavaScript prototype for Phase I horizon scanning.

## Run

For best reliability, serve the folder through a local HTTP server instead of double-clicking index.html.

### Python
```bash
cd pubmed_signal_dashboard
python3 -m http.server 8080
```

Then open:
http://localhost:8080

### VS Code
You can also use the Live Server extension.

## PubMed integration

The browser calls NCBI E-utilities directly:

1. `ESearch` retrieves matching PubMed IDs.
2. `EFetch` retrieves PubMed XML containing article metadata and abstracts.

The app uses `tool=ethical_horizon_scanner` and lets you optionally provide a contact email.
No API key is embedded in the client.

## Signal scoring

The "signal score", "maturity", "Iran relevance", and "ethical intensity" values are transparent prototype heuristics.
They are NOT validated scientific measures and should not be treated as study findings without a formal methodology and validation process.

The scoring currently uses:
- ethically relevant terms/themes
- emerging/early-stage terminology
- publication recency
- explicit Iran/Iranian geographic mentions

This is intended as a starting point for the Phase I workflow, not the final research instrument.

## Production next steps

For a production system, move NCBI access to a backend service and add:
- caching and deduplication
- scheduled scans
- database persistence
- robust query/version logging
- validated scoring rules
- analyst review workflow
- trend analysis across time windows
- clustering of related signals
- audit trail for included/excluded evidence
