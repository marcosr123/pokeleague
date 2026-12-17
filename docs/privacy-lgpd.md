# Privacy and LGPD operational considerations

This document is operational guidance, not legal advice or a claim of LGPD compliance. The controller and responsible organization must determine applicable legal bases, notices, retention periods, data-subject workflows, processor obligations, and security measures with qualified counsel.

## Data handling

PokéLeague can process account/profile data, player identifiers, store memberships, tournament registrations, payment status/reviews, payment evidence, deck lists, audit events, and operational logs. Treat payment evidence and deck lists as private user content. Grant staff access only when required for their assigned role and store.

Use the API as the authorization boundary. Do not expose secrets, private file keys/URLs, payment evidence, unnecessary player profile fields, or raw request bodies in logs. Restrict database, object-store, backup, and support access; encrypt network traffic and stored backups; review staff access periodically.

## Retention and deletion

The application does not define a complete, configurable retention policy. Before production, document purpose and retention per data category, including financial/audit records, uploaded evidence, deck-list history, inactive accounts, logs, and backups. Set deletion or anonymization procedures that preserve legally required records without retaining unrelated personal data indefinitely.

Backups can contain records that have been deleted from the live system until the backup expires. Document this lifecycle, limit backup access, and ensure restored systems reapply deletion requests where required. Do not promise immediate erasure from backups unless the operational design supports it.

## Incident and rights handling

Define a process for access, correction, deletion, portability, and objection requests as applicable, with identity verification and audit trails. Establish incident triage, containment, evidence preservation, notification assessment, and escalation responsibilities. Keep a record of processing purposes, data flows, processors, and international transfers.

These controls require organizational policy and operational systems beyond the application code; review and test them before launch.
