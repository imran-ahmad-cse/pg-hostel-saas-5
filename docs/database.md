# Database

```mermaid
erDiagram
  User ||--o{ Property : owns
  User ||--o{ PropertyMember : "manager of"
  Property ||--o{ PropertyMember : has
  Property ||--o{ Room : has
  Room ||--o{ Bed : has
  Property ||--o{ Tenant : houses
  Bed ||--o| Tenant : "currently holds"
  Tenant ||--o{ BedAllocation : history
  Bed ||--o{ BedAllocation : history
  User ||--o| Tenant : "portal login"
  Tenant ||--o{ Invoice : billed
  Invoice ||--o{ Payment : "paid by"
  User ||--o{ RefreshToken : sessions
```

Key constraints: `Invoice(tenantId, period)` unique; `Tenant.bedId` unique; `Room(propertyId, number)` unique; `Bed(roomId, label)` unique.
Remaining tables from the master prompt are added in later phases.
